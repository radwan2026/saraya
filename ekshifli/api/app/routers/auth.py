from typing import Literal

from fastapi import APIRouter, Cookie, Depends, HTTPException, Response
from pydantic import BaseModel, Field
from sqlalchemy import delete, func, select, update
from sqlalchemy.orm import Session

from .. import media
from ..db import get_db
from ..models import Case, LoginSession, Notification, User
from ..security import GUEST_COOKIE, SESSION_COOKIE, audit, current_user, hash_password, normalize_phone, optional_user, rate_limit, sha, start_session, verify_password

router = APIRouter(prefix="/api/auth", tags=["الهوية"])
_DUMMY = hash_password("ekshifli-timing-pad")


class Register(BaseModel):
    name: str = Field(min_length=2, max_length=80)
    phone: str = Field(max_length=25)
    password: str = Field(min_length=8, max_length=100)
    role: Literal["customer", "merchant", "supplier", "workshop"] = "customer"
    city: str | None = Field(None, max_length=40)
    accept_terms: bool


class Login(BaseModel):
    phone: str = Field(max_length=25)
    password: str = Field(max_length=100)


class Profile(BaseModel):
    name: str = Field(min_length=2, max_length=80)
    city: str | None = Field(None, max_length=40)


class ChangePassword(BaseModel):
    current: str = Field(max_length=100)
    new: str = Field(min_length=8, max_length=100)


class Confirm(BaseModel):
    password: str = Field(max_length=100)


def user_out(db: Session, u: User) -> dict:
    unread = db.scalar(select(func.count()).select_from(Notification).where(Notification.user_id == u.id, ~Notification.read))
    return {"id": u.id, "name": u.name, "phone": u.phone, "role": u.role, "city": u.city, "unread": unread,
            "business": {"id": u.business.id, "kind": u.business.kind, "status": u.business.status, "name": u.business.name} if u.business else None}


def _claim_guest_cases(db: Session, user: User, guest: str | None) -> None:
    if guest:
        db.execute(update(Case).where(Case.guest_hash == sha(guest), Case.user_id.is_(None)).values(user_id=user.id, guest_hash=None))


@router.post("/register", dependencies=[rate_limit("register", 8, 3600)])
def register(body: Register, response: Response, db: Session = Depends(get_db), ek_guest: str | None = Cookie(None)):
    if not body.accept_terms:
        raise HTTPException(422, "يلزم الموافقة على الشروط وسياسة الخصوصية")
    phone = normalize_phone(body.phone)
    if db.scalar(select(User.id).where(User.phone == phone)):
        raise HTTPException(409, "هذا الرقم مسجل من قبل. سجّل الدخول به")
    user = User(name=body.name.strip(), phone=phone, password_hash=hash_password(body.password), role=body.role, city=body.city)
    db.add(user)
    db.flush()
    _claim_guest_cases(db, user, ek_guest)
    start_session(db, response, user)
    audit(db, user, "user.register", f"user:{user.id}", role=user.role)
    db.commit()
    return user_out(db, user)


@router.post("/login", dependencies=[rate_limit("login", 10, 600)])
def login(body: Login, response: Response, db: Session = Depends(get_db), ek_guest: str | None = Cookie(None)):
    user = db.scalar(select(User).where(User.phone == normalize_phone(body.phone)))
    ok = verify_password(body.password, user.password_hash if user else _DUMMY)
    if not user or not ok:
        raise HTTPException(401, "رقم الهاتف أو كلمة المرور غير صحيحة")
    if user.status != "active":
        raise HTTPException(403, "هذا الحساب موقوف. تواصل مع إدارة المنصة")
    _claim_guest_cases(db, user, ek_guest)
    start_session(db, response, user)
    db.commit()
    return user_out(db, user)


@router.post("/logout")
def logout(response: Response, db: Session = Depends(get_db), ek_session: str | None = Cookie(None)):
    if ek_session:
        db.execute(delete(LoginSession).where(LoginSession.token_hash == sha(ek_session)))
        db.commit()
    response.delete_cookie(SESSION_COOKIE, path="/")
    return {"ok": True}


@router.get("/me")
def me(user: User | None = Depends(optional_user), db: Session = Depends(get_db)):
    return user_out(db, user) if user else None


@router.patch("/me")
def update_me(body: Profile, user: User = Depends(current_user), db: Session = Depends(get_db)):
    user.name, user.city = body.name.strip(), body.city
    db.commit()
    return user_out(db, user)


@router.post("/password", dependencies=[rate_limit("password", 10, 600)])
def change_password(body: ChangePassword, response: Response, user: User = Depends(current_user), db: Session = Depends(get_db)):
    if not verify_password(body.current, user.password_hash):
        raise HTTPException(403, "كلمة المرور الحالية غير صحيحة")
    user.password_hash = hash_password(body.new)
    db.execute(delete(LoginSession).where(LoginSession.user_id == user.id))
    start_session(db, response, user)
    audit(db, user, "user.password", f"user:{user.id}")
    db.commit()
    return {"ok": True}


@router.post("/delete-account", dependencies=[rate_limit("password", 10, 600)])
def delete_account(body: Confirm, response: Response, user: User = Depends(current_user), db: Session = Depends(get_db)):
    if not verify_password(body.password, user.password_hash):
        raise HTTPException(403, "كلمة المرور غير صحيحة")
    if user.role == "admin":
        raise HTTPException(409, "لا يمكن حذف حساب إدارة من هنا")
    if user.business:
        raise HTTPException(409, "حسابك مرتبط بنشاط تجاري وطلبات عملاء. تواصل مع الإدارة لإغلاقه")
    files = [m.filename for c in db.scalars(select(Case).where(Case.user_id == user.id)) for m in c.media]
    audit(db, None, "user.delete", f"user:{user.id}")
    db.execute(delete(User).where(User.id == user.id))
    db.commit()
    for f in files:
        media.remove("cases", f)
    response.delete_cookie(SESSION_COOKIE, path="/")
    response.delete_cookie(GUEST_COOKIE, path="/")
    return {"ok": True}
