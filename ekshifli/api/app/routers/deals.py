"""طلبات عروض السعر، الطلبات، الحجوزات، التقييمات، البلاغات، والإشعارات."""

import uuid
from datetime import date, timedelta
from decimal import Decimal
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import AwareDatetime, BaseModel, Field
from sqlalchemy import select, update
from sqlalchemy.orm import Session, joinedload, selectinload

from ..db import get_db
from ..diagnosis import knowledge as kb
from ..models import Booking, Business, Case, Notification, Offer, Order, Part, Quote, QuoteRequest, Report, Review, User, Vehicle
from ..security import audit, current_user, now, optional_user, rate_limit, seller, workshop
from ..services import CITIES, business_out, fit_status, get_or_404, notify, notify_admins, order_out, ratings, setting, vehicle_snapshot, visible_offers
from .cases import media_out

router = APIRouter(prefix="/api", tags=["الطلبات والحجوزات"])


class VehicleRef(BaseModel):
    vehicle_id: int | None = None
    model_id: int | None = None
    year: int | None = Field(None, ge=1980, le=2030)
    engine: str | None = Field(None, max_length=30)
    vin: str | None = Field(None, max_length=17)


class QuoteRequestIn(BaseModel):
    part_id: int | None = None
    part_text: str = Field("", max_length=200)
    category: str | None = None
    case_id: uuid.UUID | None = None
    vehicle: VehicleRef
    note: str | None = Field(None, max_length=800)
    city: str


class QuoteIn(BaseModel):
    price: Decimal = Field(gt=0, lt=1_000_000)
    condition: Literal["original", "alternative", "used"]
    brand: str | None = Field(None, max_length=80)
    part_number: str | None = Field(None, max_length=60)
    fit_confirmed: bool = False
    warranty: str | None = Field(None, max_length=120)
    note: str | None = Field(None, max_length=500)
    valid_days: int = Field(3, ge=1, le=14)


class OrderIn(BaseModel):
    offer_id: int | None = None
    quote_id: int | None = None
    case_id: uuid.UUID | None = None
    quantity: int = Field(1, ge=1, le=100)
    vehicle: VehicleRef | None = None
    note: str | None = Field(None, max_length=500)
    expected_price: Decimal
    confirm_understood: bool


class StatusIn(BaseModel):
    status: str
    reason: str | None = Field(None, max_length=300)
    unavailable: bool = False


class FitIn(BaseModel):
    fit_status: Literal["confirmed", "mismatch"]


class BookingIn(BaseModel):
    business_id: int
    case_id: uuid.UUID | None = None
    share_case: bool = False
    vehicle: VehicleRef | None = None
    complaint: str = Field(min_length=3, max_length=1000)
    preferred_at: AwareDatetime


class ShareIn(BaseModel):
    share_case: bool


class ResultIn(BaseModel):
    cause: str = Field(max_length=40)
    text: str = Field(min_length=2, max_length=2000)
    replaced_parts: str | None = Field(None, max_length=1000)
    cost: Decimal | None = Field(None, ge=0, lt=1_000_000)


class ConfirmResult(BaseModel):
    agree: bool


class ReviewIn(BaseModel):
    booking_id: int | None = None
    order_id: int | None = None
    rating: int = Field(ge=1, le=5)
    comment: str | None = Field(None, max_length=800)


class ReportIn(BaseModel):
    kind: Literal["misleading_price", "unavailable", "wrong_part", "wrong_diagnosis", "safety", "behavior", "other"]
    target_type: Literal["offer", "business", "case", "order", "booking"]
    target_id: str = Field(max_length=40)
    text: str = Field(min_length=5, max_length=1500)


def _snapshot(db: Session, user: User, ref: VehicleRef | None) -> dict | None:
    if not ref:
        return None
    if ref.vehicle_id:
        v = db.get(Vehicle, ref.vehicle_id)
        if not v or v.user_id != user.id:
            raise HTTPException(404, "السيارة غير موجودة في كراجك")
        return vehicle_snapshot(db, vehicle=v)
    if ref.model_id and ref.year:
        return vehicle_snapshot(db, model_id=ref.model_id, year=ref.year, engine=(ref.engine or "").strip() or None, vin=ref.vin)
    return None


def _own_case_id(db: Session, user: User, cid: uuid.UUID | None) -> Case | None:
    if not cid:
        return None
    c = db.get(Case, cid)
    if not c or c.user_id != user.id:
        raise HTTPException(404, "الحالة غير موجودة")
    return c


# ---------- طلبات عروض السعر ----------

def _quote_out(q: Quote, rating=None) -> dict:
    return {k: getattr(q, k) for k in ("id", "price", "condition", "brand", "part_number", "fit_confirmed", "warranty", "note", "valid_until", "created_at")} | {
        "business": business_out(q.business, rating), "expired": q.valid_until < date.today()}


def _request_out(r: QuoteRequest) -> dict:
    return {k: getattr(r, k) for k in ("id", "part_id", "part_text", "category", "vehicle", "note", "city", "status", "created_at", "case_id")}


@router.post("/quote-requests", status_code=201, dependencies=[rate_limit("quotes", 20, 3600)])
def create_request(body: QuoteRequestIn, user: User = Depends(current_user), db: Session = Depends(get_db)):
    if body.city not in CITIES:
        raise HTTPException(422, "اختر المدينة من القائمة")
    case = _own_case_id(db, user, body.case_id)
    if case and case.report and case.report["safety"]:
        raise HTTPException(409, "في هذه الحالة إشارة خطر. احجز فحصاً لدى ورشة قبل طلب القطع")
    vehicle = _snapshot(db, user, body.vehicle) or (case.vehicle if case else None)
    if not vehicle:
        raise HTTPException(422, "حدد السيارة حتى يتأكد التاجر من التوافق")
    part = get_or_404(db, Part, body.part_id, "القطعة غير موجودة") if body.part_id else None
    text = part.name_ar if part else body.part_text.strip()
    if len(text) < 2:
        raise HTTPException(422, "اكتب اسم القطعة المطلوبة")
    category = part.category if part else body.category if body.category in kb.CATEGORIES else None
    r = QuoteRequest(user_id=user.id, part_id=body.part_id, case_id=body.case_id, part_text=text, category=category, vehicle=vehicle, note=body.note, city=body.city, status="open")
    db.add(r)
    db.flush()
    # توزيع الطلب على تجار المدينة المختصين بالفئة، أو الذين لم يحددوا تخصصاً
    sent = 0
    for b in db.scalars(select(Business).where(Business.status == "approved", Business.kind == "merchant", Business.city == body.city)):
        if not b.specialties or not category or category in b.specialties:
            notify(db, b.owner_id, f"طلب عرض سعر: {text} لسيارة {vehicle['label']}", "/partner?tab=quotes")
            sent += 1
    db.commit()
    return _request_out(r) | {"sent_to": sent}


@router.get("/quote-requests")
def my_requests(user: User = Depends(current_user), db: Session = Depends(get_db)):
    rows = db.scalars(select(QuoteRequest).where(QuoteRequest.user_id == user.id).options(selectinload(QuoteRequest.quotes).joinedload(Quote.business)).order_by(QuoteRequest.created_at.desc()).limit(100)).all()
    rate = ratings(db, [q.business_id for r in rows for q in r.quotes])
    return [_request_out(r) | {"quotes": [_quote_out(q, rate.get(q.business_id)) for q in r.quotes]} for r in rows]


@router.post("/quote-requests/{rid}/close")
def close_request(rid: int, user: User = Depends(current_user), db: Session = Depends(get_db)):
    r = db.get(QuoteRequest, rid)
    if not r or r.user_id != user.id:
        raise HTTPException(404, "الطلب غير موجود")
    if r.status == "open":
        r.status = "closed"
        db.commit()
    return _request_out(r)


@router.get("/partner/quote-requests")
def incoming_requests(b: Business = Depends(seller), db: Session = Depends(get_db)):
    if b.kind != "merchant":
        return []
    rows = db.scalars(select(QuoteRequest).where(QuoteRequest.city == b.city, QuoteRequest.status == "open", QuoteRequest.created_at > now() - timedelta(days=30))
                      .options(selectinload(QuoteRequest.quotes)).order_by(QuoteRequest.created_at.desc()).limit(200)).all()
    out = []
    for r in rows:
        if b.specialties and r.category and r.category not in b.specialties:
            continue
        mine = next((q for q in r.quotes if q.business_id == b.id), None)
        # لا تظهر هوية العميل قبل أن يختار العرض. رقم الهيكل يظهر لأنه أساس تأكيد التوافق
        item = _request_out(r) | {"mine": _quote_out(mine) if mine else None}
        item.pop("case_id")
        out.append(item)
    return out


@router.put("/partner/quote-requests/{rid}/quote")
def send_quote(rid: int, body: QuoteIn, b: Business = Depends(seller), db: Session = Depends(get_db)):
    r = db.get(QuoteRequest, rid)
    if not r or r.status != "open" or r.city != b.city or b.kind != "merchant":
        raise HTTPException(404, "الطلب مغلق أو غير متاح لمدينتك")
    q = db.scalar(select(Quote).where(Quote.request_id == rid, Quote.business_id == b.id)) or Quote(request_id=rid, business_id=b.id)
    for k, v in body.model_dump(exclude={"valid_days"}).items():
        setattr(q, k, v)
    q.valid_until = date.today() + timedelta(days=body.valid_days)
    db.add(q)
    notify(db, r.user_id, f"وصلك عرض سعر على {r.part_text} من {b.name}", "/requests?tab=quotes")
    db.commit()
    db.refresh(q)
    return _quote_out(q)


# ---------- الطلبات ----------

@router.post("/orders", status_code=201, dependencies=[rate_limit("orders", 30, 3600)])
def create_order(body: OrderIn, user: User = Depends(current_user), db: Session = Depends(get_db)):
    if not body.confirm_understood:
        raise HTTPException(422, "أكد اطلاعك على حالة القطعة والتوافق قبل إرسال الطلب")
    case = _own_case_id(db, user, body.case_id)
    if case and case.report and case.report["safety"]:
        raise HTTPException(409, "في هذه الحالة إشارة خطر. احجز فحصاً لدى ورشة قبل طلب القطع")
    vehicle = _snapshot(db, user, body.vehicle)
    fit = "unknown"
    if body.offer_id:
        o = db.scalar(visible_offers(db, user).where(Offer.id == body.offer_id))
        if not o:
            raise HTTPException(409, "هذا العرض لم يعد متاحاً. اطلب عرض سعر بدلاً منه")
        if o.business.owner_id == user.id:
            raise HTTPException(409, "لا يمكنك الطلب من نشاطك نفسه")
        if o.price != body.expected_price:
            raise HTTPException(409, f"تغير السعر إلى {o.price} د.ل. راجع العرض ثم أعد الطلب")
        if body.quantity > o.quantity:
            raise HTTPException(409, f"الكمية المتوفرة {o.quantity} فقط")
        if vehicle:
            status = fit_status(o.part, vehicle)
            if status == "mismatch":
                raise HTTPException(409, "هذه القطعة لا تناسب السيارة المحددة")
            fit = "confirmed" if status == "confirmed" else "unknown"
        order = Order(offer_id=o.id, business_id=o.business_id, part_name=o.part.name_ar, condition=o.condition, price=o.price)
    elif body.quote_id:
        q = db.get(Quote, body.quote_id)
        if not q or q.request.user_id != user.id or q.request.status != "open":
            raise HTTPException(404, "العرض غير موجود أو أُغلق طلبه")
        if q.valid_until < date.today() or q.business.status != "approved":
            raise HTTPException(409, "انتهت صلاحية هذا العرض. اطلب عرضاً جديداً")
        if q.price != body.expected_price:
            raise HTTPException(409, f"تغير السعر إلى {q.price} د.ل. راجع العرض ثم أعد الطلب")
        vehicle, fit = q.request.vehicle, "confirmed" if q.fit_confirmed else "unknown"
        q.request.status = "ordered"
        order = Order(quote_id=q.id, business_id=q.business_id, part_name=q.request.part_text, condition=q.condition, price=q.price)
    else:
        raise HTTPException(422, "اختر عرضاً لإرسال الطلب")
    order.user_id, order.case_id, order.quantity, order.vehicle, order.note = user.id, body.case_id, body.quantity, vehicle, body.note
    order.fit_status, order.status, order.commission = fit, "pending", Decimal(0)
    db.add(order)
    db.flush()
    db.refresh(order)
    notify(db, order.business.owner_id, f"طلب جديد: {order.part_name} × {order.quantity}", "/partner?tab=orders")
    db.commit()
    return order_out(order)


@router.get("/orders")
def my_orders(user: User = Depends(current_user), db: Session = Depends(get_db)):
    rows = db.scalars(select(Order).where(Order.user_id == user.id).options(joinedload(Order.business), joinedload(Order.user)).order_by(Order.created_at.desc()).limit(200)).all()
    done = set(db.scalars(select(Review.order_id).where(Review.user_id == user.id, Review.order_id.is_not(None))))
    return [order_out(o) | {"reviewed": o.id in done} for o in rows]


@router.get("/partner/orders")
def incoming_orders(b: Business = Depends(seller), db: Session = Depends(get_db)):
    rows = db.scalars(select(Order).where(Order.business_id == b.id).options(joinedload(Order.business), joinedload(Order.user)).order_by(Order.created_at.desc()).limit(300)).all()
    return [order_out(o) for o in rows]


_CUSTOMER_MOVES = {("pending", "cancelled"), ("confirmed", "cancelled"), ("completed", "return_requested")}
_SELLER_MOVES = {("pending", "confirmed"), ("pending", "rejected"), ("confirmed", "ready"), ("confirmed", "rejected"), ("ready", "completed"), ("ready", "rejected"),
                 ("return_requested", "returned"), ("return_requested", "completed")}
ORDER_TEXT = {"confirmed": "أكد التاجر توفر القطعة", "ready": "طلبك جاهز للاستلام", "completed": "اكتمل الطلب", "rejected": "اعتذر التاجر عن الطلب", "returned": "قُبل إرجاع القطعة",
              "cancelled": "ألغى العميل الطلب", "return_requested": "طلب العميل إرجاع القطعة"}


@router.post("/orders/{oid}/status")
def order_status(oid: int, body: StatusIn, user: User = Depends(current_user), db: Session = Depends(get_db)):
    o = db.scalar(select(Order).where(Order.id == oid).with_for_update())
    customer = bool(o and o.user_id == user.id)
    merchant = bool(o and user.business and o.business_id == user.business.id and user.business.status == "approved")
    if not customer and not merchant:
        raise HTTPException(404, "الطلب غير موجود")
    move = (o.status, body.status)
    if not ((customer and move in _CUSTOMER_MOVES) or (merchant and move in _SELLER_MOVES)):
        raise HTTPException(409, "لا يمكن الانتقال إلى هذه الحالة. حدّث الصفحة")
    if body.status in ("rejected", "return_requested") and not (body.reason or "").strip():
        raise HTTPException(422, "اكتب السبب")
    offer = db.scalar(select(Offer).where(Offer.id == o.offer_id).with_for_update()) if o.offer_id else None
    if body.status == "confirmed" and offer:
        if offer.quantity < o.quantity:
            raise HTTPException(409, f"الكمية المسجلة {offer.quantity}. حدّث المخزون أو اعتذر عن الطلب")
        offer.quantity -= o.quantity
        offer.confirmed_at, offer.reminded_at = now(), None
    if offer and ((move[0] in ("confirmed", "ready") and body.status in ("cancelled", "rejected") and not body.unavailable) or body.status == "returned"):
        offer.quantity += o.quantity
    if body.status == "rejected" and body.unavailable and offer:
        offer.quantity = 0  # المخزون غير صحيح: يُخفى العرض حتى يحدّثه التاجر
    if body.status == "completed" and move[0] == "ready":
        o.completed_at = now()
        o.commission = (o.price * o.quantity * setting(db, "commission_parts_pct") / 100).quantize(Decimal("0.01"))
    if body.status == "returned":
        o.commission = Decimal(0)
    o.status, o.status_reason = body.status, body.reason
    text = "لم يُقبل طلب الإرجاع" if move == ("return_requested", "completed") else ORDER_TEXT[body.status]
    if customer and move in _CUSTOMER_MOVES:
        notify(db, o.business.owner_id, f"{text}: {o.part_name}", "/partner?tab=orders")
    else:
        notify(db, o.user_id, f"{text}: {o.part_name}", "/requests?tab=orders")
    db.commit()
    return order_out(o)


@router.post("/partner/orders/{oid}/fit")
def order_fit(oid: int, body: FitIn, b: Business = Depends(seller), db: Session = Depends(get_db)):
    o = db.get(Order, oid)
    if not o or o.business_id != b.id:
        raise HTTPException(404, "الطلب غير موجود")
    o.fit_status = body.fit_status
    notify(db, o.user_id, ("أكد التاجر توافق القطعة مع سيارتك: " if body.fit_status == "confirmed" else "نبهك التاجر أن القطعة لا تناسب سيارتك: ") + o.part_name, "/requests?tab=orders")
    db.commit()
    return order_out(o)


# ---------- الحجوزات ----------

def booking_out(db: Session, b: Booking, for_workshop: bool = False) -> dict:
    out = {k: getattr(b, k) for k in ("id", "vehicle", "complaint", "preferred_at", "status", "status_reason", "share_case", "case_id", "result_cause", "result_text",
                                      "replaced_parts", "cost", "customer_confirmed", "created_at", "completed_at")}
    out["result_cause_name"] = kb.CAUSES[b.result_cause][0] if b.result_cause in kb.CAUSES else "سبب آخر" if b.result_cause else None
    out["business"] = business_out(b.business)
    if for_workshop:
        out |= {"customer": {"name": b.user.name, "phone": b.user.phone}, "commission": b.commission, "case": None}
        if b.share_case and b.case and b.status in ("requested", "confirmed", "inspecting", "completed"):
            c = b.case
            out["case"] = {"id": c.id, "description": c.description, "report": c.report, "codes": c.codes, "messages": c.messages,
                           "media": [media_out(m) for m in c.media] if b.status != "requested" else []}
        elif not b.share_case:
            out["case_id"] = None
    return out


@router.post("/bookings", status_code=201, dependencies=[rate_limit("bookings", 20, 3600)])
def create_booking(body: BookingIn, user: User = Depends(current_user), db: Session = Depends(get_db)):
    shop = db.get(Business, body.business_id)
    if not shop or shop.kind != "workshop" or shop.status != "approved" or shop.owner.status != "active":
        raise HTTPException(404, "الورشة غير متاحة للحجز")
    if shop.owner_id == user.id:
        raise HTTPException(409, "لا يمكنك الحجز في ورشتك نفسها")
    if not now() - timedelta(minutes=5) < body.preferred_at < now() + timedelta(days=60):
        raise HTTPException(422, "اختر موعداً خلال الستين يوماً القادمة")
    case = _own_case_id(db, user, body.case_id)
    ref = body.vehicle
    vehicle = _snapshot(db, user, ref) or (case.vehicle if case else None)
    b = Booking(user_id=user.id, business_id=shop.id, case_id=body.case_id, vehicle_id=(ref.vehicle_id if ref else None) or (case.vehicle_id if case else None),
                share_case=bool(case and body.share_case), vehicle=vehicle, complaint=body.complaint, preferred_at=body.preferred_at, status="requested", commission=Decimal(0))
    db.add(b)
    db.flush()
    db.refresh(b)
    notify(db, shop.owner_id, f"طلب موعد جديد من {user.name}", "/partner?tab=bookings")
    db.commit()
    return booking_out(db, b)


@router.get("/bookings")
def my_bookings(user: User = Depends(current_user), db: Session = Depends(get_db)):
    rows = db.scalars(select(Booking).where(Booking.user_id == user.id).options(joinedload(Booking.business)).order_by(Booking.created_at.desc()).limit(200)).all()
    done = set(db.scalars(select(Review.booking_id).where(Review.user_id == user.id, Review.booking_id.is_not(None))))
    return [booking_out(db, b) | {"reviewed": b.id in done} for b in rows]


@router.get("/partner/bookings")
def incoming_bookings(shop: Business = Depends(workshop), db: Session = Depends(get_db)):
    rows = db.scalars(select(Booking).where(Booking.business_id == shop.id).options(joinedload(Booking.user), joinedload(Booking.case)).order_by(Booking.created_at.desc()).limit(300)).all()
    return [booking_out(db, b, for_workshop=True) for b in rows]


BOOKING_TEXT = {"confirmed": "أكدت الورشة موعدك", "inspecting": "بدأ فحص سيارتك", "rejected": "اعتذرت الورشة عن الموعد"}


@router.post("/bookings/{bid}/status")
def booking_status(bid: int, body: StatusIn, user: User = Depends(current_user), db: Session = Depends(get_db)):
    b = db.scalar(select(Booking).where(Booking.id == bid).with_for_update())
    customer = bool(b and b.user_id == user.id)
    shop = bool(b and user.business and b.business_id == user.business.id and user.business.status == "approved")
    if not customer and not shop:
        raise HTTPException(404, "الحجز غير موجود")
    move = (b.status, body.status)
    if customer and move in {("requested", "cancelled"), ("confirmed", "cancelled")}:
        notify(db, b.business.owner_id, f"ألغى {user.name} الموعد", "/partner?tab=bookings")
    elif shop and move in {("requested", "confirmed"), ("requested", "rejected"), ("confirmed", "inspecting"), ("confirmed", "rejected")}:
        if body.status == "rejected" and not (body.reason or "").strip():
            raise HTTPException(422, "اكتب السبب")
        notify(db, b.user_id, f"{BOOKING_TEXT[body.status]}: {b.business.name}", "/requests?tab=bookings")
    else:
        raise HTTPException(409, "لا يمكن الانتقال إلى هذه الحالة. حدّث الصفحة")
    b.status, b.status_reason = body.status, body.reason
    db.commit()
    return booking_out(db, b, for_workshop=shop)


@router.post("/bookings/{bid}/share")
def booking_share(bid: int, body: ShareIn, user: User = Depends(current_user), db: Session = Depends(get_db)):
    b = db.get(Booking, bid)
    if not b or b.user_id != user.id or not b.case_id:
        raise HTTPException(404, "الحجز غير موجود أو غير مرتبط بحالة")
    b.share_case = body.share_case
    audit(db, user, "booking.share", f"booking:{b.id}", share=body.share_case)
    db.commit()
    return booking_out(db, b)


@router.post("/partner/bookings/{bid}/result")
def booking_result(bid: int, body: ResultIn, shop: Business = Depends(workshop), db: Session = Depends(get_db)):
    b = db.get(Booking, bid)
    if not b or b.business_id != shop.id:
        raise HTTPException(404, "الحجز غير موجود")
    if b.status not in ("confirmed", "inspecting"):
        raise HTTPException(409, "تُسجل النتيجة بعد تأكيد الموعد وقبل إغلاقه")
    if body.cause != "other" and body.cause not in kb.CAUSES:
        raise HTTPException(422, "اختر السبب من القائمة")
    b.result_cause, b.result_text, b.replaced_parts, b.cost = body.cause, body.text, body.replaced_parts, body.cost
    b.status, b.completed_at = "completed", now()
    b.commission = ((body.cost or Decimal(0)) * setting(db, "commission_booking_pct") / 100).quantize(Decimal("0.01"))
    notify(db, b.user_id, f"سجلت {shop.name} نتيجة الفحص. راجعها وأكدها", "/requests?tab=bookings")
    db.commit()
    return booking_out(db, b, for_workshop=True)


@router.post("/bookings/{bid}/confirm-result")
def confirm_result(bid: int, body: ConfirmResult, user: User = Depends(current_user), db: Session = Depends(get_db)):
    """موافقة العميل على النتيجة شرط لربطها بحالته."""
    b = db.get(Booking, bid)
    if not b or b.user_id != user.id or b.status != "completed":
        raise HTTPException(404, "لا توجد نتيجة لتأكيدها")
    if b.customer_confirmed is not None:
        raise HTTPException(409, "سجلت ردك على هذه النتيجة من قبل")
    b.customer_confirmed = body.agree
    if body.agree and b.case_id and b.case.report:
        b.case.confirmed_cause, b.case.status, b.case.audit_status = b.result_cause, "confirmed", "pending"
    db.commit()
    return booking_out(db, b)


# ---------- التقييمات والبلاغات والإشعارات ----------

@router.post("/reviews", status_code=201)
def add_review(body: ReviewIn, user: User = Depends(current_user), db: Session = Depends(get_db)):
    """التقييم متاح فقط بعد معاملة مكتملة."""
    if bool(body.booking_id) == bool(body.order_id):
        raise HTTPException(422, "حدد الطلب أو الحجز المراد تقييمه")
    item = db.get(Booking, body.booking_id) if body.booking_id else db.get(Order, body.order_id)
    if not item or item.user_id != user.id or item.completed_at is None:
        raise HTTPException(409, "يمكنك التقييم بعد اكتمال الخدمة")
    col = Review.booking_id == body.booking_id if body.booking_id else Review.order_id == body.order_id
    if db.scalar(select(Review.id).where(col)):
        raise HTTPException(409, "قيّمت هذه الخدمة من قبل")
    db.add(Review(user_id=user.id, business_id=item.business_id, **body.model_dump()))
    notify(db, item.business.owner_id, f"تقييم جديد: {body.rating} من 5", f"/business/{item.business_id}")
    db.commit()
    return {"ok": True}


@router.post("/reports", status_code=201, dependencies=[rate_limit("reports", 10, 3600)])
def add_report(body: ReportIn, user: User | None = Depends(optional_user), db: Session = Depends(get_db)):
    if body.target_type == "offer" and body.target_id.isdigit() and not db.get(Offer, int(body.target_id)):
        raise HTTPException(404, "العرض غير موجود")
    r = Report(user_id=user.id if user else None, status="open", **body.model_dump())
    db.add(r)
    notify_admins(db, ("بلاغ سلامة عاجل" if body.kind == "safety" else "بلاغ جديد") + f": {body.text[:80]}", "/admin?tab=reports")
    db.commit()
    return {"ok": True}


@router.get("/notifications")
def notifications(user: User = Depends(current_user), db: Session = Depends(get_db)):
    rows = db.scalars(select(Notification).where(Notification.user_id == user.id).order_by(Notification.id.desc()).limit(60)).all()
    return [{k: getattr(n, k) for k in ("id", "text", "link", "read", "created_at")} for n in rows]


@router.post("/notifications/read")
def read_notifications(user: User = Depends(current_user), db: Session = Depends(get_db)):
    db.execute(update(Notification).where(Notification.user_id == user.id, ~Notification.read).values(read=True))
    db.commit()
    return {"ok": True}
