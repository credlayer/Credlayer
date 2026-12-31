"""Persist owner-scoped wallet screening runs."""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "012_wallet_screening_runs"
down_revision: str | None = "011_idempotency_keys"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "wallet_screening_runs",
        sa.Column(
            "id",
            postgresql.UUID(as_uuid=True),
            nullable=False,
            server_default=sa.text("gen_random_uuid()"),
        ),
        sa.Column("owner_wallet", sa.String(length=44), nullable=False),
        sa.Column(
            "request",
            postgresql.JSONB(astext_type=sa.Text()),
            nullable=False,
        ),
        sa.Column(
            "result",
            postgresql.JSONB(astext_type=sa.Text()),
            nullable=False,
        ),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("now()"),
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_wallet_screening_runs")),
    )
    op.create_index(
        "ix_wallet_screening_runs_owner_wallet",
        "wallet_screening_runs",
        ["owner_wallet"],
    )
    op.create_index(
        "ix_wallet_screening_runs_owner_created",
        "wallet_screening_runs",
        ["owner_wallet", "created_at", "id"],
    )


def downgrade() -> None:
    op.drop_index("ix_wallet_screening_runs_owner_created", table_name="wallet_screening_runs")
    op.drop_index("ix_wallet_screening_runs_owner_wallet", table_name="wallet_screening_runs")
    op.drop_table("wallet_screening_runs")
