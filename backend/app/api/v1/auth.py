from fastapi import APIRouter, Depends, HTTPException, Request, status
from fastapi.responses import JSONResponse
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import get_db
from app.core.deps import get_current_user
from app.core.rate_limit import is_rate_limited, reset
from app.core.config import settings
from app.models import User
from app.schemas.auth import (
    ForgotPasswordRequest,
    LoginRequest,
    RefreshRequest,
    RegisterRequest,
    TokenResponse,
    UserOut,
)
from app.services import auth_service

router = APIRouter()


def _client_key(request: Request, identifier: str) -> str:
    host = request.client.host if request.client else "unknown"
    return f"login:{host}:{identifier.lower()}"


def _too_many(retry_after: int) -> JSONResponse:
    return JSONResponse(
        status_code=status.HTTP_429_TOO_MANY_REQUESTS,
        content={"detail": f"Too many login attempts. Try again in {retry_after} seconds."},
        headers={"Retry-After": str(retry_after)},
    )


@router.post("/register", response_model=UserOut, status_code=status.HTTP_201_CREATED)
def register(payload: RegisterRequest, db: Session = Depends(get_db)):
    email_taken = db.execute(select(User.id).where(User.email == payload.email.lower())).first()
    username_taken = db.execute(select(User.id).where(User.username == payload.username)).first()
    if email_taken:
        raise HTTPException(status_code=400, detail="An account with this email already exists")
    if username_taken:
        raise HTTPException(status_code=400, detail="This username is already taken")
    user = auth_service.register_user(
        db,
        full_name=payload.full_name,
        email=payload.email,
        username=payload.username,
        password=payload.password,
    )
    return user


@router.post("/login", response_model=TokenResponse)
def login(payload: LoginRequest, request: Request, db: Session = Depends(get_db)):
    key = _client_key(request, payload.identifier)
    limited, retry_after = is_rate_limited(key)
    if limited:
        return _too_many(retry_after)

    user, ok = auth_service.authenticate(db, payload.identifier, payload.password)
    if not ok or user is None or not user.is_active:
        raise HTTPException(status_code=401, detail="Invalid credentials")

    reset(key)
    if user.role.value in ("OFFICER", "ADMIN"):
        from app.services import audit_service

        audit_service.audit(
            db,
            actor_id=user.id,
            action="auth.login_privileged",
            entity_type="user",
            entity_id=user.id,
            details={"role": user.role.value},
            ip_address=request.client.host if request.client else None,
        )
    access, refresh = auth_service.issue_token_pair(db, user)
    return TokenResponse(
        access_token=access,
        refresh_token=refresh,
        expires_in=settings.access_token_expire_minutes * 60,
    )


@router.post("/refresh", response_model=TokenResponse)
def refresh(payload: RefreshRequest, db: Session = Depends(get_db)):
    pair = auth_service.refresh_access_token(db, payload.refresh_token)
    if pair is None:
        raise HTTPException(status_code=401, detail="Invalid or expired refresh token")
    access, new_refresh = pair
    return TokenResponse(
        access_token=access,
        refresh_token=new_refresh,
        expires_in=settings.access_token_expire_minutes * 60,
    )


@router.post("/logout", status_code=status.HTTP_204_NO_CONTENT)
def logout(payload: RefreshRequest, db: Session = Depends(get_db), _: User = Depends(get_current_user)):
    auth_service.revoke_refresh_token(db, payload.refresh_token)


@router.post("/forgot-password", status_code=status.HTTP_202_ACCEPTED)
def forgot_password(payload: ForgotPasswordRequest):
    """DEVELOPMENT LIMITATION: no email provider is configured, so this endpoint
    always returns the same generic 202 response and never reveals whether an
    account exists. A real implementation must generate a signed, expiring reset
    token, persist only its hash, and deliver it via email (SMTP/SES/etc.)."""
    return {"detail": "If an account exists for that email, a reset link has been sent."}
