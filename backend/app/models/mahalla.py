import enum
import uuid
from datetime import datetime, timezone

from sqlalchemy import JSON, Boolean, Column, DateTime, Enum, Float, ForeignKey, Integer, String, Table, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base


def _uuid() -> str:
    return str(uuid.uuid4())


class TerritoryColor(str, enum.Enum):
    RED = "RED"
    YELLOW = "YELLOW"
    GREEN = "GREEN"


class VerificationStatus(str, enum.Enum):
    """Data-verification lifecycle for mahalla/inspector records."""
    UNVERIFIED = "UNVERIFIED"
    PENDING_REVIEW = "PENDING_REVIEW"
    VERIFIED = "VERIFIED"
    OUTDATED = "OUTDATED"
    REJECTED = "REJECTED"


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
    latitude: Mapped[float | None] = mapped_column(Float, nullable=True)
    longitude: Mapped[float | None] = mapped_column(Float, nullable=True)
    official_address: Mapped[str | None] = mapped_column(String(500), nullable=True)
    chairman_name: Mapped[str | None] = mapped_column(String(255), nullable=True)
    official_phone: Mapped[str | None] = mapped_column(String(50), nullable=True)
    official_email: Mapped[str | None] = mapped_column(String(255), nullable=True)
    working_hours: Mapped[str | None] = mapped_column(String(255), nullable=True)
    public_services: Mapped[list] = mapped_column(JSON, default=list, nullable=False)
    official_color: Mapped[str | None] = mapped_column(String(10), nullable=True)
    official_note: Mapped[str | None] = mapped_column(Text, nullable=True)
    status: Mapped[VerificationStatus] = mapped_column(
        Enum(VerificationStatus, name="verification_status", native_enum=False, length=20),
        default=VerificationStatus.UNVERIFIED, nullable=False, index=True,
    )
    last_verified_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    information_source: Mapped[str | None] = mapped_column(String(500), nullable=True)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc), nullable=False)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc), onupdate=lambda: datetime.now(timezone.utc), nullable=False)

    district = relationship("District", backref="mahallas")
    contacts = relationship("MahallaContact", back_populates="mahalla", cascade="all, delete-orphan", order_by="MahallaContact.sort_order")
    assessments = relationship("TerritoryAssessment", back_populates="mahalla", order_by="TerritoryAssessment.created_at")
    inspectors = relationship(
        "PreventionInspector",
        secondary="inspector_mahallas",
        back_populates="mahallas",
    )


inspector_mahallas = Table(
    "inspector_mahallas",
    Base.metadata,
    # inspector may cover several mahallas; a mahalla may have several inspectors
    Column("inspector_id", String(36), ForeignKey("prevention_inspectors.id", ondelete="CASCADE"), primary_key=True),
    Column("mahalla_id", String(36), ForeignKey("mahallas.id", ondelete="CASCADE"), primary_key=True),
    Column("created_at", DateTime(timezone=True), default=lambda: datetime.now(timezone.utc), nullable=False),
)


class PreventionInspector(Base):
    """Prevention inspector (inspector preventiv) — official service contact only.

    Personal data is never stored here: only work phone/email, office address
    and reception schedule that are approved for publication.
    """

    __tablename__ = "prevention_inspectors"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_uuid)
    full_name: Mapped[str] = mapped_column(String(255), nullable=False)
    photo_url: Mapped[str | None] = mapped_column(String(1000), nullable=True)
    position: Mapped[str | None] = mapped_column(String(255), nullable=True)
    official_work_phone: Mapped[str | None] = mapped_column(String(50), nullable=True)
    official_work_email: Mapped[str | None] = mapped_column(String(255), nullable=True)
    office_address: Mapped[str | None] = mapped_column(String(500), nullable=True)
    reception_schedule: Mapped[str | None] = mapped_column(String(255), nullable=True)
    responsibilities: Mapped[str | None] = mapped_column(Text, nullable=True)
    appointment_information: Mapped[str | None] = mapped_column(Text, nullable=True)
    status: Mapped[VerificationStatus] = mapped_column(
        Enum(VerificationStatus, name="inspector_verification_status", native_enum=False, length=20),
        default=VerificationStatus.UNVERIFIED, nullable=False, index=True,
    )
    last_verified_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc), nullable=False)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc), onupdate=lambda: datetime.now(timezone.utc), nullable=False)

    mahallas = relationship("Mahalla", secondary=inspector_mahallas, back_populates="inspectors")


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
