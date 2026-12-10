"""A replay cycle against the real services (gh-52, plan Task 4).

The stores are `test_reset.py`'s: four Postgres databases, R1, R3, Elasticsearch and Garage. Auth,
Messaging and Canvas are served on real ports (`testkit.apps.serve`): Auth in demo mode with the
`demo` client, the other two verifying tokens against Auth's own public keys, so a token minted
by `act-as` is the token they accept. The replay runs as the component does — `run_forever` with
the reset, then `plan_cycle` and `run_cycle` over an `ApiWriter` — with the `Timings` scaled to
milliseconds and a 3-second cycle.

**The plan leaves `ApiWriter`'s constructor open; the tests fix it as `ApiWriter(settings, pkg)`**
with `settings = replay_settings(environ)` and `await writer.aclose()`, and say so in the red
report. Nothing else of the writer is touched from here.

`seed.replay` is imported at the top, so the red for the file is `ModuleNotFoundError: No module
named 'seed.replay'`.
"""

from __future__ import annotations

import asyncio
import dataclasses
import json
import logging
import re
from collections.abc import Callable
from dataclasses import dataclass
from datetime import UTC, date, datetime, timedelta
from pathlib import Path
from typing import Any

import httpx
import jwt
import pytest
import socketio
from pycrdt import Doc, Map
from seed.ids import uuid7_at
from seed.load import _ids
from seed.model import (
    Bible,
    Design,
    DesignShape,
    DesignShare,
    SeedMessage,
    ShareReply,
    load_yaml,
)
from seed.package import package, read_package
from seed.replay.command import replay_settings
from seed.replay.plan import Timings, plan_cycle
from seed.replay.runner import run_cycle, run_forever
from seed.replay.status import Status
from seed.replay.writer import ApiWriter
from seed.reset import Bucket, Stores, reset
from sqlalchemy import text
from sqlalchemy.ext.asyncio import create_async_engine

from auth.main import create_app as create_auth
from canvas.main import build_asgi_app as build_canvas
from messaging.main import build_asgi_app as build_messaging
from shared import StaticKeySource
from testkit.apps import serve
from testkit.auth import A_SIGNING_KEY, AUTH_ISSUER, build_settings
from testkit.containers import RedisRole

BIBLE = load_yaml(Path(__file__).resolve().parents[1] / "fixtures/story/bible.yaml", Bible)
IDS = _ids(BIBLE)
ORIGIN = "http://demo.example"
SECRET = "demo-client-secret"
F = datetime(2026, 9, 14, 10, tzinfo=UTC)
L = F + timedelta(days=15)  # the replay starts here: the opening is the first 14 days
DAY, MINUTE = timedelta(days=1), timedelta(minutes=1)
CYCLE = 3.0  # seconds: the whole replay, scaled down from 6 hours
TIMINGS = Timings(
    reaction_delay=(0.01, 0.05),
    shape_gap=(0.05, 0.05),
    retry_delays=(0.01, 0.01, 0.01),
    end_pause=0.2,
    reset_retry=0.1,
)
JWT_SHAPE = re.compile(r"eyJ[\w-]+\.[\w-]+\.[\w-]+")


def msg(when, channel, author, body, root=None, reactions=None) -> SeedMessage:
    return SeedMessage(id=uuid7_at(when), scene="S", channel=channel, author=author,
                       created_at=when, body=body, thread_root=root, reactions=reactions or {})  # fmt: skip


R0 = msg(F, "architecture", "petra", "Proposal: WebSocket only")
HI = msg(F + DAY, "general", "ada", "hi all")
OPENING_IDS = {R0.id, HI.id}
R1 = msg(L, "architecture", "petra", "Second proposal: SSE")
REPLY_TO_OPENING = msg(L + MINUTE, "architecture", "rui", "reply under the opening", root=R0.id)
REPLY_TO_R1 = msg(
    L + 2 * MINUTE, "architecture", "asha", "reply under the replayed root", root=R1.id
)
MENTION = msg(
    L + 3 * MINUTE, "general", "rui", "@ada can you look?", reactions={"thumbsup": ["rui"]}
)
LINK_BACK = msg(L + 4 * MINUTE, "general", "petra", f"back {{{{message:{R1.id}}}}}")
LATER = msg(L + 6 * MINUTE, "architecture", "tess", "A later point")
LINK_AHEAD = msg(L + 5 * MINUTE, "general", "petra", f"ahead {{{{message:{LATER.id}}}}}")
BOT = msg(L + 7 * MINUTE, "general", "factory-bot", "build 41 passed")
ADA_IN_LEADS = msg(L + 8 * MINUTE, "leads", "ada", "can I see this?")  # private, she is no member
PETRA_REPLY = msg(L + 9 * MINUTE, "leads", "petra", "not this time", root=ADA_IN_LEADS.id)
REPLAYED = [R1, REPLY_TO_OPENING, REPLY_TO_R1, MENTION, LINK_BACK, LINK_AHEAD, LATER, BOT,
            ADA_IN_LEADS, PETRA_REPLY]  # fmt: skip
POSTABLE = 9  # all but Ada's message, which Messaging refuses every time
DESIGN = Design(
    id="d1",
    workspace="collabhub",
    owner="petra",
    name="Service map",
    created=date(2026, 12, 2),
    shapes=[
        DesignShape(type="rect", x=10, y=20, width=100, height=50),
        DesignShape(type="ellipse", x=200, y=40, width=60, height=60),
        DesignShape(type="text", x=15, y=130, width=90, height=20, text="Auth"),
    ],
    shares=[
        DesignShare(
            channel="general",
            author="petra",
            at=L + 30 * MINUTE,
            replies=[ShareReply(author="rui", minutes=5, body="love it")],
        )
    ],
)


@pytest.fixture
def pkg(tmp_path):
    path = package(tmp_path, 1, BIBLE, [], [], [R0, HI, *REPLAYED], designs=[DESIGN])
    return read_package(path)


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


@dataclass
class Services:
    auth: str
    messaging: str
    canvas: str


@pytest.fixture
async def services(stores, redis_server) -> Any:
    """Auth (demo mode, the `demo` client), Messaging and Canvas, each on its own port."""
    from canvas.settings import Settings as CanvasSettings
    from messaging.settings import Settings as MessagingSettings

    auth_settings = build_settings(
        stores.auth,
        stores.cache_url,
        "http://dex.invalid",
        auth_signing_key=A_SIGNING_KEY,
        demo_mode=True,
        oidc_providers=[],
        auth_service_clients=[{"client_id": "demo", "secret": SECRET, "scopes": ["demo:act"]}],
    )
    auth_app = create_auth(auth_settings)
    keys = StaticKeySource(auth_app.state.signing_keys.public_keys())
    common = {
        "app_env": "local",
        "redis_cache_url": stores.cache_url,
        "redis_realtime_url": redis_server.url(RedisRole.REALTIME),
        "auth_issuer": AUTH_ISSUER,
        "auth_audience": "collabhub",
        "auth_jwks_url": "https://auth.test/.well-known/jwks.json",
    }
    messaging_settings = MessagingSettings(
        postgres_dsn=stores.messaging,
        redis_streams_url=stores.streams_url,
        elasticsearch_url=stores.elasticsearch_url,
        asset_internal_url="http://asset.invalid",
        service_token_url="http://auth.invalid/token",
        messaging_service_client_secret="unused",
        **common,
    )
    canvas_settings = CanvasSettings(postgres_dsn=stores.canvas, **common)
    async with (
        serve(auth_app) as auth_url,
        serve(build_messaging(messaging_settings, key_source=keys)) as messaging_url,
        serve(build_canvas(canvas_settings, key_source=keys)) as canvas_url,
    ):
        yield Services(auth_url, messaging_url, canvas_url)


def environment(stores: Stores, services: Services) -> dict[str, str]:
    return {
        "DEMO_MODE": "1",
        "DEMO_CYCLE_HOURS": "0.001",
        "APP_ORIGIN": ORIGIN,
        "AUTH_INTERNAL_URL": services.auth,
        "MESSAGING_INTERNAL_URL": services.messaging,
        "CANVAS_INTERNAL_URL": services.canvas,
        "DEMO_SERVICE_CLIENT_ID": "demo",
        "DEMO_SERVICE_CLIENT_SECRET": SECRET,
        "DEMO_PORT": "8000",
        "AUTH_POSTGRES_DSN": stores.auth,
        "MESSAGING_POSTGRES_DSN": stores.messaging,
        "CANVAS_POSTGRES_DSN": stores.canvas,
        "ASSET_POSTGRES_DSN": stores.asset,
        "REDIS_CACHE_URL": stores.cache_url,
        "REDIS_STREAMS_URL": stores.streams_url,
        "ELASTICSEARCH_URL": stores.elasticsearch_url,
        "OBJECT_STORE_ENDPOINT": stores.bucket.endpoint,
        "OBJECT_STORE_ACCESS_KEY": stores.bucket.access_key,
        "OBJECT_STORE_SECRET_KEY": stores.bucket.secret_key,
        "OBJECT_STORE_BUCKET": stores.bucket.name,
    }


class Replay:
    """The component's loop, as `seed replay` wires it, over the served services."""

    def __init__(self, pkg, stores: Stores, services: Services) -> None:
        self.pkg, self.stores = pkg, stores
        self.environ = environment(stores, services)
        self.status = Status(cycle_id=None, cycle_started_at=None, posted=0, total=0,
                             last_posted_at=None)  # fmt: skip
        self.tweak: Callable[[Any], Any] | None = None
        self.after_cycle: list[Callable[[], Any]] = []
        self.on_cycle_start: list[Callable[[], Any]] = []
        self.plans: list[Any] = []

    async def reset(self) -> str:
        report = await reset(self.pkg, self.stores, demo_mode=True, origin=ORIGIN, days=14)
        return report.cycle_id

    async def run(self, cycles: int) -> None:
        import random

        settings = replay_settings(self.environ)
        writer = ApiWriter(settings, self.pkg)
        rng = random.Random(7)  # noqa: S311 — a schedule, not a secret

        async def cycle(cycle_id: str) -> None:
            for hook in self.on_cycle_start:
                await hook()
            plan = plan_cycle(self.pkg, days=14, cycle=CYCLE, rng=rng, timings=TIMINGS)
            if self.tweak:
                plan = self.tweak(plan)
            self.plans.append(plan)
            await run_cycle(self.pkg, plan, writer, self.status, origin=ORIGIN, rng=rng,
                            timings=TIMINGS)  # fmt: skip
            for hook in self.after_cycle:
                await hook()

        try:
            await run_forever(reset=self.reset, cycle=cycle, status=self.status, timings=TIMINGS,
                              cycles=cycles)  # fmt: skip
        finally:
            await writer.aclose()


@pytest.fixture
def replay(pkg, stores, services) -> Replay:
    return Replay(pkg, stores, services)


async def rows(dsn: str, sql: str, **params):
    engine = create_async_engine(dsn)
    async with engine.connect() as conn:
        found = (await conn.execute(text(sql), params)).all()
    await engine.dispose()
    return found


async def messages(stores: Stores):
    found = await rows(
        stores.messaging,
        "select id, channel_id, author_id, thread_root_id, body from messages order by id",
    )
    return {row.body: row for row in found}


async def shapes_held(stores: Stores, document) -> dict[str, dict]:
    """Every shape Canvas holds for a design: its folded state with the log replayed on top."""
    doc = Doc()
    for (state,) in await rows(
        stores.canvas, "select yjs_state from document_state where document_id = :d", d=document
    ):
        doc.apply_update(bytes(state))
    for (update,) in await rows(
        stores.canvas,
        "select update from document_updates where document_id = :d order by seq",
        d=document,
    ):
        doc.apply_update(bytes(update))
    return {k: dict(v.items()) for k, v in doc.get("shapes", type=Map).items()}


# --- one cycle -------------------------------------------------------------------


async def test_a_cycle_replays_the_package_through_the_apis(replay, stores) -> None:
    await asyncio.wait_for(replay.run(cycles=1), 60)

    held = await messages(stores)
    ids = {row.id for row in held.values()}
    # The opening is kept, under its own ids; everything postable came in under the server's.
    assert ids >= OPENING_IDS
    assert len(held) == len(OPENING_IDS) + POSTABLE
    assert not ids & {m.id for m in REPLAYED}
    assert "can I see this?" not in held  # Ada's message in `leads`: refused, skipped
    # No share and no reply to one was replayed.
    assert not [b for b in held if "love it" in b or "/d/" in b]

    # Each author is the person who wrote it, a factory-bot message in a public channel included.
    first = held["Second proposal: SSE"]
    assert first.author_id == IDS.users["petra"]
    assert held["build 41 passed"].author_id == IDS.users["factory-bot"]
    assert held["reply under the opening"].author_id == IDS.users["rui"]

    # A reply goes under its root: the opening's own id, or the replayed root's new one.
    assert held["reply under the opening"].thread_root_id == R0.id
    assert held["reply under the replayed root"].thread_root_id == first.id
    assert first.id != R1.id

    # A mention is the loader's token, and Messaging made its row.
    mention = held[f"<@{IDS.users['ada']}> can you look?"]
    assert [r.user_id for r in await rows(
        stores.messaging, "select user_id from message_mentions where message_id = :m",
        m=mention.id)] == [IDS.users["ada"]]  # fmt: skip

    # A link to a replayed message is its URL with the new id; one to a message not yet posted
    # is the channel's name.
    architecture = IDS.channels["architecture"]
    assert held[f"back {ORIGIN}/c/{architecture}?message={first.id}"]
    assert held["ahead #architecture"]

    # Rui's reaction on the mention, under its new id.
    reactions = await rows(
        stores.messaging,
        "select user_id, emoji from message_reactions where message_id = :m",
        m=mention.id,
    )
    assert [(r.user_id, r.emoji) for r in reactions] == [(IDS.users["rui"], "thumbsup")]

    # The design: one, named, its owner's, with all three shapes.
    documents = await rows(stores.canvas, "select id, name, owner_id from documents")
    assert [(d.name, d.owner_id) for d in documents] == [("Service map", IDS.users["petra"])]
    assert len(await shapes_held(stores, documents[0].id)) == 3

    assert replay.status.total == POSTABLE + 1  # Ada's message is planned...
    assert replay.status.posted == replay.status.total - 1  # ...and skipped


async def test_a_skipped_message_is_logged_and_its_reply_goes_top_level(
    replay, stores, caplog: pytest.LogCaptureFixture
) -> None:
    caplog.set_level(logging.WARNING)

    await asyncio.wait_for(replay.run(cycles=1), 60)

    held = await messages(stores)
    skipped = [r for r in caplog.records if r.getMessage() == "replay write skipped"]
    assert [str(r.seedId) for r in skipped] == [str(ADA_IN_LEADS.id)]  # type: ignore[attr-defined]
    assert "can I see this?" not in held
    reply = held["not this time"]  # Petra is a member of `leads`: her reply posts
    assert reply.channel_id == IDS.channels["leads"]
    assert reply.thread_root_id is None  # its root was skipped: top level


# --- a visitor watching ----------------------------------------------------------


async def collect(client: socketio.AsyncSimpleClient, done: Callable[[list], bool], wait: float):
    events: list = []
    loop = asyncio.get_running_loop()
    deadline = loop.time() + wait
    while loop.time() < deadline and not done(events):
        try:
            events.append(await client.receive(timeout=deadline - loop.time()))
        except socketio.exceptions.TimeoutError:
            break
    return events


async def test_a_viewer_watching_sees_messages_and_shapes_arrive_live(
    replay, stores, services
) -> None:
    # The first shape waits 2 s, so a viewer who joins after the design appears is in time for it.
    def slow_start(plan):
        slowed = [dataclasses.replace(d, gaps=(2.0, 0.05, 0.05)) for d in plan.drawings]
        return dataclasses.replace(plan, drawings=slowed)

    replay.tweak = slow_start
    started = asyncio.Event()

    async def note_start() -> None:
        started.set()

    replay.on_cycle_start.append(note_start)
    running = asyncio.create_task(replay.run(cycles=1))
    chat = socketio.AsyncSimpleClient()
    board = socketio.AsyncSimpleClient()
    try:
        await asyncio.wait_for(started.wait(), 60)  # the reset is done: the viewer exists
        async with httpx.AsyncClient(base_url=services.auth) as auth:
            viewer = await auth.post("/api/v1/auth/viewer")
        assert viewer.status_code == 200, viewer.text
        token = viewer.json()["accessToken"]
        headers = {"Authorization": f"Bearer {token}"}

        await chat.connect(
            services.messaging,
            namespace="/messaging",
            auth={"token": token},
            transports=["websocket"],
        )
        joined = await chat.call("join_channel", str(IDS.channels["general"]), timeout=10)
        assert joined.get("ok") is True, joined

        async with httpx.AsyncClient(base_url=services.canvas, headers=headers) as canvas:
            design = None
            for _ in range(200):
                listed = (await canvas.get("/api/v1/documents")).json()["items"]
                if listed:
                    design = listed[0]["id"]
                    break
                await asyncio.sleep(0.02)
        assert design, "the design never appeared in the viewer's list"
        await board.connect(
            services.canvas,
            namespace="/canvas",
            socketio_path="canvas/socket.io",
            auth={"token": token},
            transports=["websocket"],
        )
        await board.call("join_document", design, timeout=10)

        def drawn(events: list) -> bool:
            pointers = [e[1] for e in events if e[0] == "awareness_update"]
            return bool(pointers) and pointers[-1]["cursor"] is None

        canvas_events = await collect(board, drawn, wait=15)
        await asyncio.wait_for(running, 60)
        chat_events = await collect(chat, lambda events: len(events) >= 3, wait=2)
    finally:
        for client in (chat, board):
            if client.connected:
                await client.disconnect()
        if not running.done():
            running.cancel()

    arrived = [e[1] for e in chat_events if e[0] == "message_received"]
    assert arrived, chat_events  # a replayed message, live, to a viewer who only watched
    assert {a["channelId"] for a in arrived} == {str(IDS.channels["general"])}
    assert not {a["id"] for a in arrived} & OPENING_IDS_AS_STR

    pointers = [e[1] for e in canvas_events if e[0] == "awareness_update"]
    updates = [e for e in canvas_events if e[0] == "update"]
    assert len(updates) == 3  # one per shape
    assert {p["userId"] for p in pointers} == {str(IDS.users["petra"])}  # the owner's cursor
    moving = [p["cursor"] for p in pointers if p["cursor"] is not None]
    assert moving == [{"x": s.x, "y": s.y} for s in DESIGN.shapes]  # each shape's own position
    assert pointers[-1]["cursor"] is None  # and a null one when it is done


OPENING_IDS_AS_STR = {str(i) for i in OPENING_IDS}


# --- the end of a cycle ----------------------------------------------------------


async def test_the_cycle_ends_with_a_reset_and_a_new_cycle_starts(
    replay, stores, redis_cache
) -> None:
    cycles: list[str] = []
    first_replayed: set = set()
    at_second_start: dict[str, Any] = {}

    async def note_cycle() -> None:
        cycles.append(await redis_cache.get("demo:cycle"))
        if len(cycles) == 2:
            at_second_start["ids"] = {r.id for r in (await messages(stores)).values()}

    async def note_first() -> None:
        if len(cycles) == 1:
            first_replayed.update({r.id for r in (await messages(stores)).values()} - OPENING_IDS)

    replay.on_cycle_start.append(note_cycle)
    replay.after_cycle.append(note_first)

    await asyncio.wait_for(replay.run(cycles=2), 120)

    assert len(cycles) == 2
    assert cycles[0] != cycles[1]  # a new cycle id each time
    assert len(first_replayed) == POSTABLE  # the first cycle really posted
    assert at_second_start["ids"] == OPENING_IDS  # the reset took them all out again
    second = {r.id for r in (await messages(stores)).values()} - OPENING_IDS
    assert len(second) == POSTABLE  # and the second posts again, as new rows
    assert not second & first_replayed


# --- no token leaves the process -------------------------------------------------


async def test_no_token_reaches_the_log_or_the_status(
    replay, caplog: pytest.LogCaptureFixture
) -> None:
    caplog.set_level(logging.DEBUG)

    await asyncio.wait_for(replay.run(cycles=1), 60)

    # The positive: tokens were made — `act-as` ran for the team — and the pattern finds one.
    issued = [r for r in caplog.records if r.getMessage() == "act-as token issued"]
    assert len(issued) >= 2
    assert JWT_SHAPE.search(jwt.encode({"sub": "x"}, "k" * 32, algorithm="HS256"))
    assert not JWT_SHAPE.search(caplog.text)
    assert not JWT_SHAPE.search(json.dumps(replay.status.as_json()))
