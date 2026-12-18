from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from app.api.deps import get_db
from app.core.security import decode_token
from app.models import OfficerProfile, User

bearer = HTTPBearer(auto_error=False)


def get_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer),
    db: Session = Depends(get_db),
) -> User:
    if credentials is None:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Not authenticated")
    payload = decode_token(credentials.credentials)
    if not payload or payload.get("type") != "access":
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid or expired token")
    user = db.get(User, payload.get("sub"))
    if user is None or not user.is_active:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="User not found or inactive")
    return user


def require_role(*roles: str):
    def checker(current_user: User = Depends(get_current_user)) -> User:
        if current_user.role.value not in roles:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Insufficient permissions")
        return current_user

    return checker


def get_officer_profile_or_403(user: User = Depends(require_role("OFFICER", "ADMIN")), db: Session = Depends(get_db)) -> OfficerProfile:
    """Ensures the caller has an officer profile (district assignment etc.)."""
    from sqlalchemy import select

    profile = db.execute(select(OfficerProfile).where(OfficerProfile.user_id == user.id)).scalar_one_or_none()
    if profile is None:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="No officer profile assigned")
    return profile
