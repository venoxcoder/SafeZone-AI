"""phase 3: mahallas, contacts, territory assessments, home mahalla, report.mahalla_id

Revision ID: 0003_phase3
Revises: 0002_phase2
Create Date: 2026-12-19
"""
from alembic import op
import sqlalchemy as sa

revision = "0003_phase3"
down_revision = "0002_phase2"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "mahallas",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("name", sa.String(length=255), nullable=False),
        sa.Column("district_id", sa.String(length=36), nullable=False),
        sa.Column("region", sa.String(length=255), nullable=True),
        sa.Column("geometry", sa.JSON(), nullable=True),
        sa.Column("official_color", sa.String(length=10), nullable=True),
        sa.Column("official_note", sa.Text(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["district_id"], ["districts.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_mahallas_district_id", "mahallas", ["district_id"])

    op.create_table(
        "mahalla_contacts",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("mahalla_id", sa.String(length=36), nullable=False),
        sa.Column("kind", sa.String(length=30), nullable=False),
        sa.Column("name", sa.String(length=255), nullable=False),
        sa.Column("title", sa.String(length=255), nullable=True),
        sa.Column("phone", sa.String(length=50), nullable=True),
        sa.Column("address", sa.String(length=500), nullable=True),
        sa.Column("hours", sa.String(length=255), nullable=True),
        sa.Column("is_verified", sa.Boolean(), nullable=False),
        sa.Column("sort_order", sa.Integer(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["mahalla_id"], ["mahallas.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_mahalla_contacts_mahalla_id", "mahalla_contacts", ["mahalla_id"])

    op.create_table(
        "territory_assessments",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("mahalla_id", sa.String(length=36), nullable=False),
        sa.Column("officer_id", sa.String(length=36), nullable=False),
        sa.Column("color", sa.String(length=10), nullable=False),
        sa.Column("explanation", sa.Text(), nullable=False),
        sa.Column("problems", sa.JSON(), nullable=False),
        sa.Column("photo_urls", sa.JSON(), nullable=False),
        sa.Column("status", sa.String(length=20), nullable=False),
        sa.Column("is_current", sa.Boolean(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["mahalla_id"], ["mahallas.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["officer_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_territory_assessments_mahalla_id", "territory_assessments", ["mahalla_id"])
    op.create_index("ix_territory_assessments_officer_id", "territory_assessments", ["officer_id"])

    with op.batch_alter_table("users") as batch:
        batch.add_column(sa.Column("home_mahalla_id", sa.String(length=36), nullable=True))
        batch.create_foreign_key("fk_users_home_mahalla", "mahallas", ["home_mahalla_id"], ["id"], ondelete="SET NULL")

    with op.batch_alter_table("officer_profiles") as batch:
        batch.add_column(sa.Column("mahalla_id", sa.String(length=36), nullable=True))
        batch.create_foreign_key("fk_officer_profiles_mahalla", "mahallas", ["mahalla_id"], ["id"], ondelete="SET NULL")

    with op.batch_alter_table("reports") as batch:
        batch.add_column(sa.Column("mahalla_id", sa.String(length=36), nullable=True))
        batch.create_foreign_key("fk_reports_mahalla", "mahallas", ["mahalla_id"], ["id"], ondelete="SET NULL")
        batch.create_index("ix_reports_mahalla_id", ["mahalla_id"])


def downgrade() -> None:
    op.drop_index("ix_reports_mahalla_id", table_name="reports")
    op.drop_constraint("fk_reports_mahalla", "reports", type_="foreignkey")
    op.drop_column("reports", "mahalla_id")
    op.drop_constraint("fk_officer_profiles_mahalla", "officer_profiles", type_="foreignkey")
    op.drop_column("officer_profiles", "mahalla_id")
    op.drop_constraint("fk_users_home_mahalla", "users", type_="foreignkey")
    op.drop_column("users", "home_mahalla_id")
    op.drop_table("territory_assessments")
    op.drop_table("mahalla_contacts")
    op.drop_table("mahallas")
