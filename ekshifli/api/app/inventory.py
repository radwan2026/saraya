"""إدخال المخزون: ملف أو API. منطق المطابقة والتحقق مشترك بينهما."""

import csv
import io
from dataclasses import dataclass
from decimal import Decimal, InvalidOperation

import openpyxl
from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from .config import MAX_IMPORT_ROWS
from .diagnosis import knowledge as kb
from .diagnosis.text import normalize, normalize_number
from .models import Business, Offer, Part
from .security import now

FIELDS = {
    "name": "اسم القطعة", "number": "رقم القطعة", "price": "السعر", "quantity": "الكمية", "condition": "الحالة", "brand": "الشركة المصنعة", "sku": "رمز المخزون", "warranty": "الضمان",
}
_ALIASES = {
    "name": ["name", "part", "description", "اسم", "القطعه", "الصنف", "البيان"], "number": ["number", "oem", "partno", "part number", "رقم"],
    "price": ["price", "سعر", "ثمن"], "quantity": ["qty", "quantity", "stock", "كميه", "عدد", "مخزون"], "condition": ["condition", "type", "حاله", "نوع", "تصنيف"],
    "brand": ["brand", "manufacturer", "ماركه", "شركه", "مصنع"], "sku": ["sku", "code", "كود", "رمز"], "warranty": ["warranty", "ضمان"],
}
_CONDITIONS = {"original": ["original", "oem", "genuine", "اصلي", "وكاله"], "alternative": ["alternative", "aftermarket", "بديل", "تجاري"], "used": ["used", "مستعمل", "رابش", "روبش"]}


@dataclass
class Row:
    line: int
    name: str
    number: str
    price: Decimal | None
    quantity: int | None
    condition: str | None
    brand: str | None
    sku: str | None
    warranty: str | None
    error: str | None = None
    part: Part | None = None
    action: str = ""


def refresh_search(p: Part) -> None:
    p.numbers = sorted({n for raw in [p.oem_number, *(p.alt_numbers or [])] if raw and (n := normalize_number(raw))})
    p.search_text = normalize(" ".join(filter(None, [p.name_ar, p.name_en, p.manufacturer, p.oem_number, *(p.local_names or []), *(p.alt_numbers or []), kb.CATEGORIES.get(p.category)])))


def read_table(filename: str, data: bytes) -> list[list[str]]:
    if filename.lower().endswith(".xlsx"):
        try:
            wb = openpyxl.load_workbook(io.BytesIO(data), read_only=True, data_only=True)
            rows = []
            for r in wb.worksheets[0].iter_rows(values_only=True, max_col=30):
                rows.append(["" if v is None else str(int(v)) if isinstance(v, float) and v.is_integer() else str(v).strip() for v in r])
                if len(rows) > MAX_IMPORT_ROWS + 1:
                    break
        except Exception as err:  # openpyxl يرفع أنواعاً كثيرة عند تلف الملف
            raise HTTPException(422, "تعذر فتح ملف Excel. احفظه بصيغة xlsx وأعد رفعه") from err
    elif filename.lower().endswith(".csv"):
        for enc in ("utf-8-sig", "cp1256"):
            try:
                text = data.decode(enc)
                break
            except UnicodeDecodeError:
                continue
        else:
            raise HTTPException(422, "ترميز الملف غير معروف. احفظ CSV بترميز UTF-8")
        head = text.split("\n", 1)[0]
        delim = max(",;\t", key=head.count)
        try:
            rows = [[c.strip() for c in r] for r in csv.reader(io.StringIO(text), delimiter=delim)]
        except csv.Error as err:
            raise HTTPException(422, "ملف CSV غير صالح") from err
    else:
        raise HTTPException(422, "الصيغ المقبولة: xlsx وcsv")
    rows = [r for r in rows if any(r)]
    if len(rows) < 2:
        raise HTTPException(422, "الملف لا يحتوي على صفوف بيانات تحت صف العناوين")
    if len(rows) > MAX_IMPORT_ROWS + 1:
        raise HTTPException(422, f"الحد الأقصى {MAX_IMPORT_ROWS} صف في الملف الواحد")
    return rows


def guess_mapping(header: list[str]) -> dict[str, int]:
    out: dict[str, int] = {}
    for f in ("sku", "number", "price", "quantity", "condition", "brand", "warranty", "name"):
        for i, h in enumerate(header):
            if i not in out.values() and any(a in normalize(h) for a in _ALIASES[f]):
                out[f] = i
                break
    return out


def _price(raw: str) -> Decimal | None:
    raw = raw.translate(str.maketrans("٠١٢٣٤٥٦٧٨٩٫", "0123456789.")).replace(",", "")
    raw = "".join(ch for ch in raw if ch.isdigit() or ch in ".-").strip(".")
    try:
        value = Decimal(raw).quantize(Decimal("0.01"))
    except InvalidOperation:
        return None
    return value if 0 < value < 1_000_000 else None


def parse_condition(raw: str) -> str | None:
    t = normalize(raw)
    return next((k for k, words in _CONDITIONS.items() if any(w in t for w in words)), None) if t else None


def parse_rows(table: list[list[str]], mapping: dict[str, int], default_condition: str | None) -> list[Row]:
    out, seen = [], set()
    for i, r in enumerate(table[1:], start=2):
        get = lambda f: r[mapping[f]][:120].strip() if f in mapping and mapping[f] < len(r) else ""  # noqa: B023, E731
        qty_raw = "".join(ch for ch in get("quantity").translate(str.maketrans("٠١٢٣٤٥٦٧٨٩", "0123456789")).split(".")[0] if ch.isdigit() or ch == "-")
        qty = int(qty_raw) if qty_raw.lstrip("-").isdigit() and len(qty_raw) < 7 else None
        cond = parse_condition(get("condition")) or (None if get("condition") else default_condition)
        row = Row(i, get("name"), get("number")[:60], _price(get("price")), qty, cond, get("brand")[:80] or None, get("sku")[:60] or None, get("warranty") or None)
        key = (normalize_number(row.number) or normalize(row.name), row.condition, normalize(row.brand or ""))
        if not row.name and not row.number:
            row.error = "لا يوجد اسم ولا رقم للقطعة"
        elif row.price is None:
            row.error = "السعر غير صالح"
        elif row.quantity is None or row.quantity < 0:
            row.error = "الكمية غير صالحة"
        elif row.condition is None:
            row.error = "الحالة غير معروفة (أصلي، بديل، مستعمل)"
        elif key in seen:
            row.error = "مكرر في الملف"
        seen.add(key)
        out.append(row)
    return out


def match_part(db: Session, number: str, name: str, business: Business) -> Part | None:
    """بالرقم أولاً. الاسم وحده لا يُقبل إلا إذا طابق اسماً واحداً معروفاً بالضبط."""
    visible = (Part.status == "approved") | (Part.created_by == business.id)
    n = normalize_number(number)
    if len(n) >= 4:
        return db.scalar(select(Part).where(Part.numbers.contains([n]), visible, Part.status != "rejected").order_by(Part.status, Part.id))
    if name:
        t = normalize(name)
        rows = [p for p in db.scalars(select(Part).where(Part.search_text.contains(t, autoescape=True), visible, Part.status != "rejected").limit(50))
                if t in {normalize(x) for x in [p.name_ar, p.name_en or "", *p.local_names]}]
        generic = [p for p in rows if not p.numbers] or rows
        return generic[0] if len(generic) == 1 else None
    return None


def plan(db: Session, rows: list[Row], b: Business) -> None:
    for row in rows:
        if row.error:
            continue
        row.part = match_part(db, row.number, row.name, b)
        if not row.part:
            if not row.name:
                row.error = "الرقم غير موجود في الكتالوج، أضف اسم القطعة"
            else:
                row.action = "new_part"
        else:
            row.action = "update" if find_offer(db, b, row.part, row.condition, row.brand, row.sku) else "new_offer"


def find_offer(db: Session, b: Business, part: Part, condition: str, brand: str | None, sku: str | None) -> Offer | None:
    rows = db.scalars(select(Offer).where(Offer.business_id == b.id, Offer.part_id == part.id, Offer.condition == condition)).all()
    return next((o for o in rows if sku and o.sku == sku), None) or next((o for o in rows if normalize(o.brand or "") == normalize(brand or "")), None)


def guess_type(name: str) -> str | None:
    t = normalize(name)
    best = None
    for k, (ar, en, local, _) in kb.PART_TYPES.items():
        for label in [ar, en, *local]:
            n = normalize(label)
            if n and n in t and (best is None or len(n) > best[0]):
                best = (len(n), k)
    return best[1] if best else None


def new_part(db: Session, b: Business, name: str, number: str | None, manufacturer: str | None, category: str | None = None, part_type: str | None = None) -> Part:
    """قطعة يضيفها التاجر تنتظر مراجعة الإدارة قبل ظهورها للعملاء."""
    part_type = part_type or guess_type(name)
    p = Part(category=category or (kb.PART_TYPES[part_type][3] if part_type else "engine"), part_type=part_type, name_ar=name, manufacturer=manufacturer, oem_number=number or None,
             local_names=[], alt_numbers=[], source=f"إدخال التاجر: {b.name}"[:120], status="pending", created_by=b.id, is_demo=b.is_demo)
    refresh_search(p)
    db.add(p)
    db.flush()
    return p


def apply(db: Session, rows: list[Row], b: Business, source: str) -> dict:
    counts = {"new_part": 0, "new_offer": 0, "update": 0, "skipped": 0}
    for row in rows:
        if row.error:
            counts["skipped"] += 1
            continue
        part = row.part or match_part(db, row.number, row.name, b) or new_part(db, b, row.name, row.number, row.brand)
        offer = find_offer(db, b, part, row.condition, row.brand, row.sku)
        if not offer:
            offer = Offer(business_id=b.id, part_id=part.id, condition=row.condition, brand=row.brand, status="active")
            db.add(offer)
        offer.price, offer.quantity, offer.price_source, offer.confirmed_at, offer.reminded_at = row.price, row.quantity, source, now(), None
        offer.sku, offer.warranty = row.sku or offer.sku, row.warranty or offer.warranty
        db.flush()
        counts[row.action] += 1
    return counts
