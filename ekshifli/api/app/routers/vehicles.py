import re
from datetime import date
from decimal import Decimal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field, field_validator
from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from ..db import get_db
from ..models import CarModel, MaintenanceRecord, Make, User, Vehicle
from ..security import current_user
from ..services import get_or_404, vehicle_snapshot
from ..vin import decode_vin

router = APIRouter(prefix="/api", tags=["السيارات"])


class VehicleIn(BaseModel):
    model_id: int
    year: int = Field(ge=1980, le=date.today().year + 1)
    engine: str | None = Field(None, max_length=30)
    trim: str | None = Field(None, max_length=40)
    vin: str | None = Field(None, max_length=25)
    mileage: int | None = Field(None, ge=0, le=2_000_000)
    nickname: str | None = Field(None, max_length=40)

    @field_validator("vin")
    @classmethod
    def clean_vin(cls, v):
        v = re.sub(r"[\s-]", "", v or "").upper()
        if v and not re.fullmatch(r"[A-HJ-NPR-Z0-9]{17}", v):
            raise ValueError("رقم الهيكل يتكون من 17 حرفاً ورقماً بدون I وO وQ")
        return v or None

    @field_validator("engine", "trim", "nickname")
    @classmethod
    def blank(cls, v):
        return (v or "").strip() or None


class RecordIn(BaseModel):
    done_on: date
    title: str = Field(min_length=2, max_length=120)
    mileage: int | None = Field(None, ge=0, le=2_000_000)
    cost: Decimal | None = Field(None, ge=0, le=1_000_000)
    notes: str | None = Field(None, max_length=1000)
    next_due_on: date | None = None
    next_due_mileage: int | None = Field(None, ge=0, le=2_000_000)


def own_vehicle(vid: int, user: User = Depends(current_user), db: Session = Depends(get_db)) -> Vehicle:
    v = db.get(Vehicle, vid)
    if not v or v.user_id != user.id:
        raise HTTPException(404, "السيارة غير موجودة في كراجك")
    return v


def vehicle_out(db: Session, v: Vehicle) -> dict:
    return vehicle_snapshot(db, vehicle=v) | {"id": v.id, "make_id": v.model.make_id, "mileage": v.mileage, "nickname": v.nickname}


def record_out(r: MaintenanceRecord) -> dict:
    due = bool((r.next_due_on and r.next_due_on <= date.today()) or (r.next_due_mileage and r.vehicle.mileage and r.vehicle.mileage >= r.next_due_mileage))
    return {k: getattr(r, k) for k in ("id", "done_on", "title", "mileage", "cost", "notes", "next_due_on", "next_due_mileage")} | {"due": due}


@router.get("/catalog/makes")
def makes(db: Session = Depends(get_db)):
    rows = db.scalars(select(Make).options(selectinload(Make.models)).order_by(Make.id))
    return [{"id": m.id, "name_ar": m.name_ar, "name_en": m.name_en, "models": [{"id": x.id, "name_ar": x.name_ar, "name_en": x.name_en} for x in m.models]} for m in rows]


@router.get("/catalog/vin/{vin}")
def vin(vin: str):
    return decode_vin(vin)


@router.get("/vehicles")
def list_vehicles(user: User = Depends(current_user), db: Session = Depends(get_db)):
    return [vehicle_out(db, v) for v in db.scalars(select(Vehicle).where(Vehicle.user_id == user.id).order_by(Vehicle.id))]


@router.post("/vehicles", status_code=201)
def add_vehicle(body: VehicleIn, user: User = Depends(current_user), db: Session = Depends(get_db)):
    get_or_404(db, CarModel, body.model_id, "الموديل غير موجود في القائمة")
    v = Vehicle(user_id=user.id, **body.model_dump())
    db.add(v)
    db.commit()
    return vehicle_out(db, v)


@router.get("/vehicles/{vid}")
def get_vehicle(v: Vehicle = Depends(own_vehicle), db: Session = Depends(get_db)):
    records = db.scalars(select(MaintenanceRecord).where(MaintenanceRecord.vehicle_id == v.id).order_by(MaintenanceRecord.done_on.desc())).all()
    return vehicle_out(db, v) | {"records": [record_out(r) for r in records], "total_cost": sum((r.cost or 0 for r in records), Decimal(0))}


@router.put("/vehicles/{vid}")
def edit_vehicle(body: VehicleIn, v: Vehicle = Depends(own_vehicle), db: Session = Depends(get_db)):
    get_or_404(db, CarModel, body.model_id, "الموديل غير موجود في القائمة")
    for k, val in body.model_dump().items():
        setattr(v, k, val)
    db.commit()
    db.refresh(v)
    return vehicle_out(db, v)


@router.delete("/vehicles/{vid}")
def delete_vehicle(v: Vehicle = Depends(own_vehicle), db: Session = Depends(get_db)):
    db.delete(v)
    db.commit()
    return {"ok": True}


@router.post("/vehicles/{vid}/records", status_code=201)
def add_record(body: RecordIn, v: Vehicle = Depends(own_vehicle), db: Session = Depends(get_db)):
    r = MaintenanceRecord(vehicle_id=v.id, **body.model_dump())
    if body.mileage and body.mileage > (v.mileage or 0):
        v.mileage = body.mileage
    db.add(r)
    db.commit()
    return record_out(r)


@router.delete("/vehicles/{vid}/records/{rid}")
def delete_record(rid: int, v: Vehicle = Depends(own_vehicle), db: Session = Depends(get_db)):
    r = db.get(MaintenanceRecord, rid)
    if not r or r.vehicle_id != v.id:
        raise HTTPException(404, "السجل غير موجود")
    db.delete(r)
    db.commit()
    return {"ok": True}
