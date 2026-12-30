"""Fix seeded admin email — admin@safezone.local fails EmailStr validation
(.local is a reserved TLD), which made GET /users/me return 500 for the
seeded administrator and logged them out on every request.

Revision ID: 0009_admin_email_fix
Revises: 0008_mahalla_phase2
"""
from alembic import op
import sqlalchemy as sa

revision = "0009_admin_email_fix"
down_revision = "0008_mahalla_phase2"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute(
        sa.text("UPDATE users SET email = 'admin@safezone.uz' WHERE email = 'admin@safezone.local'")
    )


def downgrade() -> None:
    op.execute(
        sa.text("UPDATE users SET email = 'admin@safezone.local' WHERE email = 'admin@safezone.uz'")
    )
