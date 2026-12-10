"""Load a seed package into a running stack.

Each service's database is written through that service's own SQLAlchemy models,
so the rows are exactly what the service would have written: UUID v7 ids from
the rows' own timestamps, backdated `created_at`, DM channels named by
`messaging.dms.pair_name`, display-name keys from `auth.names.name_key`. Then one
`message.upsert` job per message goes onto `jobs:index`, after the commit, so the
Worker indexes the history exactly as it indexes live traffic — no reindex path
is needed (register D29 stays open).

Ada, Grace and Alan get their Dex email addresses and no external identity: the
first time one signs in through Dex, Auth links the identity to the seeded
account by verified email (`auth.identities`, case 2).

A stack that already has users or messages is refused unless `force`, which
empties the seeded tables of both databases first, and — given an Elasticsearch URL —
deletes and recreates the search index too, so no stale document outlives the rows it
described. Every load, forced or not, holds `seed.stores.seed_lock` on the Auth database for
its whole run, so it never interleaves with a `seed reset` (`seed.reset` writes through this
module's own writers). The `load` command exits 2 for `--force` with no `ELASTICSEARCH_URL`
and 3 when the lock is held.
"""

from __future__ import annotations

import argparse
import asyncio
import os
import re
import sys
import uuid
from dataclasses import dataclass, replace
from datetime import UTC, datetime, time
from pathlib import Path

from sqlalchemy import func, insert, select, text
from sqlalchemy.ext.asyncio import AsyncEngine, create_async_engine

from seed.cli import command
from seed.designs import ORIGIN, created_at, design_id, design_state
from seed.ids import uuid7_at
from seed.mentions import tokenise
from seed.model import Bible, SeedMessage
from seed.package import Package, read_package
from seed.stores import SeedInProgress, empty_search, seed_lock

TESTER_EMAIL = "{username}@collabhub.example"
SEED_EMAIL = "{id}@team.collabhub.example"
UNREAD_FOR_TESTERS = 5
_BATCH = 1000

# Constant statements, never built from input (conventions CH006).
_TRUNCATE_AUTH = text(
    "TRUNCATE external_identities, user_preferences, refresh_tokens, workspace_members, workspaces, users CASCADE"
)
_TRUNCATE_MESSAGING = text(
    "TRUNCATE message_mentions, message_reactions, message_attachments, channel_reads, messages, channel_members, channels CASCADE"
)


class SeedAlreadyLoaded(RuntimeError):  # noqa: N818 — what the person running the script sees
    """The stack already has users or messages; rerun with --force to replace them."""


@dataclass(frozen=True)
class Dsns:
    auth: str
    messaging: str
    canvas: str | None = None
    asset: str | None = None  # only `seed reset` empties Asset's database


@dataclass
class LoadReport:
    users: int = 0
    channels: int = 0
    messages: int = 0
    reactions: int = 0
    reads: int = 0
    mentions: int = 0
    designs: int = 0
    #: The `demo:cycle` a reset wrote last; None for a load, which starts no cycle.
    cycle_id: str | None = None


@dataclass
class _Ids:
    users: dict[str, uuid.UUID]
    workspaces: dict[str, uuid.UUID]
    channels: dict[str, uuid.UUID]


def _story_start(bible: Bible) -> datetime:
    return datetime.combine(bible.start, time(8), tzinfo=UTC)


def _ids(bible: Bible) -> _Ids:
    start = _story_start(bible)
    seq = iter(range(4096))
    return _Ids(
        users={p.id: uuid7_at(start, next(seq), key=f"user:{p.id}") for p in bible.people},
        workspaces={
            w.id: uuid7_at(start, next(seq), key=f"workspace:{w.id}") for w in bible.workspaces
        },
        channels={c.id: uuid7_at(start, next(seq), key=f"channel:{c.id}") for c in bible.channels},
    )


async def _count(engine: AsyncEngine, table) -> int:
    async with engine.connect() as conn:
        return (await conn.execute(select(func.count()).select_from(table))).scalar_one()


async def _load_auth(engine: AsyncEngine, bible: Bible, ids: _Ids) -> int:
    from auth.identities import ADMIN, MEMBER, OWNER
    from auth.models import User, Workspace, WorkspaceMember
    from auth.names import name_key

    start = _story_start(bible)
    owners = {"collabhub": "petra", "northwind": "mira"}
    admins = {"asha", "leila"}
    async with engine.begin() as conn:
        await conn.execute(
            insert(Workspace),
            [
                {"id": ids.workspaces[w.id], "name": w.name, "created_at": start}
                for w in bible.workspaces
            ],
        )
        await conn.execute(
            insert(User),
            [
                {
                    "id": ids.users[p.id],
                    "email": TESTER_EMAIL.format(username=p.dex_username)
                    if p.dex_username
                    else SEED_EMAIL.format(id=p.id),
                    "display_name": p.name,
                    "display_name_key": name_key(p.name),
                    "created_at": start,
                    "updated_at": start,
                }
                for p in bible.people
            ],
        )
        await conn.execute(
            insert(WorkspaceMember),
            [
                {
                    "workspace_id": ids.workspaces[ws],
                    "user_id": ids.users[p.id],
                    "role": OWNER
                    if owners.get(ws) == p.id
                    else ADMIN
                    if p.id in admins
                    else MEMBER,
                    "joined_at": start,
                }
                for p in bible.people
                for ws in p.workspaces
            ],
        )
    return len(bible.people)


def loaded_members(bible: Bible, channel_id: str) -> list[str]:
    """Who the loader makes a member of a channel: the bible's list, in its order, except that
    `factory-bot` is a member of `delivery` only — it posts in other channels without joining.

    One rule for the loader and for the replay's `unpostable`, so who can post there matches
    who was loaded.
    """
    return [
        m for m in bible.members_of(channel_id) if m != "factory-bot" or channel_id == "delivery"
    ]


async def _load_messaging(engine: AsyncEngine, pkg: Package, ids: _Ids, report: LoadReport) -> None:
    from messaging.dms import pair_name
    from messaging.models import (
        ADMIN,
        MEMBER,
        Channel,
        ChannelMember,
        ChannelRead,
        Message,
        MessageMention,
        Reaction,
    )

    bible = pkg.bible
    start = _story_start(bible)
    async with engine.begin() as conn:
        channels = []
        for c in bible.channels:
            members = bible.members_of(c.id)
            name = (
                pair_name(ids.users[members[0]], ids.users[members[1]])
                if c.kind == "dm"
                else c.name
            )
            channels.append({
                "id": ids.channels[c.id], "workspace_id": ids.workspaces[c.workspace], "name": name,
                "topic": c.topic, "kind": c.kind, "created_by": ids.users[members[0]],
                "created_at": start, "updated_at": start,
            })  # fmt: skip
        await conn.execute(insert(Channel), channels)
        await conn.execute(
            insert(ChannelMember),
            [
                {
                    "channel_id": ids.channels[c.id],
                    "user_id": ids.users[p],
                    "joined_at": start,
                    "role": ADMIN if i == 0 and c.kind != "dm" else MEMBER,
                }
                for c in bible.channels
                for i, p in enumerate(loaded_members(bible, c.id))
            ],
        )
        rows = [
            {
                "id": m.id,
                "channel_id": ids.channels[m.channel],
                "author_id": ids.users[m.author],
                "thread_root_id": m.thread_root,
                "body": tokenise(m.body, ids.users),
                "created_at": m.created_at,
            }
            for m in sorted(pkg.messages, key=lambda m: m.id)
        ]
        for i in range(0, len(rows), _BATCH):
            await conn.execute(insert(Message), rows[i : i + _BATCH])
        reactions = [
            {
                "message_id": m.id,
                "user_id": ids.users[who],
                "emoji": emoji,
                "created_at": m.created_at,
            }
            for m in pkg.messages
            for emoji, people in m.reactions.items()
            for who in people
        ]
        for i in range(0, len(reactions), _BATCH):
            await conn.execute(insert(Reaction), reactions[i : i + _BATCH])
        reads = _read_markers(pkg, ids)
        if reads:
            await conn.execute(insert(ChannelRead), reads)
        mentioned = _mention_rows(pkg, ids, rows, reads)
        for i in range(0, len(mentioned), _BATCH):
            await conn.execute(insert(MessageMention), mentioned[i : i + _BATCH])
    report.channels, report.messages = len(channels), len(rows)
    report.reactions, report.reads = len(reactions), len(reads)
    report.mentions = len(mentioned)


def _mention_rows(pkg: Package, ids: _Ids, rows: list[dict], reads: list[dict]) -> list[dict]:
    """A row per person each stored body mentions, by messaging's own rules.

    Who gets a row is `mentions.eligible`: never the author, and in a private channel or a
    DM only its members. The team has read everything, so their mentions are already seen;
    a tester's is new if it is after their read marker in that channel, so the testers open
    the app to new mentions.
    """
    from messaging import mentions

    bible = pkg.bible
    channel_of = {ids.channels[c.id]: c for c in bible.channels}
    members = {
        ids.channels[c.id]: {ids.users[p] for p in bible.members_of(c.id)} for c in bible.channels
    }
    marker = {(r["channel_id"], r["user_id"]): r["last_read_id"] for r in reads}
    testers = {ids.users[p.id] for p in bible.people if p.tester}
    out = []
    for row in rows:
        channel = channel_of[row["channel_id"]]
        people = mentions.eligible(
            mentions.parse(row["body"]),
            author_id=row["author_id"],
            kind=channel.kind,
            member_ids=members[row["channel_id"]],
        )
        for person in sorted(people):
            last = marker.get((row["channel_id"], person))
            seen = person not in testers or last is None or row["id"] <= last
            out.append({
                "message_id": row["id"], "user_id": person, "channel_id": row["channel_id"],
                "thread_root_id": row["thread_root_id"], "created_at": row["created_at"],
                "seen_at": row["created_at"] if seen else None,
            })  # fmt: skip
    return out


_TRUNCATE_CANVAS = text(
    "TRUNCATE document_updates, document_state, document_members, documents CASCADE"
)


async def _load_canvas(engine: AsyncEngine, pkg: Package, ids: _Ids) -> int:
    """Each design and its whole drawing, folded, as Canvas would hold it after a save."""
    from canvas.crdt import fold
    from canvas.models import Document, DocumentState

    documents, states = [], []
    for d in pkg.designs:
        at, doc_id = created_at(d), design_id(d)
        folded = fold(design_state(d), [])
        documents.append({
            "id": doc_id, "workspace_id": ids.workspaces[d.workspace], "name": d.name,
            "owner_id": ids.users[d.owner], "created_at": at, "updated_at": at,
        })  # fmt: skip
        states.append({
            "document_id": doc_id, "yjs_state": folded.state,
            "state_vector": folded.state_vector, "snapshot_at": at,
        })  # fmt: skip
    if documents:
        async with engine.begin() as conn:
            await conn.execute(insert(Document), documents)
            await conn.execute(insert(DocumentState), states)
    return len(documents)


def _read_markers(pkg: Package, ids: _Ids) -> list[dict]:
    """The team has read everything; each tester has the last few top-level messages of each channel unread."""
    bible = pkg.bible
    top: dict[str, list] = {}
    for m in sorted(pkg.messages, key=lambda m: m.id):
        if m.thread_root is None:
            top.setdefault(m.channel, []).append(m)
    reads = []
    for channel, messages in top.items():
        for person in bible.members_of(channel):
            if person == "factory-bot":
                continue
            tester = bible.person(person).tester
            upto = messages[: max(1, len(messages) - UNREAD_FOR_TESTERS)] if tester else messages
            reads.append({"channel_id": ids.channels[channel], "user_id": ids.users[person],
                          "last_read_id": upto[-1].id, "updated_at": upto[-1].created_at})  # fmt: skip
    return reads


async def _index(pkg: Package, ids: _Ids, streams_url: str) -> None:
    from contracts import JOBS_INDEX, MESSAGE_UPSERT, MessageIndexPayload
    from shared import JobQueue

    queue = JobQueue.from_url(streams_url, timeout_seconds=10)
    try:
        for m in pkg.messages:
            payload = MessageIndexPayload(
                message_id=m.id,
                channel_id=ids.channels[m.channel],
                workspace_id=ids.workspaces[pkg.bible.channel(m.channel).workspace],
                author_id=ids.users[m.author],
                body=tokenise(m.body, ids.users),
                created_at=m.created_at,
                version=0,
            )
            await queue.enqueue(JOBS_INDEX, MESSAGE_UPSERT, payload)
    finally:
        await queue.aclose()


_MESSAGE_TOKEN = re.compile(r"\{\{message:([0-9a-f-]{36})\}\}")


def with_origin(pkg: Package, origin: str | None, channels: dict[str, uuid.UUID]) -> Package:
    """The package with its links made this deploy's: each design link's `{{origin}}`, and
    each `{{message:<id>}}` as the SPA's `messageLink`, `<origin>/c/<channel>?message=<id>`
    (the thread's root is top-level, so it needs no `thread=`)."""
    linked = [m for m in pkg.messages if ORIGIN in m.body or "{{message:" in m.body]
    if not linked:
        return pkg
    if not origin:
        raise ValueError("the package has links, but no app origin was given (APP_ORIGIN)")
    base = origin.rstrip("/")
    channel_of = {str(m.id): channels[m.channel] for m in pkg.messages}

    def message_link(match: re.Match[str]) -> str:
        return f"{base}/c/{channel_of[match.group(1)]}?message={match.group(1)}"

    def fill(body: str) -> str:
        return _MESSAGE_TOKEN.sub(message_link, body.replace(ORIGIN, base))

    return replace(
        pkg,
        messages=[
            m.model_copy(update={"body": fill(m.body)}) if m in linked else m for m in pkg.messages
        ],
    )


async def _load_demo_viewer(
    auth: AsyncEngine, messaging: AsyncEngine, pkg: Package, ids: _Ids
) -> None:
    """The demo's one shared identity (D58), written after everything else.

    Auth's own constants name it, so the loader and `POST /auth/viewer` cannot drift.
    It is a `viewer` in every workspace and a plain `member` of every *public* channel —
    nothing private, no DM — so the visibility rules the services already have show it
    exactly what a reader should see. No `external_identities` row: nothing can sign in
    as it, and its `.invalid` address can never be verified by an IdP.

    Its read marker in a public channel is that channel's newest *top-level* message,
    which is what unread counts (D8a); a channel with no messages gets none. The marker
    never moves afterwards: a viewer's `mark_read` is refused.
    """
    from auth.identities import (
        VIEWER,
        VIEWER_DISPLAY_NAME,
        VIEWER_EMAIL,
        VIEWER_USER_ID,
    )
    from auth.models import User, WorkspaceMember
    from auth.names import name_key
    from messaging.models import MEMBER, ChannelMember, ChannelRead

    bible = pkg.bible
    start = _story_start(bible)
    async with auth.begin() as conn:
        await conn.execute(
            insert(User),
            [
                {
                    "id": VIEWER_USER_ID,
                    "email": VIEWER_EMAIL,
                    "display_name": VIEWER_DISPLAY_NAME,
                    "display_name_key": name_key(VIEWER_DISPLAY_NAME),
                    "created_at": start,
                    "updated_at": start,
                }
            ],
        )
        await conn.execute(
            insert(WorkspaceMember),
            [
                {
                    "workspace_id": ids.workspaces[w.id],
                    "user_id": VIEWER_USER_ID,
                    "role": VIEWER,
                    "joined_at": start,
                }
                for w in bible.workspaces
            ],
        )

    public = [c for c in bible.channels if c.kind == "public"]
    newest: dict[str, SeedMessage] = {}
    for message in sorted(pkg.messages, key=lambda m: m.id):
        if message.thread_root is None:
            newest[message.channel] = message
    async with messaging.begin() as conn:
        await conn.execute(
            insert(ChannelMember),
            [
                {
                    "channel_id": ids.channels[c.id],
                    "user_id": VIEWER_USER_ID,
                    "joined_at": start,
                    "role": MEMBER,
                }
                for c in public
            ],
        )
        markers = [
            {
                "channel_id": ids.channels[c.id],
                "user_id": VIEWER_USER_ID,
                "last_read_id": newest[c.id].id,
                "updated_at": newest[c.id].created_at,
            }
            for c in public
            if c.id in newest
        ]
        if markers:
            await conn.execute(insert(ChannelRead), markers)


async def load(
    pkg: Package,
    dsns: Dsns,
    streams_url: str,
    *,
    force: bool,
    origin: str | None = None,
    demo: bool = False,
    elasticsearch_url: str | None = None,
    until: datetime | None = None,
) -> LoadReport:
    from auth.models import User
    from messaging.models import Message

    if until is not None:
        pkg = as_of(pkg, until)
    if pkg.designs and dsns.canvas is None:
        raise ValueError("the package has designs, but no canvas database was given")
    pkg = with_origin(pkg, origin, _ids(pkg.bible).channels)
    auth = create_async_engine(dsns.auth)
    messaging = create_async_engine(dsns.messaging)
    canvas = create_async_engine(dsns.canvas) if dsns.canvas else None
    try:
        # One writer of the seeded stores at a time: a reset and a load truncate the same tables.
        async with seed_lock(auth):
            if force and elasticsearch_url:
                # Whether or not the databases hold anything: a stale index outlives them.
                await empty_search(elasticsearch_url)
            if await _count(auth, User) or await _count(messaging, Message):
                if not force:
                    raise SeedAlreadyLoaded(
                        "the stack already has users or messages; rerun with --force to replace them"
                    )
                async with auth.begin() as conn:
                    await conn.execute(_TRUNCATE_AUTH)
                async with messaging.begin() as conn:
                    await conn.execute(_TRUNCATE_MESSAGING)
                if canvas is not None:
                    async with canvas.begin() as conn:
                        await conn.execute(_TRUNCATE_CANVAS)
            ids = _ids(pkg.bible)
            report = LoadReport(users=await _load_auth(auth, pkg.bible, ids))
            await _load_messaging(messaging, pkg, ids, report)
            if demo:
                await _load_demo_viewer(auth, messaging, pkg, ids)
            if canvas is not None:
                report.designs = await _load_canvas(canvas, pkg, ids)
            await _index(pkg, ids, streams_url)
            return report
    finally:
        await auth.dispose()
        await messaging.dispose()
        if canvas is not None:
            await canvas.dispose()


def as_of(pkg: Package, end: datetime) -> Package:
    """The package as it stood at `end`: messages dated strictly before it, designs made before it.

    The story runs past the day it is loaded, and nothing in the app may be dated in the future.
    A reply after `end` goes, though its root stays; a root is never after its own replies.
    Reactions, mentions, read markers and design shares are derived from the kept messages.
    """
    return replace(
        pkg,
        messages=[m for m in pkg.messages if m.created_at < end],
        designs=[d for d in pkg.designs if created_at(d) < end],
    )


def _instant(value: str) -> datetime:
    """`--until`: an ISO 8601 instant with its zone, so it never depends on the machine's."""
    try:
        parsed = datetime.fromisoformat(value)
    except ValueError as exc:
        raise argparse.ArgumentTypeError(f"{value!r} is not an ISO 8601 instant") from exc
    if parsed.tzinfo is None:
        raise argparse.ArgumentTypeError(f"{value!r} has no time zone; add Z or an offset")
    return parsed.astimezone(UTC)


def _configure(parser) -> None:
    parser.add_argument("package", type=Path)
    parser.add_argument("--force", action="store_true", help="empty the seeded tables first")
    parser.add_argument(
        "--until",
        type=_instant,
        help="load only what is dated before this instant (default: now), e.g. 2026-12-10T12:00:00Z",
    )
    parser.add_argument(
        "--demo",
        action="store_true",
        help="also write the demo's read-only viewer: a viewer in each workspace, a member of each public channel",
    )


@command("load", "load a seed package into the stack named by the environment's DSNs")(_configure)
def run(args) -> int:
    elasticsearch_url = os.environ.get("ELASTICSEARCH_URL") or None
    if args.force and not elasticsearch_url:
        sys.stderr.write(
            "seed load --force refuses: ELASTICSEARCH_URL is not set, so the search index could "
            "not be emptied; nothing was changed\n"
        )
        return 2
    dsns = Dsns(
        auth=os.environ["AUTH_POSTGRES_DSN"],
        messaging=os.environ["MESSAGING_POSTGRES_DSN"],
        canvas=os.environ.get("CANVAS_POSTGRES_DSN"),
    )
    try:
        report = asyncio.run(
            load(
                read_package(args.package),
                dsns,
                os.environ["REDIS_STREAMS_URL"],
                force=args.force,
                origin=os.environ.get("APP_ORIGIN"),
                demo=args.demo,
                elasticsearch_url=elasticsearch_url,
                until=args.until or datetime.now(UTC),
            )
        )
    except SeedInProgress as exc:
        sys.stderr.write(f"{exc}\n")
        return 3
    print(  # noqa: T201
        f"{report.users} people, {report.channels} channels, {report.messages} messages, "
        f"{report.reactions} reactions, {report.reads} read markers, {report.mentions} mentions, "
        f"{report.designs} designs"
    )
    return 0
