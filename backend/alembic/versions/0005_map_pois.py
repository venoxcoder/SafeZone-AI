"""map POIs (community facilities / public objects)

Revision ID: 0005_map_pois
Revises: 0004_profile_sos
Create Date: 2026-12-21
"""
from alembic import op
import sqlalchemy as sa

revision = "0005_map_pois"
down_revision = "0004_profile_sos"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "map_pois",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("name", sa.String(length=255), nullable=False),
        sa.Column("category", sa.String(length=30), nullable=False, server_default="OTHER"),
        sa.Column("latitude", sa.Float(), nullable=False),
        sa.Column("longitude", sa.Float(), nullable=False),
        sa.Column("address", sa.String(length=500), nullable=True),
        sa.Column("phone", sa.String(length=50), nullable=True),
        sa.Column("description", sa.Text(), nullable=True),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=True),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_map_pois_category", "map_pois", ["category"])
    op.create_index("ix_map_pois_active", "map_pois", ["is_active"])


def downgrade() -> None:
    op.drop_index("ix_map_pois_active", table_name="map_pois")
    op.drop_index("ix_map_pois_category", table_name="map_pois")
    op.drop_table("map_pois")
