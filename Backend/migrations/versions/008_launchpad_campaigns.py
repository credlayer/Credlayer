"""Add launchpad campaigns and wallet submissions.

Revision ID: 008_campaigns
Revises: 007_webhooks_logs
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "008_campaigns"
down_revision: str | None = "007_webhooks_logs"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "campaigns",
        sa.Column(
            "id",
            postgresql.UUID(as_uuid=True),
            nullable=False,
            server_default=sa.text("gen_random_uuid()"),
        ),
        sa.Column("owner_wallet", sa.String(length=64), nullable=False),
        sa.Column("name", sa.String(length=256), nullable=False),
        sa.Column("description", sa.Text(), nullable=True),
        sa.Column(
            "screening_status", sa.String(length=32), nullable=False, server_default="not_started"
        ),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("now()"),
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("now()"),
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_campaigns")),
    )
    op.create_index(op.f("ix_campaigns_owner_wallet"), "campaigns", ["owner_wallet"])

    op.create_table(
        "campaign_wallets",
        sa.Column(
            "id",
            postgresql.UUID(as_uuid=True),
            nullable=False,
            server_default=sa.text("gen_random_uuid()"),
        ),
        sa.Column("campaign_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("address", sa.String(length=44), nullable=False),
        sa.Column(
            "screening_status", sa.String(length=32), nullable=False, server_default="not_assessed"
        ),
        sa.Column(
            "assessment",
            postgresql.JSONB(astext_type=sa.Text()),
            nullable=False,
            server_default="{}",
        ),
        sa.Column("review_decision", postgresql.JSONB(astext_type=sa.Text()), nullable=True),
        sa.Column(
            "submitted_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("now()"),
        ),
        sa.ForeignKeyConstraint(
            ["campaign_id"],
            ["campaigns.id"],
            name=op.f("fk_campaign_wallets_campaign_id_campaigns"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_campaign_wallets")),
        sa.UniqueConstraint("campaign_id", "address", name="uq_campaign_wallet_address"),
    )
    op.create_index(op.f("ix_campaign_wallets_campaign_id"), "campaign_wallets", ["campaign_id"])
    op.create_index(
        op.f("ix_campaign_wallets_campaign_status"),
        "campaign_wallets",
        ["campaign_id", "screening_status"],
    )


def downgrade() -> None:
    op.drop_index(op.f("ix_campaign_wallets_campaign_status"), table_name="campaign_wallets")
    op.drop_index(op.f("ix_campaign_wallets_campaign_id"), table_name="campaign_wallets")
    op.drop_table("campaign_wallets")
    op.drop_index(op.f("ix_campaigns_owner_wallet"), table_name="campaigns")
    op.drop_table("campaigns")
