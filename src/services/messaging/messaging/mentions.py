"""Mentions (issue gh-29, doc 02 §3.1.8): `<@userId>` tokens in a body, and a row per person.

A mention is **text**: a token `<@` + a hyphenated UUID + `>` in the body, which the
server alone reads (decision 3). `sync` is the only writer of `message_mentions`; the
REST routes and the socket handlers all call it after a create, edit or delete, in the
same transaction, so the six write paths cannot disagree about who is mentioned.

Two kinds of function live here, as in `messages.py`: pure rules over the text, the
channel's kind and the member ids (`parse`, `eligible`, `diff`), unit tested with no
session; and the queries, proven against Postgres.

**Who can see a public channel is not known here.** Messaging holds no workspace
members and does not read Auth's tables (D44, D25), so a public channel's mention
reaches every token's id but the author's. The row is inert for anyone outside the
workspace — every read below is scoped by the reader's `wsp` claim, through the same
visibility query as every other read.

**"New" is a mention's own state.** `seen_at` is set only by the three seen actions
(`seen_up_to_marker`, `seen_in_thread`, `seen_one`) and by nothing that merely reads.
"""

from __future__ import annotations

import re
import uuid
from collections.abc import Collection, Iterable
from dataclasses import dataclass

from sqlalchemy import delete, func, select, update
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from messaging import channels
from messaging.models import (
    PUBLIC,
    Channel,
    ChannelMember,
    ChannelRead,
    Message,
    MessageMention,
)
from shared import CursorPart, Page, PageRequest, build_page

#: The most different people one message or edit may mention (Req 4). A constant:
#: the issue fixes it.
MAX_MENTIONS = 20

_TOKEN = re.compile(
    r"<@([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})>", re.IGNORECASE
)

#: What a mentions cursor holds: the last `message_id` on the page.
MENTIONS_CURSOR: tuple[CursorPart, ...] = (uuid.UUID,)


def parse(body: str) -> list[uuid.UUID]:
    """The distinct people the text's well-formed tokens name, in first-appearance order.

    Anything that is not exactly `<@` + a hyphenated UUID + `>` is text. Hex in either
    case is the same person, because `uuid.UUID` parses both to one value.
    """
    found: dict[uuid.UUID, None] = {}
    for match in _TOKEN.finditer(body):
        found.setdefault(uuid.UUID(match.group(1)), None)
    return list(found)


def mentioned_in(message: Message) -> list[uuid.UUID]:
    """Who a stored message mentions now: nobody, if it is a tombstone."""
    if message.deleted_at is not None:
        return []
    return parse(message.body)


def eligible(
    ids: Iterable[uuid.UUID],
    *,
    author_id: uuid.UUID,
    kind: str,
    member_ids: Collection[uuid.UUID],
) -> set[uuid.UUID]:
    """Who of `ids` a mention in this channel creates a row for.

    Never the author. In a public channel, anyone else (see the module docstring); in
    a private channel or a DM, only people with a `channel_members` row.
    """
    people = {i for i in ids if i != author_id}
    if kind == PUBLIC:
        return people
    return people & set(member_ids)


@dataclass(frozen=True)
class Change:
    """Who gained and who lost a mention row in one write."""

    added: frozenset[uuid.UUID]
    removed: frozenset[uuid.UUID]

    @property
    def affected(self) -> frozenset[uuid.UUID]:
        """Everyone who must be told: a kept mention is in neither set."""
        return self.added | self.removed


def diff(before: Collection[uuid.UUID], after: Collection[uuid.UUID]) -> Change:
    """What moved between the people mentioned before and after."""
    before_set, after_set = frozenset(before), frozenset(after)
    return Change(added=after_set - before_set, removed=before_set - after_set)


async def sync(session: AsyncSession, *, message: Message) -> Change:
    """Bring a message's mention rows in step with its text. The only writer.

    Call after the row change and before the commit, in the same transaction. Removed
    people lose their row, added people get a new unseen one, and kept people's rows
    are not touched — so their `seen_at` is (decision 14). A removed-then-re-added
    mention is therefore new again, whatever it was before.

    Concurrent writes to one message are already serialised by the `UPDATE` row lock
    on `messages`, which every caller has just taken; the insert is `ON CONFLICT DO
    NOTHING` for the one case that gap leaves.
    """
    channel_kind = (
        await session.execute(select(Channel.kind).where(Channel.id == message.channel_id))
    ).scalar_one()
    wanted = mentioned_in(message)

    member_ids: set[uuid.UUID] = set()
    if channel_kind != PUBLIC and wanted:
        member_ids = set(
            (
                await session.execute(
                    select(ChannelMember.user_id).where(
                        ChannelMember.channel_id == message.channel_id,
                        ChannelMember.user_id.in_(wanted),
                    )
                )
            )
            .scalars()
            .all()
        )
    after = eligible(wanted, author_id=message.author_id, kind=channel_kind, member_ids=member_ids)

    before = set(
        (
            await session.execute(
                select(MessageMention.user_id).where(MessageMention.message_id == message.id)
            )
        )
        .scalars()
        .all()
    )
    change = diff(before, after)

    if change.removed:
        await session.execute(
            delete(MessageMention).where(
                MessageMention.message_id == message.id,
                MessageMention.user_id.in_(change.removed),
            )
        )
    if change.added:
        await session.execute(
            insert(MessageMention)
            .values(
                [
                    {
                        "message_id": message.id,
                        "user_id": user_id,
                        "channel_id": message.channel_id,
                        "thread_root_id": message.thread_root_id,
                    }
                    for user_id in change.added
                ]
            )
            .on_conflict_do_nothing()
        )
    return change


async def seen_up_to_marker(
    session: AsyncSession, *, user_id: uuid.UUID, channel_id: uuid.UUID
) -> bool:
    """Mark the reader's top-level mentions at or behind their read marker seen.

    Called after every successful mark-read, moved or not (decision 15), so it reads
    the stored marker, which may be further on than the one just sent. **Top-level
    only**: a reply lives in its thread, and only opening the thread sees it
    (*Where the rules meet* #1). `True` when something changed.
    """
    marker = (
        select(ChannelRead.last_read_id)
        .where(ChannelRead.channel_id == channel_id, ChannelRead.user_id == user_id)
        .scalar_subquery()
    )
    result = await session.execute(
        update(MessageMention)
        .where(
            MessageMention.user_id == user_id,
            MessageMention.channel_id == channel_id,
            MessageMention.thread_root_id.is_(None),
            MessageMention.seen_at.is_(None),
            MessageMention.message_id <= marker,
        )
        .values(seen_at=func.now())
    )
    return result.rowcount > 0


async def seen_in_thread(session: AsyncSession, *, user_id: uuid.UUID, root_id: uuid.UUID) -> bool:
    """Mark the reader's mentions in one root's replies seen — opening the thread."""
    result = await session.execute(
        update(MessageMention)
        .where(
            MessageMention.user_id == user_id,
            MessageMention.thread_root_id == root_id,
            MessageMention.seen_at.is_(None),
        )
        .values(seen_at=func.now())
    )
    return result.rowcount > 0


def _visible_rows(workspace_id: uuid.UUID, user_id: uuid.UUID):
    """The reader's own mention rows, in channels they can see now.

    `channels.visible_ids`' query as a subquery: one definition of "can see", read at
    the time of the request, so a mention hidden by removal or archiving comes back
    with access (Req 11).
    """
    visible = channels.visible_ids_query(workspace_id=workspace_id, user_id=user_id)
    return MessageMention.user_id == user_id, MessageMention.channel_id.in_(visible)


async def seen_one(
    session: AsyncSession, *, workspace_id: uuid.UUID, user_id: uuid.UUID, message_id: uuid.UUID
) -> tuple[uuid.UUID, bool] | None:
    """Mark one mention seen — a click in the list.

    `None` when it is not the caller's, or its channel is not visible to them: one
    answer for both. Otherwise `(channel_id, changed)`; a repeat is `changed=False`,
    which is what makes two tabs or a double click both succeed.
    """
    mine, visible = _visible_rows(workspace_id, user_id)
    channel_id = (
        await session.execute(
            select(MessageMention.channel_id).where(
                MessageMention.message_id == message_id, mine, visible
            )
        )
    ).scalar_one_or_none()
    if channel_id is None:
        return None

    result = await session.execute(
        update(MessageMention)
        .where(
            MessageMention.message_id == message_id,
            MessageMention.user_id == user_id,
            MessageMention.seen_at.is_(None),
        )
        .values(seen_at=func.now())
    )
    return channel_id, result.rowcount > 0


async def page(
    session: AsyncSession,
    *,
    workspace_id: uuid.UUID,
    user_id: uuid.UUID,
    page: PageRequest,
) -> Page[tuple[MessageMention, Message]]:
    """One page of the reader's mentions, newest message first, keyset on `message_id`.

    The message's id is UUID v7, so it is unique and time-ordered: one key part, as
    history uses. The join to `messages` has no `deleted_at` filter on purpose — a
    deleted message has no mention rows, so there is nothing for one to hide.
    """
    mine, visible = _visible_rows(workspace_id, user_id)
    # conventions: ok — a deleted message's mention rows are removed by `sync`, so no row here
    # can point at a tombstone; filtering `deleted_at` would only hide a bug.
    query = (
        select(MessageMention, Message)
        .join(Message, Message.id == MessageMention.message_id)
        .where(mine, visible)
        .order_by(MessageMention.message_id.desc())
        .limit(page.fetch_limit)
    )
    if page.cursor:
        (last_id,) = page.cursor  # parsed and shape-checked by `MENTIONS_CURSOR`
        query = query.where(MessageMention.message_id < last_id)

    rows = [(m, msg) for m, msg in (await session.execute(query)).all()]
    return build_page(rows, page, key=lambda row: (str(row[0].message_id),))


async def new_count(session: AsyncSession, *, workspace_id: uuid.UUID, user_id: uuid.UUID) -> int:
    """How many of the reader's mentions are new, in channels they can see now."""
    mine, visible = _visible_rows(workspace_id, user_id)
    result = await session.execute(
        select(func.count())
        .select_from(MessageMention)
        .where(mine, visible, MessageMention.seen_at.is_(None))
    )
    return result.scalar_one()


async def holders(session: AsyncSession, *, channel_id: uuid.UUID) -> set[uuid.UUID]:
    """Everyone with a mention row in a channel — who to tell when it is archived."""
    result = await session.execute(
        select(MessageMention.user_id).where(MessageMention.channel_id == channel_id).distinct()
    )
    return set(result.scalars().all())
