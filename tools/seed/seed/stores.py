"""Emptying the stores a demo reset rebuilds, and the lock that keeps two writers apart.

Dev and demo tooling only (D25): every function writes a store directly, never through the
service that owns it, and nothing here is ever reachable from a service.
"""

from __future__ import annotations

import asyncio
from collections.abc import AsyncIterator, Iterable
from contextlib import asynccontextmanager
from typing import TYPE_CHECKING

import boto3
import redis.asyncio as aioredis
from botocore.config import Config
from elasticsearch import AsyncElasticsearch, BadRequestError
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncEngine, create_async_engine

from auth.cycle import DEMO_CYCLE_KEY
from contracts import JOBS_INDEX, MESSAGES_ALIAS
from shared import uuid7
from worker.index import MESSAGES_INDEX, ensure_messages_index

if TYPE_CHECKING:
    from seed.reset import Bucket

#: Held on the Auth database by every writer of the seeded stores. Auth's own lock is
#: `0x0C011AB1` (`auth.identities`); this one is a different key.
SEED_LOCK_KEY = 0x5EED0D59

# Every table in this database but Alembic's, quoted by Postgres — never by Python (CH006).
_TRUNCATE_ALL = text("""
DO $$ DECLARE tables text; BEGIN
  SELECT string_agg(format('%I.%I', schemaname, tablename), ', ') INTO tables
    FROM pg_tables WHERE schemaname = current_schema() AND tablename <> 'alembic_version';
  IF tables IS NOT NULL THEN EXECUTE 'TRUNCATE ' || tables || ' CASCADE'; END IF;
END $$;
""")
_TRY_LOCK = text("SELECT pg_try_advisory_lock(:k)")
_UNLOCK = text("SELECT pg_advisory_unlock(:k)")
_S3_PAGE = 1000  # the most `delete_objects` takes


class SeedInProgress(RuntimeError):  # noqa: N818 — what the person running the script sees
    """Another seed load or reset holds the lock; nothing was changed."""


@asynccontextmanager
async def seed_lock(auth: AsyncEngine) -> AsyncIterator[None]:
    """Hold the seed lock on one Auth connection for the whole `with`, or raise.

    A session-level advisory lock lives as long as its connection, so the connection stays
    open. The transaction the driver opens for the try-lock is committed at once: an idle
    transaction held for a whole run would die to an `idle_in_transaction_session_timeout`,
    and the lock with it.
    """
    async with auth.connect() as conn:
        got = (await conn.execute(_TRY_LOCK, {"k": SEED_LOCK_KEY})).scalar_one()
        await conn.commit()
        if not got:
            raise SeedInProgress("another seed load or reset is running; nothing was changed")
        try:
            yield
        finally:
            await conn.execute(_UNLOCK, {"k": SEED_LOCK_KEY})
            await conn.commit()


async def empty_databases(dsns: Iterable[str]) -> None:
    """Truncate every table but `alembic_version` in each database."""
    for dsn in dsns:
        engine = create_async_engine(dsn)
        try:
            async with engine.begin() as conn:
                await conn.execute(_TRUNCATE_ALL)
        finally:
            await engine.dispose()


async def empty_cache(url: str) -> None:
    """R1's whole database. `FLUSHDB`, not `FLUSHALL`: one server can hold R2 and R3 too."""
    client = aioredis.from_url(url)
    try:
        await client.flushdb()
    finally:
        await client.aclose()


async def empty_job_streams(url: str) -> None:
    """The index stream and its dead-letter stream. The consumer group goes with the stream;
    the Worker makes it again from id 0 on its next `NOGROUP`, so the new jobs are all read."""
    client = aioredis.from_url(url)
    try:
        await client.delete(JOBS_INDEX, f"{JOBS_INDEX}:dead")
    finally:
        await client.aclose()


def _empty_bucket(bucket: Bucket) -> None:
    # Built as `asset.object_store` builds its client, so Garage and any S3 store take it.
    client = boto3.client(
        "s3",
        endpoint_url=bucket.endpoint,
        aws_access_key_id=bucket.access_key,
        aws_secret_access_key=bucket.secret_key,
        region_name="garage",
        config=Config(
            signature_version="s3v4",
            s3={"addressing_style": "path"},
            connect_timeout=5,
            read_timeout=30,
            retries={"max_attempts": 1, "mode": "standard"},
        ),
    )
    token: str | None = None
    while True:
        page = client.list_objects_v2(
            Bucket=bucket.name, **({"ContinuationToken": token} if token else {})
        )
        keys = [{"Key": o["Key"]} for o in page.get("Contents", [])]
        for i in range(0, len(keys), _S3_PAGE):
            done = client.delete_objects(
                Bucket=bucket.name, Delete={"Objects": keys[i : i + _S3_PAGE], "Quiet": True}
            )
            if done.get("Errors"):
                raise RuntimeError(f"the bucket refused to delete {done['Errors'][0]['Key']}")
        token = page.get("NextContinuationToken")
        if not token:
            return


async def empty_bucket(bucket: Bucket) -> None:
    """Every object in the bucket; the bucket stays."""
    await asyncio.to_thread(_empty_bucket, bucket)


async def _delete_indices(es: AsyncElasticsearch, names: list[str]) -> None:
    found = await es.indices.resolve_index(name=names, ignore_unavailable=True)
    # Concrete names only: Elasticsearch refuses to delete through an alias, and a real
    # deploy refuses wildcards that a test cluster allows.
    for index in found["indices"]:
        await es.indices.delete(index=index["name"], ignore_unavailable=True)


async def empty_search(url: str) -> None:
    """Delete the message index and make it again, empty, as the Worker would.

    Both names are resolved to the concrete indices behind them, so the alias's target and a
    concrete `messages` (what a Worker upsert into a missing alias auto-creates) both go.
    If that auto-create lands in the gap before `ensure_messages_index`, the alias cannot be
    made over it: delete it and ensure once more.
    """
    es = AsyncElasticsearch(url)
    try:
        await _delete_indices(es, [MESSAGES_ALIAS, MESSAGES_INDEX])
        try:
            await ensure_messages_index(es)
        except BadRequestError:
            await _delete_indices(es, [MESSAGES_ALIAS])
            await ensure_messages_index(es)
    finally:
        await es.close()


async def write_cycle(url: str) -> str:
    """Start a new demo cycle: a UUID v7 at R1 `demo:cycle`. The reset's last write."""
    cycle = str(uuid7())
    client = aioredis.from_url(url)
    try:
        await client.set(DEMO_CYCLE_KEY, cycle)
    finally:
        await client.aclose()
    return cycle
