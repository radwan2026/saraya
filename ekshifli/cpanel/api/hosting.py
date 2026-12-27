"""يقرأ settings.env ويجهز متغيرات البيئة قبل تحميل التطبيق."""

import os
from pathlib import Path
from urllib.parse import quote

ROOT = Path(__file__).resolve().parent


def load() -> dict:
    # الاستضافة المشتركة تحد عدد الخيوط، وnumpy يفتح خيطاً لكل نواة ما لم يُقيَّد
    os.environ.setdefault("OPENBLAS_NUM_THREADS", "1")
    values = {}
    for line in (ROOT / "settings.env").read_text(encoding="utf-8-sig").splitlines():
        key, sep, value = line.partition("=")
        if sep and not line.lstrip().startswith("#"):
            values[key.strip()] = value.strip()
    missing = [k for k in ("DB_NAME", "DB_USER", "DB_PASSWORD") if not values.get(k)]
    if missing:
        raise SystemExit("أكمل هذه القيم في settings.env: " + ", ".join(missing))
    user, password, name = (quote(values[k], safe="") for k in ("DB_USER", "DB_PASSWORD", "DB_NAME"))
    host, port = values.get("DB_HOST") or "localhost", values.get("DB_PORT") or "5432"
    os.environ["DATABASE_URL"] = f"postgresql+psycopg://{user}:{password}@{host}:{port}/{name}"
    for key in ("ANTHROPIC_API_KEY", "AI_MODEL", "MEDIA_DIR", "COOKIE_SECURE", "RATE_LIMIT_ENABLED"):
        if values.get(key):
            os.environ[key] = values[key]
    return values
