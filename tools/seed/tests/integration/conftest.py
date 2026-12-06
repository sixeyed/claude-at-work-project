"""Fixtures for the loader's integration tests: real Postgres (one database per
service, migrated by that service's own Alembic) and real Redis, from testkit.

The services' code is imported inside the fixtures, as in Asset's conftest, so a
test file fails on its own import at red rather than the directory failing to collect.
"""

from __future__ import annotations

import pytest
from sqlalchemy.ext.asyncio import create_async_engine

from testkit.containers import RedisRole, RedisServer
from testkit.databases import PostgresServer, service_database
from testkit.db import truncate

AUTH_TABLES = (
    "external_identities",
    "user_preferences",
    "refresh_tokens",
    "workspace_members",
    "workspaces",
    "users",
)
MESSAGING_TABLES = (
    "message_reactions",
    "message_attachments",
    "channel_reads",
    "messages",
    "channel_members",
    "channels",
)
CANVAS_TABLES = ("document_updates", "document_state", "document_members", "documents")
ASSET_TABLES = ("assets",)


@pytest.fixture(scope="session")
def auth_dsn(postgres_server: PostgresServer) -> str:
    from auth.migrations import upgrade_to_head

    return service_database(postgres_server, "auth", upgrade_to_head)


@pytest.fixture(scope="session")
def messaging_dsn(postgres_server: PostgresServer) -> str:
    from messaging.migrations import upgrade_to_head

    return service_database(postgres_server, "messaging", upgrade_to_head)


@pytest.fixture(scope="session")
def canvas_dsn(postgres_server: PostgresServer) -> str:
    from canvas.migrations import upgrade_to_head

    return service_database(postgres_server, "canvas", upgrade_to_head)


@pytest.fixture(scope="session")
def asset_dsn(postgres_server: PostgresServer) -> str:
    from asset.migrations import upgrade_to_head

    return service_database(postgres_server, "asset", upgrade_to_head)


@pytest.fixture
async def empty(auth_dsn: str, messaging_dsn: str, canvas_dsn: str, asset_dsn: str) -> None:
    for dsn, tables in (
        (auth_dsn, AUTH_TABLES),
        (messaging_dsn, MESSAGING_TABLES),
        (canvas_dsn, CANVAS_TABLES),
        (asset_dsn, ASSET_TABLES),
    ):
        engine = create_async_engine(dsn)
        await truncate(engine, tables)
        await engine.dispose()


@pytest.fixture
def cache_url(redis_server: RedisServer, redis_cache) -> str:
    """R1's URL, with its index flushed before the test."""
    return redis_server.url(RedisRole.CACHE)


@pytest.fixture
def streams_url(redis_server: RedisServer, redis_streams) -> str:
    return redis_server.url(RedisRole.STREAMS)
