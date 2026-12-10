"""`seed replay <package>` — the `demo` component's entry point (D60).

Resets the demo, replays the rest of the package through the services' APIs over one cycle, and
resets again a minute after the last message, for ever; beside it serves `/status` and `/healthz`
on `DEMO_PORT`. It reads its environment first and refuses, naming the variable, before the
package is read or a store opened (exit 2, as `seed reset` refuses).
"""

from __future__ import annotations

import asyncio
import logging
import math
import os
import random
import sys
from collections.abc import Mapping
from dataclasses import dataclass, field
from pathlib import Path

import uvicorn

from seed.cli import command
from seed.demo import demo_mode_on, opening_days
from seed.package import Package, read_package
from seed.replay.plan import Timings, gap_scale, plan_cycle, unpostable
from seed.replay.runner import run_cycle, run_forever
from seed.replay.status import Status, status_app
from seed.replay.writer import ApiWriter
from seed.reset import Stores, stores_from_environ
from seed.reset import reset as reset_demo

DEFAULT_CYCLE_HOURS = 6.0
DEFAULT_PORT = 8000
_log = logging.getLogger("collabhub.demo.replay")


@dataclass(frozen=True)
class ReplaySettings:
    cycle_hours: float
    opening_days: int
    origin: str
    auth_url: str
    messaging_url: str
    canvas_url: str
    client_id: str
    port: int
    stores: Stores = field(repr=False)
    client_secret: str = field(repr=False)

    @property
    def cycle_seconds(self) -> float:
        return self.cycle_hours * 3600


def replay_settings(environ: Mapping[str, str]) -> ReplaySettings:
    """The component's configuration, or a `ValueError` naming the variable that is wrong."""

    def need(name: str) -> str:
        value = environ.get(name, "")
        if not value:
            raise ValueError(f"{name} is not set")
        return value

    if not demo_mode_on(environ):
        raise ValueError(
            "DEMO_MODE is not on; the replay posts as the demo's team and runs only there"
        )
    raw_hours = environ.get("DEMO_CYCLE_HOURS", "") or str(DEFAULT_CYCLE_HOURS)
    try:
        hours = float(raw_hours)
    except ValueError:
        hours = 0.0
    if not (hours > 0 and math.isfinite(hours)):
        raise ValueError(f"DEMO_CYCLE_HOURS={raw_hours!r} is not a positive number")
    raw_port = environ.get("DEMO_PORT", "") or str(DEFAULT_PORT)
    if not raw_port.isdigit() or not 0 < int(raw_port) < 65536:
        raise ValueError(f"DEMO_PORT={raw_port!r} is not a port")
    return ReplaySettings(
        cycle_hours=hours,
        opening_days=opening_days(environ),
        origin=need("APP_ORIGIN"),
        auth_url=need("AUTH_INTERNAL_URL").rstrip("/"),
        messaging_url=need("MESSAGING_INTERNAL_URL").rstrip("/"),
        canvas_url=need("CANVAS_INTERNAL_URL").rstrip("/"),
        client_id=environ.get("DEMO_SERVICE_CLIENT_ID", "") or "demo",
        client_secret=need("DEMO_SERVICE_CLIENT_SECRET"),
        port=int(raw_port),
        stores=stores_from_environ(environ),
    )


class _ExtraFormatter(logging.Formatter):
    """The plain line, then each `extra` field — `seedId` is how a skipped write is found."""

    _STANDARD = frozenset(logging.LogRecord("", 0, "", 0, "", None, None).__dict__) | {
        "message",
        "asctime",
        "taskName",
    }

    def format(self, record: logging.LogRecord) -> str:
        line = super().format(record)
        extras = {k: v for k, v in record.__dict__.items() if k not in self._STANDARD}
        return line + "".join(f" {k}={v}" for k, v in extras.items())


def _configure_logging() -> None:
    handler = logging.StreamHandler()
    handler.setFormatter(_ExtraFormatter("%(asctime)s %(levelname)s %(name)s %(message)s"))
    logging.basicConfig(level=logging.INFO, handlers=[handler], force=True)


def _pace(pkg: Package, plan, settings: ReplaySettings) -> str:
    n = len(plan.posts)
    cycle = settings.cycle_seconds
    every = cycle / n if n else 0.0
    scale = gap_scale([p.message for p in plan.posts], cycle=cycle)
    return (
        f"replaying {n} messages over {settings.cycle_hours:g} h: one every {every:.1f} s, "
        f"gap scale {scale:.4f}"
    )


async def serve(pkg: Package, settings: ReplaySettings) -> int:
    """Run the loop and the status server together until one of them ends."""
    status = Status(cycle_id=None, cycle_started_at=None, posted=0, total=0, last_posted_at=None)
    writer = ApiWriter(settings, pkg)
    rng = random.Random()  # noqa: S311 — a schedule, not a secret
    timings = Timings()

    async def reset() -> str:
        report = await reset_demo(
            pkg,
            settings.stores,
            demo_mode=True,
            origin=settings.origin,
            days=settings.opening_days,
        )
        if report.cycle_id is None:
            raise RuntimeError("the reset wrote no cycle")
        return report.cycle_id

    async def cycle(cycle_id: str) -> None:
        plan = plan_cycle(
            pkg, days=settings.opening_days, cycle=settings.cycle_seconds, rng=rng, timings=timings
        )
        _log.info(_pace(pkg, plan, settings), extra={"cycleId": cycle_id})
        refused = unpostable(pkg, [p.message for p in plan.posts])
        _log.info("messages Messaging will refuse: %d", len(refused), extra={"cycleId": cycle_id})
        await run_cycle(pkg, plan, writer, status, origin=settings.origin, rng=rng, timings=timings)

    loop = asyncio.create_task(
        run_forever(reset=reset, cycle=cycle, status=status, timings=timings)
    )
    server = uvicorn.Server(
        uvicorn.Config(
            status_app(status, lambda: not loop.done()),
            # A pod's own port: nothing routes to it (no Service, no ingress rule).
            host="0.0.0.0",  # noqa: S104
            port=settings.port,
            log_level="warning",
        )
    )
    serving = asyncio.create_task(server.serve())
    try:
        await asyncio.wait({loop, serving}, return_when=asyncio.FIRST_COMPLETED)
    finally:
        server.should_exit = True
        loop.cancel()
        await asyncio.gather(loop, serving, return_exceptions=True)
        await writer.aclose()
    return 1 if loop.done() and not loop.cancelled() and loop.exception() else 0


def _configure(parser) -> None:
    parser.add_argument("package", type=Path)


@command(
    "replay",
    "reset a demo deploy, then replay the rest of the package through the APIs, cycle after cycle (needs DEMO_MODE)",
)(_configure)
def run(args) -> int:
    try:
        settings = replay_settings(os.environ)
    except ValueError as exc:
        print(f"seed replay refuses: {exc}", file=sys.stderr)  # noqa: T201
        return 2
    _configure_logging()
    return asyncio.run(serve(read_package(args.package), settings))
