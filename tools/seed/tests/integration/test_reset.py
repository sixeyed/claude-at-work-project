"""`seed reset` against real stores: four Postgres databases, R1, R3, Elasticsearch, Garage
(gh-51, plan Task 2).

The stack is first loaded with the *whole* package and then given a row in every table, a key
or two in each Redis role, two objects and a stale search document, so a reset that forgot a
store leaves something to find, and a reloaded table holds more before than after.

`seed.reset` is imported at the top: every test here needs it, so the red for the file is
`ModuleNotFoundError: No module named 'seed.reset'`.
"""

from __future__ import annotations

import asyncio
import json
import uuid
from dataclasses import replace
from datetime import UTC, datetime, timedelta
from itertools import pairwise
from pathlib import Path

import boto3
import pytest
import redis.asyncio as aioredis
from botocore.config import Config
from elasticsearch import BadRequestError
from seed.cli import main
from seed.ids import uuid7_at
from seed.load import Dsns, load
from seed.model import Bible, SeedMessage, load_yaml
from seed.package import package, read_package
from seed.reset import Bucket, NotDemoMode, SeedInProgress, Stores, reset
from sqlalchemy import insert, text
from sqlalchemy.ext.asyncio import create_async_engine

from shared import uuid7
from worker.index import MESSAGES_MAPPINGS, ensure_messages_index

BIBLE = load_yaml(Path(__file__).resolve().parents[1] / "fixtures/story/bible.yaml", Bible)
F = datetime(2026, 9, 14, 10, tzinfo=UTC)  # the first message
NOW = datetime(2026, 12, 5, 12, tzinfo=UTC)
DAY = timedelta(days=1)
VIEWER = "00000000-0000-7000-8000-00000000d3e0"
LOCK_KEY = 1592593753  # 0x5EED0D59, written out: the test does not import it from the build


def msg(when, channel, author, body, root=None, reactions=None) -> SeedMessage:
    return SeedMessage(id=uuid7_at(when), scene="S", channel=channel, author=author,
                       created_at=when, body=body, thread_root=root, reactions=reactions or {})  # fmt: skip


_ROOT = msg(F, "architecture", "petra", "Proposal: WebSocket only")
ROWS = {
    "root": _ROOT,
    "reply": msg(F + DAY, "architecture", "rui", "why not polling?", root=_ROOT.id,
                 reactions={"thumbsup": ["rui", "petra"]}),
    "late_reply": msg(F + 20 * DAY, "architecture", "asha", "Decided.", root=_ROOT.id,
                      reactions={"thumbsup": ["rui"]}),
    "hi": msg(F + 2 * DAY, "general", "ada", "hi all"),
    "later": msg(F + 15 * DAY, "general", "rui", "@ada later"),
    "try": msg(F + 3 * DAY, "general", "rui", "@ada can you try it?"),
    "dm": msg(F + 4 * DAY, "dm-cody-cora", "cody", "flaky again"),
}  # fmt: skip
OPENING = ["root", "reply", "hi", "try", "dm"]
OPENING_IDS = {ROWS[k].id for k in OPENING}
ALL_MESSAGES = list(ROWS.values())
# What a reset puts back: the rest of every table is emptied.
RELOADED = {
    "users", "workspaces", "workspace_members", "channels", "channel_members", "messages",
    "message_reactions", "message_mentions", "channel_reads",
}  # fmt: skip


@pytest.fixture
def package_path(tmp_path) -> Path:
    return package(tmp_path, 1, BIBLE, [], [], ALL_MESSAGES)


@pytest.fixture
def reset_pkg(package_path):
    return read_package(package_path)


@pytest.fixture
def bucket(garage_server) -> Bucket:
    return Bucket(
        endpoint=garage_server.endpoint,
        access_key=garage_server.access_key,
        secret_key=garage_server.secret_key,
        name=garage_server.bucket,
    )


@pytest.fixture
def stores(
    auth_dsn, messaging_dsn, canvas_dsn, asset_dsn, cache_url, streams_url, elasticsearch_url,
    elasticsearch, bucket,
) -> Stores:  # fmt: skip
    return Stores(
        auth=auth_dsn,
        messaging=messaging_dsn,
        canvas=canvas_dsn,
        asset=asset_dsn,
        cache_url=cache_url,
        streams_url=streams_url,
        elasticsearch_url=elasticsearch_url,
        bucket=bucket,
    )


@pytest.fixture
def s3(bucket):
    return boto3.client(
        "s3",
        endpoint_url=bucket.endpoint,
        aws_access_key_id=bucket.access_key,
        aws_secret_access_key=bucket.secret_key,
        region_name="garage",
        config=Config(signature_version="s3v4", s3={"addressing_style": "path"}),
    )


def keys_in(s3, bucket) -> list[str]:
    found = s3.list_objects_v2(Bucket=bucket.name)
    return sorted(o["Key"] for o in found.get("Contents", []))


async def scalar(dsn: str, sql: str, **params):
    engine = create_async_engine(dsn)
    async with engine.connect() as conn:
        value = (await conn.execute(text(sql), params)).scalar()
    await engine.dispose()
    return value


async def rows(dsn: str, sql: str, **params):
    engine = create_async_engine(dsn)
    async with engine.connect() as conn:
        found = (await conn.execute(text(sql), params)).all()
    await engine.dispose()
    return found


async def execute(dsn: str, statement) -> None:
    engine = create_async_engine(dsn)
    async with engine.begin() as conn:
        await conn.execute(statement)
    await engine.dispose()


# Constant text: Postgres quotes each name, and counts it through `query_to_xml`.
_COUNTS = (
    "select tablename, (xpath('/row/c/text()', query_to_xml("
    "format('select count(*) as c from %I.%I', schemaname, tablename), false, true, '')))[1]::text::int"
    " from pg_tables where schemaname = 'public' and tablename <> 'alembic_version' order by tablename"
)


async def table_counts(dsn: str) -> dict[str, int]:
    return dict(await rows(dsn, _COUNTS))


async def captured_ids(stores) -> dict[str, list[str]]:
    """The ids a reset must keep, each sorted."""
    return {
        "users": [str(r[0]) for r in await rows(stores.auth, "select id from users order by id")],
        "workspaces": [
            str(r[0]) for r in await rows(stores.auth, "select id from workspaces order by id")
        ],
        "channels": [
            str(r[0]) for r in await rows(stores.messaging, "select id from channels order by id")
        ],
    }


@pytest.fixture
async def planted(empty, reset_pkg, stores, elasticsearch, redis_cache, redis_streams, s3, bucket):
    """The whole package loaded, then something in every store a reset must remove."""
    from asset.models import Asset
    from auth.models import ExternalIdentity, RefreshToken, UserPreferences
    from canvas.models import Document, DocumentMember, DocumentState, DocumentUpdate
    from messaging.models import MessageAttachment

    await load(
        reset_pkg,
        Dsns(auth=stores.auth, messaging=stores.messaging, canvas=stores.canvas),
        stores.streams_url,
        force=False,
        demo=True,
    )
    ada = await scalar(stores.auth, "select id from users where email like 'ada@%'")
    workspace = await scalar(stores.auth, "select id from workspaces order by name limit 1")
    asset_id, design = uuid7(), uuid7()
    await execute(stores.auth, insert(ExternalIdentity).values(
        id=uuid7(), user_id=ada, provider="dex", subject="ada-subject"))  # fmt: skip
    await execute(stores.auth, insert(UserPreferences).values(user_id=ada, prefs={"theme": "dark"}))
    await execute(stores.auth, insert(RefreshToken).values(
        id=uuid7(), user_id=ada, workspace_id=workspace, token_hash=b"hash",
        issued_at=NOW, expires_at=NOW + DAY))  # fmt: skip
    await execute(stores.asset, insert(Asset).values(
        id=asset_id, workspace_id=workspace, owner_id=ada, file_name="a.png",
        content_type="image/png", size_bytes=3, purpose="attachment", bucket=bucket.name,
        object_key="a/a.png"))  # fmt: skip
    await execute(stores.canvas, insert(Document).values(
        id=design, workspace_id=workspace, name="Service map", owner_id=ada))  # fmt: skip
    await execute(stores.canvas, insert(DocumentState).values(
        document_id=design, yjs_state=b"s", state_vector=b"v"))  # fmt: skip
    await execute(stores.canvas, insert(DocumentUpdate).values(document_id=design, update=b"u"))
    await execute(stores.canvas, insert(DocumentMember).values(
        document_id=design, user_id=ada, role="editor"))  # fmt: skip
    await execute(stores.messaging, insert(MessageAttachment).values(
        message_id=ROWS["root"].id, position=0, asset_id=asset_id, file_name="a.png",
        content_type="image/png", size_bytes=3))  # fmt: skip

    await redis_cache.set("auth:revoked:x", "1")
    await redis_cache.set("demo:cycle", "old")
    await redis_streams.xadd("jobs:index:dead", {"data": "{}"})
    await redis_streams.xgroup_create("jobs:index", "worker", id="0")
    await redis_streams.xadd("jobs:keep", {"data": "{}"})

    # The bucket is one per session and other services' tests leave objects in it: start empty.
    for page in s3.get_paginator("list_objects_v2").paginate(Bucket=bucket.name):
        for leftover in page.get("Contents", []):
            s3.delete_object(Bucket=bucket.name, Key=leftover["Key"])
    s3.put_object(Bucket=bucket.name, Key="top.txt", Body=b"x")
    s3.put_object(Bucket=bucket.name, Key="prefix/nested.txt", Body=b"y")

    await ensure_messages_index(elasticsearch)
    await elasticsearch.index(
        index="messages",
        id="stale",
        document={"messageId": str(uuid7()), "channelId": str(uuid7()), "body": "stale"},
        refresh=True,
    )
    return await captured_ids(stores)


async def snapshot(stores, redis_cache, redis_streams, elasticsearch, s3, bucket) -> dict:
    """Everything a refused or interrupted reset must leave as it found it."""
    return {
        "messages": await scalar(stores.messaging, "select count(*) from messages"),
        "users": await scalar(stores.auth, "select count(*) from users"),
        "assets": await scalar(stores.asset, "select count(*) from assets"),
        "r1": sorted(await redis_cache.keys("*")),
        "cycle": await redis_cache.get("demo:cycle"),
        "jobs": await redis_streams.xlen("jobs:index"),
        "dead": await redis_streams.xlen("jobs:index:dead"),
        "keep": await redis_streams.xlen("jobs:keep"),
        "stale": (await elasticsearch.count(index="messages"))["count"],
        "objects": keys_in(s3, bucket),
    }


async def run_reset(reset_pkg, stores, **kwargs):
    return await reset(reset_pkg, stores, demo_mode=True, now=NOW, **kwargs)


# --- the guard ---------------------------------------------------------------


async def test_without_demo_mode_nothing_changes_and_with_it_everything_does(
    planted, reset_pkg, stores, redis_cache, redis_streams, elasticsearch, s3, bucket
):
    before = await snapshot(stores, redis_cache, redis_streams, elasticsearch, s3, bucket)
    assert before["messages"] == 7
    assert before["r1"] == ["auth:revoked:x", "demo:cycle"]
    assert (before["dead"], before["stale"], before["assets"]) == (1, 1, 1)
    assert before["objects"] == ["prefix/nested.txt", "top.txt"]

    with pytest.raises(NotDemoMode):
        await reset(reset_pkg, stores, demo_mode=False, now=NOW)

    assert await snapshot(stores, redis_cache, redis_streams, elasticsearch, s3, bucket) == before

    # The positive: the same stores, with demo mode on, are emptied.
    await run_reset(reset_pkg, stores)
    assert await redis_cache.exists("auth:revoked:x") == 0


# --- emptied -----------------------------------------------------------------


async def test_every_table_but_alembic_version_is_emptied(planted, reset_pkg, stores) -> None:
    databases = {
        "auth": stores.auth, "messaging": stores.messaging, "canvas": stores.canvas,
        "asset": stores.asset,
    }  # fmt: skip
    # First: every table holds a row, so a table the fixture forgot fails here, not at 0 later.
    for name, dsn in databases.items():
        empty_tables = [t for t, n in (await table_counts(dsn)).items() if n == 0]
        assert empty_tables == [], f"{name}: the fixture planted nothing in {empty_tables}"

    await run_reset(reset_pkg, stores)

    for name, dsn in databases.items():
        counts = await table_counts(dsn)
        assert counts, name
        leftover = {t: n for t, n in counts.items() if t not in RELOADED and n}
        assert leftover == {}, f"{name}: not emptied: {leftover}"
        assert await scalar(dsn, "select count(*) from alembic_version") == 1
    ids = {r[0] for r in await rows(stores.messaging, "select id from messages")}
    assert ids == OPENING_IDS


async def test_r1_holds_only_the_new_cycle(planted, reset_pkg, stores, redis_cache) -> None:
    await run_reset(reset_pkg, stores)

    assert await redis_cache.keys("*") == ["demo:cycle"]
    assert await redis_cache.get("demo:cycle") != "old"


async def test_the_streams_hold_only_the_openings_jobs(
    planted, reset_pkg, stores, redis_streams
) -> None:
    await run_reset(reset_pkg, stores)

    assert await redis_streams.exists("jobs:index:dead") == 0
    entries = await redis_streams.xrange("jobs:index")
    queued = {json.loads(fields["data"])["payload"]["messageId"] for _, fields in entries}
    assert len(entries) == 5
    assert queued == {str(i) for i in OPENING_IDS}
    assert await redis_streams.xinfo_groups("jobs:index") == []
    # Neither R1's FLUSHALL nor an R3 FLUSHDB: a stream that is none of the two is kept.
    assert await redis_streams.xlen("jobs:keep") == 1


async def test_the_bucket_is_emptied_and_kept(planted, reset_pkg, stores, s3, bucket) -> None:
    assert keys_in(s3, bucket) == ["prefix/nested.txt", "top.txt"]

    await run_reset(reset_pkg, stores)

    assert keys_in(s3, bucket) == []
    assert s3.head_bucket(Bucket=bucket.name)["ResponseMetadata"]["HTTPStatusCode"] == 200


async def test_search_is_rebuilt_empty_and_mapped(
    planted, reset_pkg, stores, elasticsearch
) -> None:
    assert (await elasticsearch.count(index="messages"))["count"] == 1  # the stale document

    await run_reset(reset_pkg, stores)

    assert set(await elasticsearch.indices.get_alias(name="messages")) == {"messages-v1"}
    assert (await elasticsearch.count(index="messages"))["count"] == 0
    mapping = (await elasticsearch.indices.get_mapping(index="messages-v1"))["messages-v1"]
    assert mapping["mappings"]["dynamic"] == "strict"
    assert mapping["mappings"]["properties"] == MESSAGES_MAPPINGS["properties"]
    with pytest.raises(BadRequestError):
        await elasticsearch.index(index="messages", document={"surprise": 1})


async def test_search_with_no_index_at_all_is_created(
    reset_pkg, stores, elasticsearch, redis_streams
) -> None:
    assert not await elasticsearch.indices.exists(index="messages-v1")

    await run_reset(reset_pkg, stores)

    assert set(await elasticsearch.indices.get_alias(name="messages")) == {"messages-v1"}


async def test_a_concrete_messages_index_is_replaced_by_the_alias(
    reset_pkg, stores, elasticsearch
) -> None:
    """What a Worker upsert into a missing alias auto-creates: a real index called `messages`."""
    await elasticsearch.indices.create(index="messages")
    assert not await elasticsearch.indices.exists_alias(name="messages")

    await run_reset(reset_pkg, stores)

    assert set(await elasticsearch.indices.get_alias(name="messages")) == {"messages-v1"}
    assert await elasticsearch.indices.exists_alias(name="messages")


# --- loaded ------------------------------------------------------------------


async def test_the_team_and_the_opening_are_loaded_and_nothing_else(
    planted, reset_pkg, stores
) -> None:
    await run_reset(reset_pkg, stores)

    assert await scalar(stores.auth, "select count(*) from users") == len(BIBLE.people) + 1
    assert await scalar(stores.auth, "select count(*) from workspaces") == 2
    assert await scalar(stores.messaging, "select count(*) from channels") == len(BIBLE.channels)
    assert {r[0] for r in await rows(stores.messaging, "select id from messages")} == OPENING_IDS
    reacted = {
        r[0] for r in await rows(stores.messaging, "select message_id from message_reactions")
    }
    assert reacted == {ROWS["reply"].id}
    assert await scalar(stores.messaging, "select count(*) from message_reactions") == 2
    mentioned = {
        r[0] for r in await rows(stores.messaging, "select message_id from message_mentions")
    }
    assert mentioned == {ROWS["try"].id}  # `@ada later` is after the cutoff, so it has no row
    assert await scalar(stores.canvas, "select count(*) from documents") == 0


async def test_the_opening_is_moved_to_now(planted, reset_pkg, stores, redis_streams) -> None:
    await run_reset(reset_pkg, stores)

    stamps = [
        r[0]
        for r in await rows(stores.messaging, "select created_at from messages order by created_at")
    ]
    assert stamps[-1] == NOW - timedelta(minutes=1)
    assert [b - a for a, b in pairwise(stamps)] == [DAY] * 4  # the package's gaps
    assert {r[0] for r in await rows(stores.messaging, "select id from messages")} == OPENING_IDS
    # A reaction takes its message's moved time.
    assert await scalar(stores.messaging, "select count(*) from message_reactions") == 2
    assert await scalar(
        stores.messaging,
        "select count(*) from message_reactions r join messages m on m.id = r.message_id"
        " where r.created_at <> m.created_at",
    ) == 0  # fmt: skip
    # So does each job.
    moved = {
        str(i): await scalar(stores.messaging, "select created_at from messages where id = :i", i=i)
        for i in OPENING_IDS
    }
    for _, fields in await redis_streams.xrange("jobs:index"):
        payload = json.loads(fields["data"])["payload"]
        assert datetime.fromisoformat(payload["createdAt"]) == moved[payload["messageId"]]


async def test_ids_that_outlive_a_reset_are_the_same(planted, reset_pkg, stores) -> None:
    before = planted
    await run_reset(reset_pkg, stores)
    first = await captured_ids(stores)
    await run_reset(reset_pkg, stores)
    second = await captured_ids(stores)

    assert before["users"]
    assert before["channels"]
    assert first == before
    assert second == before
    assert VIEWER in before["users"]


async def test_the_viewers_markers_are_each_public_channels_newest_opening_top_level_message(
    planted, reset_pkg, stores
) -> None:
    await run_reset(reset_pkg, stores)

    async def marker(channel: str):
        return await scalar(
            stores.messaging,
            "select r.last_read_id from channel_reads r join channels c on c.id = r.channel_id"
            " where r.user_id = :v and c.name = :n",
            v=VIEWER,
            n=channel,
        )

    assert await marker("architecture") == ROWS["root"].id  # not the F+1 d reply, not F+20 d
    assert await marker("general") == ROWS["try"].id  # not `@ada later`
    assert await marker("random") is None
    assert await scalar(
        stores.messaging, "select count(*) from channel_reads where user_id = :v", v=VIEWER
    ) == 2  # fmt: skip


async def test_the_report_carries_the_cycle_it_wrote(
    planted, reset_pkg, stores, redis_cache
) -> None:
    """gh-52 (plan Task 4, decision 32): the replay reads the cycle id off the report, so it
    is the one R1 holds — not a second read, and not the previous cycle's."""
    report = await run_reset(reset_pkg, stores)

    written = await redis_cache.get("demo:cycle")
    assert written != "old"
    assert report.cycle_id == written
    assert uuid.UUID(report.cycle_id).version == 7


# --- order and failure ---------------------------------------------------------


async def test_a_reset_that_cannot_reach_search_queues_nothing_loads_nothing_and_writes_no_cycle(
    planted, reset_pkg, stores, redis_cache, redis_streams
) -> None:
    unreachable = replace(stores, elasticsearch_url="http://127.0.0.1:1")

    with pytest.raises(Exception):  # noqa: B017, PT011 — whichever client error the refusal raises
        await run_reset(reset_pkg, unreachable)

    assert await redis_streams.xlen("jobs:index") == 0
    assert await scalar(stores.messaging, "select count(*) from messages") == 0
    assert await redis_cache.exists("demo:cycle") == 0


async def test_the_cycle_is_a_new_uuid7_written_after_the_last_job(
    planted, reset_pkg, stores, redis_cache, cache_url
) -> None:
    events: list[dict] = []

    async def drain(monitor) -> None:
        async for info in monitor.listen():
            events.append(info)
            if "end-of-reset" in info["command"]:
                return

    watcher = aioredis.from_url(cache_url, decode_responses=True)  # no socket timeout
    async with watcher.monitor() as monitor:
        task = asyncio.create_task(drain(monitor))
        await run_reset(reset_pkg, stores)
        first = await redis_cache.get("demo:cycle")
        await redis_cache.echo("end-of-reset")  # the anchor: server-ordered after the reset
        await asyncio.wait_for(task, 10)
    await watcher.aclose()

    def verb(info) -> tuple[str, str]:
        tokens = info["command"].split(" ")
        return tokens[0].upper(), tokens[1] if len(tokens) > 1 else ""

    jobs = [i for i, e in enumerate(events) if e["db"] == 2 and verb(e) == ("XADD", "jobs:index")]
    cycles = [i for i, e in enumerate(events) if e["db"] == 0 and verb(e) == ("SET", "demo:cycle")]
    assert len(jobs) == 5
    assert len(cycles) == 1
    assert cycles[0] > max(jobs)
    assert uuid.UUID(first).version == 7
    await run_reset(reset_pkg, stores)
    assert await redis_cache.get("demo:cycle") != first


async def test_a_reset_that_fails_part_way_leaves_no_cycle(
    planted, reset_pkg, stores, redis_cache
) -> None:
    broken = replace(stores, bucket=replace(stores.bucket, secret_key="wrong"))
    assert await redis_cache.get("demo:cycle") == "old"

    with pytest.raises(Exception):  # noqa: B017, PT011 — the S3 client's refusal
        await run_reset(reset_pkg, broken)

    assert await redis_cache.exists("demo:cycle") == 0  # emptied at the start, never rewritten


# --- one at a time -----------------------------------------------------------


async def test_a_held_lock_refuses_a_reset_and_changes_nothing(
    planted, reset_pkg, stores, redis_cache, redis_streams, elasticsearch, s3, bucket
) -> None:
    before = await snapshot(stores, redis_cache, redis_streams, elasticsearch, s3, bucket)
    holder = create_async_engine(stores.auth)
    async with holder.connect() as conn:
        assert (
            await conn.execute(text("select pg_try_advisory_lock(:k)"), {"k": LOCK_KEY})
        ).scalar()

        with pytest.raises(SeedInProgress):
            await run_reset(reset_pkg, stores)

        assert (
            await snapshot(stores, redis_cache, redis_streams, elasticsearch, s3, bucket) == before
        )
        await conn.execute(text("select pg_advisory_unlock(:k)"), {"k": LOCK_KEY})
    await holder.dispose()

    # The positive: once released, the same call runs.
    await run_reset(reset_pkg, stores)
    assert await scalar(stores.messaging, "select count(*) from messages") == 5


async def test_two_resets_at_once_one_runs_and_one_exits(planted, reset_pkg, stores) -> None:
    outcomes = await asyncio.gather(
        run_reset(reset_pkg, stores), run_reset(reset_pkg, stores), return_exceptions=True
    )

    refused = [o for o in outcomes if isinstance(o, SeedInProgress)]
    ran = [o for o in outcomes if not isinstance(o, BaseException)]
    assert len(refused) == 1, outcomes
    assert len(ran) == 1, outcomes
    assert {r[0] for r in await rows(stores.messaging, "select id from messages")} == OPENING_IDS
    assert await scalar(stores.messaging, "select count(*) from messages") == 5


@pytest.mark.parametrize("load_first", [True, False])
async def test_a_load_and_a_reset_at_once_one_runs_and_one_exits(
    planted, reset_pkg, stores, redis_cache, load_first
) -> None:
    dsns = Dsns(auth=stores.auth, messaging=stores.messaging, canvas=stores.canvas)

    def a_load():
        return load(reset_pkg, dsns, stores.streams_url, force=True, demo=True,
                    elasticsearch_url=stores.elasticsearch_url)  # fmt: skip

    calls = [a_load(), run_reset(reset_pkg, stores)]
    if not load_first:
        calls.reverse()
    outcomes = await asyncio.gather(*calls, return_exceptions=True)

    refused = [o for o in outcomes if isinstance(o, SeedInProgress)]
    assert len(refused) == 1, outcomes
    assert not [o for o in outcomes if isinstance(o, BaseException) and o not in refused], outcomes
    # Which one lost is not fixed by who started first: judge the stores by who raised.
    messages = await scalar(stores.messaging, "select count(*) from messages")
    cycle = await redis_cache.get("demo:cycle")
    reset_won = [o for o in outcomes if not isinstance(o, BaseException)]
    assert len(reset_won) == 1
    if cycle == "old":  # the reset was refused: the load's whole package stands
        assert messages == 7
    else:  # the load was refused: the reset's opening and a new cycle
        assert messages == 5
        assert uuid.UUID(cycle).version == 7


# --- the command ---------------------------------------------------------------


@pytest.fixture
def command_env(monkeypatch, stores, bucket):
    for name, value in {
        "AUTH_POSTGRES_DSN": stores.auth,
        "MESSAGING_POSTGRES_DSN": stores.messaging,
        "CANVAS_POSTGRES_DSN": stores.canvas,
        "ASSET_POSTGRES_DSN": stores.asset,
        "REDIS_CACHE_URL": stores.cache_url,
        "REDIS_STREAMS_URL": stores.streams_url,
        "ELASTICSEARCH_URL": stores.elasticsearch_url,
        "OBJECT_STORE_ENDPOINT": bucket.endpoint,
        "OBJECT_STORE_ACCESS_KEY": bucket.access_key,
        "OBJECT_STORE_SECRET_KEY": bucket.secret_key,
        "OBJECT_STORE_BUCKET": bucket.name,
    }.items():
        monkeypatch.setenv(name, value)
    monkeypatch.delenv("DEMO_MODE", raising=False)
    monkeypatch.delenv("DEMO_OPENING_DAYS", raising=False)
    return monkeypatch


async def test_the_command_refuses_without_DEMO_MODE_and_runs_with_it(  # noqa: N802
    planted, package_path, stores, command_env, capsys, redis_cache, redis_streams, elasticsearch,
    s3, bucket,
) -> None:  # fmt: skip
    before = await snapshot(stores, redis_cache, redis_streams, elasticsearch, s3, bucket)

    refused = await asyncio.to_thread(main, ["reset", str(package_path)])

    err = capsys.readouterr().err
    assert refused == 2
    assert "DEMO_MODE" in err
    assert await snapshot(stores, redis_cache, redis_streams, elasticsearch, s3, bucket) == before

    command_env.setenv("DEMO_MODE", "1")
    ran = await asyncio.to_thread(main, ["reset", str(package_path)])

    assert ran == 0
    assert await redis_cache.exists("auth:revoked:x") == 0
    assert await scalar(stores.messaging, "select count(*) from messages") == 5
