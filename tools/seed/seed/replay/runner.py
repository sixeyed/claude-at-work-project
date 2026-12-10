"""The replay's order of work: retries, a drawing, a cycle, and the loop of cycles (D60).

Everything that talks to a service goes through a `Writer`, so this module is proven with a
fake one and no I/O. `with_retries` is the one place a failed write is judged; `draw` and
`run_cycle` say what each failure costs, and `run_forever` starts every cycle with a reset.
"""

from __future__ import annotations

import asyncio
import logging
import time
import uuid
from collections.abc import Awaitable, Callable
from datetime import UTC, datetime
from typing import Protocol

from seed.designs import shape_updates
from seed.model import Design, SeedMessage
from seed.package import Package
from seed.replay.plan import CyclePlan, Drawing, Reaction, Timings, Uniform, reactions_for
from seed.replay.status import Status
from seed.replay.text import body_for, initial_map, thread_root_for

_log = logging.getLogger("collabhub.demo.replay")

Sleep = Callable[[float], Awaitable[None]]


class WriteFailed(Exception):  # noqa: N818 — the name the runner's callers and tests use
    """A write to a service failed.

    `status` is the HTTP status when there was a response. `outcome_unknown` is True when the
    request may have been applied: it was sent, and the answer was lost or was a 5xx. A refusal
    or a failure to connect is known not to have been.
    """

    def __init__(self, *, status: int | None = None, outcome_unknown: bool = False) -> None:
        super().__init__(f"write failed (status {status}, outcome unknown: {outcome_unknown})")
        self.status = status
        self.outcome_unknown = outcome_unknown


class Writer(Protocol):
    """Every call the replay makes; each raises `WriteFailed`."""

    async def post(
        self, message: SeedMessage, body: str, thread_root: uuid.UUID | None
    ) -> uuid.UUID: ...

    async def react(
        self, message: SeedMessage, posted: uuid.UUID, person: str, emoji: str
    ) -> None: ...

    async def create_design(self, design: Design) -> uuid.UUID: ...

    async def name_design(self, design: Design, document: uuid.UUID) -> None: ...

    async def join(self, design: Design, document: uuid.UUID) -> None: ...

    async def cursor(self, document: uuid.UUID, at: tuple[float, float] | None) -> None: ...

    async def shape(self, document: uuid.UUID, update: bytes) -> None: ...

    async def leave(self, document: uuid.UUID) -> None: ...


async def with_retries[T](
    write: Callable[[], Awaitable[T]],
    *,
    seed_id: str,
    idempotent: bool,
    delays: tuple[float, ...] = (2.0, 4.0, 8.0),
    sleep: Sleep = asyncio.sleep,
    on_401: Callable[[], None] | None = None,
) -> T | None:
    """Run `write`, retrying a failure after each of `delays`; None once it is given up on.

    A retry of a write that may already have applied could do it twice, and a visitor would see
    two copies; so a create (`idempotent=False`) whose outcome is unknown is not retried but
    logged as `replay write uncertain`. Anything else — a refusal, no connection, any failure of
    an idempotent write — is retried, and after the last delay logged as `replay write skipped`
    with the event's seed id. A 401 drops the person's token (`on_401`) before the retry.
    """
    for delay in (*delays, None):
        try:
            return await write()
        except WriteFailed as failure:
            if failure.outcome_unknown and not idempotent:
                _log.warning(
                    "replay write uncertain",
                    extra={"seedId": seed_id, "status": failure.status},
                )
                return None
            if failure.status == 401 and on_401 is not None:
                on_401()
            if delay is None:
                _log.warning(
                    "replay write skipped", extra={"seedId": seed_id, "status": failure.status}
                )
                return None
            await sleep(delay)
    return None  # pragma: no cover — the loop always returns


async def _done(write: Callable[[], Awaitable[None]]) -> bool:
    await write()
    return True


async def draw(
    drawing: Drawing,
    writer: Writer,
    *,
    sleep: Sleep = asyncio.sleep,
    delays: tuple[float, ...] = (2.0, 4.0, 8.0),
) -> None:
    """One design: create it, name it, join it, then a cursor and a shape at a time.

    What a skipped write costs: no create, or no join, abandons the design (nothing can be
    drawn); no rename leaves it drawn but untitled; a skipped shape ends the drawing, because
    every shape is its own Yjs client and a receiver holds an update that follows a missing one
    as pending, so later shapes would never show. A drawing that gets as far as joining always
    ends with a null cursor and a leave, and one cancelled mid-way still leaves.
    """
    design = drawing.design
    seed_id = design.id

    def retried(write, *, idempotent: bool = True):
        return with_retries(
            write, seed_id=seed_id, idempotent=idempotent, delays=delays, sleep=sleep
        )

    document = await retried(lambda: writer.create_design(design), idempotent=False)
    if document is None:
        return
    await retried(lambda: _done(lambda: writer.name_design(design, document)))
    if not await retried(lambda: _done(lambda: writer.join(design, document))):
        return
    try:
        updates = shape_updates(design)
        for gap, shape, update in zip(drawing.gaps, design.shapes, updates, strict=True):
            await sleep(gap)
            where = (shape.x, shape.y)
            await retried(lambda where=where: _done(lambda: writer.cursor(document, where)))
            if not await retried(
                lambda update=update: _done(lambda: writer.shape(document, update))
            ):
                break
        await with_retries(
            lambda: _done(lambda: writer.cursor(document, None)),
            seed_id=seed_id,
            idempotent=True,
            delays=(),
            sleep=sleep,
        )
    finally:
        await _leave(writer, document, seed_id)


async def _leave(writer: Writer, document: uuid.UUID, seed_id: str) -> None:
    try:
        await writer.leave(document)
    except WriteFailed:
        _log.warning("replay leave failed", extra={"seedId": seed_id})


async def _guarded(work: Awaitable[None], what: str) -> None:
    """Run a background piece of the cycle; a bug in it is logged, never raised into the cycle."""
    try:
        await work
    except asyncio.CancelledError:
        raise
    except Exception:  # noqa: BLE001 — the last line before a task nobody awaits
        _log.exception("replay %s stopped", what)


class _Background:
    """The drawings and reactions of a cycle: each on its own task, all cancelled at its end."""

    def __init__(self) -> None:
        self._tasks: set[asyncio.Task[None]] = set()

    def spawn(self, work: Awaitable[None], what: str) -> None:
        task = asyncio.ensure_future(_guarded(work, what))
        self._tasks.add(task)
        task.add_done_callback(self._tasks.discard)

    async def cancel(self) -> None:
        pending = list(self._tasks)
        for task in pending:
            task.cancel()
        await asyncio.gather(*pending, return_exceptions=True)


async def _react_later(
    writer: Writer, message: SeedMessage, posted: uuid.UUID, reaction: Reaction, timings: Timings,
    sleep: Sleep,
) -> None:  # fmt: skip
    await sleep(reaction.delay)
    await with_retries(
        lambda: _done(lambda: writer.react(message, posted, reaction.person, reaction.emoji)),
        seed_id=str(message.id),
        idempotent=True,
        delays=timings.retry_delays,
        sleep=sleep,
    )


async def _draw_later(
    drawing: Drawing, writer: Writer, wait: float, timings: Timings, sleep: Sleep
) -> None:
    if wait > 0:
        await sleep(wait)
    await draw(drawing, writer, sleep=sleep, delays=timings.retry_delays)


async def run_cycle(
    pkg: Package,
    plan: CyclePlan,
    writer: Writer,
    status: Status,
    *,
    origin: str,
    rng: Uniform,
    timings: Timings = Timings(),
    clock: Callable[[], float] = time.monotonic,
    sleep: Sleep = asyncio.sleep,
) -> None:
    """One cycle: every post at its time, in order; designs drawn and reactions made beside them.

    A post whose time has passed goes at once, so none is skipped for lateness; a drawing or a
    reaction runs on its own task, so neither holds up a post. After the last post (posted or
    skipped) it waits `timings.end_pause`, then cancels what is still pending — a reaction due
    after the pause would otherwise land in the next cycle's stores — and returns.
    """
    mapped = initial_map(plan)
    status.total = len(plan.posts)
    begun = clock()
    background = _Background()

    try:
        for drawing in plan.drawings:
            wait = begun + drawing.at - clock()
            background.spawn(_draw_later(drawing, writer, wait, timings, sleep), "drawing")
        for post in plan.posts:
            message = post.message
            wait = begun + post.at - clock()
            if wait > 0:
                await sleep(wait)
            body = body_for(message, origin=origin, pkg=pkg, mapped=mapped)
            root = thread_root_for(message, mapped)
            new_id = await with_retries(
                lambda message=message, body=body, root=root: writer.post(message, body, root),
                seed_id=str(message.id),
                idempotent=False,
                delays=timings.retry_delays,
                sleep=sleep,
            )
            if new_id is None:
                continue
            mapped[message.id] = new_id
            status.posted += 1
            status.last_posted_at = datetime.now(UTC)
            for reaction in reactions_for(message, rng, timings):
                background.spawn(
                    _react_later(writer, message, new_id, reaction, timings, sleep), "reaction"
                )
        await sleep(timings.end_pause)
    finally:
        await background.cancel()


async def run_forever(
    *,
    reset: Callable[[], Awaitable[str]],
    cycle: Callable[[str], Awaitable[None]],
    status: Status,
    timings: Timings = Timings(),
    sleep: Sleep = asyncio.sleep,
    cycles: int | None = None,
) -> None:
    """Reset, then a cycle, then reset again — for `cycles` rounds, or for ever.

    Every start begins with the reset, and never resumes half a cycle. A failed reset is logged
    and tried again every `timings.reset_retry` seconds, with no cycle until one succeeds: a
    held seed lock or a store still starting clears by itself. A cycle that raises is logged and
    the next reset follows.
    """
    finished = 0
    while cycles is None or finished < cycles:
        try:
            cycle_id = await reset()
        except Exception:  # noqa: BLE001 — any failure of a reset is retried, never fatal
            _log.warning("replay reset failed; trying again", exc_info=True)
            await sleep(timings.reset_retry)
            continue
        status.cycle_id = cycle_id
        status.cycle_started_at = datetime.now(UTC)
        status.posted, status.total, status.last_posted_at = 0, 0, None
        try:
            await cycle(cycle_id)
        except Exception:  # noqa: BLE001 — a cycle's bug must not stop the demo; the next reset follows
            _log.exception("replay cycle stopped")
        finished += 1
