import hashlib
import hmac
import re
import secrets
import time
from collections import defaultdict, deque
from datetime import datetime, timedelta, timezone
from threading import Lock

from fastapi import Cookie, Depends, HTTPException, Request, Response
from sqlalchemy.orm import Session

from .config import COOKIE_SECURE, RATE_LIMIT_ENABLED, SESSION_DAYS
from .db import get_db
from .models import AuditLog, Business, LoginSession, User

SESSION_COOKIE = "ek_session"
GUEST_COOKIE = "ek_guest"
_DIGITS = str.maketrans("٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹", "01234567890123456789")


def now() -> datetime:
    return datetime.now(timezone.utc)


def sha(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def hash_password(password: str) -> str:
    salt = secrets.token_bytes(16)
    digest = hashlib.scrypt(password.encode(), salt=salt, n=2**15, r=8, p=1, maxmem=2**26)
    return f"{salt.hex()}${digest.hex()}"


def verify_password(password: str, stored: str) -> bool:
    salt, digest = stored.split("$")
    got = hashlib.scrypt(password.encode(), salt=bytes.fromhex(salt), n=2**15, r=8, p=1, maxmem=2**26)
    return hmac.compare_digest(got.hex(), digest)


def normalize_phone(raw: str) -> str:
    """يوحّد أرقام الهاتف الليبية إلى الصيغة 09XXXXXXXX."""
    digits = re.sub(r"\D", "", raw.translate(_DIGITS))
    digits = re.sub(r"^(00218|218)0?", "0", digits)
    if len(digits) == 9 and digits.startswith("9"):
        digits = "0" + digits
    if not re.fullmatch(r"0\d{9}", digits):
        raise HTTPException(422, "رقم الهاتف غير صحيح. اكتبه بهذا الشكل: 0912345678")
    return digits


def set_cookie(response: Response, name: str, value: str) -> None:
    response.set_cookie(
        name, value, max_age=SESSION_DAYS * 86400, httponly=True, secure=COOKIE_SECURE, samesite="lax", path="/"
    )


def start_session(db: Session, response: Response, user: User) -> None:
    token = secrets.token_urlsafe(32)
    db.add(LoginSession(token_hash=sha(token), user_id=user.id, expires_at=now() + timedelta(days=SESSION_DAYS)))
    set_cookie(response, SESSION_COOKIE, token)


def optional_user(db: Session = Depends(get_db), ek_session: str | None = Cookie(None)) -> User | None:
    if not ek_session:
        return None
    s = db.get(LoginSession, sha(ek_session))
    if not s or s.expires_at < now() or s.user.status != "active":
        return None
    return s.user


def current_user(user: User | None = Depends(optional_user)) -> User:
    if not user:
        raise HTTPException(401, "سجّل الدخول أولاً لإكمال هذه الخطوة")
    return user


def admin_user(user: User = Depends(current_user)) -> User:
    if user.role != "admin":
        raise HTTPException(403, "هذه الصفحة خاصة بإدارة المنصة")
    return user


def own_business(user: User = Depends(current_user)) -> Business:
    if not user.business:
        raise HTTPException(403, "أكمل ملفك التجاري أولاً")
    return user.business


def approved_business(b: Business = Depends(own_business)) -> Business:
    if b.status != "approved":
        raise HTTPException(403, "حسابك التجاري قيد المراجعة. تُفتح هذه الخدمة بعد اعتماد الإدارة")
    return b


def seller(b: Business = Depends(approved_business)) -> Business:
    if b.kind not in ("merchant", "supplier"):
        raise HTTPException(403, "هذه الخدمة خاصة بتجار القطع والموردين")
    return b


def workshop(b: Business = Depends(approved_business)) -> Business:
    if b.kind != "workshop":
        raise HTTPException(403, "هذه الخدمة خاصة بالورش")
    return b


def audit(db: Session, actor: User | None, action: str, target: str | None = None, **detail) -> None:
    db.add(AuditLog(actor_id=actor.id if actor else None, action=action, target=target, detail=detail))


# محدِّد معدل في الذاكرة: يكفي لعملية خادم واحدة. عند تشغيل أكثر من عملية استبدله بـ Redis.
_hits: dict[str, deque] = defaultdict(deque)
_lock = Lock()


def rate_limit(name: str, limit: int, seconds: int):
    def check(request: Request) -> None:
        if not RATE_LIMIT_ENABLED:
            return
        key, t = f"{name}:{request.client.host if request.client else '-'}", time.monotonic()
        with _lock:
            q = _hits[key]
            while q and q[0] < t - seconds:
                q.popleft()
            if len(q) >= limit:
                raise HTTPException(429, "محاولات كثيرة خلال وقت قصير. انتظر قليلاً ثم أعد المحاولة")
            q.append(t)
            if len(_hits) > 20000:
                _hits.clear()

    return Depends(check)
