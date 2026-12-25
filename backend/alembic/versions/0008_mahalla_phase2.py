"""phase 2: mahalla info fields + prevention inspectors

Revision ID: 0008_mahalla_phase2
Revises: 0007_incident_moderation
"""
from alembic import op
import sqlalchemy as sa

revision = "0008_mahalla_phase2"
down_revision = "0007_incident_moderation"
branch_labels = None
depends_on = None


def upgrade() -> None:
    with op.batch_alter_table("mahallas") as batch:
        batch.add_column(sa.Column("latitude", sa.Float(), nullable=True))
        batch.add_column(sa.Column("longitude", sa.Float(), nullable=True))
        batch.add_column(sa.Column("official_address", sa.String(length=500), nullable=True))
        batch.add_column(sa.Column("chairman_name", sa.String(length=255), nullable=True))
        batch.add_column(sa.Column("official_phone", sa.String(length=50), nullable=True))
        batch.add_column(sa.Column("official_email", sa.String(length=255), nullable=True))
        batch.add_column(sa.Column("working_hours", sa.String(length=255), nullable=True))
        batch.add_column(sa.Column("public_services", sa.JSON(), nullable=False, server_default="[]"))
        batch.add_column(sa.Column("status", sa.String(length=20), nullable=False, server_default="UNVERIFIED"))
        batch.add_column(sa.Column("last_verified_at", sa.DateTime(timezone=True), nullable=True))
        batch.add_column(sa.Column("information_source", sa.String(length=500), nullable=True))
        batch.add_column(sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.true()))

    op.create_table(
        "prevention_inspectors",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("full_name", sa.String(length=255), nullable=False),
        sa.Column("photo_url", sa.String(length=1000), nullable=True),
        sa.Column("position", sa.String(length=255), nullable=True),
        sa.Column("official_work_phone", sa.String(length=50), nullable=True),
        sa.Column("official_work_email", sa.String(length=255), nullable=True),
        sa.Column("office_address", sa.String(length=500), nullable=True),
        sa.Column("reception_schedule", sa.String(length=255), nullable=True),
        sa.Column("responsibilities", sa.Text(), nullable=True),
        sa.Column("appointment_information", sa.Text(), nullable=True),
        sa.Column("status", sa.String(length=20), nullable=False, server_default="UNVERIFIED"),
        sa.Column("last_verified_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=True),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_prevention_inspectors_status", "prevention_inspectors", ["status"])

    op.create_table(
        "inspector_mahallas",
        sa.Column("inspector_id", sa.String(length=36), nullable=False),
        sa.Column("mahalla_id", sa.String(length=36), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=True),
        sa.ForeignKeyConstraint(["inspector_id"], ["prevention_inspectors.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["mahalla_id"], ["mahallas.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("inspector_id", "mahalla_id"),
    )


def downgrade() -> None:
    op.drop_table("inspector_mahallas")
    op.drop_index("ix_prevention_inspectors_status", table_name="prevention_inspectors")
    op.drop_table("prevention_inspectors")
    with op.batch_alter_table("mahallas") as batch:
        for col in (
            "is_active", "information_source", "last_verified_at", "status",
            "public_services", "working_hours", "official_email", "official_phone",
            "chairman_name", "official_address", "longitude", "latitude",
        ):
            batch.drop_column(col)
