"""`seed reset` — start a demo deploy over (register D59).

Empties every store the seed writes, loads the team and the first days of the corpus moved
to now, queues the opening's index jobs, and writes a new `demo:cycle` to R1 last, so a
visitor's SPA learns of the restart only once the stores are ready. It refuses, and changes
nothing, unless `DEMO_MODE` is on in its own environment.

The whole run holds the seed lock on Auth's database. A failure anywhere leaves R1 without
`demo:cycle`: `cycleId` reads null and the SPA keeps the cycle it has.

Dev and demo tool only (D25): rows are written straight to each service's database.
"""

from __future__ import annotations

import asyncio
import os
import sys
from collections.abc import Mapping
from dataclasses import dataclass
from datetime import UTC, datetime
from pathlib import Path

from sqlalchemy.ext.asyncio import create_async_engine

from seed.cli import command
from seed.demo import OPENING_DAYS, demo_mode_on, moved_to, opening, opening_days
from seed.load import (
    Dsns,
    LoadReport,
    _ids,
    _index,
    _load_auth,
    _load_demo_viewer,
    _load_messaging,
    with_origin,
)
from seed.package import Package, read_package
from seed.stores import (
    SeedInProgress,
    empty_bucket,
    empty_cache,
    empty_databases,
    empty_job_streams,
    empty_search,
    seed_lock,
    write_cycle,
)

__all__ = ["Bucket", "NotDemoMode", "SeedInProgress", "Stores", "reset"]


class NotDemoMode(RuntimeError):  # noqa: N818 — what the person running the script sees
    """`DEMO_MODE` is not on; a reset empties every store, so it never runs by accident."""


@dataclass(frozen=True)
class Bucket:
    endpoint: str
    access_key: str
    secret_key: str
    name: str = "collabhub-assets"


@dataclass(frozen=True)
class Stores:
    auth: str
    messaging: str
    canvas: str
    asset: str
    cache_url: str
    streams_url: str
    elasticsearch_url: str
    bucket: Bucket


async def reset(
    pkg: Package,
    stores: Stores,
    *,
    demo_mode: bool,
    origin: str | None = None,
    days: int = OPENING_DAYS,
    now: datetime | None = None,
) -> LoadReport:
    if not demo_mode:
        raise NotDemoMode("seed reset refuses: DEMO_MODE is not on; nothing was changed")
    now = now or datetime.now(UTC)
    ids = _ids(pkg.bible)
    # Links resolve against the whole package, then the opening is cut: a link to a later
    # message still resolves, and one to a design opens the not-found view (none is loaded).
    pkg = moved_to(opening(with_origin(pkg, origin, ids.channels), days=days), now)
    dsns = Dsns(stores.auth, stores.messaging, stores.canvas, stores.asset)
    auth = create_async_engine(stores.auth)
    messaging = create_async_engine(stores.messaging)
    try:
        async with seed_lock(auth):
            await empty_cache(stores.cache_url)
            await empty_databases(
                [d for d in (dsns.auth, dsns.messaging, dsns.canvas, dsns.asset) if d]
            )
            await empty_job_streams(stores.streams_url)
            await empty_bucket(stores.bucket)
            await empty_search(stores.elasticsearch_url)
            report = LoadReport(users=await _load_auth(auth, pkg.bible, ids))
            await _load_messaging(messaging, pkg, ids, report)
            await _load_demo_viewer(auth, messaging, pkg, ids)
            await _index(pkg, ids, stores.streams_url)
            report.cycle_id = await write_cycle(stores.cache_url)
        return report
    finally:
        await auth.dispose()
        await messaging.dispose()


def stores_from_environ(environ: Mapping[str, str]) -> Stores:
    """The stores a reset empties, read from the environment — by `seed reset` and by the
    replay, which resets at the start of every cycle.

    A missing variable is a `ValueError` naming it, so each caller refuses with the name rather
    than a bare `KeyError`. An unset or empty `OBJECT_STORE_BUCKET` is `collabhub-assets`.
    """

    def need(name: str) -> str:
        try:
            return environ[name]
        except KeyError:
            raise ValueError(f"{name} is not set") from None

    return Stores(
        auth=need("AUTH_POSTGRES_DSN"),
        messaging=need("MESSAGING_POSTGRES_DSN"),
        canvas=need("CANVAS_POSTGRES_DSN"),
        asset=need("ASSET_POSTGRES_DSN"),
        cache_url=need("REDIS_CACHE_URL"),
        streams_url=need("REDIS_STREAMS_URL"),
        elasticsearch_url=need("ELASTICSEARCH_URL"),
        bucket=Bucket(
            endpoint=need("OBJECT_STORE_ENDPOINT"),
            access_key=need("OBJECT_STORE_ACCESS_KEY"),
            secret_key=need("OBJECT_STORE_SECRET_KEY"),
            name=environ.get("OBJECT_STORE_BUCKET") or "collabhub-assets",
        ),
    )


def _configure(parser) -> None:
    parser.add_argument("package", type=Path)


@command(
    "reset",
    "empty a demo deploy's stores, load the opening moved to now, start a new cycle (needs DEMO_MODE)",
)(_configure)
def run(args) -> int:
    environ = os.environ
    try:
        demo = demo_mode_on(environ)
        days = opening_days(environ)
        stores = stores_from_environ(environ)
    except ValueError as exc:
        print(f"seed reset refuses: {exc}; nothing was changed", file=sys.stderr)  # noqa: T201
        return 2
    try:
        report = asyncio.run(
            reset(
                read_package(args.package),
                stores,
                demo_mode=demo,
                origin=environ.get("APP_ORIGIN"),
                days=days,
            )
        )
    except NotDemoMode as exc:
        print(exc, file=sys.stderr)  # noqa: T201
        return 2
    except SeedInProgress as exc:
        print(exc, file=sys.stderr)  # noqa: T201
        return 3
    print(  # noqa: T201
        f"{report.users} people, {report.channels} channels, {report.messages} messages, "
        f"{report.reactions} reactions, {report.reads} read markers, {report.mentions} mentions"
    )
    return 0
