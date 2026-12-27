"""تركيب المنصة أو تحديثها: الجداول والبيانات الأساسية وحساب الإدارة. إعادة تشغيله آمنة."""

import os
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent
sys.path.insert(0, str(ROOT))
os.chdir(ROOT)
if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    sys.stderr.reconfigure(encoding="utf-8", errors="replace")
if sys.version_info < (3, 10):
    raise SystemExit("Python 3.10 or newer is required / اختر Python 3.10 أو أحدث")

import hosting  # noqa: E402


def main() -> None:
    os.chmod(ROOT / "settings.env", 0o600)
    values = hosting.load()
    from alembic import command
    from alembic.config import Config
    from sqlalchemy import select, text
    from sqlalchemy.exc import OperationalError

    from app.db import SessionLocal
    from app.models import User
    from app.security import hash_password, normalize_phone
    from app.seed import seed_base

    try:
        with SessionLocal() as db:
            print("1/3 اتصلنا بقاعدة البيانات. PostgreSQL", db.scalar(text("show server_version")))
    except OperationalError as err:
        raise SystemExit(f"تعذر الاتصال بقاعدة البيانات. راجع الاسم والمستخدم وكلمة المرور، وأن المستخدم مضاف إلى القاعدة.\n{err.orig}") from err
    command.upgrade(Config(str(ROOT / "alembic.ini")), "head")
    with SessionLocal() as db:
        seed_base(db)
        print("2/3 الجداول والبيانات الأساسية جاهزة")
        if db.scalar(select(User.id).where(User.role == "admin").limit(1)):
            print("3/3 حساب الإدارة موجود من قبل، ولم يتغير")
        else:
            password = values.get("ADMIN_PASSWORD", "")
            if not values.get("ADMIN_PHONE") or len(password) < 12:
                raise SystemExit("اكتب ADMIN_PHONE وADMIN_PASSWORD (12 حرفاً على الأقل) في settings.env ثم أعد التشغيل")
            try:
                phone = normalize_phone(values["ADMIN_PHONE"])
            except Exception as err:
                raise SystemExit("رقم ADMIN_PHONE غير صالح. مثال: 0912345678") from err
            db.add(User(name=values.get("ADMIN_NAME") or "مدير المنصة", phone=phone, password_hash=hash_password(password), role="admin"))
            db.commit()
            print("3/3 أُنشئ حساب الإدارة. امسح ADMIN_PASSWORD من settings.env")
    print("اكتمل التركيب. أعد تشغيل التطبيق (Restart)")


if __name__ == "__main__":
    main()
