import secrets
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, File, HTTPException, Request, UploadFile, status
from sqlalchemy import select, update
from sqlalchemy.orm import Session

from app.api.deps import get_db
from app.api.v1.reports import _save_photo
from app.core.config import settings
from app.core.deps import get_current_user
from app.core.rate_limit import is_rate_limited
from app.core.security import hash_password, verify_password
from app.models import TokenSession, User
from app.schemas.profile import (
    ChangePasswordRequest,
    EmailChangeConfirm,
    EmailChangeRequest,
    ProfileOut,
    ProfileUpdate,
)
from app.services import audit_service

router = APIRouter()

EMAIL_CHANGE_TTL = timedelta(hours=24)


@router.get("/me", response_model=ProfileOut)
def read_me(current_user: User = Depends(get_current_user)):
    return current_user


@router.patch("/me", response_model=ProfileOut)
def update_me(
    payload: ProfileUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    if payload.full_name is not None:
        current_user.full_name = payload.full_name.strip()
    if payload.notification_prefs is not None:
        current_user.notification_prefs = {
            k: bool(v) for k, v in payload.notification_prefs.items() if k in {"email", "sms", "push"}
        }
    db.commit()
    db.refresh(current_user)
    return current_user


@router.post("/me/password", status_code=status.HTTP_204_NO_CONTENT)
def change_password(
    payload: ChangePasswordRequest,
    request: Request,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    if not verify_password(payload.current_password, current_user.password_hash):
        raise HTTPException(status_code=400, detail="Current password is incorrect")
    current_user.password_hash = hash_password(payload.new_password)
    # Revoke every outstanding refresh session — the user must sign in again.
    db.execute(
        update(TokenSession)
        .where(TokenSession.user_id == current_user.id, TokenSession.revoked_at.is_(None))
        .values(revoked_at=datetime.now(timezone.utc))
    )
    db.commit()
    audit_service.audit(
        db,
        actor_id=current_user.id,
        action="profile.password_changed",
        entity_type="user",
        entity_id=current_user.id,
        ip_address=request.client.host if request.client else None,
    )


@router.post("/me/email/request", status_code=status.HTTP_202_ACCEPTED)
def request_email_change(
    payload: EmailChangeRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Starts an email change. DEVELOPMENT LIMITATION: no SMTP provider is
    configured, so in development the token is returned in the response as
    `dev_token`; in other environments only the generic message is returned
    and delivery must be wired to a real email service."""
    if not verify_password(payload.password, current_user.password_hash):
        raise HTTPException(status_code=400, detail="Password is incorrect")
    new_email = payload.new_email.lower()
    if new_email == current_user.email:
        raise HTTPException(status_code=400, detail="This is already your email")
    taken = db.execute(select(User.id).where(User.email == new_email, User.id != current_user.id)).first()
    if taken:
        raise HTTPException(status_code=400, detail="An account with this email already exists")
    limited, retry = is_rate_limited(f"email-change:{current_user.id}", max_attempts=5, window_seconds=3600)
    if limited:
        raise HTTPException(status_code=429, detail=f"Too many attempts. Try again in {retry} seconds.")

    token = secrets.token_urlsafe(32)
    current_user.pending_email = new_email
    current_user.email_change_token = token
    current_user.email_change_token_expires = datetime.now(timezone.utc) + EMAIL_CHANGE_TTL
    db.commit()

    body: dict = {"detail": "If the address is available, a confirmation link has been sent."}
    if settings.environment in ("development", "test"):
        body["dev_token"] = token
        body["pending_email"] = new_email
    return body


@router.post("/me/email/confirm", response_model=ProfileOut)
def confirm_email_change(
    payload: EmailChangeConfirm,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    if (
        not current_user.email_change_token
        or current_user.email_change_token != payload.token
        or current_user.pending_email is None
    ):
        raise HTTPException(status_code=400, detail="Invalid or expired confirmation token")
    expires = current_user.email_change_token_expires
    if expires is not None:
        if expires.tzinfo is None:
            expires = expires.replace(tzinfo=timezone.utc)
        if expires < datetime.now(timezone.utc):
            raise HTTPException(status_code=400, detail="Confirmation token has expired")
    # Re-check uniqueness in case another account claimed the address meanwhile.
    taken = db.execute(
        select(User.id).where(User.email == current_user.pending_email, User.id != current_user.id)
    ).first()
    if taken:
        raise HTTPException(status_code=400, detail="This email is no longer available")
    current_user.email = current_user.pending_email
    current_user.pending_email = None
    current_user.email_change_token = None
    current_user.email_change_token_expires = None
    db.commit()
    db.refresh(current_user)
    return current_user


@router.post("/me/avatar", response_model=ProfileOut)
async def upload_avatar(
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    current_user.avatar_url = _save_photo(file)
    db.commit()
    db.refresh(current_user)
    return current_user


# ---------------- notifications ----------------


@router.get("/me/notifications")
def list_notifications(limit: int = 50, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    from app.models import Notification

    rows = db.execute(
        select(Notification)
        .where(Notification.user_id == user.id)
        .order_by(Notification.created_at.desc())
        .limit(min(limit, 100))
    ).scalars().all()
    return [
        {
            "id": n.id, "kind": n.kind, "title": n.title, "body": n.body,
            "link": n.link, "read": n.read_at is not None,
            "created_at": n.created_at.isoformat() if n.created_at else None,
        }
        for n in rows
    ]


@router.post("/me/notifications/read-all", status_code=status.HTTP_204_NO_CONTENT)
def read_all_notifications(db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    from app.models import Notification

    db.execute(
        update(Notification)
        .where(Notification.user_id == user.id, Notification.read_at.is_(None))
        .values(read_at=datetime.now(timezone.utc))
    )
    db.commit()


@router.post("/me/notifications/{notification_id}/read", status_code=status.HTTP_204_NO_CONTENT)
def read_notification(notification_id: str, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    from app.models import Notification

    n = db.get(Notification, notification_id)
    if n and n.user_id == user.id and n.read_at is None:
        n.read_at = datetime.now(timezone.utc)
        db.commit()
