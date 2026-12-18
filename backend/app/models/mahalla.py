import enum
import uuid
from datetime import datetime, timezone

from sqlalchemy import JSON, Boolean, DateTime, Enum, ForeignKey, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base


def _uuid() -> str:
    return str(uuid.uuid4())


class TerritoryColor(str, enum.Enum):
    RED = "RED"
    YELLOW = "YELLOW"
    GREEN = "GREEN"


class ContactKind(str, enum.Enum):
    PREVENTION_INSPECTOR = "PREVENTION_INSPECTOR"
    SEVEN_CONTACT = "SEVEN_CONTACT"
    SERVICE = "SERVICE"
    OTHER = "OTHER"


class AssessmentStatus(str, enum.Enum):
    PENDING = "PENDING"
    VERIFIED = "VERIFIED"
    REJECTED = "REJECTED"


class Mahalla(Base):
    __tablename__ = "mahallas"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_uuid)
    name: Mapped[str] = mapped_column(String(255), nullable=False)
    district_id: Mapped[str] = mapped_column(String(36), ForeignKey("districts.id", ondelete="CASCADE"), index=True, nullable=False)
    region: Mapped[str | None] = mapped_column(String(255), nullable=True)
    # GeoJSON Polygon or MultiPolygon geometry — verified boundaries only.
    geometry: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    official_color: Mapped[str | None] = mapped_column(String(10), nullable=True)
    official_note: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc), nullable=False)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc), onupdate=lambda: datetime.now(timezone.utc), nullable=False)

    district = relationship("District", backref="mahallas")
    contacts = relationship("MahallaContact", back_populates="mahalla", cascade="all, delete-orphan", order_by="MahallaContact.sort_order")
    assessments = relationship("TerritoryAssessment", back_populates="mahalla", order_by="TerritoryAssessment.created_at")


class MahallaContact(Base):
    __tablename__ = "mahalla_contacts"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_uuid)
    mahalla_id: Mapped[str] = mapped_column(String(36), ForeignKey("mahallas.id", ondelete="CASCADE"), index=True, nullable=False)
    kind: Mapped[ContactKind] = mapped_column(Enum(ContactKind, name="contact_kind", native_enum=False, length=30), nullable=False)
    name: Mapped[str] = mapped_column(String(255), nullable=False)
    title: Mapped[str | None] = mapped_column(String(255), nullable=True)
    phone: Mapped[str | None] = mapped_column(String(50), nullable=True)
    address: Mapped[str | None] = mapped_column(String(500), nullable=True)
    hours: Mapped[str | None] = mapped_column(String(255), nullable=True)
    is_verified: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    sort_order: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc), nullable=False)

    mahalla = relationship("Mahalla", back_populates="contacts")


class TerritoryAssessment(Base):
    """Officer-submitted territory assessment. Rows are never deleted —
    history is immutable; admin actions only change status/is_current."""

    __tablename__ = "territory_assessments"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_uuid)
    mahalla_id: Mapped[str] = mapped_column(String(36), ForeignKey("mahallas.id", ondelete="CASCADE"), index=True, nullable=False)
    officer_id: Mapped[str] = mapped_column(String(36), ForeignKey("users.id", ondelete="CASCADE"), index=True, nullable=False)
    color: Mapped[str] = mapped_column(String(10), nullable=False)  # RED | YELLOW | GREEN
    explanation: Mapped[str] = mapped_column(Text, nullable=False)
    problems: Mapped[list] = mapped_column(JSON, default=list, nullable=False)
    photo_urls: Mapped[list] = mapped_column(JSON, default=list, nullable=False)
    status: Mapped[AssessmentStatus] = mapped_column(
        Enum(AssessmentStatus, name="assessment_status", native_enum=False, length=20),
        default=AssessmentStatus.PENDING,
        nullable=False,
    )
    is_current: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc), nullable=False)

    mahalla = relationship("Mahalla", back_populates="assessments")
    officer = relationship("User", foreign_keys=[officer_id])
