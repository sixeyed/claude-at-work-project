"""Message domain logic (spec §3.1, §4).

Same shape as `channels.py`: plain async functions taking an `AsyncSession`
first, raising domain exceptions the router translates, no FastAPI imports — so
the same rules serve the REST routes today and the Socket.IO handlers later.

Two rules here are the ones worth stating before the code rather than after.

**Visibility gates reading and writing; membership gates administration.** The
guard on every route into this module is `channels.get_visible`, never
`channels.is_member`. The design doc says "channel member" against these
endpoints, and taken literally it recreates the bug slice 1 removed from channel
detail: nothing in this scope lets a user join a channel themselves, so a
public channel nobody could read would be a channel nobody could ever read.
Posting does not create a membership row either — `myRole` stays `null` for
someone who has said something in a public channel they never joined.

**The read path does not filter `deleted_at`.** A deleted message stays in
history as a tombstone, with its body redacted by the router on the way out. A
tombstone that a reload erases is not a tombstone, and the conversation around a
deleted message stops making sense if the row simply disappears. This is a
documented, message-specific exception to Conventions §3 — and it is why
`ix_messages_channel_time` has no `WHERE deleted_at IS NULL`.
"""

from __future__ import annotations

import uuid
from collections.abc import Sequence
from dataclasses import dataclass
from typing import Literal

from sqlalchemy import func, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from contracts.assets import AttachmentMeta
from messaging import attachments as attachments_domain
from messaging import channels, mentions
from messaging.channels import VersionConflictError
from messaging.models import Message, MessageAttachment
from shared import CursorPart, Page, PageRequest, build_page, encode_cursor

__all__ = [
    "AlreadyDeletedError",
    "BodyRequiredError",
    "BodyTooLongError",
    "DeleteResult",
    "HistoryMode",
    "HistoryParamsError",
    "HistoryWindow",
    "NoSuchMessageError",
    "NotAuthorError",
    "NotDeletableError",
    "TooManyMentionsError",
    "VersionConflictError",
    "create",
    "delete",
    "edit",
    "get",
    "history",
    "history_mode",
    "history_page",
    "is_anchor",
    "validate_body",
    "window_sizes",
]


class BodyRequiredError(Exception):
    """Empty, or nothing but whitespace."""


class BodyTooLongError(Exception):
    """Longer than the configured maximum."""


class TooManyMentionsError(Exception):
    """More different people mentioned than `mentions.MAX_MENTIONS` (Req 4)."""


class NotAuthorError(Exception):
    """Only the person who wrote a message may rewrite it.

    Deleting someone's words is moderation and a channel admin may do it;
    rewriting them under their name is forgery and nobody may.
    """


class NotDeletableError(Exception):
    """Neither the author nor an admin of the channel the message is in."""


class AlreadyDeletedError(Exception):
    """There is nothing left to edit — the row is a tombstone."""


def validate_body(raw: str, *, max_chars: int, allow_empty: bool = False) -> str:
    """Return the body unchanged, or raise the specific rule it breaks.

    `allow_empty` is for a message that carries attachments: it may say nothing.
    A blank body is then stored as `""` — an empty and a whitespace-only body
    read the same, and decision 38 keeps one representation of "no text".

    One exception per rule, so the composer can put a useful message under
    `errors.body` — the same shape `channels.validate_name` uses.

    **The body is not trimmed**, and that is the one real difference from a
    channel name. Markdown is whitespace-sensitive: an indented code block and a
    trailing double space both mean something. Emptiness is judged on the
    stripped string; length is judged on the raw one.

    `max_chars` is a parameter rather than a module constant because the limit
    is configuration (`MESSAGING_MAX_BODY_CHARS`). Passing it keeps send and
    edit from drifting on what "too long" means.
    """
    if not raw.strip():
        if allow_empty:
            return ""
        raise BodyRequiredError
    if len(raw) > max_chars:
        raise BodyTooLongError
    # After the older rules, so "too long" is never masked. The text alone decides,
    # before any lookup: the author's and ineligible people's tokens count, and so
    # both transports and every path judge it the same (decision 11).
    if len(mentions.parse(raw)) > mentions.MAX_MENTIONS:
        raise TooManyMentionsError

    return raw


def check_editable(message: Message, *, user_id: uuid.UUID) -> None:
    """Raise unless `user_id` may rewrite this message. Author only (D8d).

    **State, then authorship — that order is the security property**, and it is
    the order `edit` has always checked in: a deleted message answers "deleted"
    to everyone, rather than "not yours" to some and "deleted" to others.
    Visibility comes before both and is not here: it is a SQL predicate, and a
    message the caller cannot see never reaches this function.

    A pure function over the loaded row (register D32), so the rule is unit
    tested with no session; `edit` is the shell that fetches and writes.
    """
    if message.deleted_at is not None:
        raise AlreadyDeletedError(message.id)
    if message.author_id != user_id:
        raise NotAuthorError(message.id)


def check_deletable(message: Message, *, user_id: uuid.UUID, is_channel_admin: bool) -> None:
    """Raise unless `user_id` may delete this message: its author, or a channel admin.

    **Silent about a message that is already deleted.** A repeat delete returns
    the existing tombstone (D8d), so borrowing `check_editable`'s state check
    here would turn an idempotent retry into a 409.

    `is_channel_admin` is passed in rather than looked up because it costs a
    query, and `delete` only pays for it when the caller is not the author.
    """
    if message.author_id != user_id and not is_channel_admin:
        raise NotDeletableError(message.id)


async def create(
    session: AsyncSession,
    *,
    message_id: uuid.UUID,
    channel_id: uuid.UUID,
    author_id: uuid.UUID,
    body: str,
    max_chars: int,
    thread_root_id: uuid.UUID | None,
    attachments: Sequence[AttachmentMeta] = (),
) -> tuple[Message, list[MessageAttachment]]:
    """Add a message to a channel — a reply when `thread_root_id` is set — with
    the attachments its claim returned.

    **The id is the caller's.** A send chooses it before the claim — Asset has to
    know which message it is claiming for — so it is known before insert, as
    CLAUDE.md requires of every id. The rows come back beside the message
    because they are not on it: a message's attachments are read page-wide.

    An empty body is allowed only for a message that has attachments.

    `thread_root_id` is a required keyword so both send paths say what they
    mean; the caller has already normalised it with `threads.resolve_root`.

    No `IntegrityError` branch, unlike `channels.create`: the only constraints
    that could fire are foreign keys the caller has already proved good.
    """
    body = validate_body(body, max_chars=max_chars, allow_empty=bool(attachments))

    message = Message(
        id=message_id,
        channel_id=channel_id,
        author_id=author_id,
        thread_root_id=thread_root_id,
        body=body,
    )
    session.add(message)
    # The message first: the rows' foreign key points at it.
    await session.flush()
    stored = attachments_domain.add(session, message_id=message_id, metas=attachments)
    await session.flush()
    return message, stored


#: What a history cursor holds: the id of the oldest message on the last page.
HISTORY_CURSOR: tuple[CursorPart, ...] = (uuid.UUID,)


HistoryMode = Literal["latest", "older", "newer", "around"]


class HistoryParamsError(ValueError):
    """Request parameters that don't combine; `field` is where the caller sees it."""

    def __init__(self, field: str, message: str) -> None:
        super().__init__(message)
        self.field = field
        self.message = message


class NoSuchMessageError(Exception):
    """`around` names no top-level message of this channel — unknown, elsewhere, or a reply."""


def history_mode(
    *, has_cursor: bool, around: uuid.UUID | None, direction: Literal["older", "newer"]
) -> HistoryMode:
    """Which page a request asks for, or the parameters that contradict each other.

    A combination is refused rather than resolved: ignoring `around` next to a
    cursor, or `direction=newer` with nothing to be newer than, would serve a
    page the caller didn't ask for. `older` with no cursor is simply the latest
    page, as the route has always answered it.
    """
    if around is not None:
        if has_cursor:
            raise HistoryParamsError("around", "`around` cannot be combined with `cursor`.")
        if direction == "newer":
            raise HistoryParamsError(
                "direction", "`direction=newer` cannot be combined with `around`."
            )
        return "around"
    if direction == "newer":
        if not has_cursor:
            raise HistoryParamsError("direction", "`direction=newer` needs a `cursor`.")
        return "newer"
    return "older" if has_cursor else "latest"


def window_sizes(limit: int) -> tuple[int, int]:
    """`(older rows, the anchor and the newer rows)` for a window of `limit`.

    The older side takes the floor, so an odd limit's extra row goes to the
    newer side; a short side is *not* filled from the other, which keeps a
    window about the message rather than about the channel's end.
    """
    older = limit // 2
    return older, limit - older


def is_anchor(message: Message | None, *, channel_id: uuid.UUID) -> bool:
    """Whether `message` can centre a window on `channel_id`'s history.

    A top-level message of this channel — a tombstone included, because history
    keeps those. A reply lives in its thread, not in history, so it cannot.
    """
    return (
        message is not None and message.channel_id == channel_id and message.thread_root_id is None
    )


@dataclass(frozen=True)
class HistoryWindow:
    """A page of history, newest first, with a cursor for each direction.

    `prev_cursor` means "rows newer than `items[0]` exist" and is `None` only
    when the page reaches the present.
    """

    items: list[Message]
    next_cursor: str | None
    prev_cursor: str | None


def _cursor_of(message: Message) -> str:
    return encode_cursor(str(message.id))


async def history(
    session: AsyncSession,
    *,
    channel_id: uuid.UUID,
    page: PageRequest,
    mode: HistoryMode,
    around: uuid.UUID | None,
) -> HistoryWindow:
    """One page of history in any of the four modes (doc 02 §3.1.1).

    `latest` and `older` are `history_page`, with `older`'s `prev_cursor` added:
    the cursor of its newest item — the cursor row is newer than all of them, so
    there is always something — or, for an empty page, the request's own cursor.
    `newer` and `around` are keyset reads over the same predicates and the same
    index, one extra row on the far side to learn whether more exists. Never
    `OFFSET`.
    """
    base = select(Message).where(Message.channel_id == channel_id, Message.thread_root_id.is_(None))

    if mode in ("latest", "older"):
        found = await history_page(session, channel_id=channel_id, page=page)
        if mode == "latest":
            prev = None
        elif found.items:
            prev = _cursor_of(found.items[0])
        else:
            # Past the oldest row, or past a purge: nothing below the cursor, and
            # "newer than the cursor" is the only honest thing to point back at.
            prev = encode_cursor(str(page.cursor[0])) if page.cursor else None
        return HistoryWindow(found.items, found.next_cursor, prev)

    if mode == "newer":
        if page.cursor is None:
            raise HistoryParamsError("direction", "`direction=newer` needs a `cursor`.")
        (after_id,) = page.cursor
        rows = (
            (
                await session.execute(
                    base.where(Message.id > after_id)
                    .order_by(Message.id.asc())
                    .limit(page.fetch_limit)
                )
            )
            .scalars()
            .all()
        )
        ascending = list(rows[: page.limit])
        items = ascending[::-1]
        prev = _cursor_of(items[0]) if len(rows) > page.limit else None
        return HistoryWindow(items, _cursor_of(items[-1]) if items else None, prev)

    # around
    anchor = await get(session, message_id=around) if around is not None else None
    if anchor is None or not is_anchor(anchor, channel_id=channel_id):
        raise NoSuchMessageError(around)
    n_older, n_newer = window_sizes(page.limit)
    older_rows = (
        (
            await session.execute(
                base.where(Message.id < anchor.id).order_by(Message.id.desc()).limit(n_older + 1)
            )
        )
        .scalars()
        .all()
    )
    newer_rows = (
        (
            await session.execute(
                base.where(Message.id >= anchor.id).order_by(Message.id.asc()).limit(n_newer + 1)
            )
        )
        .scalars()
        .all()
    )
    older_items = list(older_rows[:n_older])
    newer_items = list(newer_rows[:n_newer])
    items = newer_items[::-1] + older_items
    return HistoryWindow(
        items,
        _cursor_of(items[-1]) if len(older_rows) > n_older else None,
        _cursor_of(items[0]) if len(newer_rows) > n_newer else None,
    )


async def history_page(
    session: AsyncSession, *, channel_id: uuid.UUID, page: PageRequest
) -> Page[Message]:
    """One page of a channel's history, newest first.

    Keyset on `id DESC` and one key part only: `messages.id` is UUID v7, so it
    is unique *and* time-ordered, which satisfies `shared/pagination.py`'s "the
    sort key must be unique" without a `(created_at, id)` pair. It also matches
    `ix_messages_channel_time` exactly. Never `OFFSET` — page 500 of a busy
    channel would make the database walk and discard everything before it.

    Newest-first is the wire order and not the screen order. The SPA reverses
    once, in `useMessages`'s `select`; nothing here or in the cache flips it,
    because two layers reversing is one layer too many.

    No `deleted_at` filter — see the module docstring. **Replies are not history**
    (`thread_root_id IS NULL`): they live in their thread, and a root carries
    their count.
    """
    query = (
        select(Message)
        .where(Message.channel_id == channel_id, Message.thread_root_id.is_(None))
        .order_by(Message.id.desc())
        .limit(page.fetch_limit)
    )
    if page.cursor:
        (last_id,) = page.cursor  # parsed and shape-checked by `HISTORY_CURSOR`
        query = query.where(Message.id < last_id)

    rows = (await session.execute(query)).scalars().all()
    return build_page(rows, page, key=lambda m: (str(m.id),))


async def get(session: AsyncSession, *, message_id: uuid.UUID) -> Message | None:
    """One message by id, with no workspace filter of its own.

    Workspace-blind on purpose. It is never called without the channel
    visibility guard behind it, and that guard is what turns "not yours" into
    the same 404 as "not there". Putting a half-check here as well would look
    like defence and would be one more place for the two rules to disagree.
    """
    return await session.get(Message, message_id)


async def _visible(
    session: AsyncSession,
    *,
    workspace_id: uuid.UUID,
    user_id: uuid.UUID,
    message_id: uuid.UUID,
) -> Message | None:
    """The message, if the caller can see the channel it is in.

    `get` above is workspace-blind, and these two writers cannot rely on their
    caller having checked: an `edit` built on the assumption that loading the
    row proved something authorizes on nothing. So the visibility test is here,
    against the loaded row's own `channel_id`, and it is `get_visible` and never
    `is_member` — the same rule the reads follow.
    """
    message = await get(session, message_id=message_id)
    if message is None:
        return None

    visible = await channels.get_visible(
        session,
        workspace_id=workspace_id,
        user_id=user_id,
        channel_id=message.channel_id,
    )
    return message if visible else None


async def edit(
    session: AsyncSession,
    *,
    workspace_id: uuid.UUID,
    user_id: uuid.UUID,
    message_id: uuid.UUID,
    body: str,
    expected_version: int,
    max_chars: int,
) -> Message | None:
    """Rewrite a message. Author only, no time window.

    **The order of the checks is the security property**, not a style choice.
    Visibility, then state, then authorship: asking "are you the author?" first
    would answer "no" for a message in a private channel the caller has never
    been in, which tells them the message is there.

    `edited_at` is what the "edited" marker reads, and it is set on every
    successful edit — including one that leaves the text identical. No
    dirty-check: `version` feeds the Elasticsearch external version, which wants
    to move forward monotonically, and a no-op edit is not worth a special case.

    There is no `updated_at` on this table, unlike `channels`. `edited_at` is
    the equivalent, and copying the channel pattern verbatim would not run.

    `None` means the caller may not see it — the router turns that into the same
    404 an absent id gets.
    """
    message = await _visible(
        session, workspace_id=workspace_id, user_id=user_id, message_id=message_id
    )
    if message is None:
        return None
    check_editable(message, user_id=user_id)

    body = validate_body(body, max_chars=max_chars)

    # The guarded update from `channels.rename`, and the same reason the
    # existence checks came first: `rowcount == 0` has to mean one thing.
    # Folding `deleted_at IS NULL` in here would make a deleted row and a stale
    # version indistinguishable, and the client would be told "someone else
    # changed this" about a message that is gone.
    result = await session.execute(
        update(Message)
        .where(Message.id == message_id, Message.version == expected_version)
        .values(body=body, edited_at=func.now(), version=Message.version + 1)
    )
    if result.rowcount == 0:
        raise VersionConflictError(message_id)

    # The Core UPDATE left the loaded object holding the old version and body,
    # and serialising that would hand the client a version the row no longer
    # has — so their next edit would 409 for no reason they could see.
    await session.refresh(message)
    return message


@dataclass(frozen=True)
class DeleteResult:
    """The tombstone, and whether *this* call made it.

    A repeat delete returns the existing tombstone without bumping `version`,
    and the index producer needs to know that: a job for an unchanged version
    would be refused by Elasticsearch anyway, so it is not worth sending.
    """

    message: Message
    deleted_now: bool


async def delete(
    session: AsyncSession,
    *,
    workspace_id: uuid.UUID,
    user_id: uuid.UUID,
    message_id: uuid.UUID,
) -> DeleteResult | None:
    """Tombstone a message. Author, or an admin of the channel it is in.

    **Unconditional on version** — deleting a message someone just edited is not
    a conflict worth surfacing — but conditional on not being deleted already.
    A second delete returns the existing tombstone untouched, with
    `deleted_now=False`: no second timestamp and no second version bump, which
    is what idempotent has to mean and what keeps the Elasticsearch external
    version from moving for a document that did not change.

    **The stored `body` is left alone.** Blanking it looks tidy, changes nothing
    a client can see — the mapper redacts every deleted row on the way out — and
    destroys data silently. Hard deletion belongs to a retention job whose window
    is an open decision; a delete path that erased the text now would pre-empt
    it.

    `edited_at` is left alone too, so a message that was edited and then deleted
    carries both timestamps. The client renders the tombstone from `deletedAt`
    alone and never shows an edited marker on a deleted row.
    """
    message = await _visible(
        session, workspace_id=workspace_id, user_id=user_id, message_id=message_id
    )
    if message is None:
        return None

    # The admin lookup is a query, so the author never pays for it.
    is_channel_admin = message.author_id != user_id and await channels.is_admin(
        session, channel_id=message.channel_id, user_id=user_id
    )
    check_deletable(message, user_id=user_id, is_channel_admin=is_channel_admin)

    if message.deleted_at is not None:
        return DeleteResult(message, deleted_now=False)

    await session.execute(
        update(Message)
        .where(Message.id == message_id, Message.deleted_at.is_(None))
        .values(deleted_at=func.now(), version=Message.version + 1)
    )
    await session.refresh(message)
    return DeleteResult(message, deleted_now=True)
