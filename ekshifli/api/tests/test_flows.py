import io
from datetime import datetime, timedelta, timezone
from decimal import Decimal

import openpyxl
import pytest
from PIL import Image
from sqlalchemy import select

from app import jobs
from app.models import Business, CarModel, Case, Fitment, Media, Notification, Offer, Part, User
from app.security import now
from app.services import fit_status

from .test_engine import tone


def start(c, model, **kw):
    body = {"vehicle": {"model_id": model, "year": 2015, "engine": "1.6"}, "consent_processing": True} | kw
    return c.ok("POST", "/api/cases", json=body)["id"]


def drive(c, cid, answers=None):
    """يجيب عن كل الأسئلة حتى صدور التقرير."""
    case = c.ok("POST", f"/api/cases/{cid}/analyze")
    while q := case["question"]:
        case = c.ok("POST", f"/api/cases/{cid}/answer", json={"question": q["key"], "answer": (answers or {}).get(q["key"], "unknown")})
    return case


def belt(db):
    return db.scalar(select(Part).where(Part.part_type == "serpentine_belt"))


def add_offer(c, part_id, **kw):
    return c.ok("POST", "/api/partner/offers", json={"part_id": part_id, "price": "65", "condition": "alternative", "quantity": 5} | kw)


def jpeg():
    im = Image.new("RGB", (400, 300), "orange")
    buf = io.BytesIO()
    exif = im.getexif()
    exif[0x010F] = "SecretPhone"
    im.save(buf, "JPEG", exif=exif)
    return buf.getvalue()


# ---------- التشخيص والخصوصية ----------

def test_guest_diagnosis_then_claim(guest, elantra):
    cid = start(guest, elantra, description="تطلع صفارة أول ما نشغلها")
    case = drive(guest, cid, {"when": "cold", "belt_wet": "yes"})
    assert case["report"]["causes"][0]["key"] == "worn_belt" and case["parts"][0]["part_type"] == "serpentine_belt"
    assert case["parts"][0]["price_min"] is None  # لا أسعار بلا عروض حقيقية
    guest.ok("POST", "/api/auth/register", json={"name": "سالم", "phone": "218912345678", "password": "password-1", "accept_terms": True})
    assert [c["id"] for c in guest.ok("GET", "/api/cases")] == [cid]


def test_consent_required(guest, elantra):
    guest.ok("POST", "/api/cases", 422, json={"vehicle": {"model_id": elantra, "year": 2015}, "description": "صفير", "consent_processing": False})


def test_case_is_private(signup, guest, elantra):
    a, b = signup(), signup()
    cid = start(a, elantra, description="صفير")
    mid = a.ok("POST", f"/api/cases/{cid}/media", data={"kind": "image"}, files={"file": ("x.jpg", jpeg())})["id"]
    for other in (b, guest):
        other.ok("GET", f"/api/cases/{cid}", 404)
        other.ok("GET", f"/api/cases/{cid}/media/{mid}", 404)
        other.ok("DELETE", f"/api/cases/{cid}", 404)


def test_unclear_description_asks_then_refers(guest, elantra):
    cid = start(guest, elantra, description="فيها مشكلة مش عارفها")
    case = guest.ok("POST", f"/api/cases/{cid}/analyze")
    assert case["question"]["key"] == "symptom"
    case = guest.ok("POST", f"/api/cases/{cid}/answer", json={"question": "symptom", "answer": "unknown"})
    assert case["report"]["sufficiency"] == "insufficient" and case["parts"] == []


def test_message_mid_chat_adds_danger(guest, elantra):
    cid = start(guest, elantra, description="صفير")
    guest.ok("POST", f"/api/cases/{cid}/analyze")
    guest.ok("POST", f"/api/cases/{cid}/message", json={"text": "وفيه ريحة بنزين"})
    case = guest.ok("POST", f"/api/cases/{cid}/finish")
    assert case["report"]["urgency"] == "stop" and case["parts"] == []


def test_media_is_cleaned_and_expires(signup, elantra, db):
    c = signup()
    cid = start(c, elantra, lights=["check_engine"])
    m = c.ok("POST", f"/api/cases/{cid}/media", data={"kind": "image"}, files={"file": ("x.jpg", jpeg())})
    assert b"SecretPhone" not in c.get(m["url"]).content
    c.ok("POST", f"/api/cases/{cid}/media", 422, data={"kind": "image"}, files={"file": ("x.jpg", b"<script>")})
    audio = c.ok("POST", f"/api/cases/{cid}/media", data={"kind": "audio"}, files={"file": ("x.wav", tone(3000))})
    assert audio["analysis"]["band"] == "high"
    db.query(Media).update({"expires_at": now() - timedelta(minutes=1)})
    db.commit()
    assert jobs.run_once()["media_deleted"] == 2
    c.ok("GET", m["url"], 404)


def test_audio_only_case_asks_sound_type(guest, elantra):
    cid = start(guest, elantra)
    guest.ok("POST", f"/api/cases/{cid}/media", data={"kind": "audio"}, files={"file": ("x.wav", tone(3000))})
    case = guest.ok("POST", f"/api/cases/{cid}/analyze")
    assert case["question"]["key"] == "sound_type"
    case = guest.ok("POST", f"/api/cases/{cid}/answer", json={"question": "sound_type", "answer": "squeal"})
    assert case["question"]["key"] != "sound_type"


# ---------- الهوية ----------

def test_csrf_header(guest):
    guest.headers.pop("X-Requested-With")
    guest.ok("POST", "/api/auth/logout", 403)


def test_auth(signup, guest):
    c = signup()
    guest.ok("POST", "/api/auth/login", 401, json={"phone": c.phone, "password": "wrong"})
    guest.ok("POST", "/api/auth/register", 422, json={"name": "أحمد", "phone": "123", "password": "password-1", "accept_terms": True})
    guest.ok("POST", "/api/auth/register", 422, json={"name": "أحمد", "phone": "0911111111", "password": "password-1", "role": "admin", "accept_terms": True})
    c.ok("POST", "/api/auth/logout")
    assert c.ok("GET", "/api/auth/me") is None


def test_delete_account_removes_data(signup, elantra, db):
    c = signup()
    start(c, elantra, description="صفير")
    c.ok("POST", "/api/auth/delete-account", 403, json={"password": "wrong"})
    c.ok("POST", "/api/auth/delete-account", json={"password": "password-1"})
    assert not db.scalar(select(Case.id)) and not db.scalar(select(User.id).where(User.phone == c.phone))


def test_roles_are_enforced(signup, guest):
    customer, merchant, pending = signup(), signup("merchant"), signup("merchant", approve=False)
    for c in (guest, customer, merchant):
        assert c.get("/api/admin/dashboard").status_code in (401, 403)
    customer.ok("GET", "/api/partner/offers", 403)
    pending.ok("GET", "/api/partner/offers", 403)
    merchant.ok("GET", "/api/partner/bookings", 403)


# ---------- الكراج ----------

def test_garage(signup, elantra):
    c, other = signup(), signup()
    v = c.ok("POST", "/api/vehicles", json={"model_id": elantra, "year": 2015, "engine": "1.6", "vin": "kmhdh41e-fu123456 7", "mileage": 100000})
    assert v["vin"] == "KMHDH41EFU1234567"
    c.ok("POST", "/api/vehicles", 422, json={"model_id": elantra, "year": 2015, "vin": "123"})
    other.ok("GET", f"/api/vehicles/{v['id']}", 404)
    c.ok("POST", f"/api/vehicles/{v['id']}/records", json={"done_on": "2026-01-01", "title": "تغيير زيت", "cost": "120", "mileage": 105000, "next_due_mileage": 104000})
    full = c.ok("GET", f"/api/vehicles/{v['id']}")
    assert Decimal(full["total_cost"]) == 120 and full["mileage"] == 105000 and full["records"][0]["due"]
    assert jobs.run_once()["maintenance"] == 1 and jobs.run_once()["maintenance"] == 0


# ---------- السوق ----------

def test_fitment(db, elantra):
    corolla = db.scalar(select(CarModel.id).where(CarModel.name_en == "Corolla"))
    fit = lambda **k: Fitment(**{"model_id": elantra, "year_from": 2011, "year_to": 2015, "engine": "1.6", "trim": None, "source": "x", "confirmed": True} | k)
    car = {"model_id": elantra, "year": 2015, "engine": "1.6L", "trim": None}
    p = Part(fitments=[fit()])
    assert fit_status(p, car) == "confirmed"
    assert fit_status(p, car | {"engine": None}) == "verify"
    assert fit_status(p, car | {"engine": "2.0"}) == "mismatch"
    assert fit_status(p, car | {"year": 2018}) == "mismatch"
    assert fit_status(p, car | {"model_id": corolla}) == "mismatch"
    assert fit_status(Part(fitments=[fit(confirmed=False)]), car) == "verify"
    assert fit_status(Part(fitments=[]), car) == "verify"


def test_offer_lifecycle_and_expiry(signup, guest, db):
    m, pid = signup("merchant"), belt(db).id
    oid = add_offer(m, pid)["id"]
    assert guest.ok("GET", f"/api/parts/{pid}")["offers"][0]["price"] == 65
    age = lambda d: (db.query(Offer).update({"confirmed_at": now() - timedelta(days=d), "reminded_at": None}), db.commit())
    age(8)
    assert guest.ok("GET", f"/api/parts/{pid}")["offers"][0]["freshness"] == "stale"
    assert jobs.run_once()["offers_reminded"] == 1 and jobs.run_once()["offers_reminded"] == 0
    age(15)
    assert guest.ok("GET", f"/api/parts/{pid}")["offers"] == []
    m.ok("POST", "/api/partner/offers/confirm", json=[oid])
    assert guest.ok("GET", f"/api/parts/{pid}")["offers"][0]["freshness"] == "fresh"


def test_ranking_ignores_sponsorship(signup, guest, admin, db):
    pid = belt(db).id
    cheap, pricey = signup("merchant"), signup("merchant")
    add_offer(cheap, pid, price="60")
    paid = add_offer(pricey, pid, price="90")["id"]
    admin.ok("PATCH", f"/api/admin/offers/{paid}", json={"sponsored": True})
    offers = guest.ok("GET", f"/api/parts/{pid}")["offers"]
    assert [o["price"] for o in offers] == [60, 90] and offers[1]["sponsored"]


def test_wholesale_visibility(signup, guest, db):
    pid = belt(db).id
    add_offer(signup("supplier"), pid, price="40")
    assert guest.ok("GET", f"/api/parts/{pid}")["offers"] == []
    assert len(signup("merchant").ok("GET", f"/api/parts/{pid}")["offers"]) == 1


def test_search(guest, signup, db):
    add_offer(signup("merchant"), belt(db).id)
    names = lambda **p: [i["name_ar"] for i in guest.ok("GET", "/api/parts", params=p)["items"]]
    assert names(q="بواجي") == ["شمعات الإشعال"]  # الاسم المحلي
    assert "سير الملحقات" in names(q="السير") and names(q="Serpentine") == ["سير الملحقات"]
    assert names(available=True) == ["سير الملحقات"] and names(price_max=50) == []


def test_order_flow(signup, db, elantra):
    m, c, pid = signup("merchant"), signup(), belt(db).id
    oid = add_offer(m, pid, quantity=3)["id"]
    body = {"offer_id": oid, "quantity": 2, "expected_price": "65", "confirm_understood": True, "vehicle": {"model_id": elantra, "year": 2015}}
    c.ok("POST", "/api/orders", 422, json=body | {"confirm_understood": False})
    c.ok("POST", "/api/orders", 409, json=body | {"expected_price": "50"})
    c.ok("POST", "/api/orders", 409, json=body | {"quantity": 4})
    m.ok("POST", "/api/orders", 409, json=body)
    order = c.ok("POST", "/api/orders", json=body)["id"]
    move = lambda who, s, code=None, **k: who.ok("POST", f"/api/orders/{order}/status", code, json={"status": s} | k)
    move(c, "confirmed", 409)
    move(m, "confirmed")
    assert m.ok("GET", "/api/partner/offers")[0]["quantity"] == 1
    c.ok("POST", "/api/reviews", 409, json={"order_id": order, "rating": 5})
    move(m, "ready")
    assert move(m, "completed")["commission"] == 6.5
    c.ok("POST", "/api/reviews", json={"order_id": order, "rating": 5})
    c.ok("POST", "/api/reviews", 409, json={"order_id": order, "rating": 1})
    move(c, "return_requested", 422)
    move(c, "return_requested", reason="لا تناسب")
    assert move(m, "returned")["commission"] == 0
    assert m.ok("GET", "/api/partner/offers")[0]["quantity"] == 3


def test_unavailable_rejection_hides_offer(signup, guest, db):
    m, c, pid = signup("merchant"), signup(), belt(db).id
    oid = add_offer(m, pid)["id"]
    order = c.ok("POST", "/api/orders", json={"offer_id": oid, "expected_price": "65", "confirm_understood": True})["id"]
    m.ok("POST", f"/api/orders/{order}/status", json={"status": "rejected", "reason": "نفدت", "unavailable": True})
    assert guest.ok("GET", f"/api/parts/{pid}")["offers"] == []


def test_danger_case_cannot_order(signup, db, elantra):
    m, c = signup("merchant"), signup()
    oid = add_offer(m, belt(db).id)["id"]
    cid = start(c, elantra, description="الفريني ما يمسكش")
    drive(c, cid)
    c.ok("POST", "/api/orders", 409, json={"offer_id": oid, "case_id": cid, "expected_price": "65", "confirm_understood": True})
    c.ok("POST", "/api/quote-requests", 409, json={"part_text": "بومبة فريني", "case_id": cid, "vehicle": {}, "city": "طرابلس"})


def test_quotes(signup, elantra):
    c, same, far, other = signup(), signup("merchant"), signup("merchant", city="بنغازي"), signup("merchant", specialties=["ac"])
    r = c.ok("POST", "/api/quote-requests", json={"part_text": "شداد السير", "category": "engine", "vehicle": {"model_id": elantra, "year": 2015}, "city": "طرابلس"})
    assert r["sent_to"] == 1
    assert len(same.ok("GET", "/api/partner/quote-requests")) == 1 and "customer" not in same.ok("GET", "/api/partner/quote-requests")[0]
    assert far.ok("GET", "/api/partner/quote-requests") == [] == other.ok("GET", "/api/partner/quote-requests")
    q = same.ok("PUT", f"/api/partner/quote-requests/{r['id']}/quote", json={"price": "120", "condition": "original", "fit_confirmed": True})
    far.ok("PUT", f"/api/partner/quote-requests/{r['id']}/quote", 404, json={"price": "1", "condition": "used"})
    signup().ok("POST", "/api/orders", 404, json={"quote_id": q["id"], "expected_price": "120", "confirm_understood": True})
    o = c.ok("POST", "/api/orders", json={"quote_id": q["id"], "expected_price": "120", "confirm_understood": True})
    assert o["fit_status"] == "confirmed" and c.ok("GET", "/api/quote-requests")[0]["status"] == "ordered"


# ---------- استيراد المخزون ----------

def test_import_csv_preview_then_commit(signup, guest, admin):
    m = signup("merchant")
    csv = "اسم القطعة,رقم القطعة,السعر,الكمية,الحالة\nسير الملحقات,,٦٥,4,بديل\nطرمبة ماء خاصة,AB-1234,\"1,250.5\",2,أصلي\nبدون سعر,ZZ-9999,,1,بديل\nطرمبة ماء خاصة,ab1234,1300,2,أصلي\nسالب,QQ-7777,5,-1,بديل\n".encode()
    up = lambda **d: m.ok("POST", "/api/partner/import", data=d, files={"file": ("s.csv", csv)})
    p = up()
    assert p["summary"] == {"new_part": 1, "new_offer": 1, "update": 0, "errors": 3} and not m.ok("GET", "/api/partner/offers")
    assert "مكرر في الملف" in [r["error"] for r in p["rows"]]
    assert up(commit="true")["result"] == {"new_part": 1, "new_offer": 1, "update": 0, "skipped": 3}
    assert up(commit="true")["result"]["update"] == 2 and len(m.ok("GET", "/api/partner/offers")) == 2
    # القطعة الجديدة لا تظهر للعملاء قبل مراجعة الإدارة
    assert guest.ok("GET", "/api/parts", params={"q": "AB1234"})["items"] == []
    pending = admin.ok("GET", "/api/admin/parts")[0]
    assert pending["part_type"] == "water_pump" or pending["name_ar"] == "طرمبة ماء خاصة"
    target = guest.ok("GET", "/api/parts", params={"part_type": "water_pump"})["items"][0]["id"]
    admin.ok("POST", f"/api/admin/parts/{pending['id']}/merge", json={"into": target})
    found = guest.ok("GET", "/api/parts", params={"q": "ab-1234"})["items"]
    assert [f["id"] for f in found] == [target] and found[0]["price_min"] == 1250.5


def test_import_xlsx_and_bad_file(signup):
    m = signup("merchant")
    wb = openpyxl.Workbook()
    for row in [["Part Name", "OEM", "Price", "Qty"], ["Oil Filter", 26300, 20.0, 5]]:
        wb.active.append(row)
    buf = io.BytesIO()
    wb.save(buf)
    p = m.ok("POST", "/api/partner/import", files={"file": ("a.xlsx", buf.getvalue())}, data={"default_condition": "alternative"})
    assert p["rows"][0]["number"] == "26300" and p["rows"][0]["price"] == 20 and p["summary"]["errors"] == 0
    m.ok("POST", "/api/partner/import", 422, files={"file": ("a.xlsx", b"junk")})
    m.ok("POST", "/api/partner/import", 422, files={"file": ("a.exe", b"junk")})


def test_inventory_api(signup, admin, guest):
    m = signup("merchant")
    m.ok("POST", "/api/partner/api-key", 403)
    admin.ok("PATCH", f"/api/admin/businesses/{m.business['id']}", json={"api_allowed": True})
    key = m.ok("POST", "/api/partner/api-key")["key"]
    guest.headers.pop("X-Requested-With")
    item = {"name": "سير الملحقات", "price": 70, "quantity": 3, "condition": "original", "sku": "A1"}
    guest.ok("POST", "/api/integrations/inventory", 401, json={"items": [item]}, headers={"X-API-Key": "bad"})
    assert guest.ok("POST", "/api/integrations/inventory", json={"items": [item]}, headers={"X-API-Key": key})["new_offer"] == 1
    assert guest.ok("POST", "/api/integrations/inventory", json={"items": [item | {"price": 75}]}, headers={"X-API-Key": key})["update"] == 1
    admin.ok("PATCH", f"/api/admin/businesses/{m.business['id']}", json={"api_allowed": False})
    guest.ok("POST", "/api/integrations/inventory", 401, json={"items": [item]}, headers={"X-API-Key": key})


# ---------- الورش والحالات الموثقة ----------

def test_booking_to_verified_case(signup, admin, elantra):
    c, w, spy = signup(), signup("workshop"), signup("workshop")
    cid = start(c, elantra, description="تطلع صفارة أول ما نشغلها", consent_training=True)
    mid = c.ok("POST", f"/api/cases/{cid}/media", data={"kind": "image"}, files={"file": ("x.jpg", jpeg())})["id"]
    drive(c, cid, {"when": "cold"})
    when = (datetime.now(timezone.utc) + timedelta(days=1)).isoformat()
    b = c.ok("POST", "/api/bookings", json={"business_id": w.business["id"], "case_id": cid, "complaint": "صفير", "preferred_at": when})["id"]
    assert w.ok("GET", "/api/partner/bookings")[0]["case"] is None  # لا تفاصيل بلا موافقة
    w.ok("GET", f"/api/cases/{cid}/media/{mid}", 404)
    c.ok("POST", f"/api/bookings/{b}/share", json={"share_case": True})
    w.ok("POST", f"/api/bookings/{b}/status", json={"status": "confirmed"})
    assert w.ok("GET", "/api/partner/bookings")[0]["case"]["report"]["causes"]
    assert w.get(f"/api/cases/{cid}/media/{mid}").status_code == 200
    spy.ok("GET", f"/api/cases/{cid}/media/{mid}", 404)
    spy.ok("POST", f"/api/partner/bookings/{b}/result", 404, json={"cause": "worn_belt", "text": "تم"})
    w.ok("POST", f"/api/partner/bookings/{b}/result", json={"cause": "worn_belt", "text": "سير متشقق", "replaced_parts": "سير", "cost": "100"})
    assert admin.ok("GET", "/api/admin/cases") == []  # تنتظر موافقة العميل
    c.ok("POST", f"/api/bookings/{b}/confirm-result", json={"agree": True})
    c.ok("POST", "/api/reviews", json={"booking_id": b, "rating": 4, "comment": "خدمة طيبة"})
    pending = admin.ok("GET", "/api/admin/cases")
    assert pending[0]["confirmed_cause"] == "worn_belt" and "vin" not in pending[0]["vehicle"]
    admin.ok("POST", f"/api/admin/cases/{cid}/audit", json={"accept": True})
    d = admin.ok("GET", "/api/admin/dashboard")
    assert d["quality"]["top3_pct"] == 100 and d["revenue"]["booking_commission"] == 5 and d["cases"]["conversion_pct"] == 100
    assert "worn_belt" in admin.get("/api/admin/dataset").text
    c.ok("PATCH", f"/api/cases/{cid}", json={"consent_training": False})
    assert admin.get("/api/admin/dataset").text == ""
    assert c.ok("GET", f"/api/businesses/{w.business['id']}")["rating"] == {"avg": 4.0, "count": 1}


# ---------- الإدارة ----------

def test_business_approval(signup, admin, guest, db):
    m = signup("merchant", approve=False)
    bid = m.business["id"]
    guest.ok("GET", f"/api/businesses/{bid}", 404)
    admin.ok("PATCH", f"/api/admin/businesses/{bid}", 422, json={"status": "rejected"})
    admin.ok("PATCH", f"/api/admin/businesses/{bid}", json={"status": "approved"})
    guest.ok("GET", f"/api/businesses/{bid}")
    body = {"name": "اسم آخر تماماً", "city": "طرابلس", "phone": m.phone}
    assert m.ok("PUT", "/api/partner/business", json=body)["status"] == "pending"
    assert db.scalar(select(Notification.id).where(Notification.link == "/admin?tab=businesses"))


def test_suspended_user_loses_access(signup, admin):
    c = signup()
    admin.ok("PATCH", f"/api/admin/users/{c.user['id']}", json={"status": "suspended"})
    c.ok("GET", "/api/orders", 401)
    c.ok("POST", "/api/auth/login", 403, json={"phone": c.phone, "password": "password-1"})


def test_reports_and_settings(guest, admin, db, signup):
    oid = add_offer(signup("merchant"), belt(db).id)["id"]
    guest.ok("POST", "/api/reports", json={"kind": "misleading_price", "target_type": "offer", "target_id": str(oid), "text": "السعر في المحل مختلف"})
    r = admin.ok("GET", "/api/admin/reports")[0]
    admin.ok("PATCH", f"/api/admin/reports/{r['id']}", json={"status": "resolved", "resolution": "صُحح السعر"})
    s = admin.ok("GET", "/api/admin/settings")
    admin.ok("PUT", "/api/admin/settings", 422, json=s | {"offer_stale_days": 20})
    assert admin.ok("PUT", "/api/admin/settings", json=s | {"commission_parts_pct": 7})["commission_parts_pct"] == 7


def test_admin_part_with_fitment(admin, guest, elantra, signup):
    body = {"category": "engine", "part_type": "serpentine_belt", "name_ar": "سير 1.6", "oem_number": "25212-2B020", "source": "كتالوج اختبار", "source_version": "1",
            "fitments": [{"model_id": elantra, "year_from": 2011, "year_to": 2015, "engine": "1.6", "source": "كتالوج اختبار", "confirmed": True}]}
    p = admin.ok("POST", "/api/admin/parts", json=body)
    hit = guest.ok("GET", "/api/parts", params={"model_id": elantra, "year": 2015, "engine": "1.6", "only_confirmed": True})
    assert [i["id"] for i in hit["items"]] == [p["id"]]
    add_offer(signup("merchant"), p["id"], price="80")
    cid = start(guest, elantra, description="صفير")
    s = drive(guest, cid)["parts"][0]
    assert s["confirmed"][0]["oem_number"] == "25212-2B020" and s["price_min"] == 80
    admin.ok("PUT", f"/api/admin/parts/{p['id']}", json=body | {"name_ar": "سير معدل"})


@pytest.mark.parametrize("path", ["/api/admin/users", "/api/admin/businesses", "/api/admin/offers", "/api/admin/audit", "/api/admin/revenue.csv", "/api/meta", "/api/guide", "/api/health", "/api/guide/codes/P0301", "/api/guide/lights/oil_pressure", "/api/guide/symptoms/leak", "/api/catalog/makes"])
def test_pages_load(admin, path):
    assert admin.get(path).status_code == 200


def test_demo_seed_roundtrip(db, guest):
    from app.seed import remove_demo, seed_demo

    seed_demo(db, "password-1")
    assert guest.ok("GET", "/api/parts", params={"q": "سير ملحقات"})["items"][0]["is_demo"]
    assert all(b["is_demo"] for b in guest.ok("GET", "/api/businesses"))
    remove_demo(db)
    assert not db.scalar(select(Business.id)) and not db.scalar(select(Offer.id))
