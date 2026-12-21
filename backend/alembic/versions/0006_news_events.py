"""news events (intelligence feed) for district risk heatmap

Revision ID: 0006_news_events
Revises: 0005_map_pois
Create Date: 2026-12-21
"""
from alembic import op
import sqlalchemy as sa

revision = "0006_news_events"
down_revision = "0005_map_pois"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "news_events",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("title", sa.String(length=500), nullable=False),
        sa.Column("description", sa.Text(), nullable=True),
        sa.Column("source_name", sa.String(length=255), nullable=False),
        sa.Column("source_url", sa.String(length=1000), nullable=True),
        sa.Column("source_reliability", sa.String(length=10), nullable=False, server_default="MEDIUM"),
        sa.Column("category", sa.String(length=20), nullable=False, server_default="OTHER"),
        sa.Column("occurred_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("latitude", sa.Float(), nullable=True),
        sa.Column("longitude", sa.Float(), nullable=True),
        sa.Column("district_id", sa.String(length=50), nullable=True),
        sa.Column("region_id", sa.String(length=50), nullable=True),
        sa.Column("status", sa.String(length=20), nullable=False, server_default="RAW"),
        sa.Column("ai_is_safety", sa.Boolean(), nullable=True),
        sa.Column("ai_category", sa.String(length=30), nullable=True),
        sa.Column("ai_confidence", sa.Float(), nullable=True),
        sa.Column("ai_summary", sa.Text(), nullable=True),
        sa.Column("dedupe_hash", sa.String(length=64), nullable=True),
        sa.Column("verified_by_id", sa.String(length=36), nullable=True),
        sa.Column("verified_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("reject_reason", sa.String(length=500), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=True),
        sa.ForeignKeyConstraint(["verified_by_id"], ["users.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_news_events_status", "news_events", ["status"])
    op.create_index("ix_news_events_district", "news_events", ["district_id"])
    op.create_index("ix_news_events_dedupe", "news_events", ["dedupe_hash"])


def downgrade() -> None:
    op.drop_index("ix_news_events_dedupe", table_name="news_events")
    op.drop_index("ix_news_events_district", table_name="news_events")
    op.drop_index("ix_news_events_status", table_name="news_events")
    op.drop_table("news_events")
