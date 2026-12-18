import hashlib
from datetime import datetime, timedelta, timezone

from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.security import (
    create_access_token,
    create_refresh_token,
    decode_token,
    hash_password,
    verify_password,
)
from app.models import Role, TokenSession, User


def get_user_by_identifier(db: Session, identifier: str) -> User | None:
    stmt = select(User).where(
        or_(User.email == identifier.lower(), User.username == identifier)
    )
    return db.execute(stmt).scalar_one_or_none()


def register_user(db: Session, *, full_name: str, email: str, username: str, password: str) -> User:
    """Public registration always creates a CITIZEN. Privileged roles are never
    assignable through this path — they are created via the seed/admin tooling."""
    user = User(
        full_name=full_name.strip(),
        email=email.lower(),
        username=username,
        password_hash=hash_password(password),
        role=Role.CITIZEN,
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    return user


def authenticate(db: Session, identifier: str, password: str) -> tuple[User | None, bool]:
    """Returns (user, password_ok). User may be None for unknown identifier."""
    user = get_user_by_identifier(db, identifier)
    if user is None:
        # Run a dummy verify to reduce timing oracle on user enumeration.
        verify_password(password, "$argon2id$v=19$m=65536,t=3,p=4$AAAAAAAAAAAAAAAAAAAAAA$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA")
        return None, False
    return user, verify_password(password, user.password_hash)


def issue_token_pair(db: Session, user: User) -> tuple[str, str]:
    access = create_access_token(str(user.id), user.role.value)
    refresh = create_refresh_token(str(user.id))
    expires_at = datetime.now(timezone.utc) + timedelta(days=settings.refresh_token_expire_days)
    db.add(TokenSession(user_id=user.id, token_hash=_token_digest(refresh), expires_at=expires_at))
    db.commit()
    return access, refresh


def _token_digest(token: str) -> str:
    # Refresh tokens are high-entropy JWTs; a fast deterministic digest is
    # appropriate for lookup (unlike passwords, which need Argon2).
    return hashlib.sha256(token.encode()).hexdigest()


def refresh_access_token(db: Session, refresh_token: str) -> tuple[str, str] | None:
    payload = decode_token(refresh_token)
    if not payload or payload.get("type") != "refresh":
        return None
    session = db.execute(
        select(TokenSession).where(TokenSession.token_hash == _token_digest(refresh_token))
    ).scalar_one_or_none()
    if session is None or session.revoked_at is not None:
        return None
    expires = session.expires_at
    if expires.tzinfo is None:
        expires = expires.replace(tzinfo=timezone.utc)
    if expires < datetime.now(timezone.utc):
        return None
    user = db.get(User, session.user_id)
    if user is None or not user.is_active:
        return None
    # Rotate: revoke old session, issue a new pair.
    session.revoked_at = datetime.now(timezone.utc)
    db.commit()
    return issue_token_pair(db, user)


def revoke_refresh_token(db: Session, refresh_token: str) -> None:
    session = db.execute(
        select(TokenSession).where(TokenSession.token_hash == _token_digest(refresh_token))
    ).scalar_one_or_none()
    if session and session.revoked_at is None:
        session.revoked_at = datetime.now(timezone.utc)
        db.commit()
