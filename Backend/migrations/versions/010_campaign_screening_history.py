"""Persist campaign screening runs and human review history."""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "010_campaign_screening_history"
down_revision: str | None = "009_wallet_sessions"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "campaigns",
        sa.Column("campaign_started_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.add_column(
        "campaign_wallets",
        sa.Column("screened_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.create_table(
        "screening_runs",
        sa.Column(
            "id",
            postgresql.UUID(as_uuid=True),
            nullable=False,
            server_default=sa.text("gen_random_uuid()"),
        ),
        sa.Column("campaign_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("status", sa.String(length=32), nullable=False),
        sa.Column(
            "result",
            postgresql.JSONB(astext_type=sa.Text()),
            nullable=False,
            server_default=sa.text("'{}'::jsonb"),
        ),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("now()"),
        ),
        sa.ForeignKeyConstraint(
            ["campaign_id"],
            ["campaigns.id"],
            name=op.f("fk_screening_runs_campaign_id_campaigns"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_screening_runs")),
    )
    op.create_index(
        "ix_screening_runs_campaign_created", "screening_runs", ["campaign_id", "created_at"]
    )

    op.create_table(
        "campaign_wallet_reviews",
        sa.Column(
            "id",
            postgresql.UUID(as_uuid=True),
            nullable=False,
            server_default=sa.text("gen_random_uuid()"),
        ),
        sa.Column("campaign_wallet_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("decision", sa.String(length=32), nullable=False),
        sa.Column("reviewer_wallet", sa.String(length=44), nullable=False),
        sa.Column("rationale", sa.Text(), nullable=False),
        sa.Column(
            "reviewed_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("now()"),
        ),
        sa.ForeignKeyConstraint(
            ["campaign_wallet_id"],
            ["campaign_wallets.id"],
            name=op.f("fk_campaign_wallet_reviews_campaign_wallet_id_campaign_wallets"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_campaign_wallet_reviews")),
    )
    op.create_index(
        "ix_campaign_wallet_reviews_wallet_reviewed",
        "campaign_wallet_reviews",
        ["campaign_wallet_id", "reviewed_at"],
    )


def downgrade() -> None:
    op.drop_index(
        "ix_campaign_wallet_reviews_wallet_reviewed", table_name="campaign_wallet_reviews"
    )
    op.drop_table("campaign_wallet_reviews")
    op.drop_index("ix_screening_runs_campaign_created", table_name="screening_runs")
    op.drop_table("screening_runs")
    op.drop_column("campaign_wallets", "screened_at")
    op.drop_column("campaigns", "campaign_started_at")
