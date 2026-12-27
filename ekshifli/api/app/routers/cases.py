import secrets
import uuid
from typing import Literal

from fastapi import APIRouter, Cookie, Depends, File, Form, HTTPException, Response, UploadFile
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.orm import Session, selectinload

from .. import config, media
from ..db import get_db
from ..diagnosis import ai, audio, engine
from ..diagnosis import knowledge as kb
from ..models import Booking, Case, Media, Part, User, Vehicle
from ..security import GUEST_COOKIE, current_user, optional_user, rate_limit, set_cookie, sha
from ..services import fit_status, part_out, setting, vehicle_snapshot, visible_offers

router = APIRouter(prefix="/api/cases", tags=["التشخيص"])
PICK = "symptom"


class CaseVehicle(BaseModel):
    vehicle_id: int | None = None
    model_id: int | None = None
    year: int | None = Field(None, ge=1980, le=2030)
    engine: str | None = Field(None, max_length=30)
    vin: str | None = Field(None, max_length=17)


class CaseIn(BaseModel):
    vehicle: CaseVehicle
    description: str = Field("", max_length=2000)
    codes: list[str] = Field(default_factory=list, max_length=10)
    lights: list[str] = Field(default_factory=list, max_length=12)
    consent_processing: bool
    consent_training: bool = False


class Answer(BaseModel):
    question: str = Field(max_length=30)
    answer: str = Field(max_length=30)


class Message(BaseModel):
    text: str = Field(min_length=2, max_length=1000)


class Patch(BaseModel):
    consent_training: bool


class Outcome(BaseModel):
    cause: str = Field(max_length=40)


def own_case(cid: uuid.UUID, user: User | None = Depends(optional_user), db: Session = Depends(get_db), ek_guest: str | None = Cookie(None)) -> Case:
    c = db.get(Case, cid)
    if c and ((user and c.user_id == user.id) or (c.user_id is None and ek_guest and c.guest_hash == sha(ek_guest))):
        return c
    raise HTTPException(404, "الحالة غير موجودة أو لا تملك صلاحية فتحها")


def _evidence(c: Case) -> engine.Evidence:
    kinds = {m.kind for m in c.media}
    return engine.Evidence(c.description, list(c.symptoms), list(c.lights), list(c.codes), list(c.flags), dict(c.answers), "audio" in kinds, "image" in kinds)


def _say(c: Case, who: str, text: str) -> None:
    c.messages = [*c.messages, {"from": who, "text": text}]


def _absorb_text(c: Case, text: str) -> None:
    found = engine.analyse_text(text)
    extra = ai.read_text(text)
    c.symptoms = engine.merge(c.symptoms, found["symptoms"], extra.symptoms if extra else [])
    c.flags = engine.merge(c.flags, found["flags"], extra.safety_flags if extra else [])
    c.codes = engine.merge(c.codes, found["codes"])
    c.lights = engine.merge(c.lights, found["lights"])


def _question(c: Case) -> dict | None:
    if c.status != "open":
        return None
    e = _evidence(c)
    symptoms, lights = engine.effective(e)
    if not symptoms and not lights and not c.codes and not c.flags and PICK not in c.answers and not (e.has_audio and "sound_type" not in c.answers):
        options = [{"key": k, "label": s["name"]} for k, s in kb.SYMPTOMS.items()]
        return {"key": PICK, "text": "ما تعرفناش على العارض من المعطيات. شن أقرب وصف له؟", "options": [*options, {"key": "unknown", "label": "ولا واحد منها"}]}
    key = engine.next_question(e)
    if not key:
        return None
    text, options = kb.QUESTIONS[key]
    return {"key": key, "text": text, "options": [{"key": k, "label": label} for k, label in options]}


def _advance(c: Case) -> None:
    """يسأل السؤال التالي، أو يصدر التقرير إذا اكتملت الأسئلة."""
    q = _question(c)
    if q:
        _say(c, "bot", q["text"])
        return
    c.report = engine.build_report(_evidence(c), c.vehicle)
    c.urgency = c.report["urgency"]
    c.status = "reported"


def suggested_parts(db: Session, c: Case) -> list[dict]:
    out = []
    for pt in (c.report or {}).get("part_types", []):
        name_ar, name_en, local, category = kb.PART_TYPES[pt]
        parts = db.scalars(select(Part).where(Part.part_type == pt, Part.status == "approved").options(selectinload(Part.fitments))).all()
        fits = {p.id: fit_status(p, c.vehicle) for p in parts}
        confirmed = [p for p in parts if fits[p.id] == "confirmed"]
        prices = []
        if confirmed:
            # النطاق من عروض فعلية متوافقة فقط، والعروض الممولة لا تؤثر فيه
            prices = [o.price for o in db.scalars(visible_offers(db).where(Part.id.in_([p.id for p in confirmed])))]
        out.append({"part_type": pt, "name_ar": name_ar, "name_en": name_en, "local_names": local, "category": category,
                    "confirmed": [part_out(p) for p in confirmed[:5]], "offers": len(prices),
                    "price_min": min(prices, default=None), "price_max": max(prices, default=None)})
    return out


def media_out(m: Media) -> dict:
    return {"id": m.id, "kind": m.kind, "analysis": m.analysis, "expires_at": m.expires_at, "url": f"/api/cases/{m.case_id}/media/{m.id}"}


def case_out(db: Session, c: Case) -> dict:
    out = {k: getattr(c, k) for k in ("id", "vehicle", "vehicle_id", "methods", "description", "codes", "lights", "messages", "status", "report", "urgency",
                                      "consent_training", "confirmed_cause", "created_at")}
    return out | {"question": _question(c), "media": [media_out(m) for m in c.media], "parts": suggested_parts(db, c), "guest": c.user_id is None,
                  "confirmed_cause_name": kb.CAUSES[c.confirmed_cause][0] if c.confirmed_cause in kb.CAUSES else None}


@router.post("", status_code=201, dependencies=[rate_limit("cases", 20, 3600)])
def create(body: CaseIn, response: Response, user: User | None = Depends(optional_user), db: Session = Depends(get_db), ek_guest: str | None = Cookie(None)):
    if not body.consent_processing:
        raise HTTPException(422, "نحتاج موافقتك على معالجة بيانات الحالة لإجراء الكشف")
    v = body.vehicle
    if v.vehicle_id:
        saved = db.get(Vehicle, v.vehicle_id)
        if not user or not saved or saved.user_id != user.id:
            raise HTTPException(404, "السيارة غير موجودة في كراجك")
        snapshot = vehicle_snapshot(db, vehicle=saved)
    elif v.model_id and v.year:
        snapshot = vehicle_snapshot(db, model_id=v.model_id, year=v.year, engine=(v.engine or "").strip() or None, vin=(v.vin or "").strip().upper() or None)
    else:
        raise HTTPException(422, "حدد الموديل وسنة الصنع أولاً")
    codes = []
    for raw in body.codes:
        found = engine.find_codes(raw)
        if not found:
            raise HTTPException(422, f"الرمز «{raw[:12]}» غير صحيح. يتكون من حرف وأربعة أرقام مثل P0301")
        codes += found
    if any(x not in kb.LIGHTS for x in body.lights):
        raise HTTPException(422, "لمبة غير معروفة")
    c = Case(id=uuid.uuid4(), user_id=user.id if user else None, vehicle_id=v.vehicle_id, vehicle=snapshot, description=body.description.strip(),
             codes=engine.merge(codes), lights=engine.merge(body.lights), consent_training=body.consent_training,
             methods=[m for m, on in (("text", body.description.strip()), ("code", codes), ("image", body.lights)) if on],
             symptoms=[], flags=[], answers={}, messages=[], status="open", audit_status="none")
    if not user:
        guest = ek_guest or secrets.token_urlsafe(32)
        c.guest_hash = sha(guest)
        set_cookie(response, GUEST_COOKIE, guest)
    db.add(c)
    db.commit()
    return {"id": c.id}


@router.post("/{cid}/media", status_code=201, dependencies=[rate_limit("media", 40, 3600)])
def add_media(kind: Literal["image", "audio"] = Form(), file: UploadFile = File(), c: Case = Depends(own_case), db: Session = Depends(get_db)):
    if c.status != "open":
        raise HTTPException(409, "صدر تقرير هذه الحالة. ابدأ كشفاً جديداً لإضافة أدلة")
    if len(c.media) >= config.MAX_MEDIA_PER_CASE:
        raise HTTPException(409, f"الحد الأقصى {config.MAX_MEDIA_PER_CASE} ملفات للحالة")
    if kind == "image":
        data = media.clean_image(media.read_limited(file, config.MAX_IMAGE_BYTES))
        mime, ext = "image/jpeg", "jpg"
        seen = ai.read_image(data)
        analysis = {"analysed": bool(seen)}
        if seen:
            analysis |= {"usable": seen.usable, "need_another_angle": seen.need_another_angle, "description": seen.description, "lights": seen.lights}
            if seen.usable:
                c.lights = engine.merge(c.lights, seen.lights)
                c.symptoms = engine.merge(c.symptoms, seen.symptoms)
                c.codes = engine.merge(c.codes, engine.find_codes(" ".join(seen.obd_codes)))
    else:
        data = media.read_limited(file, config.MAX_AUDIO_BYTES)
        mime, ext = "audio/wav", "wav"
        try:
            analysis = audio.analyse_wav(data)
        except audio.BadAudio as err:
            raise HTTPException(422, str(err)) from err
        if analysis["quality"] == "ok":
            c.answers = {**c.answers, "_audio_band": analysis["band"]}
    m = Media(id=uuid.uuid4(), case_id=c.id, kind=kind, mime=mime, size=len(data), filename=media.save(data, "cases", ext), analysis=analysis,
              expires_at=media.expiry(setting(db, "media_ttl_days")))
    db.add(m)
    c.methods = engine.merge(c.methods, [kind])
    db.commit()
    return media_out(m)


@router.post("/{cid}/analyze", dependencies=[rate_limit("analyze", 30, 3600)])
def analyze(c: Case = Depends(own_case), db: Session = Depends(get_db)):
    if c.messages or c.status != "open":
        return case_out(db, c)
    if not (c.description or c.codes or c.lights or c.media):
        raise HTTPException(422, "أضف وصفاً أو صوتاً أو صورة أو رمز عطل قبل بدء الكشف")
    if c.description:
        _say(c, "user", c.description)
        _absorb_text(c, c.description)
    _advance(c)
    db.commit()
    return case_out(db, c)


@router.post("/{cid}/answer")
def answer(body: Answer, c: Case = Depends(own_case), db: Session = Depends(get_db)):
    q = _question(c)
    if not q or q["key"] != body.question:
        raise HTTPException(409, "أُجيب عن هذا السؤال من قبل. حدّث الصفحة")
    option = next((o for o in q["options"] if o["key"] == body.answer), None)
    if not option:
        raise HTTPException(422, "اختر إجابة من القائمة")
    _say(c, "user", option["label"])
    c.answers = {**c.answers, body.question: body.answer}
    if body.question == PICK and body.answer in kb.SYMPTOMS:
        c.symptoms = engine.merge(c.symptoms, [body.answer])
    _advance(c)
    db.commit()
    return case_out(db, c)


@router.post("/{cid}/message", dependencies=[rate_limit("analyze", 30, 3600)])
def message(body: Message, c: Case = Depends(own_case), db: Session = Depends(get_db)):
    if c.status != "open":
        raise HTTPException(409, "صدر تقرير هذه الحالة. ابدأ كشفاً جديداً لإضافة تفاصيل")
    _say(c, "user", body.text)
    c.description = f"{c.description}\n{body.text}".strip()[:4000]
    _absorb_text(c, body.text)
    _advance(c)
    db.commit()
    return case_out(db, c)


@router.post("/{cid}/finish")
def finish(c: Case = Depends(own_case), db: Session = Depends(get_db)):
    """إصدار التقرير بالمعطيات الحالية دون إكمال الأسئلة."""
    if c.status == "open":
        c.report = engine.build_report(_evidence(c), c.vehicle)
        c.urgency, c.status = c.report["urgency"], "reported"
        db.commit()
    return case_out(db, c)


@router.get("")
def list_cases(user: User | None = Depends(optional_user), db: Session = Depends(get_db), ek_guest: str | None = Cookie(None)):
    q = select(Case).order_by(Case.created_at.desc()).limit(100)
    if user:
        q = q.where(Case.user_id == user.id)
    elif ek_guest:
        q = q.where(Case.guest_hash == sha(ek_guest), Case.user_id.is_(None))
    else:
        return []
    return [{"id": c.id, "vehicle": c.vehicle["label"], "status": c.status, "urgency": c.urgency, "created_at": c.created_at,
             "summary": c.report["summary"] if c.report else c.description[:120], "sufficiency": c.report["sufficiency"] if c.report else None} for c in db.scalars(q)]


@router.get("/{cid}")
def get_case(c: Case = Depends(own_case), db: Session = Depends(get_db)):
    return case_out(db, c)


@router.patch("/{cid}")
def patch_case(body: Patch, c: Case = Depends(own_case), db: Session = Depends(get_db)):
    c.consent_training = body.consent_training
    db.commit()
    return case_out(db, c)


@router.post("/{cid}/outcome")
def outcome(body: Outcome, c: Case = Depends(own_case), user: User = Depends(current_user), db: Session = Depends(get_db)):
    """المستخدم يسجل السبب الذي أكده الفني خارج المنصة."""
    if not c.report:
        raise HTTPException(409, "لم يصدر تقرير لهذه الحالة بعد")
    if db.scalar(select(func.count()).select_from(Booking).where(Booking.case_id == c.id, Booking.status == "completed")):
        raise HTTPException(409, "سجلت الورشة نتيجة هذه الحالة")
    if body.cause != "other" and body.cause not in kb.CAUSES:
        raise HTTPException(422, "اختر السبب من القائمة")
    c.confirmed_cause, c.status, c.audit_status = body.cause, "confirmed", "pending"
    db.commit()
    return case_out(db, c)


@router.delete("/{cid}")
def delete_case(c: Case = Depends(own_case), db: Session = Depends(get_db)):
    files = [m.filename for m in c.media]
    db.delete(c)
    db.commit()
    for f in files:
        media.remove("cases", f)
    return {"ok": True}


@router.delete("/{cid}/media/{mid}")
def delete_media(mid: uuid.UUID, c: Case = Depends(own_case), db: Session = Depends(get_db)):
    m = next((m for m in c.media if m.id == mid), None)
    if not m:
        raise HTTPException(404, "الملف غير موجود")
    name = m.filename
    db.delete(m)
    db.commit()
    media.remove("cases", name)
    return {"ok": True}


@router.get("/{cid}/media/{mid}")
def get_media(cid: uuid.UUID, mid: uuid.UUID, user: User | None = Depends(optional_user), db: Session = Depends(get_db), ek_guest: str | None = Cookie(None)):
    m = db.get(Media, mid)
    c = db.get(Case, cid)
    allowed = False
    if m and c and m.case_id == cid:
        allowed = bool((user and c.user_id == user.id) or (c.user_id is None and ek_guest and c.guest_hash == sha(ek_guest)))
        if not allowed and user and user.business and user.business.status == "approved":
            allowed = bool(db.scalar(select(Booking.id).where(Booking.case_id == cid, Booking.business_id == user.business.id, Booking.share_case,
                                                              Booking.status.in_(["confirmed", "inspecting", "completed"]))))
    if not allowed:
        raise HTTPException(404, "الملف غير موجود")
    path = config.MEDIA_DIR / "cases" / m.filename
    if not path.exists():
        raise HTTPException(404, "انتهت مدة حفظ هذا الملف وحُذف")
    return FileResponse(path, media_type=m.mime, headers={"Cache-Control": "private, no-store"})
