"""Fixtures for the Canvas integration tests: real Postgres and real Redis.

Modelled on Asset's conftest. The Canvas code (`canvas.*`) is imported **inside the
fixtures**, so a file fails on its own missing module at red rather than the whole
directory failing to collect. Tokens come from `testkit.tokens`.
"""

from __future__ import annotations

import asyncio
import uuid
from collections.abc import AsyncIterator, Awaitable, Callable
from contextlib import AbstractAsyncContextManager, asynccontextmanager
from datetime import datetime
from typing import Any

import httpx
import pytest
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncEngine, create_async_engine

from testkit.apps import asgi_client
from testkit.containers import RedisRole, RedisServer
from testkit.databases import PostgresServer, service_database
from testkit.db import truncate
from testkit.tokens import ISSUER, USER_AUDIENCE, Tokens

TABLES = ("document_members", "documents")


@pytest.fixture(scope="session")
def postgres_dsn(postgres_server: PostgresServer) -> str:
    from canvas.migrations import upgrade_to_head

    return service_database(postgres_server, "canvas", upgrade_to_head)


@pytest.fixture
async def engine(postgres_dsn: str) -> AsyncIterator[AsyncEngine]:
    engine = create_async_engine(postgres_dsn)
    await truncate(engine, TABLES)
    yield engine
    await engine.dispose()


def build_settings(postgres_dsn: str, redis: RedisServer, **overrides: Any):
    from canvas.settings import Settings

    values: dict[str, Any] = {
        "app_env": "local",
        "postgres_dsn": postgres_dsn,
        "redis_cache_url": redis.url(RedisRole.CACHE),
        "redis_realtime_url": redis.url(RedisRole.REALTIME),
        "auth_issuer": ISSUER,
        "auth_audience": USER_AUDIENCE,
        "auth_jwks_url": "https://auth.test/.well-known/jwks.json",
    }
    values.update(overrides)
    return Settings(**values)


@pytest.fixture
def app_settings(postgres_dsn: str, redis_server: RedisServer):
    """The settings `client` builds its app from, for a test that builds the app itself
    (the read-only route walk needs the `FastAPI` object, not only a client)."""
    return build_settings(postgres_dsn, redis_server)


@pytest.fixture
async def client(
    app_settings, tokens: Tokens, engine: AsyncEngine
) -> AsyncIterator[httpx.AsyncClient]:
    """The Canvas app on an ASGI transport, against the real containers."""
    from canvas.main import create_app

    async with asgi_client(create_app(app_settings, key_source=tokens.key_source())) as c:
        yield c


@pytest.fixture
def ada(tokens: Tokens) -> dict[str, str]:
    return tokens.header()


@pytest.fixture
def grace(tokens: Tokens) -> dict[str, str]:
    return tokens.header(user_id=tokens.GRACE, name="Grace Hopper", email="grace@collabhub.example")


@pytest.fixture
def other_workspace(tokens: Tokens) -> dict[str, str]:
    """Ada's own user id, in another workspace: only the workspace differs."""
    return tokens.header(workspace_id=tokens.OTHER_WORKSPACE)


@pytest.fixture
def hopper(tokens: Tokens) -> dict[str, str]:
    """A third member of Ada's workspace — a peer on Ada's pod for anchoring a negative."""
    return tokens.header(user_id=uuid.uuid4(), name="Hopper", email="hopper@collabhub.example")


@pytest.fixture
def serve_canvas(
    postgres_dsn: str, redis_server: RedisServer, tokens: Tokens, engine: AsyncEngine
) -> Callable[..., AbstractAsyncContextManager[str]]:
    """Serve `canvas.main.build_asgi_app` on a fresh uvicorn; yield its base URL.

    A factory, so a test can run two at once on one R2 (two pods) or stop one and serve
    another (a restart). `overrides` change `Settings`, e.g. `canvas_snapshot_every_updates`.
    The module is imported inside, so a file fails on its own missing export at red.
    """
    from testkit.apps import serve

    @asynccontextmanager
    async def build(**overrides: Any) -> AsyncIterator[str]:
        from canvas.main import build_asgi_app

        settings = build_settings(postgres_dsn, redis_server, **overrides)
        async with serve(build_asgi_app(settings, key_source=tokens.key_source())) as url:
            yield url

    return build


@pytest.fixture
async def canvas_url(
    serve_canvas: Callable[..., AbstractAsyncContextManager[str]],
) -> AsyncIterator[str]:
    async with serve_canvas() as url:
        yield url


#: What the server sends to keep two copies of a document equal, and what it sends about
#: who is in the design. `YClient` keeps the two apart so neither reader trips on the other.
SYNC_EVENTS = {"sync_step1", "sync_step2", "update"}
PRESENCE_EVENTS = {"awareness_update", "peer_joined", "peer_left"}

#: A Yjs update with nothing in it: what `get_update` gives for a doc the other side has.
_EMPTY_UPDATE_LENGTH = 2


class YClient:
    """A `pycrdt` doc behind a Socket.IO client: a stand-in for the browser's provider.

    `socketio.AsyncSimpleClient` queues what the server emits, so `next_event` reads them
    in the order they arrived — which is how a test proves the order the server sends in.
    Two-argument events go as a tuple, which python-socketio unpacks into two arguments.
    """

    def __init__(self, url: str, headers: dict[str, str]) -> None:
        from pycrdt import Doc, Map

        self.url = url
        self.token = headers["Authorization"].removeprefix("Bearer ")
        self.doc = Doc()
        self.shapes = self.doc.get("shapes", type=Map)
        self.client = None  # set by `connect`
        self.server_vector = b""  # the `sync_step1` the server sent, kept by `handshake`
        self.received = b""  # the `sync_step2` the server sent, kept by `handshake`
        # Events read off the socket for the other reader, by kind, in arrival order.
        self._kept: dict[str, list[tuple[str, tuple[Any, ...]]]] = {"sync": [], "presence": []}

    async def connect(self) -> YClient:
        import socketio

        self.client = socketio.AsyncSimpleClient()
        await self.client.connect(
            self.url,
            namespace="/canvas",
            socketio_path="canvas/socket.io",
            auth={"token": self.token},
            transports=["websocket"],
        )
        return self

    async def close(self) -> None:
        if self.client is not None and self.client.connected:
            await self.client.disconnect()

    async def join(self, design_id: str) -> dict[str, Any]:
        return await self.client.call("join_document", design_id, timeout=10)

    @property
    def sid(self) -> str:
        """The namespace sid: what the server relays as this client's `connectionId`."""
        return self.client.sid

    async def _next(
        self, kind: str, wait: float, only: set[str] | None = None
    ) -> tuple[str, tuple[Any, ...]]:
        """The next event of `kind` ("sync" or "presence"), reading in arrival order.

        An event of the other kind met on the way is kept, in order, for the other reader,
        so a sync test never sees a presence event and the reverse. `only` names the
        events of `kind` that count: the others are read and thrown away. `wait` is the
        total time across everything skipped, not per event.
        """
        import socketio

        loop = asyncio.get_running_loop()
        deadline = loop.time() + wait
        while True:
            for index, held in enumerate(self._kept[kind]):
                if only is None or held[0] in only:
                    return self._kept[kind].pop(index)
            remaining = deadline - loop.time()
            if remaining <= 0:
                raise socketio.exceptions.TimeoutError
            event, *args = await self.client.receive(timeout=remaining)
            item = (event, tuple(args))
            arrived = "presence" if event in PRESENCE_EVENTS else "sync"
            self._kept[arrived].append(item)

    async def next_event(self, wait: float = 5) -> tuple[str, tuple[Any, ...]]:
        """The next **sync** event (`sync_step1`, `sync_step2`, `update`)."""
        return await self._next("sync", wait)

    async def next_presence(
        self, wait: float = 5, only: set[str] | None = None
    ) -> tuple[str, tuple[Any, ...]]:
        """The next **presence** event; `only` discards presence events not named."""
        return await self._next("presence", wait, only)

    async def silent(self, wait: float = 1) -> None:
        """Assert no **sync** event arrives within `wait` seconds.

        Only meaningful after an anchor — a positive event that proves the thing could
        have arrived by now, such as a third client receiving the same relay.
        """
        import socketio

        try:
            event, args = await self.next_event(wait)
        except socketio.exceptions.TimeoutError:
            return
        raise AssertionError(f"expected silence, received {event!r} {args!r}")

    async def presence_silent(self, wait: float = 1, only: set[str] | None = None) -> None:
        """Assert no **presence** event (of the kinds in `only`, if given) arrives."""
        import socketio

        try:
            event, args = await self.next_presence(wait, only)
        except socketio.exceptions.TimeoutError:
            return
        raise AssertionError(f"expected presence silence, received {event!r} {args!r}")

    async def say(self, design_id: Any, payload: Any) -> None:
        """Emit `awareness_update(design_id, payload)` with no ack, as the SPA does."""
        await self.client.emit("awareness_update", (design_id, payload))

    async def say_raw(self, *args: Any) -> None:
        """Emit `awareness_update` with exactly these arguments (arity tests)."""
        await self.client.emit("awareness_update", args)

    async def send(self, design_id: str, update: Any) -> dict[str, Any]:
        return await self.client.call("sync_update", (design_id, update), timeout=10)

    async def handshake(self, design_id: str) -> dict[str, Any]:
        """Answer the server's `sync_step1`, send what it lacks, apply its `sync_step2`.

        Returns the ack of the join already made: call `join` first.
        """
        from pycrdt import Doc

        event, (server_vector,) = await self.next_event()
        assert event == "sync_step1", event
        server_vector = bytes(server_vector)
        self.server_vector = server_vector
        mine = self.doc.get_update(server_vector)
        ack = await self.client.call("sync_step1", (design_id, self.doc.get_state()), timeout=10)
        assert ack == {"ok": True}, ack
        event, (diff,) = await self.next_event()
        assert event == "sync_step2", event
        self.received = bytes(diff)
        self.doc.apply_update(self.received)
        if mine != Doc().get_update() and len(mine) > _EMPTY_UPDATE_LENGTH:
            sent = await self.send(design_id, mine)
            assert sent == {"ok": True}, sent
        return ack

    def edit(self, key: str, value: Any) -> bytes:
        """One write to `shapes`, as the update a client would send: the state vector
        before, `get_update(before)` after."""
        before = self.doc.get_state()
        self.shapes[key] = value
        return self.doc.get_update(before)

    def held(self) -> dict[str, Any]:
        return dict(self.shapes.items())


@pytest.fixture
def yclient() -> Callable[..., Any]:
    """`await yclient(url, headers)` → a connected `YClient`, disconnected on teardown."""
    made: list[YClient] = []

    async def build(url: str, headers: dict[str, str]) -> YClient:
        client = await YClient(url, headers).connect()
        made.append(client)
        return client

    build.made = made  # type: ignore[attr-defined]
    return build


@pytest.fixture(autouse=True)
async def _disconnect_yclients(yclient: Callable[..., Any]) -> AsyncIterator[None]:
    yield
    for client in yclient.made:  # type: ignore[attr-defined]
        await client.close()


@pytest.fixture
def make_design() -> Callable[[str, dict[str, str]], Awaitable[str]]:
    """Create a design over REST through the served app, as the caller; return its id."""

    async def make(url: str, headers: dict[str, str]) -> str:
        async with httpx.AsyncClient(base_url=url, headers=headers) as rest:
            response = await rest.post("/api/v1/documents")
        assert response.status_code == 201, response.text
        return response.json()["id"]

    return make


@pytest.fixture
def set_updated_at(engine: AsyncEngine) -> Callable[[str, datetime], Awaitable[None]]:
    """Give a design an exact `updated_at`, for arranging ties.

    A direct `UPDATE` through the test's own engine — never a session the service
    uses — because `now()` is per transaction and no two creates would otherwise tie.
    """

    async def set_it(document_id: str, when: datetime) -> None:
        async with engine.begin() as connection:
            await connection.execute(
                text("UPDATE documents SET updated_at = :when WHERE id = :id"),
                {"when": when, "id": uuid.UUID(document_id)},
            )

    return set_it
