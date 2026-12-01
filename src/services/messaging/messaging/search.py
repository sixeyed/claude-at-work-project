"""Message search: Elasticsearch finds candidates, Postgres decides what is shown.

`GET /search/messages` (doc 02 §3.1.6, register D8c) in three steps.

1. **Authorize before asking.** The caller's visible channel ids come from the
   same query every other read uses, narrowed by the `in` filter (`in` ∩
   visible: it can narrow what the caller sees and never add to it), and the
   Elasticsearch query is filtered to them and to the `wsp` workspace. Nothing
   about who may see what is stored in the index, so nothing in the index can
   be stale about it. An empty set is an empty page without asking.
2. **Ask for ids only**, newest first — `messageId` descending, because UUID v7
   in fixed-length lowercase hex sorts in time order — with `search_after` as
   the cursor. The same keyset shape as history (Conventions §4.1). The words
   are optional when a filter (`from`, `in`, `after`, `before`; register D52)
   is given: no words is `match_all` inside the same filters.
3. **Hydrate from Postgres**, dropping anything deleted or no longer visible, and
   keep Elasticsearch's order. The index lags the database by however long the
   Worker takes; hydration is what stops that lag from showing a deleted
   message's text. It checks the effective channel set; a message's author and
   date never change, so they are not re-checked.

**A page can be shorter than `limit`** when hydration drops rows. `nextCursor`
comes from the Elasticsearch hits, not the survivors, so no match is ever
skipped — only `nextCursor: null` means there is nothing more.
"""

from __future__ import annotations

import uuid
from collections.abc import Sequence
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Any

from elasticsearch import ApiError, AsyncElasticsearch, NotFoundError, TransportError
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from contracts import MESSAGES_ALIAS
from messaging import channels
from messaging.models import Message
from shared import CursorPart, Page, PageRequest, encode_cursor

__all__ = [
    "CURSOR",
    "MAX_FILTER_VALUES",
    "MAX_QUERY_CHARS",
    "NO_FILTERS",
    "FilterError",
    "QueryRequiredError",
    "SearchFilters",
    "SearchUnavailableError",
    "candidate_query",
    "effective_channels",
    "parse_filters",
    "search_messages",
    "validate_query",
]

MAX_QUERY_CHARS = 200

#: Most values `from` or `in` may be given, counted as given (before duplicates
#: collapse).
MAX_FILTER_VALUES = 10

#: What a search cursor holds: the last hit's message id. Parsed as a UUID
#: before it becomes `search_after`, because Elasticsearch would take any string
#: and sort it against the ids — a page from nowhere rather than an error.
CURSOR: tuple[CursorPart, ...] = (uuid.UUID,)


class QueryRequiredError(Exception):
    """Empty, or nothing but whitespace. The router turns this into a 400 on `q`."""


class SearchUnavailableError(Exception):
    """Elasticsearch could not answer. The router turns this into a 503."""


@dataclass(frozen=True)
class SearchFilters:
    """The four filters, parsed. `after` and `before` are timezone-aware."""

    authors: tuple[uuid.UUID, ...] = ()
    channels: tuple[uuid.UUID, ...] = ()
    after: datetime | None = None
    before: datetime | None = None

    @property
    def given(self) -> bool:
        return bool(self.authors or self.channels or self.after or self.before)


NO_FILTERS = SearchFilters()


class FilterError(Exception):
    """A filter that cannot be used. The router turns it into a 400 on `field`."""

    def __init__(self, field: str, message: str) -> None:
        super().__init__(message)
        self.field = field
        self.message = message


def _ids(raw: Sequence[str], *, field: str, noun: str, bad: str) -> tuple[uuid.UUID, ...]:
    if len(raw) > MAX_FILTER_VALUES:
        raise FilterError(field, f"At most {MAX_FILTER_VALUES} {noun}.")
    try:
        parsed = [uuid.UUID(value) for value in raw]
    except ValueError as exc:
        raise FilterError(field, bad) from exc
    # dict keeps first-seen order; a set would not promise it.
    return tuple(dict.fromkeys(parsed))


def _instant(raw: str | None, *, field: str) -> datetime | None:
    if raw is None:
        return None
    try:
        parsed = datetime.fromisoformat(raw)
    except ValueError:
        parsed = None
    # A naive time names no instant, and `fromisoformat` accepts a bare date.
    if parsed is None or parsed.tzinfo is None:
        raise FilterError(field, "Use an ISO 8601 timestamp with an offset.")
    # The index's bound is written `%Y-…` in UTC: a year outside 1000 to 9999 either
    # overflows the conversion or is not four digits, and is no date Elasticsearch reads.
    try:
        in_range = 1000 <= parsed.astimezone(UTC).year <= 9999
    except OverflowError:
        in_range = False
    if not in_range:
        raise FilterError(field, "Use a date between the years 1000 and 9999.")
    return parsed


def parse_filters(
    *,
    authors: Sequence[str] = (),
    channels: Sequence[str] = (),
    after: str | None = None,
    before: str | None = None,
) -> SearchFilters:
    """Validate the route's raw strings; raise `FilterError` on the first failure.

    Done here, not by FastAPI's types, so a bad value is reported on the field
    the caller sent (`from`, not `from.0`) and a bare epoch number is not read
    as a datetime. Order: `from` count, `from` ids, `in` count, `in` ids,
    `after`, `before`, then `after` < `before` (as instants, not strings).
    """
    author_ids = _ids(authors, field="from", noun="people", bad="Not a user id.")
    channel_ids = _ids(channels, field="in", noun="channels", bad="Not a channel id.")
    start = _instant(after, field="after")
    end = _instant(before, field="before")
    if start is not None and end is not None and start >= end:
        raise FilterError("before", "Must be later than after.")
    return SearchFilters(authors=author_ids, channels=channel_ids, after=start, before=end)


def effective_channels(visible: Sequence[uuid.UUID], filters: SearchFilters) -> list[uuid.UUID]:
    """`in` ∩ the caller's visible channels; every visible channel with no `in`."""
    if not filters.channels:
        return list(visible)
    wanted = set(filters.channels)
    return [c for c in visible if c in wanted]


def _bound(moment: datetime) -> str:
    """UTC, truncated (not rounded) to the millisecond the index stores."""
    utc = moment.astimezone(UTC)
    return f"{utc:%Y-%m-%dT%H:%M:%S}.{utc.microsecond // 1000:03d}Z"


async def search_messages(
    es: AsyncElasticsearch,
    session: AsyncSession,
    *,
    workspace_id: uuid.UUID,
    user_id: uuid.UUID,
    query: str,
    page: PageRequest,
    filters: SearchFilters = NO_FILTERS,
) -> Page[Message]:
    visible = await channels.visible_ids(session, workspace_id=workspace_id, user_id=user_id)
    channel_ids = effective_channels(visible, filters)
    if not channel_ids:
        return Page(items=[], next_cursor=None)

    hit_ids = await _candidate_ids(es, workspace_id, channel_ids, query, page, filters)
    has_more = len(hit_ids) > page.limit
    hit_ids = hit_ids[: page.limit]
    next_cursor = encode_cursor(str(hit_ids[-1])) if has_more else None

    return Page(items=await _hydrate(session, hit_ids, channel_ids), next_cursor=next_cursor)


def validate_query(raw: str, filters: SearchFilters = NO_FILTERS) -> str:
    """Return the trimmed query; "" is allowed only when a filter is given.

    Raises `QueryRequiredError` for no words and no filter. The length cap is
    not here: it is `max_length` on the route's `q`, so FastAPI refuses an
    over-long query before any of this runs.
    """
    query = raw.strip()
    if not query and not filters.given:
        raise QueryRequiredError
    return query


def candidate_query(
    workspace_id: uuid.UUID,
    channel_ids: list[uuid.UUID],
    query: str,
    page: PageRequest,
    filters: SearchFilters = NO_FILTERS,
) -> dict[str, Any]:
    """The `es.search` arguments for one page of candidate ids.

    A pure function so the filters — the whole of search's authorization, since
    the index stores nothing about who may see what — are unit tested without
    Elasticsearch (register D32). `channel_ids` is already `in` ∩ visible; the
    workspace and channel terms stay when there are no words, which is what
    makes `match_all` safe.
    """
    # `operator: and` — every word must match. `match`, not `query_string`: no
    # query syntax is exposed to users.
    words: dict[str, Any] = (
        {"match": {"body": {"query": query, "operator": "and"}}} if query else {"match_all": {}}
    )
    clauses: list[dict[str, Any]] = [
        {"term": {"workspaceId": str(workspace_id)}},
        {"terms": {"channelId": [str(c) for c in channel_ids]}},
        {"term": {"deleted": False}},
    ]
    if filters.authors:
        clauses.append({"terms": {"authorId": [str(a) for a in filters.authors]}})
    bounds: dict[str, str] = {}
    if filters.after is not None:
        bounds["gte"] = _bound(filters.after)
    if filters.before is not None:
        bounds["lt"] = _bound(filters.before)
    if bounds:
        clauses.append({"range": {"createdAt": bounds}})
    request: dict[str, Any] = {
        "index": MESSAGES_ALIAS,
        "query": {"bool": {"must": [words], "filter": clauses}},
        "sort": [{"messageId": "desc"}],
        "size": page.fetch_limit,
        "source": False,
        "track_total_hits": False,
    }
    if page.cursor:
        request["search_after"] = [str(part) for part in page.cursor]
    return request


async def _candidate_ids(
    es: AsyncElasticsearch,
    workspace_id: uuid.UUID,
    channel_ids: list[uuid.UUID],
    query: str,
    page: PageRequest,
    filters: SearchFilters,
) -> list[uuid.UUID]:
    request = candidate_query(workspace_id, channel_ids, query, page, filters)

    try:
        result = await es.search(**request)
    except NotFoundError as exc:
        # The Worker has never run, so the alias does not exist yet: nothing
        # has been indexed, which is an empty result and not an outage.
        if exc.error == "index_not_found_exception":
            return []
        raise SearchUnavailableError from exc
    except (ApiError, TransportError) as exc:
        raise SearchUnavailableError from exc

    return [uuid.UUID(hit["_id"]) for hit in result["hits"]["hits"]]


async def _hydrate(
    session: AsyncSession, ids: list[uuid.UUID], channel_ids: list[uuid.UUID]
) -> list[Message]:
    """The rows behind the hits, in hit order.

    `deleted_at IS NULL` is right here and is not the history exception from
    Conventions §3: search does not return tombstones.
    """
    if not ids:
        return []
    query = select(Message).where(
        Message.id.in_(ids),
        Message.channel_id.in_(channel_ids),
        Message.deleted_at.is_(None),
        # Replies stay in the index but are not results (R12); their root is.
        Message.thread_root_id.is_(None),
    )
    rows = {m.id: m for m in (await session.execute(query)).scalars()}
    return [rows[i] for i in ids if i in rows]
