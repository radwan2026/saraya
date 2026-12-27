import json
import secrets
from datetime import timedelta
from decimal import Decimal
from typing import Literal

from fastapi import APIRouter, Depends, File, Form, Header, HTTPException, UploadFile
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.orm import Session, joinedload

from .. import config, inventory, media
from ..db import get_db
from ..diagnosis import ai
from ..diagnosis import knowledge as kb
from ..models import Booking, Business, Offer, Order, Part, Quote, User
from ..security import approved_business, audit, current_user, normalize_phone, now, own_business, rate_limit, seller, sha
from ..services import CITIES, business_out, notify_admins, offer_out, part_out, ratings

router = APIRouter(prefix="/api/partner", tags=["بوابة الشركاء"])
integrations = APIRouter(prefix="/api/integrations", tags=["تكامل المخزون"])
Condition = Literal["original", "alternative", "used"]


class BusinessIn(BaseModel):
    name: str = Field(min_length=2, max_length=100)
    city: str
    area: str | None = Field(None, max_length=60)
    address: str | None = Field(None, max_length=200)
    lat: float | None = Field(None, ge=-90, le=90)
    lng: float | None = Field(None, ge=-180, le=180)
    phone: str = Field(max_length=25)
    whatsapp: str | None = Field(None, max_length=25)
    hours: str | None = Field(None, max_length=200)
    description: str | None = Field(None, max_length=1500)
    return_policy: str | None = Field(None, max_length=1500)
    specialties: list[str] = Field(default_factory=list, max_length=12)


class OfferIn(BaseModel):
    part_id: int | None = None
    new_name: str | None = Field(None, max_length=120)
    new_number: str | None = Field(None, max_length=60)
    new_category: str | None = None
    price: Decimal = Field(gt=0, lt=1_000_000)
    condition: Condition
    brand: str | None = Field(None, max_length=80)
    quantity: int = Field(ge=0, le=100_000)
    warranty: str | None = Field(None, max_length=120)
    sku: str | None = Field(None, max_length=60)


class OfferPatch(BaseModel):
    price: Decimal | None = Field(None, gt=0, lt=1_000_000)
    quantity: int | None = Field(None, ge=0, le=100_000)
    warranty: str | None = Field(None, max_length=120)
    status: Literal["active", "hidden"] | None = None


class InventoryItem(BaseModel):
    sku: str | None = Field(None, max_length=60)
    number: str = Field("", max_length=60)
    name: str = Field("", max_length=120)
    price: Decimal = Field(gt=0, lt=1_000_000)
    quantity: int = Field(ge=0, le=100_000)
    condition: Condition
    brand: str | None = Field(None, max_length=80)
    warranty: str | None = Field(None, max_length=120)


class InventoryPush(BaseModel):
    items: list[InventoryItem] = Field(min_length=1, max_length=500)


@router.get("/business")
def my_business(user: User = Depends(current_user), db: Session = Depends(get_db)):
    b = user.business
    return business_out(b, ratings(db, [b.id]).get(b.id), private=True) if b else None


@router.put("/business")
def save_business(body: BusinessIn, user: User = Depends(current_user), db: Session = Depends(get_db)):
    if user.role not in ("merchant", "supplier", "workshop"):
        raise HTTPException(403, "نوع حسابك لا يدعم الملف التجاري")
    if body.city not in CITIES:
        raise HTTPException(422, "اختر المدينة من القائمة")
    allowed = kb.SPECIALTIES if user.role == "workshop" else kb.CATEGORIES
    if any(s not in allowed for s in body.specialties):
        raise HTTPException(422, "تخصص غير معروف")
    data = body.model_dump() | {"phone": normalize_phone(body.phone), "whatsapp": normalize_phone(body.whatsapp) if body.whatsapp else None}
    b = user.business
    if not b:
        b = Business(owner_id=user.id, kind=user.role, status="pending", **data)
        db.add(b)
        db.flush()
        notify_admins(db, f"نشاط جديد ينتظر الاعتماد: {b.name}", "/admin?tab=businesses")
    else:
        # تغيير الاسم أو الموقع يعيد النشاط إلى المراجعة حتى لا يتغير ما اعتمدته الإدارة
        moved = b.status == "approved" and (b.name, b.city, b.address) != (data["name"], data["city"], data["address"])
        for k, v in data.items():
            setattr(b, k, v)
        if moved or b.status == "rejected":
            b.status, b.status_note = "pending", None
            notify_admins(db, f"نشاط عدّل بياناته الأساسية: {b.name}", "/admin?tab=businesses")
    audit(db, user, "business.save", f"business:{b.id}")
    db.commit()
    return business_out(b, None, private=True)


@router.get("/stats")
def stats(b: Business = Depends(own_business), db: Session = Depends(get_db)):
    since = now() - timedelta(days=30)
    def count(model, *where):
        return db.scalar(select(func.count()).select_from(model).where(*where)) or 0
    if b.kind == "workshop":
        mine = Booking.business_id == b.id
        return {"new_bookings": count(Booking, mine, Booking.status == "requested"), "active": count(Booking, mine, Booking.status.in_(["confirmed", "inspecting"])),
                "completed_30d": count(Booking, mine, Booking.status == "completed", Booking.completed_at > since),
                "revenue_30d": db.scalar(select(func.coalesce(func.sum(Booking.cost), 0)).where(mine, Booking.status == "completed", Booking.completed_at > since)),
                "commission_30d": db.scalar(select(func.coalesce(func.sum(Booking.commission), 0)).where(mine, Booking.completed_at > since))}
    mine = Order.business_id == b.id
    offers = db.scalars(select(Offer).where(Offer.business_id == b.id).options(joinedload(Offer.business))).all()
    fresh = [offer_out(db, o)["freshness"] for o in offers if o.status == "active"]
    decided = count(Order, mine, Order.status != "pending", Order.status != "cancelled")
    return {"offers": len(offers), "active_offers": len(fresh), "needs_confirm": len([f for f in fresh if f != "fresh"]), "expired": fresh.count("expired"),
            "new_orders": count(Order, mine, Order.status == "pending"),
            "completed_30d": count(Order, mine, Order.status == "completed", Order.completed_at > since),
            "revenue_30d": db.scalar(select(func.coalesce(func.sum(Order.price * Order.quantity), 0)).where(mine, Order.status == "completed", Order.completed_at > since)),
            "commission_30d": db.scalar(select(func.coalesce(func.sum(Order.commission), 0)).where(mine, Order.status == "completed", Order.completed_at > since)),
            "quotes_30d": count(Quote, Quote.business_id == b.id, Quote.created_at > since),
            "availability_pct": round(100 * (decided - count(Order, mine, Order.status == "rejected")) / decided) if decided else None}


@router.get("/offers")
def my_offers(b: Business = Depends(seller), db: Session = Depends(get_db)):
    rows = db.scalars(select(Offer).where(Offer.business_id == b.id).options(joinedload(Offer.part), joinedload(Offer.business)).order_by(Offer.confirmed_at)).all()
    return [offer_out(db, o) | {"part": part_out(o.part)} for o in rows]


@router.get("/lookup")
def lookup(q: str, b: Business = Depends(seller), db: Session = Depends(get_db)):
    """بحث سريع بالرقم أو الباركود أو الاسم عند إضافة عرض."""
    number, text = inventory.normalize_number(q), inventory.normalize(q)
    if len(text) < 2:
        return []
    visible = (Part.status == "approved") | ((Part.created_by == b.id) & (Part.status == "pending"))
    cond = Part.search_text.contains(text, autoescape=True)
    if len(number) >= 4:
        cond = cond | Part.numbers.contains([number])
    return [part_out(p) for p in db.scalars(select(Part).where(visible, cond).order_by(Part.name_ar).limit(20))]


@router.post("/offers", status_code=201)
def add_offer(body: OfferIn, user: User = Depends(current_user), b: Business = Depends(seller), db: Session = Depends(get_db)):
    if body.part_id:
        part = db.get(Part, body.part_id)
        if not part or part.status == "rejected" or (part.status == "pending" and part.created_by != b.id):
            raise HTTPException(404, "القطعة غير موجودة في الكتالوج")
    elif body.new_name and len(body.new_name.strip()) >= 2:
        if body.new_category and body.new_category not in kb.CATEGORIES:
            raise HTTPException(422, "فئة غير معروفة")
        part = inventory.match_part(db, body.new_number, "", b) if body.new_number else None
        if not part:
            part = inventory.new_part(db, b, body.new_name.strip(), (body.new_number or "").strip() or None, body.brand, body.new_category)
            notify_admins(db, f"قطعة جديدة للمراجعة: {part.name_ar}", "/admin?tab=catalog")
    else:
        raise HTTPException(422, "اختر قطعة من الكتالوج أو اكتب اسم قطعة جديدة")
    if inventory.find_offer(db, b, part, body.condition, body.brand, body.sku):
        raise HTTPException(409, "عندك عرض لنفس القطعة والحالة والشركة. عدّله من القائمة")
    o = Offer(business_id=b.id, part_id=part.id, **body.model_dump(include={"price", "condition", "brand", "quantity", "warranty", "sku"}), price_source="manual", status="active", confirmed_at=now())
    db.add(o)
    db.commit()
    db.refresh(o)
    return offer_out(db, o) | {"part": part_out(part)}


def _own_offer(oid: int, b: Business = Depends(seller), db: Session = Depends(get_db)) -> Offer:
    o = db.get(Offer, oid)
    if not o or o.business_id != b.id:
        raise HTTPException(404, "العرض غير موجود")
    return o


@router.patch("/offers/{oid}")
def edit_offer(body: OfferPatch, o: Offer = Depends(_own_offer), db: Session = Depends(get_db)):
    if o.status == "blocked":
        raise HTTPException(403, "أوقفت الإدارة هذا العرض. تواصل معها لمراجعته")
    data = body.model_dump(exclude_unset=True, exclude_none=True)
    for k, v in data.items():
        setattr(o, k, v)
    if "price" in data or "quantity" in data:
        o.confirmed_at, o.reminded_at = now(), None
        if "price" in data:
            o.price_source = "manual"
    db.commit()
    return offer_out(db, o) | {"part": part_out(o.part)}


@router.post("/offers/confirm")
def confirm_offers(ids: list[int], b: Business = Depends(seller), db: Session = Depends(get_db)):
    """يؤكد التاجر أن السعر والتوفر ما زالا صحيحين."""
    rows = db.scalars(select(Offer).where(Offer.id.in_(ids[:1000]), Offer.business_id == b.id)).all()
    for o in rows:
        o.confirmed_at, o.reminded_at = now(), None
    db.commit()
    return {"confirmed": len(rows)}


@router.delete("/offers/{oid}")
def delete_offer(o: Offer = Depends(_own_offer), db: Session = Depends(get_db)):
    image = o.image
    db.delete(o)
    db.commit()
    if image:
        media.remove("products", image)
    return {"ok": True}


@router.post("/offers/{oid}/image")
def offer_image(file: UploadFile = File(), o: Offer = Depends(_own_offer), db: Session = Depends(get_db)):
    data = media.clean_image(media.read_limited(file, config.MAX_IMAGE_BYTES))
    old, o.image = o.image, media.save(data, "products", "jpg")
    db.commit()
    if old:
        media.remove("products", old)
    return offer_out(db, o) | {"part": part_out(o.part)}


@router.post("/import")
def import_file(file: UploadFile = File(), mapping: str = Form(""), default_condition: str = Form(""), commit: bool = Form(False),
                user: User = Depends(current_user), b: Business = Depends(seller), db: Session = Depends(get_db)):
    """مرحلتان: معاينة بالأعمدة المقترحة، ثم حفظ بعد تأكيد التاجر."""
    table = inventory.read_table(file.filename or "", media.read_limited(file, config.MAX_IMPORT_BYTES))
    if mapping:
        try:
            cols = {k: int(v) for k, v in json.loads(mapping).items() if k in inventory.FIELDS and int(v) >= 0}
        except (ValueError, AttributeError, TypeError) as err:
            raise HTTPException(422, "ربط الأعمدة غير صالح") from err
    else:
        cols = inventory.guess_mapping(table[0])
    default = default_condition if default_condition in ("original", "alternative", "used") else None
    rows = inventory.parse_rows(table, cols, default)
    inventory.plan(db, rows, b)
    if commit:
        result = inventory.apply(db, rows, b, "file")
        if result["new_part"]:
            notify_admins(db, f"{result['new_part']} قطعة جديدة للمراجعة من {b.name}", "/admin?tab=catalog")
        audit(db, user, "inventory.import", f"business:{b.id}", **result)
        db.commit()
        return {"committed": True, "result": result}
    count = lambda a: len([r for r in rows if not r.error and r.action == a])  # noqa: E731
    return {
        "committed": False, "columns": table[0], "mapping": cols, "fields": inventory.FIELDS, "total": len(rows),
        "summary": {"new_part": count("new_part"), "new_offer": count("new_offer"), "update": count("update"), "errors": len([r for r in rows if r.error])},
        "rows": [{"line": r.line, "name": r.name, "number": r.number, "price": r.price, "quantity": r.quantity, "condition": r.condition, "error": r.error,
                  "action": r.action, "match": r.part.name_ar if r.part else None} for r in sorted(rows, key=lambda r: (r.error is None, r.line))[:200]],
    }


@router.post("/scan-label", dependencies=[rate_limit("scan", 60, 3600)])
def scan_label(file: UploadFile = File(), b: Business = Depends(seller), db: Session = Depends(get_db)):
    if not config.AI_ENABLED:
        raise HTTPException(503, "قراءة الملصقات غير مفعلة. اكتب رقم القطعة يدوياً")
    found = ai.read_label(media.clean_image(media.read_limited(file, config.MAX_IMAGE_BYTES)))
    if not found:
        raise HTTPException(502, "تعذرت قراءة الملصق. أعد التصوير بإضاءة أفضل أو اكتب الرقم يدوياً")
    part = inventory.match_part(db, found.part_number or found.barcode or "", "", b)
    return found.model_dump() | {"match": part_out(part) if part else None}


@router.post("/api-key")
def create_api_key(user: User = Depends(current_user), b: Business = Depends(approved_business), db: Session = Depends(get_db)):
    if not b.api_allowed or b.kind == "workshop":
        raise HTTPException(403, "التكامل البرمجي يحتاج موافقة الإدارة أولاً")
    key = "ek_" + secrets.token_urlsafe(32)
    b.api_key_hash = sha(key)
    audit(db, user, "business.api_key", f"business:{b.id}")
    db.commit()
    return {"key": key}


@integrations.post("/inventory", dependencies=[rate_limit("push", 120, 3600)])
def push_inventory(body: InventoryPush, x_api_key: str = Header(max_length=100), db: Session = Depends(get_db)):
    b = db.scalar(select(Business).where(Business.api_key_hash == sha(x_api_key)))
    if not b or not b.api_allowed or b.status != "approved" or b.owner.status != "active":
        raise HTTPException(401, "مفتاح التكامل غير صالح")
    rows = [inventory.Row(i, x.name.strip(), x.number.strip(), x.price, x.quantity, x.condition, x.brand, x.sku, x.warranty) for i, x in enumerate(body.items, 1)]
    inventory.plan(db, rows, b)
    result = inventory.apply(db, rows, b, "api")
    audit(db, None, "inventory.api", f"business:{b.id}", **result)
    db.commit()
    return result | {"errors": [{"item": r.line, "error": r.error} for r in rows if r.error]}
