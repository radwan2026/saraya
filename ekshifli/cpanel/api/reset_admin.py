"""يضع كلمة مرور جديدة لحساب الإدارة من ADMIN_PHONE وADMIN_PASSWORD في settings.env."""

import os
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent
sys.path.insert(0, str(ROOT))
os.chdir(ROOT)
if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    sys.stderr.reconfigure(encoding="utf-8", errors="replace")

import hosting  # noqa: E402


def main() -> None:
    values = hosting.load()
    from sqlalchemy import delete, select

    from app.db import SessionLocal
    from app.models import LoginSession, User
    from app.security import audit, hash_password, normalize_phone

    password = values.get("ADMIN_PASSWORD", "")
    if len(password) < 12:
        raise SystemExit("اكتب ADMIN_PASSWORD جديدة (12 حرفاً على الأقل) في settings.env ثم أعد التشغيل")
    try:
        phone = normalize_phone(values.get("ADMIN_PHONE", ""))
    except Exception as err:
        raise SystemExit("رقم ADMIN_PHONE غير صالح. مثال: 0912345678") from err
    with SessionLocal() as db:
        admins = list(db.scalars(select(User).where(User.role == "admin")))
        user = next((u for u in admins if u.phone == phone), None)
        if not user:
            known = "، ".join(f"{u.phone[:3]}*****{u.phone[-2:]}" for u in admins) or "لا يوجد"
            raise SystemExit(f"لا يوجد حساب إدارة برقم ADMIN_PHONE. حسابات الإدارة المسجلة: {known}")
        user.password_hash = hash_password(password)
        db.execute(delete(LoginSession).where(LoginSession.user_id == user.id))
        audit(db, None, "cli.reset_admin_password", f"user:{user.id}")
        db.commit()
    print("تغيرت كلمة مرور الإدارة. سجّل الدخول بها، ثم امسح ADMIN_PASSWORD من settings.env")


if __name__ == "__main__":
    main()
