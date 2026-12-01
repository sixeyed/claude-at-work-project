"""`GET /api/v1/search/messages` (doc 02 §3.1, §3.1.6).

A thin proxy in Messaging rather than a search gateway (register D8c 🟡). All
the rules live in `messaging/search.py`; this module validates the query string
and translates failures.

**Plain `require_user`.** Searching is a read and is outside the fail-closed
denylist set (Conventions §5.2).

**No workspace parameter**, and there must never be one: the workspace is the
`wsp` claim, and the channel filter is computed from it on every request.
"""

from __future__ import annotations

from typing import Annotated

from elasticsearch import AsyncElasticsearch
from fastapi import APIRouter, Depends, Query, Request
from sqlalchemy.ext.asyncio import AsyncSession

from messaging import attachments as attachments_domain
from messaging import reactions as reactions_domain
from messaging import search, threads
from messaging.db import session as db_session
from messaging.routers.messages import _as_message
from messaging.schemas import MessageListResponse
from shared import PageRequest, ProblemException, UserPrincipal, page_request_for, require_user

router = APIRouter(prefix="/api/v1/search", tags=["search"])

SearchPage = Annotated[PageRequest, Depends(page_request_for(*search.CURSOR))]


def _search_client(request: Request) -> AsyncElasticsearch:
    """The app's query-only client. `Request` is annotated so FastAPI injects it."""
    return request.app.state.search


@router.get("/messages", response_model=MessageListResponse)
async def search_messages(
    page: SearchPage,
    q: Annotated[str, Query(max_length=search.MAX_QUERY_CHARS)] = "",
    from_: Annotated[list[str], Query(alias="from")] = [],  # noqa: B006 — FastAPI copies defaults
    in_: Annotated[list[str], Query(alias="in")] = [],  # noqa: B006 — FastAPI copies defaults
    after: str | None = None,
    before: str | None = None,
    principal: UserPrincipal = Depends(require_user),
    session: AsyncSession = Depends(db_session),
    es: AsyncElasticsearch = Depends(_search_client),
) -> MessageListResponse:
    """Messages matching every word of `q`, newest first, in channels the caller can see.

    `from` (author ids), `in` (channel ids, narrowing the visible set), `after`
    (inclusive) and `before` (exclusive) filter further; `q` is optional when
    one is given. Parameters are `str` and parsed by `search.parse_filters` so
    a 400 names the field the caller sent.

    **A short page is not the last page** — hydration can drop a hit whose row
    was deleted after it was indexed. Only `nextCursor: null` means the end.
    """
    try:
        filters = search.parse_filters(authors=from_, channels=in_, after=after, before=before)
    except search.FilterError as exc:
        raise ProblemException.validation_error(
            exc.message, errors={exc.field: [exc.message]}
        ) from exc

    try:
        query = search.validate_query(q, filters)
    except search.QueryRequiredError as exc:
        message = "Enter something to search for, or a filter."
        raise ProblemException.validation_error(message, errors={"q": [message]}) from exc

    try:
        found = await search.search_messages(
            es,
            session,
            workspace_id=principal.workspace_id,
            user_id=principal.user_id,
            query=query,
            page=page,
            filters=filters,
        )
    except search.SearchUnavailableError as exc:
        raise ProblemException.service_unavailable("Search is unavailable.") from exc

    # One grouped query for the hydrated page, exactly as history does it.
    summaries = await reactions_domain.summaries_for(
        session, message_ids=[m.id for m in found.items], user_id=principal.user_id
    )
    counts = await threads.summaries_for(session, root_ids=[m.id for m in found.items])
    stored = await attachments_domain.for_messages(session, [m.id for m in found.items])
    return MessageListResponse(
        items=[
            _as_message(
                m,
                reactions=summaries.get(m.id, []),
                attachments=stored.get(m.id, []),
                thread=counts.get(m.id, threads.NO_REPLIES),
            )
            for m in found.items
        ],
        next_cursor=found.next_cursor,
    )
