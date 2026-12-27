import argparse
import getpass
import os
import secrets

from sqlalchemy import select

from .db import SessionLocal
from .models import User
from .security import audit, hash_password, normalize_phone
from .seed import remove_demo, seed_base, seed_demo


def main() -> None:
    ap = argparse.ArgumentParser(prog="python -m app.cli", description="أوامر إدارة اكشفلي")
    sub = ap.add_subparsers(dest="cmd", required=True)
    sub.add_parser("seed", help="الماركات والموديلات وقائمة القطع العامة")
    sub.add_parser("seed-demo", help="تجار وورش وعروض افتراضية للعرض فقط")
    sub.add_parser("remove-demo", help="حذف كل البيانات التجريبية")
    a = sub.add_parser("create-admin", help="إنشاء حساب إدارة")
    a.add_argument("--name", required=True)
    a.add_argument("--phone", required=True)
    args = ap.parse_args()

    with SessionLocal() as db:
        if args.cmd == "seed":
            seed_base(db)
            print("أُضيفت البيانات الأساسية")
        elif args.cmd == "seed-demo":
            password = os.getenv("DEMO_PASSWORD") or secrets.token_urlsafe(9)
            seed_demo(db, password)
            print(f"أُضيفت البيانات التجريبية. كلمة مرور الحسابات من 0910000001 إلى 0910000009: {password}")
        elif args.cmd == "remove-demo":
            remove_demo(db)
            print("حُذفت البيانات التجريبية")
        else:
            phone = normalize_phone(args.phone)
            password = os.getenv("ADMIN_PASSWORD") or getpass.getpass("كلمة المرور (12 حرفاً على الأقل): ")
            if len(password) < 12:
                raise SystemExit("كلمة مرور الإدارة قصيرة. الحد الأدنى 12 حرفاً")
            if db.scalar(select(User.id).where(User.phone == phone)):
                raise SystemExit("هذا الرقم مسجل من قبل")
            db.add(User(name=args.name, phone=phone, password_hash=hash_password(password), role="admin"))
            audit(db, None, "cli.create_admin", phone[-4:])
            db.commit()
            print("أُنشئ حساب الإدارة")


if __name__ == "__main__":
    main()
