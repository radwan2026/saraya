"""نقطة تشغيل الخادم في cPanel (Setup Python App) على المسار /api."""

import asyncio
import os
import sys
import threading
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import hosting  # noqa: E402

_apps: dict = {}
_lock = threading.Lock()


def _app():
    # يُنشأ عند أول طلب داخل كل عملية: الخيوط التي تبدأ قبل fork لا تنتقل إلى العمليات الفرعية
    pid = os.getpid()
    if pid not in _apps:
        with _lock:
            if pid not in _apps:
                hosting.load()
                from a2wsgi import ASGIMiddleware

                from app import jobs
                from app.main import app

                wsgi = ASGIMiddleware(app)
                # المهام الدورية: حذف الملفات المنتهية والتذكيرات. قفل القاعدة يمنع تكرارها بين العمليات
                threading.Thread(target=lambda: asyncio.run(jobs.loop()), daemon=True).start()
                _apps[pid] = wsgi
    return _apps[pid]


def application(environ, start_response):
    # الاستضافة تفصل /api عن بقية المسار، ومسارات التطبيق تتضمنه
    path = environ.get("PATH_INFO", "")
    if path != "/api" and not path.startswith("/api/"):
        environ["PATH_INFO"] = "/api" + path
    environ["SCRIPT_NAME"] = ""
    return _app()(environ, start_response)
