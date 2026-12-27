import csv
import io
import json
import secrets
import uuid
from datetime import date
from decimal import Decimal
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query, Response
from pydantic import BaseModel, Field
from sqlalchemy import delete, func, or_, select, update
from sqlalchemy.orm import Session, joinedload, selectinload

from .. import inventory, metrics
from ..config import DEFAULT_SETTINGS
from ..db import get_db
from ..diagnosis import knowledge as kb
from ..models import AuditLog, Business, CarModel, Case, Fitment, LoginSession, Make, Offer, Part, QuoteRequest, Report, Setting, User
from ..security import admin_user, audit, hash_password
from ..services import business_out, get_or_404, notify, offer_out, part_out, setting

router = APIRouter(prefix="/api/admin", tags=["الإدارة"], dependencies=[Depends(admin_user)])


class UserPatch(BaseModel):
    role: Literal["customer", "merchant", "supplier", "workshop", "admin"] | None = None
    status: Literal["active", "suspended"] | None = None


class BusinessPatch(BaseModel):
    status: Literal["approved", "rejected", "suspended"] | None = None
    note: str | None = Field(None, max_length=300)
    plan_fee: Decimal | None = Field(None, ge=0, lt=100_000)
    plan_until: date | None = None
    api_allowed: bool | None = None


class FitmentIn(BaseModel):
    model_id: int
    year_from: int = Field(ge=1980, le=2030)
    year_to: int = Field(ge=1980, le=2030)
    engine: str | None = Field(None, max_length=30)
    trim: str | None = Field(None, max_length=40)
    source: str = Field(min_length=3, max_length=120)
    confirmed: bool = False


class PartIn(BaseModel):
    category: str
    part_type: str | None = None
    name_ar: str = Field(min_length=2, max_length=120)
    name_en: str | None = Field(None, max_length=120)
    local_names: list[str] = Field(default_factory=list, max_length=20)
    manufacturer: str | None = Field(None, max_length=80)
    oem_number: str | None = Field(None, max_length=60)
    alt_numbers: list[str] = Field(default_factory=list, max_length=50)
    description: str | None = Field(None, max_length=2000)
    source: str = Field(min_length=3, max_length=120)
    source_version: str | None = Field(None, max_length=40)
    status: Literal["pending", "approved", "rejected"] = "approved"
    fitments: list[FitmentIn] = Field(default_factory=list, max_length=100)


class MergeIn(BaseModel):
    into: int


class OfferPatch(BaseModel):
    status: Literal["active", "blocked"] | None = None
    sponsored: bool | None = None


class ReportPatch(BaseModel):
    status: Literal["resolved", "dismissed"]
    resolution: str = Field(min_length=3, max_length=1000)


class CaseAudit(BaseModel):
    accept: bool
    cause: str | None = None


class SettingsIn(BaseModel):
    offer_stale_days: int = Field(ge=1, le=60)
    offer_expiry_days: int = Field(ge=2, le=90)
    media_ttl_days: int = Field(ge=1, le=365)
    commission_parts_pct: int = Field(ge=0, le=30)
    commission_booking_pct: int = Field(ge=0, le=30)


class ModelIn(BaseModel):
    make_id: int | None = None
    make_ar: str | None = Field(None, max_length=60)
    make_en: str | None = Field(None, max_length=60)
    name_ar: str = Field(min_length=1, max_length=60)
    name_en: str = Field(min_length=1, max_length=60)


@router.get("/dashboard")
def dashboard(days: int = Query(30, ge=1, le=365), db: Session = Depends(get_db)):
    return metrics.dashboard(db, days)


@router.get("/users")
def users(q: str = "", page: int = Query(1, ge=1), db: Session = Depends(get_db)):
    stmt = select(User)
    if q.strip():
        stmt = stmt.where(or_(User.name.contains(q.strip(), autoescape=True), User.phone.contains(q.strip(), autoescape=True)))
    total = db.scalar(select(func.count()).select_from(stmt.subquery()))
    rows = db.scalars(stmt.order_by(User.id.desc()).offset((page - 1) * 50).limit(50))
    return {"total": total, "items": [{k: getattr(u, k) for k in ("id", "name", "phone", "role", "status", "city", "created_at")} for u in rows]}


@router.patch("/users/{uid}")
def patch_user(uid: int, body: UserPatch, admin: User = Depends(admin_user), db: Session = Depends(get_db)):
    u = get_or_404(db, User, uid, "المستخدم غير موجود")
    if u.id == admin.id:
        raise HTTPException(409, "لا يمكنك تعديل صلاحيات حسابك بنفسك")
    if body.role and u.business and body.role not in (u.business.kind, "admin"):
        raise HTTPException(409, "الحساب مرتبط بنشاط تجاري من نوع مختلف")
    for k, v in body.model_dump(exclude_none=True).items():
        setattr(u, k, v)
    db.execute(delete(LoginSession).where(LoginSession.user_id == u.id))
    audit(db, admin, "admin.user", f"user:{u.id}", **body.model_dump(exclude_none=True))
    db.commit()
    return {"ok": True}


@router.post("/users/{uid}/reset-password")
def reset_password(uid: int, admin: User = Depends(admin_user), db: Session = Depends(get_db)):
    u = get_or_404(db, User, uid, "المستخدم غير موجود")
    temp = secrets.token_urlsafe(9)
    u.password_hash = hash_password(temp)
    db.execute(delete(LoginSession).where(LoginSession.user_id == u.id))
    audit(db, admin, "admin.reset_password", f"user:{u.id}")
    db.commit()
    return {"password": temp}


@router.get("/businesses")
def businesses(status: str | None = None, db: Session = Depends(get_db)):
    stmt = select(Business).options(joinedload(Business.owner)).order_by(Business.created_at.desc()).limit(500)
    if status:
        stmt = stmt.where(Business.status == status)
    return [business_out(b, private=True) | {"owner": {"name": b.owner.name, "phone": b.owner.phone}} for b in db.scalars(stmt)]


@router.patch("/businesses/{bid}")
def patch_business(bid: int, body: BusinessPatch, admin: User = Depends(admin_user), db: Session = Depends(get_db)):
    b = get_or_404(db, Business, bid, "النشاط غير موجود")
    data = body.model_dump(exclude_unset=True, mode="json")
    if body.status:
        if body.status != "approved" and not (body.note or "").strip():
            raise HTTPException(422, "اكتب السبب ليصل إلى صاحب النشاط")
        b.status, b.status_note = body.status, body.note
        text = {"approved": "اعتُمد نشاطك. يمكنك الآن استخدام اللوحة كاملة", "rejected": "لم يُعتمد نشاطك", "suspended": "أُوقف نشاطك مؤقتاً"}[body.status]
        notify(db, b.owner_id, text + (f": {body.note}" if body.note else ""), "/partner")
    if "plan_fee" in data:
        b.plan_fee = body.plan_fee
    if "plan_until" in data:
        b.plan_until = body.plan_until
    if body.api_allowed is not None:
        b.api_allowed = body.api_allowed
        if not body.api_allowed:
            b.api_key_hash = None
    audit(db, admin, "admin.business", f"business:{b.id}", **data)
    db.commit()
    return business_out(b, private=True)


def _part_admin(p: Part) -> dict:
    return part_out(p) | {"created_by": p.created_by, "fitments": [{k: getattr(f, k) for k in ("model_id", "year_from", "year_to", "engine", "trim", "source", "confirmed")}
                          | {"model": f"{f.model.make.name_ar} {f.model.name_ar}"} for f in p.fitments]}


@router.get("/parts")
def parts(status: str = "pending", q: str = "", db: Session = Depends(get_db)):
    stmt = select(Part).where(Part.status == status).options(selectinload(Part.fitments)).order_by(Part.id.desc()).limit(200)
    if q.strip():
        n = inventory.normalize_number(q)
        cond = Part.search_text.contains(inventory.normalize(q), autoescape=True)
        stmt = stmt.where(cond | Part.numbers.contains([n]) if len(n) >= 4 else cond)
    return [_part_admin(p) for p in db.scalars(stmt)]


def _fill_part(db: Session, p: Part, body: PartIn) -> None:
    if body.category not in kb.CATEGORIES or (body.part_type and body.part_type not in kb.PART_TYPES):
        raise HTTPException(422, "فئة أو نوع قطعة غير معروف")
    for k, v in body.model_dump(exclude={"fitments"}).items():
        setattr(p, k, v)
    for f in body.fitments:
        if f.year_from > f.year_to:
            raise HTTPException(422, "سنة البداية أكبر من سنة النهاية")
        get_or_404(db, CarModel, f.model_id, "الموديل غير موجود")
    p.fitments = [Fitment(**f.model_dump()) for f in body.fitments]
    inventory.refresh_search(p)


@router.post("/parts", status_code=201)
def create_part(body: PartIn, admin: User = Depends(admin_user), db: Session = Depends(get_db)):
    p = Part()
    _fill_part(db, p, body)
    db.add(p)
    db.flush()
    audit(db, admin, "admin.part.create", f"part:{p.id}")
    db.commit()
    db.refresh(p)
    return _part_admin(p)


@router.put("/parts/{pid}")
def edit_part(pid: int, body: PartIn, admin: User = Depends(admin_user), db: Session = Depends(get_db)):
    p = get_or_404(db, Part, pid, "القطعة غير موجودة")
    _fill_part(db, p, body)
    audit(db, admin, "admin.part.edit", f"part:{p.id}", status=body.status)
    db.commit()
    db.refresh(p)
    return _part_admin(p)


@router.post("/parts/{pid}/merge")
def merge_part(pid: int, body: MergeIn, admin: User = Depends(admin_user), db: Session = Depends(get_db)):
    """يدمج قطعة مكررة في قطعة الكتالوج وينقل عروضها وأرقامها."""
    src, dst = get_or_404(db, Part, pid, "القطعة غير موجودة"), get_or_404(db, Part, body.into, "القطعة الهدف غير موجودة")
    if src.id == dst.id or dst.status != "approved":
        raise HTTPException(422, "اختر قطعة معتمدة أخرى للدمج")
    db.execute(update(Offer).where(Offer.part_id == src.id).values(part_id=dst.id))
    db.execute(update(QuoteRequest).where(QuoteRequest.part_id == src.id).values(part_id=dst.id))
    dst.alt_numbers = list(dict.fromkeys([*dst.alt_numbers, *([src.oem_number] if src.oem_number and src.oem_number != dst.oem_number else []), *src.alt_numbers]))
    dst.local_names = list(dict.fromkeys([*dst.local_names, *src.local_names, *([src.name_ar] if src.name_ar != dst.name_ar else [])]))
    inventory.refresh_search(dst)
    audit(db, admin, "admin.part.merge", f"part:{src.id}", into=dst.id)
    db.expire(src)
    db.delete(src)
    db.commit()
    return _part_admin(dst)


@router.get("/offers")
def offers(status: Literal["active", "hidden", "blocked"] | None = None, db: Session = Depends(get_db)):
    stmt = select(Offer).options(joinedload(Offer.part), joinedload(Offer.business)).order_by(Offer.id.desc()).limit(300)
    if status:
        stmt = stmt.where(Offer.status == status)
    return [offer_out(db, o) | {"part_name": o.part.name_ar} for o in db.scalars(stmt)]


@router.patch("/offers/{oid}")
def patch_offer(oid: int, body: OfferPatch, admin: User = Depends(admin_user), db: Session = Depends(get_db)):
    o = get_or_404(db, Offer, oid, "العرض غير موجود")
    if body.status:
        o.status = body.status
        if body.status == "blocked":
            notify(db, o.business.owner_id, f"أوقفت الإدارة عرضك على {o.part.name_ar} بعد مراجعته", "/partner?tab=offers")
    if body.sponsored is not None:
        o.sponsored = body.sponsored
    audit(db, admin, "admin.offer", f"offer:{o.id}", **body.model_dump(exclude_none=True))
    db.commit()
    return offer_out(db, o) | {"part_name": o.part.name_ar}


@router.get("/reports")
def reports(status: str = "open", db: Session = Depends(get_db)):
    rows = db.scalars(select(Report).where(Report.status == status).order_by((Report.kind == "safety").desc(), Report.id.desc()).limit(300))
    return [{k: getattr(r, k) for k in ("id", "user_id", "kind", "target_type", "target_id", "text", "status", "resolution", "created_at")} for r in rows]


@router.patch("/reports/{rid}")
def patch_report(rid: int, body: ReportPatch, admin: User = Depends(admin_user), db: Session = Depends(get_db)):
    r = get_or_404(db, Report, rid, "البلاغ غير موجود")
    r.status, r.resolution = body.status, body.resolution
    if r.user_id:
        notify(db, r.user_id, f"رد الإدارة على بلاغك: {body.resolution}")
    audit(db, admin, "admin.report", f"report:{r.id}", status=body.status)
    db.commit()
    return {"ok": True}


def _case_admin(c: Case) -> dict:
    """بيانات الحالة دون هوية صاحبها أو رقم هيكل سيارته."""
    vehicle = {k: v for k, v in c.vehicle.items() if k != "vin"}
    return {"id": c.id, "vehicle": vehicle, "description": c.description, "codes": c.codes, "methods": c.methods, "answers": c.answers, "report": c.report, "urgency": c.urgency,
            "confirmed_cause": c.confirmed_cause, "confirmed_cause_name": kb.CAUSES[c.confirmed_cause][0] if c.confirmed_cause in kb.CAUSES else "سبب آخر" if c.confirmed_cause else None,
            "audit_status": c.audit_status, "consent_training": c.consent_training, "created_at": c.created_at}


@router.get("/cases")
def cases(view: Literal["pending", "danger", "accepted"] = "pending", db: Session = Depends(get_db)):
    cond = {"pending": Case.audit_status == "pending", "accepted": Case.audit_status == "accepted", "danger": Case.urgency.in_(["stop", "check_now"])}[view]
    return [_case_admin(c) for c in db.scalars(select(Case).where(cond).order_by(Case.created_at.desc()).limit(200))]


@router.post("/cases/{cid}/audit")
def audit_case(cid: uuid.UUID, body: CaseAudit, admin: User = Depends(admin_user), db: Session = Depends(get_db)):
    c = get_or_404(db, Case, cid, "الحالة غير موجودة")
    if c.audit_status == "none":
        raise HTTPException(409, "لا توجد نتيجة مؤكدة لهذه الحالة")
    if body.cause:
        if body.cause != "other" and body.cause not in kb.CAUSES:
            raise HTTPException(422, "سبب غير معروف")
        c.confirmed_cause = body.cause
    c.audit_status = "accepted" if body.accept else "rejected"
    audit(db, admin, "admin.case_audit", f"case:{c.id}", accept=body.accept, cause=c.confirmed_cause)
    db.commit()
    return _case_admin(c)


@router.get("/dataset")
def dataset(admin: User = Depends(admin_user), db: Session = Depends(get_db)):
    """الحالات المدققة التي وافق أصحابها على استخدامها، بلا هوية ولا نص حر ولا وسائط."""
    rows = db.scalars(select(Case).where(Case.audit_status == "accepted", Case.consent_training)).all()
    lines = [json.dumps({"split": metrics.split_of(c), "make": c.vehicle["make"], "model": c.vehicle["model"], "year": c.vehicle["year"], "engine": c.vehicle["engine"], "methods": c.methods,
                         "symptoms": c.symptoms, "lights": c.lights, "codes": c.codes, "answers": c.answers, "suggested": [x["key"] for x in c.report["causes"]],
                         "confirmed": c.confirmed_cause, "kb_version": c.report["kb_version"]}, ensure_ascii=False) for c in rows]
    audit(db, admin, "admin.dataset_export", detail_count=len(lines))
    db.commit()
    return Response("\n".join(lines), media_type="application/x-ndjson", headers={"Content-Disposition": "attachment; filename=ekshifli-cases.jsonl"})


@router.get("/revenue.csv")
def revenue(db: Session = Depends(get_db)):
    from ..models import Booking, Order

    out = io.StringIO()
    w = csv.writer(out)
    w.writerow(["النوع", "الرقم", "الشريك", "تاريخ الإكمال", "القيمة", "العمولة"])
    safe = lambda s: "'" + s if s[:1] in "=+-@" else s  # noqa: E731  منع صيغ Excel المحقونة
    for o in db.scalars(select(Order).where(Order.status == "completed").order_by(Order.completed_at)):
        w.writerow(["قطع", o.id, safe(o.business.name), o.completed_at.date(), o.price * o.quantity, o.commission])
    for b in db.scalars(select(Booking).where(Booking.status == "completed").order_by(Booking.completed_at)):
        w.writerow(["حجز", b.id, safe(b.business.name), b.completed_at.date(), b.cost or 0, b.commission])
    return Response("\ufeff" + out.getvalue(), media_type="text/csv; charset=utf-8", headers={"Content-Disposition": "attachment; filename=ekshifli-revenue.csv"})


@router.get("/settings")
def get_settings(db: Session = Depends(get_db)):
    return {k: setting(db, k) for k in DEFAULT_SETTINGS}


@router.put("/settings")
def put_settings(body: SettingsIn, admin: User = Depends(admin_user), db: Session = Depends(get_db)):
    if body.offer_stale_days >= body.offer_expiry_days:
        raise HTTPException(422, "مدة التذكير يجب أن تسبق مدة انتهاء العرض")
    for k, v in body.model_dump().items():
        db.merge(Setting(key=k, value=v))
    audit(db, admin, "admin.settings", None, **body.model_dump())
    db.commit()
    return body


@router.post("/catalog/models", status_code=201)
def add_model(body: ModelIn, admin: User = Depends(admin_user), db: Session = Depends(get_db)):
    if body.make_id:
        make = get_or_404(db, Make, body.make_id, "الماركة غير موجودة")
    elif body.make_ar and body.make_en:
        make = db.scalar(select(Make).where(func.lower(Make.name_en) == body.make_en.strip().lower()))
        if not make:
            make = Make(name_ar=body.make_ar.strip(), name_en=body.make_en.strip())
            db.add(make)
            db.flush()
    else:
        raise HTTPException(422, "حدد الماركة")
    if db.scalar(select(CarModel.id).where(CarModel.make_id == make.id, func.lower(CarModel.name_en) == body.name_en.strip().lower())):
        raise HTTPException(409, "هذا الموديل موجود")
    m = CarModel(make_id=make.id, name_ar=body.name_ar.strip(), name_en=body.name_en.strip())
    db.add(m)
    db.flush()
    audit(db, admin, "admin.model", f"model:{m.id}")
    db.commit()
    return {"id": m.id, "make_id": make.id}


@router.get("/audit")
def audit_log(db: Session = Depends(get_db)):
    rows = db.execute(select(AuditLog, User.name).outerjoin(User, AuditLog.actor_id == User.id).order_by(AuditLog.id.desc()).limit(200))
    return [{"id": a.id, "action": a.action, "target": a.target, "detail": a.detail, "actor": name, "created_at": a.created_at} for a, name in rows]
