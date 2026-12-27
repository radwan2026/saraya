"""قراءة أولية لرقم الهيكل: الشركة المصنعة وسنة الموديل المحتملة فقط."""

import re
from datetime import date

_WMI = {
    "KMH": "Hyundai", "KMJ": "Hyundai", "5NP": "Hyundai", "KNA": "Kia", "KNB": "Kia", "KND": "Kia", "JTD": "Toyota", "JTM": "Toyota", "JTE": "Toyota",
    "JTN": "Toyota", "JT2": "Toyota", "4T1": "Toyota", "JN1": "Nissan", "JN8": "Nissan", "1N4": "Nissan", "JHM": "Honda", "1HG": "Honda", "2HG": "Honda",
    "WVW": "Volkswagen", "WV1": "Volkswagen", "WV2": "Volkswagen", "WBA": "BMW", "WBS": "BMW", "WDB": "Mercedes-Benz", "WDD": "Mercedes-Benz", "WDC": "Mercedes-Benz",
    "WAU": "Audi", "WF0": "Ford", "1FA": "Ford", "1FM": "Ford", "1FT": "Ford", "KL1": "Chevrolet", "1G1": "Chevrolet", "VF1": "Renault", "VF3": "Peugeot",
    "VF7": "Citroen", "ZFA": "Fiat", "JMB": "Mitsubishi", "JM1": "Mazda", "JMZ": "Mazda", "W0L": "Opel", "TMB": "Skoda", "VSS": "Seat",
}
_YEARS = "ABCDEFGHJKLMNPRSTVWXY123456789"


def decode_vin(raw: str) -> dict:
    vin = re.sub(r"[\s-]", "", raw).upper()
    if not re.fullmatch(r"[A-HJ-NPR-Z0-9]{17}", vin):
        return {"valid": False, "message": "رقم الهيكل يتكون من 17 حرفاً ورقماً بدون I وO وQ"}
    # الحرف العاشر يتكرر كل 30 سنة، ومعناه إلزامي في أمريكا الشمالية فقط
    years = []
    if vin[9] in _YEARS:
        base = 1980 + _YEARS.index(vin[9])
        years = [y for y in (base, base + 30) if 1990 <= y <= date.today().year + 1]
    return {"valid": True, "make": _WMI.get(vin[:3]), "years": years, "message": "قراءة أولية. أكد الموديل والسنة من كتيب السيارة."}
