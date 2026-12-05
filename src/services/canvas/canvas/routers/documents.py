"""Canvas's design routes (design doc 03 §3.1): create, list, open and rename.

**A design that is not the caller's workspace's is a 404**, worded identically to
one that does not exist — a 403 would confirm it is there. So is a malformed id:
the path parameter is a `str` and parsed here, so `/documents/not-a-uuid` is the
same 404 rather than a 400. Plain `require_user`: none of this is in the
fail-closed set of Conventions §5.2.

Until sharing is built every design is workspace-visible and any member may open
and rename it (register D49), so authorization is the workspace and nothing else.
"""

from __future__ import annotations

import uuid
from datetime import datetime
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, status
from pydantic import BaseModel, ConfigDict
from pydantic.alias_generators import to_camel
from sqlalchemy.ext.asyncio import AsyncSession

from canvas import documents, rules
from canvas.db import session as db_session
from canvas.models import Document
from shared import (
    PageRequest,
    ProblemException,
    UserPrincipal,
    page_request_for,
    require_user,
    require_writer,
)

router = APIRouter(prefix="/api/v1/documents", tags=["documents"])

NOT_FOUND = "No such design."

# `(updated_at, id)` — the keyset `documents.documents_page` seeks on.
DocumentsPage = Annotated[PageRequest, Depends(page_request_for(datetime.fromisoformat, uuid.UUID))]


class _Wire(BaseModel):
    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True)


class RenameDocumentRequest(_Wire):
    """The only thing a `PATCH` changes. The rule is judged by `canvas.rules`."""

    name: str


class DocumentResponse(_Wire):
    id: uuid.UUID
    name: str
    owner_id: uuid.UUID
    created_at: datetime
    updated_at: datetime
    my_role: Literal["owner", "editor"]


class DocumentPage(_Wire):
    items: list[DocumentResponse]
    next_cursor: str | None


def _as_response(row: Document, principal: UserPrincipal) -> DocumentResponse:
    return DocumentResponse(
        id=row.id,
        name=row.name,
        owner_id=row.owner_id,
        created_at=row.created_at,
        updated_at=row.updated_at,
        my_role=rules.role_for(row.owner_id, principal.user_id),
    )


def _parse_id(raw: str) -> uuid.UUID | None:
    try:
        return uuid.UUID(raw)
    except ValueError:
        return None


def _not_found() -> ProblemException:
    return ProblemException.not_found(NOT_FOUND)


@router.post("", response_model=DocumentResponse, status_code=status.HTTP_201_CREATED)
async def create_design(
    principal: UserPrincipal = Depends(require_writer),
    session: AsyncSession = Depends(db_session),
) -> DocumentResponse:
    """Make an untitled design owned by the caller."""
    return _as_response(await documents.create_document(session, principal), principal)


@router.get("", response_model=DocumentPage)
async def list_designs(
    page: DocumentsPage,
    principal: UserPrincipal = Depends(require_user),
    session: AsyncSession = Depends(db_session),
) -> DocumentPage:
    """The workspace's designs, most recently updated first (Conventions §4.1)."""
    found = await documents.documents_page(session, principal.workspace_id, page)
    return DocumentPage(
        items=[_as_response(row, principal) for row in found.items],
        next_cursor=found.next_cursor,
    )


@router.get("/{document_id}", response_model=DocumentResponse)
async def get_design(
    document_id: str,
    principal: UserPrincipal = Depends(require_user),
    session: AsyncSession = Depends(db_session),
) -> DocumentResponse:
    parsed = _parse_id(document_id)
    row = (
        await documents.get_document(session, principal.workspace_id, parsed)
        if parsed is not None
        else None
    )
    if row is None:
        raise _not_found()
    return _as_response(row, principal)


@router.patch("/{document_id}", response_model=DocumentResponse)
async def rename_design(
    document_id: str,
    body: RenameDocumentRequest,
    principal: UserPrincipal = Depends(require_writer),
    session: AsyncSession = Depends(db_session),
) -> DocumentResponse:
    """Rename a design. Last write wins; both of two racing renames get 200."""
    # Before any SQL, so a refused name touches nothing.
    try:
        name = rules.clean_name(body.name)
    except rules.DesignNameError as exc:
        raise ProblemException.validation_error(
            exc.message, errors={"name": [exc.message]}
        ) from exc

    parsed = _parse_id(document_id)
    row = (
        await documents.rename_document(session, principal.workspace_id, parsed, name)
        if parsed is not None
        else None
    )
    if row is None:
        raise _not_found()
    return _as_response(row, principal)
