import asyncio
import logging
import time
import uuid
from contextlib import asynccontextmanager, suppress

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from sqlalchemy import text

from . import jobs
from .db import SessionLocal
from .routers import admin, auth, cases, deals, market, partner, vehicles

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s %(message)s")
log = logging.getLogger("ekshifli")


@asynccontextmanager
async def lifespan(_: FastAPI):
    task = asyncio.create_task(jobs.loop())
    yield
    task.cancel()
    with suppress(asyncio.CancelledError):
        await task


app = FastAPI(title="اكشفلي API", lifespan=lifespan, docs_url="/api/docs", openapi_url="/api/openapi.json", redoc_url=None)
for r in (auth, vehicles, cases, market, partner, deals, admin):
    app.include_router(r.router)
app.include_router(partner.integrations)


@app.middleware("http")
async def guard(request: Request, call_next):
    # حماية CSRF: المتصفح لا يسمح لموقع آخر بإرسال هذا الترويس دون إذن CORS، ولا نمنحه
    if request.method not in ("GET", "HEAD", "OPTIONS") and not request.url.path.startswith("/api/integrations/") and request.headers.get("x-requested-with") != "ekshifli":
        return JSONResponse({"detail": "طلب غير موثوق"}, 403)
    rid, start = uuid.uuid4().hex[:12], time.perf_counter()
    response = await call_next(request)
    response.headers["X-Request-ID"] = rid
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers.setdefault("Cache-Control", "no-store")
    log.info("%s %s %s %.0fms %s", request.method, request.url.path, response.status_code, (time.perf_counter() - start) * 1000, rid)
    return response


_LABELS = {"name": "الاسم", "phone": "الهاتف", "password": "كلمة المرور", "new": "كلمة المرور الجديدة", "price": "السعر", "quantity": "الكمية", "year": "السنة", "vin": "رقم الهيكل",
           "text": "النص", "complaint": "وصف المشكلة", "city": "المدينة", "preferred_at": "الموعد", "rating": "التقييم", "condition": "الحالة", "title": "العنوان", "done_on": "التاريخ",
           "cost": "التكلفة", "mileage": "العداد", "part_text": "اسم القطعة", "source": "المصدر", "description": "الوصف", "resolution": "الرد", "model_id": "الموديل"}


def _explain(err: dict) -> str:
    field = _LABELS.get(str(err["loc"][-1]), str(err["loc"][-1]))
    ctx = err.get("ctx", {})
    if err["type"] == "value_error":
        return str(ctx.get("error", "قيمة غير صالحة"))
    reason = {
        "missing": "مطلوب", "string_too_short": f"قصير، الحد الأدنى {ctx.get('min_length')} أحرف", "string_too_long": f"طويل، الحد الأقصى {ctx.get('max_length')} حرف",
        "greater_than": f"يجب أن يكون أكبر من {ctx.get('gt')}", "greater_than_equal": f"يجب ألا يقل عن {ctx.get('ge')}", "less_than": f"يجب أن يكون أقل من {ctx.get('lt')}",
        "less_than_equal": f"يجب ألا يزيد عن {ctx.get('le')}",
    }.get(err["type"], "قيمة غير صالحة")
    return f"{field}: {reason}"


@app.exception_handler(RequestValidationError)
async def invalid(_: Request, exc: RequestValidationError):
    return JSONResponse({"detail": "، ".join(dict.fromkeys(_explain(e) for e in exc.errors()))}, 422)


@app.exception_handler(Exception)
async def crash(request: Request, exc: Exception):
    log.exception("خطأ غير متوقع في %s", request.url.path, exc_info=exc)
    return JSONResponse({"detail": "حدث خطأ في الخادم. أعد المحاولة بعد قليل"}, 500)


@app.get("/api/health")
def health():
    with SessionLocal() as db:
        db.execute(text("select 1"))
    return {"ok": True}
