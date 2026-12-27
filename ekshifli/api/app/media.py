import io
import uuid
from datetime import timedelta

from fastapi import HTTPException, UploadFile
from PIL import Image, ImageOps, UnidentifiedImageError
from sqlalchemy.orm import Session

from . import config
from .models import Media
from .security import now

Image.MAX_IMAGE_PIXELS = 50_000_000


def read_limited(file: UploadFile, limit: int) -> bytes:
    data = file.file.read(limit + 1)
    if len(data) > limit:
        raise HTTPException(413, f"الملف أكبر من الحد المسموح ({limit // 1024 // 1024} ميجابايت)")
    if not data:
        raise HTTPException(422, "الملف فارغ")
    return data


def clean_image(data: bytes) -> bytes:
    """يعيد ترميز الصورة JPEG: يتحقق من نوعها الفعلي ويحذف بيانات الموقع والجهاز (EXIF)."""
    try:
        im = Image.open(io.BytesIO(data), formats=["JPEG", "PNG", "WEBP"])
        im = ImageOps.exif_transpose(im).convert("RGB")
    except (UnidentifiedImageError, OSError, Image.DecompressionBombError, ValueError, SyntaxError) as err:
        raise HTTPException(422, "الصورة غير صالحة. الصيغ المقبولة: JPG وPNG وWebP") from err
    im.thumbnail((1600, 1600))
    out = io.BytesIO()
    im.save(out, "JPEG", quality=85)
    return out.getvalue()


def save(data: bytes, folder: str, ext: str) -> str:
    name = f"{uuid.uuid4().hex}.{ext}"
    path = config.MEDIA_DIR / folder
    path.mkdir(parents=True, exist_ok=True)
    (path / name).write_bytes(data)
    return name


def remove(folder: str, name: str) -> None:
    (config.MEDIA_DIR / folder / name).unlink(missing_ok=True)


def purge_expired(db: Session) -> int:
    expired = db.query(Media).filter(Media.expires_at < now()).all()
    for m in expired:
        remove("cases", m.filename)
        db.delete(m)
    return len(expired)


def expiry(days: int):
    return now() + timedelta(days=days)
