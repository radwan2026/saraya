"""مؤشرات الأداء وقياس جودة التشخيص."""

import hashlib
from collections import defaultdict
from datetime import timedelta
from decimal import Decimal

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from .diagnosis import knowledge as kb
from .models import AuditLog, Booking, Business, Case, Offer, Order, QuoteRequest, Report, User
from .security import now
from .services import setting


def split_of(case: Case) -> str:
    """تقسيم ثابت حسب صاحب الحالة: كل حالات المستخدم نفسه في جهة واحدة، فلا تتسرب للاختبار."""
    owner = f"u{case.user_id}" if case.user_id else f"c{case.id}"
    return "test" if int(hashlib.sha256(owner.encode()).hexdigest(), 16) % 5 == 0 else "train"


def pct(a: int, b: int) -> float | None:
    return round(100 * a / b, 1) if b else None


def accuracy(cases: list[Case]) -> dict:
    """ظهور السبب المؤكد ضمن أول ثلاثة اقتراحات."""
    groups: dict[str, dict[str, list[int]]] = {"method": defaultdict(lambda: [0, 0]), "make": defaultdict(lambda: [0, 0]), "cause": defaultdict(lambda: [0, 0])}
    hits = 0
    for c in cases:
        hit = c.confirmed_cause in [x["key"] for x in c.report["causes"][:3]]
        hits += hit
        keys = [("make", c.vehicle["make"]), ("cause", kb.CAUSES[c.confirmed_cause][0] if c.confirmed_cause in kb.CAUSES else "سبب آخر")] + [("method", m) for m in c.methods]
        for g, k in keys:
            groups[g][k][0] += hit
            groups[g][k][1] += 1
    return {"total": len(cases), "top3": hits, "top3_pct": pct(hits, len(cases)),
            "by": {g: [{"key": k, "hits": h, "total": t} for k, (h, t) in sorted(v.items(), key=lambda x: -x[1][1])] for g, v in groups.items()}}


def dashboard(db: Session, days: int) -> dict:
    since = now() - timedelta(days=days)

    def n(model, *where) -> int:
        return db.scalar(select(func.count()).select_from(model).where(*where)) or 0

    def money(col, *where) -> Decimal:
        return db.scalar(select(func.coalesce(func.sum(col), 0)).where(*where))

    reported = n(Case, Case.created_at > since, Case.report.is_not(None))
    with_request = db.scalar(select(func.count(func.distinct(Case.id))).where(Case.created_at > since, Case.report.is_not(None),
                             Case.id.in_(select(QuoteRequest.case_id).where(QuoteRequest.case_id.is_not(None)).union(
                                 select(Order.case_id).where(Order.case_id.is_not(None)), select(Booking.case_id).where(Booking.case_id.is_not(None))))))
    confirmed = db.scalars(select(Case).where(Case.audit_status == "accepted")).all()
    active = n(Offer, Offer.status == "active")
    fresh = n(Offer, Offer.status == "active", Offer.confirmed_at > now() - timedelta(days=setting(db, "offer_stale_days")))
    decided = n(Order, Order.created_at > since, Order.status.not_in(["pending", "cancelled"]))
    rejected = n(Order, Order.created_at > since, Order.status == "rejected")
    done = n(Order, Order.completed_at > since)
    returned = n(Order, Order.completed_at > since, Order.status == "returned")
    mismatch = n(Order, Order.created_at > since, Order.fit_status == "mismatch")
    today = now().date()
    paying = n(Business, Business.plan_until >= today)
    daily = db.execute(select(func.date(Case.created_at), func.count()).where(Case.created_at > since).group_by(func.date(Case.created_at)).order_by(func.date(Case.created_at))).all()
    return {
        "days": days,
        "cases": {"started": n(Case, Case.created_at > since), "completed": reported, "conversion_pct": pct(with_request, reported),
                  "danger": n(Case, Case.created_at > since, Case.urgency.in_(["stop", "check_now"])), "daily": [{"day": str(d), "count": c} for d, c in daily]},
        "quality": accuracy(confirmed) | {"audit_pending": n(Case, Case.audit_status == "pending"), "wrong_reports": n(Report, Report.kind == "wrong_diagnosis", Report.created_at > since)},
        "market": {"active_offers": active, "fresh_pct": pct(fresh, active), "availability_pct": pct(decided - rejected, decided), "completed_orders": done, "return_pct": pct(returned, done),
                   "mismatch": mismatch, "quote_requests": n(QuoteRequest, QuoteRequest.created_at > since)},
        "partners": {"merchants": n(Business, Business.kind == "merchant", Business.status == "approved", ~Business.is_demo),
                     "workshops": n(Business, Business.kind == "workshop", Business.status == "approved", ~Business.is_demo),
                     "pending": n(Business, Business.status == "pending"), "paying": paying,
                     "expiring": n(Business, Business.plan_until.between(today, today + timedelta(days=14)))},
        "users": {"total": n(User), "new": n(User, User.created_at > since)},
        "complaints": {"open": n(Report, Report.status == "open"), "safety_open": n(Report, Report.status == "open", Report.kind == "safety")},
        "revenue": {"parts_commission": money(Order.commission, Order.completed_at > since, Order.status != "returned"),
                    "booking_commission": money(Booking.commission, Booking.completed_at > since),
                    "subscriptions_monthly": money(Business.plan_fee, Business.plan_until >= today)},
        "imports": n(AuditLog, AuditLog.action.in_(["inventory.import", "inventory.api"]), AuditLog.created_at > since),
    }
