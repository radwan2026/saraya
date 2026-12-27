import os
from pathlib import Path

DATABASE_URL = os.getenv("DATABASE_URL", "postgresql+psycopg://ekshifli:ekshifli@localhost:5432/ekshifli")
MEDIA_DIR = Path(os.getenv("MEDIA_DIR", Path(__file__).resolve().parent.parent / "data" / "media"))
# كوكي الجلسة يُرسل عبر HTTPS فقط ما لم يُعطَّل صراحةً للتطوير المحلي
COOKIE_SECURE = os.getenv("COOKIE_SECURE", "true").lower() == "true"
SESSION_DAYS = 30
AI_MODEL = os.getenv("AI_MODEL", "claude-opus-5-6")
AI_ENABLED = bool(os.getenv("ANTHROPIC_API_KEY"))
RATE_LIMIT_ENABLED = os.getenv("RATE_LIMIT_ENABLED", "true").lower() == "true"

MAX_IMAGE_BYTES = 8 * 1024 * 1024
MAX_AUDIO_BYTES = 4 * 1024 * 1024
MAX_IMPORT_BYTES = 5 * 1024 * 1024
MAX_IMPORT_ROWS = 5000
MAX_MEDIA_PER_CASE = 6

# قيم قابلة للتغيير من لوحة الإدارة (جدول settings)
DEFAULT_SETTINGS = {
    "offer_stale_days": 7,
    "offer_expiry_days": 14,
    "media_ttl_days": 30,
    "commission_parts_pct": 5,
    "commission_booking_pct": 5,
}
