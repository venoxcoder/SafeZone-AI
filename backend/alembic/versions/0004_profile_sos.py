"""profile fields + emergency events (SOS / officer backup)

Revision ID: 0004_profile_sos
Revises: 0003_phase3
Create Date: 2026-12-20
"""
from alembic import op
import sqlalchemy as sa

revision = "0004_profile_sos"
down_revision = "0003_phase3"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("users", sa.Column("avatar_url", sa.String(length=500), nullable=True))
    op.add_column(
        "users",
        sa.Column("notification_prefs", sa.JSON(), nullable=False, server_default="{}"),
    )
    op.add_column("users", sa.Column("pending_email", sa.String(length=255), nullable=True))
    op.add_column("users", sa.Column("email_change_token", sa.String(length=255), nullable=True))
    op.add_column(
        "users",
        sa.Column("email_change_token_expires", sa.DateTime(timezone=True), nullable=True),
    )

    op.create_table(
        "emergency_events",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("kind", sa.String(length=20), nullable=False),
        sa.Column("user_id", sa.String(length=36), nullable=False),
        sa.Column("category", sa.String(length=50), nullable=True),
        sa.Column("description", sa.Text(), nullable=True),
        sa.Column("latitude", sa.Float(), nullable=True),
        sa.Column("longitude", sa.Float(), nullable=True),
        sa.Column("accuracy", sa.Float(), nullable=True),
        sa.Column("status", sa.String(length=20), nullable=False, server_default="CREATED"),
        sa.Column("acknowledged_by_id", sa.String(length=36), nullable=True),
        sa.Column("acknowledged_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("closed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["acknowledged_by_id"], ["users.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_emergency_events_user_id", "emergency_events", ["user_id"])


def downgrade() -> None:
    op.drop_index("ix_emergency_events_user_id", table_name="emergency_events")
    op.drop_table("emergency_events")
    op.drop_column("users", "email_change_token_expires")
    op.drop_column("users", "email_change_token")
    op.drop_column("users", "pending_email")
    op.drop_column("users", "notification_prefs")
    op.drop_column("users", "avatar_url")
