"""Add delivery_queue table for federation send retry.

Revision ID: 0002
Revises: 0001
Create Date: 2026-05-17 00:01:00.000000

"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0002"
down_revision: str | None = "0001"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "delivery_queue",
        sa.Column("id", sa.BigInteger(), autoincrement=True, nullable=False),
        sa.Column("activity_json", sa.Text(), nullable=False),
        sa.Column("target_inbox", sa.String(500), nullable=False),
        sa.Column("actor_id", sa.String(), nullable=False),
        sa.Column("private_key_pem", sa.Text(), nullable=False),
        sa.Column("key_id", sa.String(500), nullable=False),
        sa.Column("attempts", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("last_attempt_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column(
            "next_attempt_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column(
            "succeeded",
            sa.Boolean(),
            nullable=False,
            server_default=sa.false(),
        ),
        sa.Column(
            "failed",
            sa.Boolean(),
            nullable=False,
            server_default=sa.false(),
        ),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.PrimaryKeyConstraint("id"),
    )
    # Partial index covers only rows that still need processing — keeps the index small.
    op.execute(
        "CREATE INDEX ix_delivery_queue_next ON delivery_queue (next_attempt_at) "
        "WHERE NOT succeeded AND NOT failed"
    )


def downgrade() -> None:
    op.execute("DROP INDEX IF EXISTS ix_delivery_queue_next")
    op.drop_table("delivery_queue")
