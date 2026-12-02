"""Mentions: a row per (message, person), with its own "seen" state.

A mention is a `<@userId>` token in a message body; `message_mentions` is the derived
store `mentions.sync` keeps in step with the text on every create, edit and delete.

* **Keyed on `(message_id, user_id)`.** `user_id` has no foreign key — a user is Auth's
  row (Conventions §2). `message_id` cascades, so a retention job (register D16) that
  hard-deletes a message strands nothing; `channel_id` references `channels`.
* **`seen_at` is the mention's own state**, set only by the three seen actions. It cannot
  be computed from the read marker: a mention removed and added back is new again.
* **No `deleted_at`, no `version`.** A removed mention is a real delete.
* **`thread_root_id` is `NULL` for a top-level message**, so a read marker clears only those.
* Two indexes: `(user_id, message_id DESC)` for the list; a partial one on what is still
  new, per person and channel, for the counts.

No data to backfill — nothing could be mentioned before.

Revision ID: 0008
"""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import TIMESTAMP, UUID

revision: str = "0008"
down_revision: str | None = "0007"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

TIMESTAMPTZ = TIMESTAMP(timezone=True)


def upgrade() -> None:
    op.create_table(
        "message_mentions",
        sa.Column(
            "message_id",
            UUID(as_uuid=True),
            sa.ForeignKey("messages.id", ondelete="CASCADE"),
            primary_key=True,
        ),
        sa.Column("user_id", UUID(as_uuid=True), primary_key=True),
        sa.Column("channel_id", UUID(as_uuid=True), sa.ForeignKey("channels.id"), nullable=False),
        sa.Column("thread_root_id", UUID(as_uuid=True), nullable=True),
        sa.Column("created_at", TIMESTAMPTZ, nullable=False, server_default=sa.func.now()),
        sa.Column("seen_at", TIMESTAMPTZ, nullable=True),
    )
    op.create_index(
        "ix_message_mentions_user", "message_mentions", ["user_id", sa.text("message_id DESC")]
    )
    op.create_index(
        "ix_message_mentions_new",
        "message_mentions",
        ["user_id", "channel_id"],
        postgresql_where=sa.text("seen_at IS NULL"),
    )


def downgrade() -> None:
    op.drop_index("ix_message_mentions_new", table_name="message_mentions")
    op.drop_index("ix_message_mentions_user", table_name="message_mentions")
    op.drop_table("message_mentions")
