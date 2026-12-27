"""البيانات الأساسية (ماركات وقطع عامة) وبيانات العرض التجريبية."""

from datetime import timedelta
from decimal import Decimal

from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from .diagnosis import knowledge as kb
from .inventory import refresh_search
from .models import Business, CarModel, Fitment, Make, Offer, Part, User
from .security import hash_password, now

CARS = [
    ("هيونداي", "Hyundai", "إلنترا:Elantra أكسنت:Accent سوناتا:Sonata توسان:Tucson سنتافي:Santa_Fe i10:i10 i20:i20 i30:i30 كريتا:Creta H1:H1 أزيرا:Azera"),
    ("كيا", "Kia", "سيراتو:Cerato ريو:Rio سبورتاج:Sportage أوبتيما:Optima بيكانتو:Picanto سورينتو:Sorento K5:K5 كارنفال:Carnival"),
    ("تويوتا", "Toyota", "كورولا:Corolla كامري:Camry هايلكس:Hilux لاند_كروزر:Land_Cruiser برادو:Prado يارس:Yaris راف_فور:RAV4 أفالون:Avalon هايس:Hiace"),
    ("شيفروليه", "Chevrolet", "كروز:Cruze أفيو:Aveo أوبترا:Optra سبارك:Spark كابتيفا:Captiva ماليبو:Malibu لاسيتي:Lacetti"),
    ("نيسان", "Nissan", "صني:Sunny باترول:Patrol إكس_تريل:X-Trail قشقاي:Qashqai نافارا:Navara تيدا:Tiida ألتيما:Altima جوك:Juke"),
    ("ميتسوبيشي", "Mitsubishi", "لانسر:Lancer باجيرو:Pajero L200:L200 أوتلاندر:Outlander"),
    ("فولكس فاجن", "Volkswagen", "جولف:Golf باسات:Passat جيتا:Jetta بولو:Polo كادي:Caddy تيجوان:Tiguan"),
    ("مرسيدس", "Mercedes-Benz", "الفئة_C:C-Class الفئة_E:E-Class سبرنتر:Sprinter فيتو:Vito"),
    ("بي إم دبليو", "BMW", "الفئة_الثالثة:3_Series الفئة_الخامسة:5_Series X3:X3 X5:X5"),
    ("فورد", "Ford", "فوكس:Focus فيوجن:Fusion ترانزيت:Transit إكسبلورر:Explorer مونديو:Mondeo إسكيب:Escape F-150:F-150"),
    ("أوبل", "Opel", "أسترا:Astra كورسا:Corsa فكترا:Vectra إنسيغنيا:Insignia زافيرا:Zafira"),
    ("هوندا", "Honda", "سيفيك:Civic أكورد:Accord CR-V:CR-V"),
    ("مازدا", "Mazda", "3:3 6:6 323:323 CX-5:CX-5 BT-50:BT-50"),
    ("بيجو", "Peugeot", "206:206 207:207 307:307 308:308 406:406 بارتنر:Partner"),
    ("رينو", "Renault", "كليو:Clio ميجان:Megane لوغان:Logan كانغو:Kangoo"),
    ("سيتروين", "Citroen", "C3:C3 C4:C4 برلينغو:Berlingo"),
    ("فيات", "Fiat", "بونتو:Punto دوبلو:Doblo دوكاتو:Ducato باندا:Panda"),
    ("أودي", "Audi", "A3:A3 A4:A4 A6:A6 Q5:Q5"),
    ("سكودا", "Skoda", "أوكتافيا:Octavia فابيا:Fabia سوبيرب:Superb"),
    ("سيات", "Seat", "إيبيزا:Ibiza ليون:Leon"),
    ("دايو", "Daewoo", "لانوس:Lanos نوبيرا:Nubira ماتيز:Matiz ليجانزا:Leganza"),
    ("سوزوكي", "Suzuki", "سويفت:Swift فيتارا:Vitara جيمني:Jimny"),
    ("إيسوزو", "Isuzu", "دي_ماكس:D-Max"),
]


def seed_base(db: Session) -> None:
    for ar, en, models in CARS:
        make = db.scalar(select(Make).where(Make.name_en == en))
        if not make:
            make = Make(name_ar=ar, name_en=en)
            db.add(make)
            db.flush()
        have = set(db.scalars(select(CarModel.name_en).where(CarModel.make_id == make.id)))
        for item in models.split():
            m_ar, m_en = (x.replace("_", " ") for x in item.split(":"))
            if m_en not in have:
                db.add(CarModel(make_id=make.id, name_ar=m_ar, name_en=m_en))
    source = "قائمة اكشفلي الأساسية"
    have = set(db.scalars(select(Part.part_type).where(Part.source == source)))
    for key, (ar, en, local, category) in kb.PART_TYPES.items():
        if key not in have:
            p = Part(category=category, part_type=key, name_ar=ar, name_en=en, local_names=local, alt_numbers=[], source=source, source_version=kb.KB_VERSION, status="approved", created_by=None)
            refresh_search(p)
            db.add(p)
    db.commit()


# أسماء وأسعار وأرقام افتراضية بالكامل، وتظهر في الواجهة بعلامة «تجريبي»
_DEMO_SELLERS = [
    ("0910000001", "merchant", "تاجر أ (تجريبي)", "طريق المطار", []),
    ("0910000002", "merchant", "تاجر ب (تجريبي)", "سوق الجمعة", []),
    ("0910000003", "merchant", "تاجر ج (تجريبي)", "عين زارة", ["engine", "cooling", "brakes"]),
    ("0910000004", "supplier", "مورد الجملة (تجريبي)", "الكريمية", []),
    ("0910000005", "workshop", "ورشة أ (تجريبية)", "السراج", ["engine", "computer", "cooling"]),
    ("0910000006", "workshop", "ورشة ب (تجريبية)", "تاجوراء", ["brakes", "suspension"]),
    ("0910000007", "workshop", "ورشة ج (تجريبية)", "جنزور", ["electric", "ac", "computer"]),
]
_DEMO_PARTS = [
    ("serpentine_belt", "سير ملحقات 1.6 لتر", "Elantra", 2011, 2015, "1.6", [(0, 65, "alternative", 8, 0), (1, 85, "alternative", 3, 2), (2, 110, "original", 2, 1), (3, 48, "alternative", 60, 1)]),
    ("belt_tensioner", "شداد سير 1.6 لتر", "Elantra", 2011, 2015, "1.6", [(0, 140, "alternative", 4, 1), (2, 230, "original", 1, 9)]),
    ("brake_pads", "فحمات فرامل أمامية", "Elantra", 2011, 2015, None, [(1, 90, "alternative", 10, 0), (2, 160, "original", 4, 3)]),
    ("spark_plug", "طقم شمعات إشعال 4 قطع", "Elantra", 2011, 2015, "1.6", [(0, 75, "alternative", 12, 1), (2, 145, "original", 5, 0)]),
    ("ignition_coil", "ملف إشعال", "Cerato", 2010, 2013, "1.6", [(0, 95, "alternative", 6, 2), (1, 40, "used", 3, 4)]),
    ("thermostat", "ثرموستات", "Corolla", 2008, 2013, None, [(2, 70, "alternative", 7, 1)]),
    ("radiator", "مبرّد ماء", "Corolla", 2008, 2013, "1.6", [(2, 420, "alternative", 2, 5), (1, 250, "used", 1, 8)]),
    ("air_filter", "فلتر هواء", "Corolla", 2008, 2013, None, [(0, 25, "alternative", 30, 0), (3, 14, "alternative", 200, 0)]),
    ("shock_absorber", "ممتص صدمات أمامي", "Lancer", 2008, 2015, None, [(1, 280, "alternative", 4, 2)]),
    ("wheel_bearing", "رمان عجلة أمامي", "Golf", 2009, 2012, None, [(0, 150, "alternative", 5, 3)]),
    ("battery", "بطارية 60 أمبير", None, 0, 0, None, [(0, 310, "original", 9, 0), (1, 270, "alternative", 6, 1)]),
]


def seed_demo(db: Session, password: str) -> None:
    if db.scalar(select(Business.id).where(Business.is_demo)):
        raise SystemExit("البيانات التجريبية موجودة. احذفها أولاً بالأمر remove-demo")
    seed_base(db)
    hashed = hash_password(password)
    shops = []
    for phone, kind, name, area, spec in _DEMO_SELLERS:
        u = User(name=name, phone=phone, password_hash=hashed, role=kind, city="طرابلس")
        b = Business(owner=u, kind=kind, name=name, city="طرابلس", area=area, phone=phone, hours="السبت إلى الخميس، 9:00 إلى 18:00", description="نشاط افتراضي لعرض المنصة فقط.",
                     return_policy="إرجاع خلال 3 أيام إذا لم تُركّب القطعة (مثال)." if kind != "workshop" else None, specialties=spec, status="approved", is_demo=True)
        db.add(b)
        shops.append(b)
    db.add(User(name="عميل تجريبي", phone="0910000009", password_hash=hashed, role="customer", city="طرابلس"))
    db.flush()
    for i, (pt, name, model, y1, y2, engine, offers) in enumerate(_DEMO_PARTS, 1):
        ar, en, local, category = kb.PART_TYPES[pt]
        p = Part(category=category, part_type=pt, name_ar=name, name_en=en, local_names=local, alt_numbers=[], oem_number=f"DEMO-{i:04d}", source="بيانات عرض افتراضية", status="approved", is_demo=True)
        if model:
            m = db.scalar(select(CarModel).where(CarModel.name_en == model))
            p.fitments = [Fitment(model_id=m.id, year_from=y1, year_to=y2, engine=engine, source="بيانات عرض افتراضية", confirmed=True)]
        refresh_search(p)
        db.add(p)
        db.flush()
        for shop, price, cond, qty, age in offers:
            db.add(Offer(business_id=shops[shop].id, part_id=p.id, price=Decimal(price), condition=cond, quantity=qty, warranty="7 أيام (مثال)" if cond != "used" else None,
                         confirmed_at=now() - timedelta(days=age, hours=2)))
    db.commit()


def remove_demo(db: Session) -> None:
    db.execute(delete(Part).where(Part.is_demo))
    db.execute(delete(User).where(User.id.in_(select(Business.owner_id).where(Business.is_demo))))
    db.execute(delete(User).where(User.phone == "0910000009", User.name == "عميل تجريبي"))
    db.commit()
