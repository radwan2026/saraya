"""منطق مشترك بين المسارات: الإعدادات، الإشعارات، التوافق، وعرض البيانات."""

from datetime import timedelta

from fastapi import HTTPException
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from .config import DEFAULT_SETTINGS
from .models import Business, CarModel, Notification, Offer, Order, Part, Review, Setting, User, Vehicle
from .security import now

CITIES = ["طرابلس", "بنغازي", "مصراتة", "الزاوية", "زليتن", "الخمس", "صبراتة", "غريان", "سبها", "البيضاء", "طبرق", "درنة", "سرت", "أجدابيا", "ترهونة", "زوارة"]
CONDITIONS = {"original": "أصلي بحسب المورد", "alternative": "بديل", "used": "مستعمل"}


def setting(db: Session, key: str) -> int:
    row = db.get(Setting, key)
    return row.value if row else DEFAULT_SETTINGS[key]


def notify(db: Session, user_id: int, text: str, link: str | None = None) -> None:
    db.add(Notification(user_id=user_id, text=text[:300], link=link))


def notify_admins(db: Session, text: str, link: str) -> None:
    for uid in db.scalars(select(User.id).where(User.role == "admin", User.status == "active")):
        notify(db, uid, text, link)


def get_or_404(db: Session, model, key, message: str = "العنصر غير موجود"):
    obj = db.get(model, key)
    if obj is None:
        raise HTTPException(404, message)
    return obj


def vehicle_snapshot(db: Session, *, vehicle: Vehicle | None = None, model_id: int | None = None, year: int | None = None,
                     engine: str | None = None, vin: str | None = None, trim: str | None = None) -> dict:
    if vehicle:
        model_id, year, engine, vin, trim = vehicle.model_id, vehicle.year, vehicle.engine, vehicle.vin, vehicle.trim
    m = get_or_404(db, CarModel, model_id, "الموديل غير موجود في القائمة")
    label = f"{m.make.name_ar} {m.name_ar} {year}" + (f"، محرك {engine}" if engine else "")
    return {"model_id": m.id, "make": m.make.name_ar, "model": m.name_ar, "year": year, "engine": engine, "vin": vin, "trim": trim, "label": label}


def _engine_key(e: str | None) -> str:
    return "".join(ch for ch in (e or "").lower() if ch.isalnum() or ch == ".").rstrip("l").replace("لتر", "")


def fit_status(part: Part, vehicle: dict | None) -> str:
    """confirmed: توافق موثق. verify: يحتاج تأكيد. mismatch: لا يناسب السيارة."""
    if not vehicle or not part.fitments:
        return "verify"
    same_model = [f for f in part.fitments if f.model_id == vehicle["model_id"]]
    result = "mismatch"
    for f in same_model:
        if not vehicle.get("year") or not f.year_from <= vehicle["year"] <= f.year_to:
            continue
        if f.engine and vehicle.get("engine") and _engine_key(f.engine) != _engine_key(vehicle["engine"]):
            continue
        if f.confirmed and (not f.engine or vehicle.get("engine")) and (not f.trim or f.trim == vehicle.get("trim")):
            return "confirmed"
        result = "verify"
    if result == "mismatch" and not all(f.confirmed for f in part.fitments):
        return "verify"  # قائمة التوافق غير موثقة بالكامل، فلا نجزم بعدم التوافق
    return result


def visible_offers(db: Session, viewer: User | None = None):
    """عروض معتمدة غير منتهية. عروض الجملة تظهر للتجار المعتمدين فقط."""
    wholesale = bool(viewer and (viewer.role == "admin" or (viewer.business and viewer.business.status == "approved" and viewer.business.kind in ("merchant", "supplier"))))
    q = (
        select(Offer).join(Business, Offer.business_id == Business.id).join(Part, Offer.part_id == Part.id).join(User, Business.owner_id == User.id)
        .where(Offer.status == "active", Offer.quantity > 0, Business.status == "approved", User.status == "active", Part.status == "approved",
               Offer.confirmed_at > now() - timedelta(days=setting(db, "offer_expiry_days")))
    )
    return q if wholesale else q.where(Business.kind == "merchant")


def freshness(db: Session, o: Offer) -> str:
    age = now() - o.confirmed_at
    if age > timedelta(days=setting(db, "offer_expiry_days")):
        return "expired"
    return "stale" if age > timedelta(days=setting(db, "offer_stale_days")) else "fresh"


def ratings(db: Session, ids: list[int]) -> dict[int, dict]:
    rows = db.execute(select(Review.business_id, func.avg(Review.rating), func.count()).where(Review.business_id.in_(ids)).group_by(Review.business_id))
    return {bid: {"avg": round(float(avg), 1), "count": n} for bid, avg, n in rows}


def business_out(b: Business, rating: dict | None = None, private: bool = False) -> dict:
    out = {k: getattr(b, k) for k in ("id", "kind", "name", "city", "area", "address", "lat", "lng", "phone", "whatsapp", "hours",
                                      "description", "return_policy", "specialties", "is_demo", "status")}
    out["rating"] = rating
    if private:
        out |= {"status_note": b.status_note, "plan_fee": b.plan_fee, "plan_until": b.plan_until, "api_allowed": b.api_allowed,
                "has_api_key": bool(b.api_key_hash), "owner_id": b.owner_id, "created_at": b.created_at}
    return out


def part_out(p: Part, vehicle: dict | None = None) -> dict:
    out = {k: getattr(p, k) for k in ("id", "category", "part_type", "name_ar", "name_en", "local_names", "manufacturer", "oem_number",
                                      "alt_numbers", "description", "source", "source_version", "status", "is_demo")}
    if vehicle:
        out["fit"] = fit_status(p, vehicle)
    return out


def offer_out(db: Session, o: Offer, rating: dict | None = None) -> dict:
    return {
        "id": o.id, "part_id": o.part_id, "price": o.price, "condition": o.condition, "brand": o.brand, "quantity": o.quantity, "warranty": o.warranty,
        "price_source": o.price_source, "image": f"/api/files/{o.image}" if o.image else None, "confirmed_at": o.confirmed_at,
        "freshness": freshness(db, o), "sponsored": o.sponsored, "status": o.status, "sku": o.sku, "business": business_out(o.business, rating),
    }


def order_out(o: Order) -> dict:
    out = {k: getattr(o, k) for k in ("id", "part_name", "condition", "price", "quantity", "vehicle", "note", "status", "fit_status",
                                      "status_reason", "commission", "created_at", "completed_at", "offer_id", "quote_id")}
    return out | {"total": o.price * o.quantity, "business": business_out(o.business), "customer": {"name": o.user.name, "phone": o.user.phone}}
