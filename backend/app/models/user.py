import enum
import uuid
from datetime import datetime, timezone

from sqlalchemy import JSON, DateTime, Enum, ForeignKey, String
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base


def _uuid() -> str:
    return str(uuid.uuid4())


class Role(str, enum.Enum):
    CITIZEN = "CITIZEN"
    OFFICER = "OFFICER"
    ADMIN = "ADMIN"


class User(Base):
    __tablename__ = "users"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_uuid)
    full_name: Mapped[str] = mapped_column(String(255), nullable=False)
    email: Mapped[str] = mapped_column(String(255), unique=True, index=True, nullable=False)
    username: Mapped[str] = mapped_column(String(100), unique=True, index=True, nullable=False)
    password_hash: Mapped[str] = mapped_column(String(255), nullable=False)
    role: Mapped[Role] = mapped_column(Enum(Role, name="user_role", native_enum=False, length=20), default=Role.CITIZEN, nullable=False)
    is_active: Mapped[bool] = mapped_column(default=True, nullable=False)
    home_mahalla_id: Mapped[str | None] = mapped_column(String(36), ForeignKey("mahallas.id", ondelete="SET NULL"), nullable=True)
    avatar_url: Mapped[str | None] = mapped_column(String(500), nullable=True)
    notification_prefs: Mapped[dict] = mapped_column(JSON, default=dict, nullable=False)
    # Email-change verification (token stored until confirmed; no SMTP yet —
    # dev environments receive the token in the API response).
    pending_email: Mapped[str | None] = mapped_column(String(255), nullable=True)
    email_change_token: Mapped[str | None] = mapped_column(String(255), nullable=True)
    email_change_token_expires: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc), nullable=False)

    token_sessions = relationship("TokenSession", back_populates="user", cascade="all, delete-orphan")
