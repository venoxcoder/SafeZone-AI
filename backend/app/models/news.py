import enum
import uuid
from datetime import datetime, timezone

from sqlalchemy import JSON, DateTime, Enum, Float, ForeignKey, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


def _uuid() -> str:
    return str(uuid.uuid4())


class NewsStatus(str, enum.Enum):
    PENDING = "PENDING"                    # awaiting moderation (citizen/employee posts)
    RAW = "RAW"                            # legacy: unprocessed external item
    ANALYZED = "ANALYZED"                  # legacy: AI triage done
    PENDING_REVIEW = "PENDING_REVIEW"      # legacy: queued for admin review
    UNDER_REVIEW = "UNDER_REVIEW"          # employee is reviewing
    VERIFIED = "VERIFIED"
    REJECTED = "REJECTED"
    FALSE_INFORMATION = "FALSE_INFORMATION"
    ARCHIVED = "ARCHIVED"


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


class SourceType(str, enum.Enum):
    CITIZEN = "CITIZEN"
    OFFICER = "OFFICER"
    EXTERNAL = "EXTERNAL"  # news agencies / official sources


FALSE_REASONS = (
    "UNVERIFIED",            # Неподтверждённая информация
    "BAD_LOCATION",          # Недостоверная геолокация
    "FAKE_MEDIA",            # Поддельная фотография или материал
    "DUPLICATE",             # Дубликат существующего происшествия
    "MISLEADING",            # Вводящая в заблуждение информация
    "KNOWINGLY_FALSE",       # Заведомо ложное сообщение
    "OTHER",
)

COMPLAINT_REASONS = (
    "MAYBE_FALSE",           # Информация может быть ложной
    "BAD_LOCATION",          # Неверное местоположение
    "DUPLICATE",             # Дубликат
    "INAPPROPRIATE",         # Неподходящий контент
    "OTHER",
)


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
    false_reason: Mapped[str | None] = mapped_column(String(30), nullable=True)

    # unified incident pipeline fields
    source_type: Mapped[SourceType] = mapped_column(
        Enum(SourceType, name="source_type", native_enum=False, length=10),
        default=SourceType.EXTERNAL, nullable=False,
    )
    author_id: Mapped[str | None] = mapped_column(String(36), ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True)
    author_role: Mapped[str | None] = mapped_column(String(20), nullable=True)
    photos: Mapped[list] = mapped_column(JSON, default=list, nullable=False)
    deleted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    deleted_by_id: Mapped[str | None] = mapped_column(String(36), ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    delete_reason: Mapped[str | None] = mapped_column(String(500), nullable=True)
    archived_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc), nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        onupdate=lambda: datetime.now(timezone.utc),
    )


class NewsComment(Base):
    """Moderation thread on an incident/news item.

    is_internal=True comments are staff-only (officers/admins); citizens never
    see them. Citizens may add public comments while the item is open.
    """

    __tablename__ = "news_comments"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_uuid)
    news_id: Mapped[str] = mapped_column(String(36), ForeignKey("news_events.id", ondelete="CASCADE"), index=True, nullable=False)
    author_id: Mapped[str] = mapped_column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    author_role: Mapped[str] = mapped_column(String(20), nullable=False)
    text: Mapped[str] = mapped_column(Text, nullable=False)
    is_internal: Mapped[bool] = mapped_column(default=False, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc), nullable=False)


class NewsComplaint(Base):
    """User complaint about an incident/news item -> admin moderation queue.

    Complaints never change status or Safety Score by themselves.
    """

    __tablename__ = "news_complaints"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_uuid)
    news_id: Mapped[str] = mapped_column(String(36), ForeignKey("news_events.id", ondelete="CASCADE"), index=True, nullable=False)
    user_id: Mapped[str] = mapped_column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    reason: Mapped[str] = mapped_column(String(30), nullable=False)
    details: Mapped[str | None] = mapped_column(String(1000), nullable=True)
    status: Mapped[str] = mapped_column(String(10), default="OPEN", nullable=False, index=True)
    resolved_by_id: Mapped[str | None] = mapped_column(String(36), ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    resolved_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    resolution: Mapped[str | None] = mapped_column(String(500), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc), nullable=False)
