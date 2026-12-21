"""In-app notification fan-out for moderation events."""
from __future__ import annotations

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import Notification, Role, User


def notify(db: Session, user_id: str | None, kind: str, title: str, body: str | None = None, link: str | None = None) -> None:
    if not user_id:
        return
    db.add(Notification(user_id=user_id, kind=kind, title=title, body=body, link=link))


def notify_role(db: Session, role: Role | str, kind: str, title: str, body: str | None = None, link: str | None = None, exclude_id: str | None = None) -> None:
    """Notify every active user with the given role."""
    r = Role(role) if isinstance(role, str) else role
    users = db.execute(select(User).where(User.role == r, User.is_active.is_(True))).scalars().all()
    for u in users:
        if u.id == exclude_id:
            continue
        notify(db, u.id, kind, title, body, link)
