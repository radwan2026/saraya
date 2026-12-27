"""مهام دورية: حذف الوسائط المنتهية، تذكير التجار بتحديث العروض، وتنبيهات الصيانة."""

import asyncio
import logging
from collections import Counter
from datetime import date, timedelta

from sqlalchemy import delete, or_, select, text

from .db import SessionLocal
from .media import purge_expired
from .models import Business, LoginSession, MaintenanceRecord, Offer, Vehicle
from .security import now
from .services import notify, setting

log = logging.getLogger("ekshifli.jobs")
_LOCK = 712_026


def run_once() -> dict:
    with SessionLocal() as db:
        # قفل على مستوى المعاملة يمنع تكرار المهمة إذا عملت أكثر من نسخة من الخادم
        if not db.scalar(text("select pg_try_advisory_xact_lock(:k)"), {"k": _LOCK}):
            return {}
        media_deleted = purge_expired(db)
        db.execute(delete(LoginSession).where(LoginSession.expires_at < now()))

        stale_before = now() - timedelta(days=setting(db, "offer_stale_days"))
        stale = db.scalars(select(Offer).join(Business).where(Offer.status == "active", Offer.confirmed_at < stale_before, Offer.reminded_at.is_(None), Business.status == "approved")).all()
        for owner, n in Counter(o.business.owner_id for o in stale).items():
            notify(db, owner, f"{n} من عروضك تحتاج تأكيد السعر والتوفر قبل أن تختفي من السوق", "/partner?tab=offers")
        for o in stale:
            o.reminded_at = now()

        due = db.scalars(select(MaintenanceRecord).join(Vehicle).where(~MaintenanceRecord.reminded, or_(
            MaintenanceRecord.next_due_on <= date.today() + timedelta(days=7), MaintenanceRecord.next_due_mileage <= Vehicle.mileage))).all()
        for r in due:
            notify(db, r.vehicle.user_id, f"اقترب موعد: {r.title} لسيارتك {r.vehicle.model.name_ar}", f"/garage/{r.vehicle_id}")
            r.reminded = True
        db.commit()
        return {"media_deleted": media_deleted, "offers_reminded": len(stale), "maintenance": len(due)}


async def loop(seconds: int = 3600) -> None:
    while True:
        try:
            result = await asyncio.to_thread(run_once)
            log.info("المهام الدورية: %s", result)
        except Exception:
            log.exception("فشلت المهام الدورية")
        await asyncio.sleep(seconds)
