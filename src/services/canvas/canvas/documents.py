"""Reads and writes of Canvas's `documents` table.

Every query takes the workspace from the caller's token and filters on it, and on
`deleted_at` (nothing deletes a design yet, but Conventions §3 expects the filter).
A design in another workspace is therefore indistinguishable from one that does
not exist: both come back as `None`.
"""

from __future__ import annotations

import uuid

from sqlalchemy import func, select, tuple_, update
from sqlalchemy.ext.asyncio import AsyncSession

from canvas.models import OWNER, WORKSPACE, Document, DocumentMember
from canvas.rules import UNTITLED
from shared import Page, PageRequest, UserPrincipal, build_page, uuid7


async def create_document(session: AsyncSession, principal: UserPrincipal) -> Document:
    """A new untitled design owned by the caller, and the owner's member row.

    One transaction: a design never exists without its owner row. `visibility`
    is set explicitly rather than left to the column default (register D49).
    """
    document = Document(
        id=uuid7(),
        # The token's `wsp`, and nothing from the request.
        workspace_id=principal.workspace_id,
        name=UNTITLED,
        owner_id=principal.user_id,
        visibility=WORKSPACE,
    )
    session.add(document)
    # The document row first: the member row references it.
    await session.flush()
    session.add(DocumentMember(document_id=document.id, user_id=principal.user_id, role=OWNER))
    await session.commit()
    # Loads the server-side defaults (`created_at`, `updated_at`, `version`).
    await session.refresh(document)
    return document


async def get_document(
    session: AsyncSession, workspace_id: uuid.UUID, document_id: uuid.UUID
) -> Document | None:
    result = await session.execute(
        select(Document).where(
            Document.id == document_id,
            Document.workspace_id == workspace_id,
            Document.deleted_at.is_(None),
        )
    )
    return result.scalar_one_or_none()


async def documents_page(
    session: AsyncSession, workspace_id: uuid.UUID, page: PageRequest
) -> Page[Document]:
    """One page of a workspace's designs, most recently updated first.

    Keyset-paginated on `(updated_at, id)` descending. `id` breaks ties: two
    designs can share an `updated_at`, and a cursor on the timestamp alone would
    skip or repeat them at a page boundary.
    """
    query = select(Document).where(
        Document.workspace_id == workspace_id, Document.deleted_at.is_(None)
    )
    if page.cursor:
        # Already parsed: the route's page dependency refused any other shape.
        updated_at, document_id = page.cursor
        query = query.where(
            tuple_(Document.updated_at, Document.id) < tuple_(updated_at, document_id)
        )
    result = await session.execute(
        query.order_by(Document.updated_at.desc(), Document.id.desc()).limit(page.fetch_limit)
    )
    return build_page(
        list(result.scalars()), page, key=lambda d: (d.updated_at.isoformat(), str(d.id))
    )


async def rename_document(
    session: AsyncSession, workspace_id: uuid.UUID, document_id: uuid.UUID, name: str
) -> Document | None:
    """Set a design's name; the last write wins (register D49).

    One `UPDATE … RETURNING`, no read first and no version check: the row lock is
    what serializes two renames, and each gets its own name back. `version` still
    rises, so what happened stays countable. `clock_timestamp()` rather than
    `now()`: `now()` is the start of the *transaction*, so a rename that waited
    on the lock could be stamped earlier than the one it follows.
    """
    result = await session.execute(
        update(Document)
        .where(
            Document.id == document_id,
            Document.workspace_id == workspace_id,
            Document.deleted_at.is_(None),
        )
        .values(name=name, updated_at=func.clock_timestamp(), version=Document.version + 1)
        .returning(Document)
        .execution_options(synchronize_session=False)
    )
    document = result.scalar_one_or_none()
    await session.commit()
    return document
