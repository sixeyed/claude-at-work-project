"""SQLAlchemy models for the Canvas service's own database (design doc 03 §4).

`workspace_id`, `owner_id` and `user_id` name rows in Auth's database, so none
carries a foreign key (Conventions §2). Only `document_members.document_id` does:
it is this database's own table.
"""

from __future__ import annotations

import uuid
from datetime import datetime

from sqlalchemy import (
    BigInteger,
    CheckConstraint,
    ForeignKey,
    Identity,
    Integer,
    LargeBinary,
    Text,
    func,
)
from sqlalchemy.dialects.postgresql import TIMESTAMP, UUID
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column

# Every timestamp on the platform is UTC `timestamptz` (Conventions §3).
Timestamp = TIMESTAMP(timezone=True)

WORKSPACE = "workspace"
PRIVATE = "private"
OWNER = "owner"


class Base(DeclarativeBase):
    pass


class Document(Base):
    """A design.

    `version` is incremented by every rename and never checked: a rename is
    last-write-wins (register D49, an exception to Conventions §3).
    """

    __tablename__ = "documents"
    __table_args__ = (
        CheckConstraint("visibility IN ('private', 'workspace')", name="ck_documents_visibility"),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True)
    workspace_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), nullable=False)
    name: Mapped[str] = mapped_column(Text, nullable=False)
    owner_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), nullable=False)
    visibility: Mapped[str] = mapped_column(Text, nullable=False, server_default=WORKSPACE)
    created_at: Mapped[datetime] = mapped_column(
        Timestamp, nullable=False, server_default=func.now()
    )
    updated_at: Mapped[datetime] = mapped_column(
        Timestamp, nullable=False, server_default=func.now()
    )
    deleted_at: Mapped[datetime | None] = mapped_column(Timestamp, nullable=True)
    version: Mapped[int] = mapped_column(Integer, nullable=False, server_default="0")


class DocumentState(Base):
    """A design's folded Yjs state: the snapshot, with the log replayed on top of it."""

    __tablename__ = "document_state"

    document_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("documents.id"), primary_key=True
    )
    yjs_state: Mapped[bytes] = mapped_column(LargeBinary, nullable=False)
    state_vector: Mapped[bytes] = mapped_column(LargeBinary, nullable=False)
    snapshot_at: Mapped[datetime] = mapped_column(
        Timestamp, nullable=False, server_default=func.now()
    )
    #: How many log rows have been folded into `yjs_state`, ever.
    update_seq: Mapped[int] = mapped_column(BigInteger, nullable=False, server_default="0")


class DocumentUpdate(Base):
    """One acknowledged Yjs update, kept until a fold takes it into `DocumentState`.

    `seq` is one identity for every design (migration 0002); the primary key is
    `(document_id, seq)` as doc 03 §4 has it.
    """

    __tablename__ = "document_updates"

    document_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("documents.id"), primary_key=True
    )
    seq: Mapped[int] = mapped_column(BigInteger, Identity(always=True), primary_key=True)
    update: Mapped[bytes] = mapped_column(LargeBinary, nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        Timestamp, nullable=False, server_default=func.now()
    )


class DocumentMember(Base):
    __tablename__ = "document_members"

    document_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("documents.id"), primary_key=True
    )
    user_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True)
    role: Mapped[str] = mapped_column(Text, nullable=False, server_default="editor")
