"""The `documents` and `document_members` tables (design doc 03 §4).

`workspace_id`, `owner_id` and `user_id` name rows in Auth's database: no foreign
key (Conventions §2). `document_members.document_id` references this database's
own `documents`.

Two departures from doc 03 §4, both register D49's: `visibility` defaults to
`'workspace'` rather than `'private'` (sharing, which makes a private design
reachable, is not built, so a row inserted without it must not become a design
no one can see), and a CHECK keeps it to the two values the doc names.
`version` is incremented by every rename and never checked.

The partial index serves the Designs list: one workspace's live designs, newest
first, with `id` as the tie-break the keyset cursor needs.

Revision ID: 0001
"""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import TIMESTAMP, UUID

revision: str = "0001"
down_revision: str | None = None
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

TIMESTAMPTZ = TIMESTAMP(timezone=True)


def upgrade() -> None:
    op.create_table(
        "documents",
        sa.Column("id", UUID(as_uuid=True), primary_key=True),
        sa.Column("workspace_id", UUID(as_uuid=True), nullable=False),
        sa.Column("name", sa.Text(), nullable=False),
        sa.Column("owner_id", UUID(as_uuid=True), nullable=False),
        sa.Column("visibility", sa.Text(), nullable=False, server_default="workspace"),
        sa.Column("created_at", TIMESTAMPTZ, nullable=False, server_default=sa.func.now()),
        sa.Column("updated_at", TIMESTAMPTZ, nullable=False, server_default=sa.func.now()),
        sa.Column("deleted_at", TIMESTAMPTZ, nullable=True),
        sa.Column("version", sa.Integer(), nullable=False, server_default="0"),
        sa.CheckConstraint(
            "visibility IN ('private', 'workspace')", name="ck_documents_visibility"
        ),
    )
    op.create_index(
        "ix_documents_workspace_updated",
        "documents",
        ["workspace_id", sa.text("updated_at DESC"), sa.text("id DESC")],
        postgresql_where=sa.text("deleted_at IS NULL"),
    )
    op.create_table(
        "document_members",
        sa.Column("document_id", UUID(as_uuid=True), sa.ForeignKey("documents.id"), nullable=False),
        sa.Column("user_id", UUID(as_uuid=True), nullable=False),
        sa.Column("role", sa.Text(), nullable=False, server_default="editor"),
        sa.PrimaryKeyConstraint("document_id", "user_id"),
    )


def downgrade() -> None:
    op.drop_table("document_members")
    op.drop_index("ix_documents_workspace_updated", table_name="documents")
    op.drop_table("documents")
