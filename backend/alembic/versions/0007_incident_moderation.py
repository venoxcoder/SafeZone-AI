"""incident moderation pipeline: news_events extensions + comments/complaints/notifications

Revision ID: 0007_incident_moderation
Revises: 0006_news_events
Create Date: 2026-12-21
"""
from alembic import op
import sqlalchemy as sa

revision = "0007_incident_moderation"
down_revision = "0006_news_events"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("news_events", sa.Column("false_reason", sa.String(length=30), nullable=True))
    op.add_column("news_events", sa.Column("source_type", sa.String(length=10), nullable=False, server_default="EXTERNAL"))
    op.add_column("news_events", sa.Column("author_id", sa.String(length=36), nullable=True))
    op.add_column("news_events", sa.Column("author_role", sa.String(length=20), nullable=True))
    op.add_column("news_events", sa.Column("photos", sa.JSON(), nullable=False, server_default="[]"))
    op.add_column("news_events", sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=True))
    op.add_column("news_events", sa.Column("deleted_by_id", sa.String(length=36), nullable=True))
    op.add_column("news_events", sa.Column("delete_reason", sa.String(length=500), nullable=True))
    op.add_column("news_events", sa.Column("archived_at", sa.DateTime(timezone=True), nullable=True))
    op.create_index("ix_news_events_author", "news_events", ["author_id"])
    with op.batch_alter_table("news_events") as batch:
        batch.create_foreign_key("fk_news_events_author", "users", ["author_id"], ["id"], ondelete="SET NULL")
        batch.create_foreign_key("fk_news_events_deleted_by", "users", ["deleted_by_id"], ["id"], ondelete="SET NULL")

    op.create_table(
        "news_comments",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("news_id", sa.String(length=36), nullable=False),
        sa.Column("author_id", sa.String(length=36), nullable=False),
        sa.Column("author_role", sa.String(length=20), nullable=False),
        sa.Column("text", sa.Text(), nullable=False),
        sa.Column("is_internal", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=True),
        sa.ForeignKeyConstraint(["news_id"], ["news_events.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["author_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_news_comments_news", "news_comments", ["news_id"])

    op.create_table(
        "news_complaints",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("news_id", sa.String(length=36), nullable=False),
        sa.Column("user_id", sa.String(length=36), nullable=False),
        sa.Column("reason", sa.String(length=30), nullable=False),
        sa.Column("details", sa.String(length=1000), nullable=True),
        sa.Column("status", sa.String(length=10), nullable=False, server_default="OPEN"),
        sa.Column("resolved_by_id", sa.String(length=36), nullable=True),
        sa.Column("resolved_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("resolution", sa.String(length=500), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=True),
        sa.ForeignKeyConstraint(["news_id"], ["news_events.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["resolved_by_id"], ["users.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_news_complaints_news", "news_complaints", ["news_id"])
    op.create_index("ix_news_complaints_status", "news_complaints", ["status"])

    op.create_table(
        "notifications",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("user_id", sa.String(length=36), nullable=False),
        sa.Column("kind", sa.String(length=50), nullable=False),
        sa.Column("title", sa.String(length=255), nullable=False),
        sa.Column("body", sa.Text(), nullable=True),
        sa.Column("link", sa.String(length=500), nullable=True),
        sa.Column("read_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=True),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_notifications_user", "notifications", ["user_id"])


def downgrade() -> None:
    op.drop_table("notifications")
    op.drop_table("news_complaints")
    op.drop_table("news_comments")
    op.drop_index("ix_news_events_author", table_name="news_events")
    op.drop_constraint("fk_news_events_deleted_by", "news_events", type_="foreignkey")
    op.drop_constraint("fk_news_events_author", "news_events", type_="foreignkey")
    for col in ("archived_at", "delete_reason", "deleted_by_id", "deleted_at", "photos", "author_role", "author_id", "source_type", "false_reason"):
        op.drop_column("news_events", col)
