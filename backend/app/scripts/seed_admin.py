"""Create (or update) the initial ADMIN user from environment variables.

Run from the backend directory:
    python -m app.scripts.seed_admin

Credentials come from SEED_ADMIN_* env vars (see .env.example). Never hardcode
them. OFFICER/ADMIN accounts must only be created through this kind of
administrator-controlled tooling, never via public registration.
"""
import sys

from sqlalchemy import select

from app.core.config import settings
from app.core.security import hash_password
from app.db.session import SessionLocal
from app.models import Role, User


def main() -> int:
    db = SessionLocal()
    try:
        email = settings.seed_admin_email.lower()
        existing = db.execute(select(User).where(User.email == email)).scalar_one_or_none()
        if existing:
            existing.role = Role.ADMIN
            existing.is_active = True
            db.commit()
            print(f"Admin account already existed; ensured ADMIN role for {email}")
            return 0

        user = User(
            full_name=settings.seed_admin_full_name,
            email=email,
            username=settings.seed_admin_username,
            password_hash=hash_password(settings.seed_admin_password),
            role=Role.ADMIN,
            is_active=True,
        )
        db.add(user)
        db.commit()
        print(f"Created ADMIN user: {user.username} <{user.email}>")
        return 0
    finally:
        db.close()


if __name__ == "__main__":
    sys.exit(main())
