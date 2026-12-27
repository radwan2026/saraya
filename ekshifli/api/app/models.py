import uuid
from datetime import date, datetime
from decimal import Decimal

from sqlalchemy import (
    JSON,
    CheckConstraint,
    Date,
    DateTime,
    ForeignKey,
    Index,
    Numeric,
    String,
    Text,
    UniqueConstraint,
    func,
)
from sqlalchemy.dialects.postgresql import ARRAY
from sqlalchemy.orm import Mapped, mapped_column, relationship

from .db import Base

TS = DateTime(timezone=True)
Money = Numeric(12, 2)


def created():
    return mapped_column(TS, server_default=func.now())


def fk(target: str, ondelete: str = "CASCADE", **kw):
    return mapped_column(ForeignKey(target, ondelete=ondelete), index=True, **kw)


class User(Base):
    __tablename__ = "users"
    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(80))
    phone: Mapped[str] = mapped_column(String(20), unique=True)
    password_hash: Mapped[str] = mapped_column(String(200))
    role: Mapped[str] = mapped_column(String(12), default="customer")  # customer|merchant|supplier|workshop|admin
    status: Mapped[str] = mapped_column(String(12), default="active")  # active|suspended
    city: Mapped[str | None] = mapped_column(String(40))
    created_at: Mapped[datetime] = created()
    business: Mapped["Business | None"] = relationship(back_populates="owner", uselist=False)


class LoginSession(Base):
    __tablename__ = "sessions"
    token_hash: Mapped[str] = mapped_column(String(64), primary_key=True)
    user_id: Mapped[int] = fk("users.id")
    expires_at: Mapped[datetime] = mapped_column(TS)
    user: Mapped[User] = relationship()


class Make(Base):
    __tablename__ = "makes"
    id: Mapped[int] = mapped_column(primary_key=True)
    name_ar: Mapped[str] = mapped_column(String(60))
    name_en: Mapped[str] = mapped_column(String(60), unique=True)
    models: Mapped[list["CarModel"]] = relationship(back_populates="make", order_by="CarModel.name_en")


class CarModel(Base):
    __tablename__ = "car_models"
    __table_args__ = (UniqueConstraint("make_id", "name_en"),)
    id: Mapped[int] = mapped_column(primary_key=True)
    make_id: Mapped[int] = fk("makes.id")
    name_ar: Mapped[str] = mapped_column(String(60))
    name_en: Mapped[str] = mapped_column(String(60))
    make: Mapped[Make] = relationship(back_populates="models")


class Vehicle(Base):
    __tablename__ = "vehicles"
    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = fk("users.id")
    model_id: Mapped[int] = fk("car_models.id", "RESTRICT")
    year: Mapped[int]
    engine: Mapped[str | None] = mapped_column(String(30))
    trim: Mapped[str | None] = mapped_column(String(40))
    vin: Mapped[str | None] = mapped_column(String(17))
    mileage: Mapped[int | None]
    nickname: Mapped[str | None] = mapped_column(String(40))
    created_at: Mapped[datetime] = created()
    model: Mapped[CarModel] = relationship()


class MaintenanceRecord(Base):
    __tablename__ = "maintenance_records"
    id: Mapped[int] = mapped_column(primary_key=True)
    vehicle_id: Mapped[int] = fk("vehicles.id")
    done_on: Mapped[date] = mapped_column(Date)
    title: Mapped[str] = mapped_column(String(120))
    mileage: Mapped[int | None]
    cost: Mapped[Decimal | None] = mapped_column(Money)
    notes: Mapped[str | None] = mapped_column(Text)
    next_due_on: Mapped[date | None] = mapped_column(Date)
    next_due_mileage: Mapped[int | None]
    reminded: Mapped[bool] = mapped_column(default=False)
    vehicle: Mapped[Vehicle] = relationship()


class Business(Base):
    __tablename__ = "businesses"
    id: Mapped[int] = mapped_column(primary_key=True)
    owner_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), unique=True)
    kind: Mapped[str] = mapped_column(String(12), index=True)  # merchant|supplier|workshop
    name: Mapped[str] = mapped_column(String(100))
    city: Mapped[str] = mapped_column(String(40), index=True)
    area: Mapped[str | None] = mapped_column(String(60))
    address: Mapped[str | None] = mapped_column(String(200))
    lat: Mapped[float | None]
    lng: Mapped[float | None]
    phone: Mapped[str] = mapped_column(String(20))
    whatsapp: Mapped[str | None] = mapped_column(String(20))
    hours: Mapped[str | None] = mapped_column(String(200))
    description: Mapped[str | None] = mapped_column(Text)
    return_policy: Mapped[str | None] = mapped_column(Text)
    specialties: Mapped[list[str]] = mapped_column(ARRAY(String), default=list)
    status: Mapped[str] = mapped_column(String(12), default="pending", index=True)  # pending|approved|rejected|suspended
    status_note: Mapped[str | None] = mapped_column(String(300))
    plan_fee: Mapped[Decimal | None] = mapped_column(Money)
    plan_until: Mapped[date | None] = mapped_column(Date)
    api_key_hash: Mapped[str | None] = mapped_column(String(64), unique=True)
    api_allowed: Mapped[bool] = mapped_column(default=False)
    is_demo: Mapped[bool] = mapped_column(default=False)
    created_at: Mapped[datetime] = created()
    owner: Mapped[User] = relationship(back_populates="business")


class Part(Base):
    __tablename__ = "parts"
    __table_args__ = (Index("ix_parts_numbers", "numbers", postgresql_using="gin"),)
    id: Mapped[int] = mapped_column(primary_key=True)
    category: Mapped[str] = mapped_column(String(20), index=True)
    part_type: Mapped[str | None] = mapped_column(String(40), index=True)  # يربط القطعة بمحرك التشخيص
    name_ar: Mapped[str] = mapped_column(String(120))
    name_en: Mapped[str | None] = mapped_column(String(120))
    local_names: Mapped[list[str]] = mapped_column(ARRAY(String), default=list)
    manufacturer: Mapped[str | None] = mapped_column(String(80))
    oem_number: Mapped[str | None] = mapped_column(String(60))
    alt_numbers: Mapped[list[str]] = mapped_column(ARRAY(String), default=list)
    numbers: Mapped[list[str]] = mapped_column(ARRAY(String), default=list)  # كل الأرقام بعد التوحيد
    search_text: Mapped[str] = mapped_column(Text, default="")
    description: Mapped[str | None] = mapped_column(Text)
    source: Mapped[str] = mapped_column(String(120), default="")
    source_version: Mapped[str | None] = mapped_column(String(40))
    status: Mapped[str] = mapped_column(String(12), default="pending", index=True)  # pending|approved|rejected
    created_by: Mapped[int | None] = fk("businesses.id", "SET NULL", nullable=True)
    is_demo: Mapped[bool] = mapped_column(default=False)
    created_at: Mapped[datetime] = created()
    fitments: Mapped[list["Fitment"]] = relationship(cascade="all, delete-orphan", back_populates="part")


class Fitment(Base):
    __tablename__ = "fitments"
    id: Mapped[int] = mapped_column(primary_key=True)
    part_id: Mapped[int] = fk("parts.id")
    model_id: Mapped[int] = fk("car_models.id")
    year_from: Mapped[int]
    year_to: Mapped[int]
    engine: Mapped[str | None] = mapped_column(String(30))
    trim: Mapped[str | None] = mapped_column(String(40))
    source: Mapped[str] = mapped_column(String(120))
    confirmed: Mapped[bool] = mapped_column(default=False)
    part: Mapped[Part] = relationship(back_populates="fitments")
    model: Mapped[CarModel] = relationship()


class Offer(Base):
    __tablename__ = "offers"
    __table_args__ = (CheckConstraint("price > 0"), CheckConstraint("quantity >= 0"))
    id: Mapped[int] = mapped_column(primary_key=True)
    business_id: Mapped[int] = fk("businesses.id")
    part_id: Mapped[int] = fk("parts.id")
    sku: Mapped[str | None] = mapped_column(String(60))
    price: Mapped[Decimal] = mapped_column(Money)
    condition: Mapped[str] = mapped_column(String(12))  # original|alternative|used
    brand: Mapped[str | None] = mapped_column(String(80))
    quantity: Mapped[int] = mapped_column(default=0)
    warranty: Mapped[str | None] = mapped_column(String(120))
    price_source: Mapped[str] = mapped_column(String(12), default="manual")  # manual|file|api
    image: Mapped[str | None] = mapped_column(String(60))
    status: Mapped[str] = mapped_column(String(12), default="active")  # active|hidden|blocked
    sponsored: Mapped[bool] = mapped_column(default=False)
    confirmed_at: Mapped[datetime] = mapped_column(TS, server_default=func.now(), index=True)
    reminded_at: Mapped[datetime | None] = mapped_column(TS)
    created_at: Mapped[datetime] = created()
    business: Mapped[Business] = relationship()
    part: Mapped[Part] = relationship()


class Case(Base):
    __tablename__ = "cases"
    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    user_id: Mapped[int | None] = fk("users.id", nullable=True)
    guest_hash: Mapped[str | None] = mapped_column(String(64), index=True)
    vehicle_id: Mapped[int | None] = fk("vehicles.id", "SET NULL", nullable=True)
    vehicle: Mapped[dict] = mapped_column(JSON)
    methods: Mapped[list[str]] = mapped_column(ARRAY(String), default=list)
    description: Mapped[str] = mapped_column(Text, default="")
    codes: Mapped[list[str]] = mapped_column(ARRAY(String), default=list)
    lights: Mapped[list[str]] = mapped_column(ARRAY(String), default=list)
    symptoms: Mapped[list[str]] = mapped_column(ARRAY(String), default=list)
    flags: Mapped[list[str]] = mapped_column(ARRAY(String), default=list)
    answers: Mapped[dict] = mapped_column(JSON, default=dict)
    messages: Mapped[list] = mapped_column(JSON, default=list)
    status: Mapped[str] = mapped_column(String(12), default="open", index=True)  # open|reported|confirmed
    report: Mapped[dict | None] = mapped_column(JSON)
    urgency: Mapped[str | None] = mapped_column(String(12))
    consent_training: Mapped[bool] = mapped_column(default=False)
    # تدقيق الإدارة قبل دخول الحالة قاعدة الحالات الموثقة
    audit_status: Mapped[str] = mapped_column(String(12), default="none")  # none|pending|accepted|rejected
    confirmed_cause: Mapped[str | None] = mapped_column(String(40))
    created_at: Mapped[datetime] = created()
    media: Mapped[list["Media"]] = relationship(cascade="all, delete-orphan", order_by="Media.created_at")


class Media(Base):
    __tablename__ = "media"
    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    case_id: Mapped[uuid.UUID] = fk("cases.id")
    kind: Mapped[str] = mapped_column(String(8))  # image|audio
    mime: Mapped[str] = mapped_column(String(30))
    size: Mapped[int]
    filename: Mapped[str] = mapped_column(String(60))
    analysis: Mapped[dict] = mapped_column(JSON, default=dict)
    expires_at: Mapped[datetime] = mapped_column(TS, index=True)
    created_at: Mapped[datetime] = created()


class QuoteRequest(Base):
    __tablename__ = "quote_requests"
    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = fk("users.id")
    part_id: Mapped[int | None] = fk("parts.id", "SET NULL", nullable=True)
    case_id: Mapped[uuid.UUID | None] = fk("cases.id", "SET NULL", nullable=True)
    part_text: Mapped[str] = mapped_column(String(200))
    category: Mapped[str | None] = mapped_column(String(20))
    vehicle: Mapped[dict] = mapped_column(JSON)
    note: Mapped[str | None] = mapped_column(Text)
    city: Mapped[str] = mapped_column(String(40), index=True)
    status: Mapped[str] = mapped_column(String(12), default="open")  # open|ordered|closed
    created_at: Mapped[datetime] = created()
    quotes: Mapped[list["Quote"]] = relationship(order_by="Quote.price")
    user: Mapped[User] = relationship()


class Quote(Base):
    __tablename__ = "quotes"
    __table_args__ = (UniqueConstraint("request_id", "business_id"), CheckConstraint("price > 0"))
    id: Mapped[int] = mapped_column(primary_key=True)
    request_id: Mapped[int] = fk("quote_requests.id")
    business_id: Mapped[int] = fk("businesses.id")
    price: Mapped[Decimal] = mapped_column(Money)
    condition: Mapped[str] = mapped_column(String(12))
    brand: Mapped[str | None] = mapped_column(String(80))
    part_number: Mapped[str | None] = mapped_column(String(60))
    fit_confirmed: Mapped[bool] = mapped_column(default=False)
    warranty: Mapped[str | None] = mapped_column(String(120))
    note: Mapped[str | None] = mapped_column(Text)
    valid_until: Mapped[date] = mapped_column(Date)
    created_at: Mapped[datetime] = created()
    business: Mapped[Business] = relationship()
    request: Mapped[QuoteRequest] = relationship(back_populates="quotes")


class Order(Base):
    __tablename__ = "orders"
    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = fk("users.id")
    business_id: Mapped[int] = fk("businesses.id")
    offer_id: Mapped[int | None] = fk("offers.id", "SET NULL", nullable=True)
    quote_id: Mapped[int | None] = fk("quotes.id", "SET NULL", nullable=True)
    case_id: Mapped[uuid.UUID | None] = fk("cases.id", "SET NULL", nullable=True)
    part_name: Mapped[str] = mapped_column(String(200))
    condition: Mapped[str] = mapped_column(String(12))
    price: Mapped[Decimal] = mapped_column(Money)
    quantity: Mapped[int] = mapped_column(default=1)
    vehicle: Mapped[dict | None] = mapped_column(JSON)
    note: Mapped[str | None] = mapped_column(Text)
    # pending|confirmed|ready|completed|rejected|cancelled|return_requested|returned
    status: Mapped[str] = mapped_column(String(20), default="pending", index=True)
    fit_status: Mapped[str] = mapped_column(String(12), default="unknown")  # unknown|confirmed|mismatch
    status_reason: Mapped[str | None] = mapped_column(String(300))
    commission: Mapped[Decimal] = mapped_column(Money, default=0)
    created_at: Mapped[datetime] = created()
    completed_at: Mapped[datetime | None] = mapped_column(TS)
    business: Mapped[Business] = relationship()
    user: Mapped[User] = relationship()


class Booking(Base):
    __tablename__ = "bookings"
    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = fk("users.id")
    business_id: Mapped[int] = fk("businesses.id")
    case_id: Mapped[uuid.UUID | None] = fk("cases.id", "SET NULL", nullable=True)
    vehicle_id: Mapped[int | None] = fk("vehicles.id", "SET NULL", nullable=True)
    share_case: Mapped[bool] = mapped_column(default=False)
    vehicle: Mapped[dict | None] = mapped_column(JSON)
    complaint: Mapped[str] = mapped_column(Text)
    preferred_at: Mapped[datetime] = mapped_column(TS)
    status: Mapped[str] = mapped_column(String(12), default="requested", index=True)
    # requested|confirmed|inspecting|completed|rejected|cancelled
    status_reason: Mapped[str | None] = mapped_column(String(300))
    result_cause: Mapped[str | None] = mapped_column(String(40))  # مفتاح من قاعدة المعرفة أو other
    result_text: Mapped[str | None] = mapped_column(Text)
    replaced_parts: Mapped[str | None] = mapped_column(Text)
    cost: Mapped[Decimal | None] = mapped_column(Money)
    customer_confirmed: Mapped[bool | None]
    commission: Mapped[Decimal] = mapped_column(Money, default=0)
    created_at: Mapped[datetime] = created()
    completed_at: Mapped[datetime | None] = mapped_column(TS)
    business: Mapped[Business] = relationship()
    user: Mapped[User] = relationship()
    case: Mapped[Case | None] = relationship()


class Review(Base):
    __tablename__ = "reviews"
    __table_args__ = (
        UniqueConstraint("booking_id"),
        UniqueConstraint("order_id"),
        CheckConstraint("rating between 1 and 5"),
    )
    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = fk("users.id")
    business_id: Mapped[int] = fk("businesses.id")
    booking_id: Mapped[int | None] = mapped_column(ForeignKey("bookings.id", ondelete="CASCADE"))
    order_id: Mapped[int | None] = mapped_column(ForeignKey("orders.id", ondelete="CASCADE"))
    rating: Mapped[int]
    comment: Mapped[str | None] = mapped_column(Text)
    created_at: Mapped[datetime] = created()
    user: Mapped[User] = relationship()


class Report(Base):
    __tablename__ = "reports"
    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int | None] = fk("users.id", "SET NULL", nullable=True)
    kind: Mapped[str] = mapped_column(String(24), index=True)
    target_type: Mapped[str] = mapped_column(String(12))  # offer|business|case|order|booking
    target_id: Mapped[str] = mapped_column(String(40))
    text: Mapped[str] = mapped_column(Text)
    status: Mapped[str] = mapped_column(String(12), default="open", index=True)  # open|resolved|dismissed
    resolution: Mapped[str | None] = mapped_column(Text)
    created_at: Mapped[datetime] = created()


class Notification(Base):
    __tablename__ = "notifications"
    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = fk("users.id")
    text: Mapped[str] = mapped_column(String(300))
    link: Mapped[str | None] = mapped_column(String(120))
    read: Mapped[bool] = mapped_column(default=False)
    created_at: Mapped[datetime] = created()


class AuditLog(Base):
    __tablename__ = "audit_logs"
    id: Mapped[int] = mapped_column(primary_key=True)
    actor_id: Mapped[int | None] = fk("users.id", "SET NULL", nullable=True)
    action: Mapped[str] = mapped_column(String(60), index=True)
    target: Mapped[str | None] = mapped_column(String(80))
    detail: Mapped[dict] = mapped_column(JSON, default=dict)
    created_at: Mapped[datetime] = created()


class Setting(Base):
    __tablename__ = "settings"
    key: Mapped[str] = mapped_column(String(40), primary_key=True)
    value: Mapped[int]
