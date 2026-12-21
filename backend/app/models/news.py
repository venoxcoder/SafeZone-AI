import enum
import uuid
from datetime import datetime, timezone

from sqlalchemy import DateTime, Enum, Float, ForeignKey, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


def _uuid() -> str:
    return str(uuid.uuid4())


class NewsStatus(str, enum.Enum):
    RAW = "RAW"
    ANALYZED = "ANALYZED"
    PENDING_REVIEW = "PENDING_REVIEW"
    VERIFIED = "VERIFIED"
    REJECTED = "REJECTED"


class NewsCategory(str, enum.Enum):
    ROAD = "ROAD"                       # Yo‘l-transport hodisalari
    FIRE = "FIRE"                       # Yong‘in
    INFRASTRUCTURE = "INFRASTRUCTURE"   # Infratuzilma muammolari
    UNSAFE_AREA = "UNSAFE_AREA"         # Xavfli hududlar
    PUBLIC_ORDER = "PUBLIC_ORDER"       # Jamoat tartibiga oid hodisalar
    NATURAL_DISASTER = "NATURAL_DISASTER"  # Tabiiy ofatlar
    OTHER = "OTHER"                     # Boshqa xavfsizlik hodisalari


class SourceReliability(str, enum.Enum):
    LOW = "LOW"
    MEDIUM = "MEDIUM"
    HIGH = "HIGH"


class NewsEvent(Base):
    """News/intelligence item awaiting or past admin verification.

    Only VERIFIED rows may influence the public district heatmap. AI output is
    stored for transparency (is_safety_related, ai_category, ai_confidence,
    ai_summary) but never auto-verifies.
    """

    __tablename__ = "news_events"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_uuid)
    title: Mapped[str] = mapped_column(String(500), nullable=False)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    source_name: Mapped[str] = mapped_column(String(255), nullable=False)
    source_url: Mapped[str | None] = mapped_column(String(1000), nullable=True)
    source_reliability: Mapped[SourceReliability] = mapped_column(
        Enum(SourceReliability, name="source_reliability", native_enum=False, length=10),
        default=SourceReliability.MEDIUM, nullable=False,
    )
    category: Mapped[NewsCategory] = mapped_column(
        Enum(NewsCategory, name="news_category", native_enum=False, length=20),
        default=NewsCategory.OTHER, nullable=False,
    )
    occurred_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    latitude: Mapped[float | None] = mapped_column(Float, nullable=True)
    longitude: Mapped[float | None] = mapped_column(Float, nullable=True)
    district_id: Mapped[str | None] = mapped_column(String(50), nullable=True, index=True)  # geoBoundaries shapeID
    region_id: Mapped[str | None] = mapped_column(String(50), nullable=True)

    status: Mapped[NewsStatus] = mapped_column(
        Enum(NewsStatus, name="news_status", native_enum=False, length=20),
        default=NewsStatus.RAW, nullable=False, index=True,
    )
    ai_is_safety: Mapped[bool | None] = mapped_column(default=None)
    ai_category: Mapped[str | None] = mapped_column(String(30), nullable=True)
    ai_confidence: Mapped[float | None] = mapped_column(Float, nullable=True)
    ai_summary: Mapped[str | None] = mapped_column(Text, nullable=True)
    dedupe_hash: Mapped[str | None] = mapped_column(String(64), nullable=True, index=True)

    verified_by_id: Mapped[str | None] = mapped_column(String(36), ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    verified_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    reject_reason: Mapped[str | None] = mapped_column(String(500), nullable=True)

    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc), nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        onupdate=lambda: datetime.now(timezone.utc),
    )
