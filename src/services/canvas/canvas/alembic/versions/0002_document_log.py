"""The update log and the folded snapshot (design doc 03 §4; plan decisions 3 and 11).

`document_state` is exactly doc 03 §4's. `document_updates` differs in one way: `seq` is
`GENERATED ALWAYS AS IDENTITY`, one sequence for every design, where the doc leaves it
unspecified. `max(seq) + 1` would race between pods, or need the document lock on every
append. Yjs updates commute, so a gap, or a commit out of `seq` order, is harmless: the
log is replayed in `seq` order but any order folds to the same document.

Neither table has `deleted_at`: they are children of `documents`, and a design's
soft delete is its row's.

Revision ID: 0002
"""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import TIMESTAMP, UUID

revision: str = "0002"
down_revision: str | None = "0001"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

TIMESTAMPTZ = TIMESTAMP(timezone=True)


def upgrade() -> None:
    op.create_table(
        "document_state",
        sa.Column("document_id", UUID(as_uuid=True), sa.ForeignKey("documents.id"), nullable=False),
        sa.Column("yjs_state", sa.LargeBinary(), nullable=False),
        sa.Column("state_vector", sa.LargeBinary(), nullable=False),
        sa.Column("snapshot_at", TIMESTAMPTZ, nullable=False, server_default=sa.func.now()),
        sa.Column("update_seq", sa.BigInteger(), nullable=False, server_default="0"),
        sa.PrimaryKeyConstraint("document_id"),
    )
    op.create_table(
        "document_updates",
        sa.Column("document_id", UUID(as_uuid=True), sa.ForeignKey("documents.id"), nullable=False),
        sa.Column("seq", sa.BigInteger(), sa.Identity(always=True), nullable=False),
        # `update` is a reserved word in Postgres: SQLAlchemy quotes it.
        sa.Column("update", sa.LargeBinary(), nullable=False),
        sa.Column("created_at", TIMESTAMPTZ, nullable=False, server_default=sa.func.now()),
        sa.PrimaryKeyConstraint("document_id", "seq"),
    )


def downgrade() -> None:
    op.drop_table("document_updates")
    op.drop_table("document_state")
