"""Fixtures for the Canvas integration tests: real Postgres and real Redis.

Modelled on Asset's conftest. The Canvas code (`canvas.*`) is imported **inside the
fixtures**, so a file fails on its own missing module at red rather than the whole
directory failing to collect. Tokens come from `testkit.tokens`.
"""

from __future__ import annotations

import uuid
from collections.abc import AsyncIterator, Awaitable, Callable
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
async def client(
    postgres_dsn: str, redis_server: RedisServer, tokens: Tokens, engine: AsyncEngine
) -> AsyncIterator[httpx.AsyncClient]:
    """The Canvas app on an ASGI transport, against the real containers."""
    from canvas.main import create_app

    settings = build_settings(postgres_dsn, redis_server)
    async with asgi_client(create_app(settings, key_source=tokens.key_source())) as c:
        yield c


@pytest.fixture
def ada(tokens: Tokens) -> dict[str, str]:
    return tokens.header()


@pytest.fixture
def grace(tokens: Tokens) -> dict[str, str]:
    return tokens.header(user_id=tokens.GRACE, name="Grace Hopper", email="grace@collabhub.dev")


@pytest.fixture
def other_workspace(tokens: Tokens) -> dict[str, str]:
    """Ada's own user id, in another workspace: only the workspace differs."""
    return tokens.header(workspace_id=tokens.OTHER_WORKSPACE)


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
