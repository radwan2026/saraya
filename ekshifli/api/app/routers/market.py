from decimal import Decimal
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import FileResponse
from sqlalchemy import and_, func, or_, select
from sqlalchemy.orm import Session, joinedload, selectinload

from .. import config
from ..db import get_db
from ..diagnosis import knowledge as kb
from ..diagnosis.text import normalize, normalize_number
from ..models import Business, Offer, Part, Review, User, Vehicle
from ..security import optional_user
from ..services import business_out, fit_status, get_or_404, offer_out, part_out, ratings, vehicle_snapshot, visible_offers

router = APIRouter(prefix="/api", tags=["السوق"])
FRESH_RANK = {"fresh": 0, "stale": 1, "expired": 2}


def _vehicle(db, user, vehicle_id, model_id, year, engine) -> dict | None:
    if vehicle_id:
        v = db.get(Vehicle, vehicle_id)
        if not v or not user or v.user_id != user.id:
            raise HTTPException(404, "السيارة غير موجودة في كراجك")
        return vehicle_snapshot(db, vehicle=v)
    return vehicle_snapshot(db, model_id=model_id, year=year, engine=engine) if model_id and year else None


@router.get("/parts")
def search_parts(
    q: str = Query("", max_length=80), category: str | None = None, part_type: str | None = None, city: str | None = None,
    condition: Literal["original", "alternative", "used"] | None = None, price_max: Decimal | None = Query(None, gt=0),
    vehicle_id: int | None = None, model_id: int | None = None, year: int | None = None, engine: str | None = Query(None, max_length=30),
    only_confirmed: bool = False, available: bool = False, page: int = Query(1, ge=1, le=500),
    user: User | None = Depends(optional_user), db: Session = Depends(get_db),
):
    vehicle = _vehicle(db, user, vehicle_id, model_id, year, engine)
    offers = visible_offers(db, user)
    if city:
        offers = offers.where(Business.city == city)
    if condition:
        offers = offers.where(Offer.condition == condition)
    if price_max:
        offers = offers.where(Offer.price <= price_max)
    agg = offers.with_only_columns(Offer.part_id, func.count(Offer.id).label("n"), func.min(Offer.price).label("low")).group_by(Offer.part_id).subquery()

    stmt = select(Part, agg.c.n, agg.c.low).outerjoin(agg, agg.c.part_id == Part.id).where(Part.status == "approved").options(selectinload(Part.fitments))
    if q.strip():
        words = [w[2:] if w.startswith("ال") and len(w) > 4 else w for w in normalize(q).split()]
        cond = and_(*[Part.search_text.contains(w, autoescape=True) for w in words]) if words else None
        number = normalize_number(q)
        by_number = Part.numbers.contains([number]) if len(number) >= 4 else None
        conds = [c for c in (cond, by_number) if c is not None]
        if conds:
            stmt = stmt.where(or_(*conds))
    if category:
        stmt = stmt.where(Part.category == category)
    if part_type:
        stmt = stmt.where(Part.part_type == part_type)
    if available or city or condition or price_max:
        stmt = stmt.where(agg.c.n > 0)
    rows = db.execute(stmt.order_by(func.coalesce(agg.c.n, 0).desc(), Part.name_ar, Part.id).limit(2000)).all()

    items = []
    for part, n, low in rows:
        item = part_out(part, vehicle) | {"offers": n or 0, "price_min": low}
        if vehicle and (item["fit"] == "mismatch" or (only_confirmed and item["fit"] != "confirmed")):
            continue
        items.append(item)
    if vehicle:
        items.sort(key=lambda i: (i["fit"] != "confirmed", not i["offers"]))
    size = 24
    return {"items": items[(page - 1) * size : page * size], "total": len(items), "page": page, "pages": max(1, -(-len(items) // size)), "vehicle": vehicle}


@router.get("/parts/{pid}")
def part_detail(
    pid: int, vehicle_id: int | None = None, model_id: int | None = None, year: int | None = None, engine: str | None = Query(None, max_length=30),
    city: str | None = None, condition: Literal["original", "alternative", "used"] | None = None, sort: Literal["best", "price", "recent"] = "best",
    user: User | None = Depends(optional_user), db: Session = Depends(get_db),
):
    p = get_or_404(db, Part, pid, "القطعة غير موجودة")
    if p.status != "approved":
        raise HTTPException(404, "القطعة غير موجودة")
    vehicle = _vehicle(db, user, vehicle_id, model_id, year, engine)
    stmt = visible_offers(db, user).where(Offer.part_id == pid).options(joinedload(Offer.business))
    if city:
        stmt = stmt.where(Business.city == city)
    if condition:
        stmt = stmt.where(Offer.condition == condition)
    rows = db.scalars(stmt).all()
    rate = ratings(db, [o.business_id for o in rows])
    offers = [offer_out(db, o, rate.get(o.business_id)) for o in rows]
    key = {
        "best": lambda o: (FRESH_RANK[o["freshness"]], o["price"]),
        "price": lambda o: o["price"],
        "recent": lambda o: -o["confirmed_at"].timestamp(),
    }[sort]
    offers.sort(key=key)  # الترتيب لا يتأثر بالتمويل
    fitments = [{"model": f"{f.model.make.name_ar} {f.model.name_ar}", "year_from": f.year_from, "year_to": f.year_to, "engine": f.engine, "trim": f.trim,
                 "source": f.source, "confirmed": f.confirmed} for f in p.fitments]
    return part_out(p) | {"fit": fit_status(p, vehicle) if vehicle else None, "vehicle": vehicle, "fitments": fitments, "offers": offers}


@router.get("/businesses")
def businesses(kind: Literal["merchant", "workshop"] = "workshop", city: str | None = None, specialty: str | None = None, q: str = Query("", max_length=60), db: Session = Depends(get_db)):
    stmt = select(Business).join(User).where(Business.status == "approved", Business.kind == kind, User.status == "active")
    if city:
        stmt = stmt.where(Business.city == city)
    if specialty:
        stmt = stmt.where(Business.specialties.contains([specialty]))
    rows = [b for b in db.scalars(stmt.limit(500)) if not q.strip() or normalize(q) in normalize(f"{b.name} {b.area or ''}")]
    rate = ratings(db, [b.id for b in rows])
    rows.sort(key=lambda b: (-(rate.get(b.id) or {"avg": 0})["avg"], b.name))
    return [business_out(b, rate.get(b.id)) for b in rows]


@router.get("/businesses/{bid}")
def business(bid: int, db: Session = Depends(get_db)):
    b = db.get(Business, bid)
    if not b or b.status != "approved" or b.kind == "supplier" or b.owner.status != "active":
        raise HTTPException(404, "الملف غير موجود أو لم يُعتمد بعد")
    reviews = db.scalars(select(Review).where(Review.business_id == bid).order_by(Review.created_at.desc()).limit(50)).all()
    out = business_out(b, ratings(db, [bid]).get(bid))
    out["reviews"] = [{"id": r.id, "rating": r.rating, "comment": r.comment, "name": r.user.name.split()[0], "created_at": r.created_at} for r in reviews]
    if b.kind == "merchant":
        rows = db.scalars(visible_offers(db).where(Offer.business_id == bid).order_by(Offer.confirmed_at.desc()).limit(60)).all()
        out["offers"] = [offer_out(db, o) | {"part_name": o.part.name_ar} for o in rows]
    return out


@router.get("/files/{name}")
def product_image(name: str):
    path = config.MEDIA_DIR / "products" / name
    if not name.replace(".", "").isalnum() or not path.is_file():
        raise HTTPException(404, "الصورة غير موجودة")
    return FileResponse(path, media_type="image/jpeg", headers={"Cache-Control": "public, max-age=86400"})


@router.get("/meta")
def meta():
    from ..services import CITIES, CONDITIONS

    return {
        "cities": CITIES, "conditions": CONDITIONS, "categories": kb.CATEGORIES, "specialties": kb.SPECIALTIES, "ai": config.AI_ENABLED,
        "lights": {k: {"name": v[0], "color": v[1], "urgency": v[2], "desc": v[3]} for k, v in kb.LIGHTS.items()},
        "part_types": {k: {"name": v[0], "name_en": v[1], "local": v[2], "category": v[3]} for k, v in kb.PART_TYPES.items()},
        "causes": {k: v[0] for k, v in kb.CAUSES.items()},
    }


@router.get("/guide")
def guide():
    return {
        "symptoms": [{"key": k, "name": s["name"]} for k, s in kb.SYMPTOMS.items()],
        "lights": [{"key": k, "name": v[0], "color": v[1], "urgency": v[2]} for k, v in kb.LIGHTS.items()],
        "codes": [{"key": k, "name": v[0]} for k, v in kb.OBD.items()],
        "version": kb.KB_VERSION, "reviewed": kb.KB_REVIEWED,
    }


@router.get("/guide/{kind}/{key}")
def guide_entry(kind: Literal["symptoms", "lights", "codes"], key: str):
    source = {"symptoms": kb.SYMPTOMS, "lights": kb.LIGHTS, "codes": kb.OBD}[kind]
    if key not in source:
        raise HTTPException(404, "هذا الموضوع غير موجود في الدليل")
    entry, flags, desc, extra = source[key], [], None, {}
    if kind == "symptoms":
        name, causes, flags, desc = entry["name"], [(c[0], c[2]) for c in entry["causes"]], entry.get("flags", []), entry.get("note")
        extra["questions"] = [kb.QUESTIONS[q][0] for q in entry["questions"]]
    elif kind == "lights":
        name, desc, causes = entry[0], entry[3], [(c[0], c[2]) for c in entry[5]]
        flags = [entry[4]] if entry[4] else []
        extra["color"] = entry[1]
    else:
        name, causes = entry[0], [(c[0], c[2]) for c in entry[1]]
        flags = [kb.OBD_FLAGS[key]] if key in kb.OBD_FLAGS else []
        desc = "الرمز يحدد الدائرة أو النظام الذي سجل الخلل، ولا يحدد وحده القطعة التالفة."
    return {"kind": kind, "key": key, "name": name, "desc": desc, **extra,
            "causes": [{"key": c, "name": kb.CAUSES[c][0], "why": why, "next": kb.CAUSES[c][1]} for c, why in causes],
            "safety": [{"title": kb.SAFETY[f][0], "advice": kb.SAFETY[f][1]} for f in flags], "version": kb.KB_VERSION, "reviewed": kb.KB_REVIEWED}
