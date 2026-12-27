import re

_DIACRITICS = re.compile(r"[\u064b-\u0652\u0670\u0640]")
_MAP = str.maketrans("أإآٱةىگ٠١٢٣٤٥٦٧٨٩", "ااااهيك0123456789")
_ARTICLE = re.compile(r"\b(?:[وبفك]?ال|لل)(\w{3,})")
_NEG = re.compile(r"(?:^| )(?:مافيش|ما فيش|مافيهاش|ما فيهاش|ما فيها|بدون|لا يوجد|لا توجد|من غير|ما عنديش)(?: \S+)?(?: اي)? ?$")


def normalize(text: str) -> str:
    """يوحّد الكتابة العربية حتى تتطابق الصيغ المختلفة للكلمة نفسها."""
    text = _DIACRITICS.sub("", text.lower()).translate(_MAP)
    return re.sub(r"\s+", " ", re.sub(r"[^\w\s]", " ", text)).strip()


def normalize_number(raw: str) -> str:
    return re.sub(r"[^A-Z0-9]", "", raw.translate(_MAP).upper())


def matches(patterns: list[str], text: str) -> bool:
    """هل يطابق أحد الأنماط النص دون أن يسبقه نفي؟"""
    bare = _ARTICLE.sub(r"\1", text)  # نسخة بلا «ال» التعريف: المطبات ← مطبات
    for t in {text, bare}:
        for p in patterns:
            for m in re.finditer(p, t):
                if not _NEG.search(t[: m.start()]):
                    return True
    return False


def find_codes(text: str) -> list[str]:
    found = re.findall(r"(?<![A-Z0-9])([PBCU])[\s-]?([0-3][0-9A-F]{3})(?![A-Z0-9])", text.translate(_MAP).upper())
    return list(dict.fromkeys(a + b for a, b in found))
