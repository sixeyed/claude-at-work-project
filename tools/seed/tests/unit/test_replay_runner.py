"""The replay's runner: retries, drawing, order, lateness, the end of a cycle and the loop
(gh-52, plan Task 3, decisions 25, 28, 29, 30, 37, 39).

A fake `Writer` records every call and returns new ids; it never does I/O. `with_retries` and
`draw` are driven with a recording `sleep`, so 2, 4 and 8 seconds cost nothing. `run_cycle` runs
on real time with the `Timings` scaled to milliseconds, so each test's assertion is an order or
a bound with a margin of tens of milliseconds, never an exact instant.

`run_cycle` and `run_forever` are imported from `seed.replay.runner`: the plan's interface block
lists them under the writer's heading, but its task table and Task 8 put them in the runner.

Every test needs `seed.replay.runner`, imported at the top, so the red for the file is
`ModuleNotFoundError: No module named 'seed.replay'` — right for all of them.
"""

from __future__ import annotations

import asyncio
import dataclasses
import logging
import random
import time
import uuid
from collections import defaultdict
from datetime import UTC, date, datetime, timedelta
from pathlib import Path

import pytest
from seed import designs
from seed.ids import uuid7_at
from seed.model import Bible, Design, DesignShape, SeedMessage, load_yaml
from seed.package import Package
from seed.replay.plan import CyclePlan, Drawing, Post, Timings
from seed.replay.runner import WriteFailed, draw, run_cycle, run_forever, with_retries
from seed.replay.status import Status

BIBLE = load_yaml(Path(__file__).resolve().parents[1] / "fixtures/story/bible.yaml", Bible)
F = datetime(2026, 9, 14, 10, tzinfo=UTC)
ORIGIN = "https://demo.example"
FOREVER = 99  # a scripted failure that outlasts every retry
#: Milliseconds, not seconds: the real `Timings` scaled down so a cycle takes a fraction of a second.
FAST = Timings(
    reaction_delay=(0.01, 0.02),
    shape_gap=(0.005, 0.01),
    retry_delays=(0.002, 0.002, 0.002),
    end_pause=0.15,
    reset_retry=0.01,
)
SLACK = 0.003  # what asyncio's timers may wake early by


def seeded_rng(seed: int = 1) -> random.Random:
    return random.Random(seed)  # noqa: S311 — a schedule, not a secret


def msg(n: int, *, root=None, channel="general", author="petra", reactions=None) -> SeedMessage:
    when = F + timedelta(minutes=n)
    return SeedMessage(id=uuid7_at(when), scene="S", channel=channel, author=author,
                       created_at=when, body=f"message {n}", thread_root=root,
                       reactions=reactions or {})  # fmt: skip


def package_of(*messages: SeedMessage) -> Package:
    return Package(manifest={}, bible=BIBLE, facts=[], bait=[], messages=list(messages), designs=[])


def a_design(name: str = "map", shapes: int = 3) -> Design:
    return Design(
        id=name, workspace="collabhub", owner="petra", name=f"Design {name}",
        created=date(2026, 12, 2),
        shapes=[DesignShape(type="rect", x=10 + n, y=20 + 2 * n, width=5, height=5) for n in range(shapes)],
    )  # fmt: skip


def a_status() -> Status:
    return Status(cycle_id="c1", cycle_started_at=F, posted=0, total=0, last_posted_at=None)


def warnings_named(caplog, text: str):
    return [r for r in caplog.records if r.levelno == logging.WARNING and r.getMessage() == text]


class Posted:
    def __init__(self, message, body, thread_root, new_id, started, ended) -> None:
        self.message, self.body, self.thread_root = message, body, thread_root
        self.new_id, self.started, self.ended = new_id, started, ended
        self.wall = datetime.now(UTC)


class FakeWriter:
    """Every `Writer` method, recorded. `failures[(method, key)]` is how many times that call
    fails before it works; `post_delay` makes a post slow; `create_gate` holds a create."""

    def __init__(self, events: list | None = None) -> None:
        self.events: list[tuple] = events if events is not None else []
        self.posts: list[Posted] = []
        self.reacts: list[dict] = []
        self.attempts: dict[tuple, int] = defaultdict(int)
        self.failures: dict[tuple, int] = {}
        self.attempt_ends: list[float] = []
        self.attempt_walls: list[datetime] = []
        self.post_delay = 0.0
        self.create_gate: asyncio.Event | None = None
        self.create_started = asyncio.Event()
        self.cancelled: list[str] = []

    def _fails(self, method: str, key) -> bool:
        self.attempts[(method, key)] += 1
        left = self.failures.get((method, key), 0)
        if left:
            self.failures[(method, key)] = left - 1
            return True
        return False

    async def post(self, message, body, thread_root):
        started = time.monotonic()
        self.attempt_walls.append(datetime.now(UTC))
        self.events.append(("post_start", message.id))
        if self.post_delay:
            await asyncio.sleep(self.post_delay)
        if self._fails("post", message.id):
            self.attempt_ends.append(time.monotonic())
            raise WriteFailed(status=404, outcome_unknown=False)
        new_id = uuid.uuid4()
        ended = time.monotonic()
        self.attempt_ends.append(ended)
        self.posts.append(Posted(message, body, thread_root, new_id, started, ended))
        self.events.append(("post", message.id))
        return new_id

    async def react(self, message, posted, person, emoji):
        self.reacts.append({"message": message, "posted": posted, "person": person, "emoji": emoji,
                            "at": time.monotonic()})  # fmt: skip
        self.events.append(("react", message.id))

    async def create_design(self, design):
        self.events.append(("create", design.id))
        self.create_started.set()
        if self._fails("create", design.id):
            raise WriteFailed(status=404, outcome_unknown=False)
        if self.create_gate is not None:
            try:
                await self.create_gate.wait()
            except asyncio.CancelledError:
                self.cancelled.append(design.id)
                raise
        return uuid.uuid4()

    async def name_design(self, design, document):
        self.events.append(("name", design.id))
        if self._fails("name", design.id):
            raise WriteFailed(status=500, outcome_unknown=True)

    async def join(self, design, document):
        self.events.append(("join", design.id))
        if self._fails("join", design.id):
            raise WriteFailed(status=None, outcome_unknown=True)

    async def cursor(self, document, at):
        self.events.append(("cursor", at))

    async def shape(self, document, update):
        if self._fails("shape", update):
            raise WriteFailed(status=500, outcome_unknown=True)
        self.events.append(("shape", update))

    async def leave(self, document):
        self.events.append(("leave",))


class Sleeps:
    """A `sleep` that records what it was asked for, in the same list as the writer's calls, and
    only yields (so retries and waits cost no time)."""

    def __init__(self, events: list | None = None) -> None:
        self.events = events if events is not None else []
        self.durations: list[float] = []

    async def __call__(self, seconds: float) -> None:
        self.durations.append(seconds)
        self.events.append(("sleep", seconds))
        await asyncio.sleep(0)


class Script:
    """A write that gives each outcome in turn: an exception is raised, anything else returned."""

    def __init__(self, *outcomes, events: list | None = None) -> None:
        self.outcomes = list(outcomes)
        self.calls = 0
        self.events = events if events is not None else []

    async def __call__(self):
        self.calls += 1
        self.events.append("write")
        outcome = self.outcomes.pop(0)
        if isinstance(outcome, Exception):
            raise outcome
        return outcome


def known(status: int | None = 404) -> WriteFailed:
    return WriteFailed(status=status, outcome_unknown=False)


def unknown() -> WriteFailed:
    return WriteFailed(status=None, outcome_unknown=True)


# --- with_retries ----------------------------------------------------------------


async def test_a_write_that_succeeds_at_once_sleeps_not_at_all(caplog) -> None:
    caplog.set_level(logging.WARNING)
    write, sleeps = Script("done"), Sleeps()

    result = await with_retries(write, seed_id="m1", idempotent=False, sleep=sleeps)

    assert result == "done"
    assert (write.calls, sleeps.durations) == (1, [])
    assert not [r for r in caplog.records if r.levelno >= logging.WARNING]


async def test_a_failed_write_is_retried_after_2_4_and_8_seconds(caplog) -> None:
    caplog.set_level(logging.WARNING)
    write, sleeps = Script(known(), known(), known(), "done"), Sleeps()

    result = await with_retries(write, seed_id="m1", idempotent=False, sleep=sleeps)

    assert result == "done"
    assert sleeps.durations == [2.0, 4.0, 8.0]
    assert write.calls == 4
    assert not [r for r in caplog.records if r.levelno >= logging.WARNING]


async def test_a_write_failing_four_times_is_logged_with_its_seed_id_and_skipped(caplog) -> None:
    caplog.set_level(logging.WARNING)
    write, sleeps = Script(known(), known(), known(), known(), "never"), Sleeps()

    result = await with_retries(write, seed_id="seed-m1", idempotent=False, sleep=sleeps)

    assert result is None
    assert write.calls == 4  # the first try and three retries, not a fifth
    assert sleeps.durations == [2.0, 4.0, 8.0]
    skipped = warnings_named(caplog, "replay write skipped")
    assert len(skipped) == 1
    assert skipped[0].seedId == "seed-m1"  # type: ignore[attr-defined]


async def test_a_401_drops_the_token_before_the_retry() -> None:
    events: list = []
    dropped = lambda: events.append("on_401")  # noqa: E731

    unauthorised = Script(known(401), "done", events=events)
    result = await with_retries(
        unauthorised, seed_id="m1", idempotent=False, sleep=Sleeps(), on_401=dropped
    )
    assert result == "done"
    assert [e for e in events if e != "sleep"] == ["write", "on_401", "write"]

    # Each input alone: a 404 is retried too, but it does not touch the token.
    events.clear()
    refused = Script(known(404), "done", events=events)
    result = await with_retries(
        refused, seed_id="m2", idempotent=False, sleep=Sleeps(), on_401=dropped
    )
    assert result == "done"
    assert events == ["write", "write"]


async def test_an_unknown_outcome_is_not_retried_for_a_create_and_is_for_an_idempotent_write(
    caplog,
) -> None:
    caplog.set_level(logging.WARNING)
    create, create_sleeps = Script(unknown(), "second copy"), Sleeps()
    idempotent, idempotent_sleeps = Script(unknown(), "done"), Sleeps()

    created = await with_retries(create, seed_id="seed-c", idempotent=False, sleep=create_sleeps)
    safe = await with_retries(
        idempotent, seed_id="seed-i", idempotent=True, sleep=idempotent_sleeps
    )

    # A create that may have applied is left alone: a retry could post it twice.
    assert created is None
    assert (create.calls, create_sleeps.durations) == (1, [])
    uncertain = warnings_named(caplog, "replay write uncertain")
    assert [r.seedId for r in uncertain] == ["seed-c"]  # type: ignore[attr-defined]
    # The positive: the same failure on an idempotent write is retried and succeeds.
    assert safe == "done"
    assert (idempotent.calls, idempotent_sleeps.durations) == (2, [2.0])


@pytest.mark.parametrize("status", [404, 422, None], ids=["404", "422", "no-connection"])
async def test_a_failure_known_not_to_have_applied_is_retried_even_for_a_create(
    status: int | None,
) -> None:
    write, sleeps = Script(known(status), known(status), known(status), "done"), Sleeps()

    result = await with_retries(write, seed_id="m1", idempotent=False, sleep=sleeps)

    assert result == "done"
    assert write.calls == 4


# --- draw ------------------------------------------------------------------------


GAPS = (2.25, 2.5, 2.75)


def a_drawing(design: Design | None = None) -> Drawing:
    return Drawing(at=0.0, design=design or a_design(), gaps=GAPS)


def without_sleeps(events: list) -> list:
    return [e for e in events if e[0] != "sleep"]


async def test_a_drawing_sends_a_cursor_before_each_shape_and_a_null_cursor_last() -> None:
    design = a_design()
    updates = designs.shape_updates(design)
    sleeps = Sleeps()
    writer = FakeWriter(sleeps.events)

    await draw(a_drawing(design), writer, sleep=sleeps)

    at = [(s.x, s.y) for s in design.shapes]
    assert without_sleeps(writer.events) == [
        ("create", "map"), ("name", "map"), ("join", "map"),
        ("cursor", at[0]), ("shape", updates[0]),
        ("cursor", at[1]), ("shape", updates[1]),
        ("cursor", at[2]), ("shape", updates[2]),
        ("cursor", None), ("leave",),
    ]  # fmt: skip
    # Each gap is waited out before its own shape, and after the shape before it.
    events = writer.events
    for i, gap in enumerate(GAPS):
        waited = events.index(("sleep", gap))
        assert waited < events.index(("cursor", at[i]))  # gap, then cursor, then the update
        assert waited < events.index(("shape", updates[i]))
        if i:
            assert waited > events.index(("shape", updates[i - 1]))
    assert [d for d in sleeps.durations if d in GAPS] == list(GAPS)  # each, once, in order


async def test_a_drawing_whose_create_is_skipped_is_abandoned(caplog) -> None:
    caplog.set_level(logging.WARNING)
    lost, drawn = a_design("lost"), a_design("drawn")
    sleeps = Sleeps()
    writer = FakeWriter(sleeps.events)
    writer.failures[("create", "lost")] = FOREVER

    await draw(a_drawing(lost), writer, sleep=sleeps)
    after_lost = without_sleeps(writer.events)

    assert writer.attempts[("create", "lost")] == 4
    assert after_lost == [("create", "lost")] * 4  # nothing else: no name, join, shape, cursor
    skipped = warnings_named(caplog, "replay write skipped")
    assert [r.seedId for r in skipped] == ["lost"]  # type: ignore[attr-defined]

    # The positive: the next drawing, in the same run, is drawn whole.
    writer.events.clear()
    await draw(a_drawing(drawn), writer, sleep=sleeps)
    kinds = [e[0] for e in without_sleeps(writer.events)]
    assert kinds == ["create", "name", "join", "cursor", "shape", "cursor", "shape", "cursor", "shape",
                     "cursor", "leave"]  # fmt: skip


async def test_a_drawing_whose_name_is_skipped_is_still_drawn() -> None:
    design = a_design()
    sleeps = Sleeps()
    writer = FakeWriter(sleeps.events)
    writer.failures[("name", "map")] = FOREVER

    await draw(a_drawing(design), writer, sleep=sleeps)

    assert writer.attempts[("name", "map")] == 4
    sent = [e[1] for e in writer.events if e[0] == "shape"]
    assert sent == designs.shape_updates(design)  # all three shapes
    assert without_sleeps(writer.events)[-2:] == [("cursor", None), ("leave",)]


async def test_a_drawing_whose_join_is_skipped_is_abandoned() -> None:
    """Decision 39, added by the test-writer: no socket, so no cursor and no shape."""
    sleeps = Sleeps()
    writer = FakeWriter(sleeps.events)
    writer.failures[("join", "map")] = FOREVER

    await draw(a_drawing(), writer, sleep=sleeps)

    assert writer.attempts[("join", "map")] == 4
    kinds = [e[0] for e in without_sleeps(writer.events)]
    assert "cursor" not in kinds
    assert "shape" not in kinds
    assert kinds[:2] == ["create", "name"]  # it got that far, so the absence above means something


async def test_a_shape_skipped_ends_the_drawing_with_a_null_cursor(caplog) -> None:
    caplog.set_level(logging.WARNING)
    design = a_design()
    updates = designs.shape_updates(design)
    at = [(s.x, s.y) for s in design.shapes]
    sleeps = Sleeps()
    writer = FakeWriter(sleeps.events)
    writer.failures[("shape", updates[1])] = FOREVER

    await draw(a_drawing(design), writer, sleep=sleeps)

    assert writer.attempts[("shape", updates[1])] == 4
    assert writer.attempts[("shape", updates[2])] == 0  # never tried: it could not show
    sent = without_sleeps(writer.events)
    assert [e for e in sent if e[0] == "shape"] == [("shape", updates[0])]
    assert ("cursor", at[2]) not in sent
    assert sent[-2:] == [("cursor", None), ("leave",)]
    assert warnings_named(caplog, "replay write skipped")


# --- run_cycle -------------------------------------------------------------------


def plan_of(*posts: Post, drawings=(), opening_ids=()) -> CyclePlan:
    return CyclePlan(posts=list(posts), drawings=list(drawings), opening_ids=frozenset(opening_ids))


async def cycle(pkg, plan, writer, *, status=None, timings=FAST, sleep=None) -> Status:
    status = status or a_status()
    kwargs = {"sleep": sleep} if sleep is not None else {}
    await asyncio.wait_for(
        run_cycle(
            pkg, plan, writer, status, origin=ORIGIN, rng=seeded_rng(), timings=timings, **kwargs
        ),
        5,
    )
    return status


async def test_posts_go_out_in_order_and_none_before_its_time() -> None:
    opening_message = msg(0)
    root = msg(1)
    reply = msg(2, root=root.id)
    reply_to_opening = msg(3, root=opening_message.id)
    root.body = "Hi {{origin}}/x"
    pkg = package_of(opening_message, root, reply, reply_to_opening)
    plan = plan_of(
        Post(at=0.0, message=root),
        Post(at=0.05, message=reply),
        Post(at=0.10, message=reply_to_opening),
        opening_ids={opening_message.id},
    )
    writer = FakeWriter()

    started = time.monotonic()
    await cycle(pkg, plan, writer)

    assert [p.message.id for p in writer.posts] == [root.id, reply.id, reply_to_opening.id]
    for post, planned in zip(writer.posts, plan.posts, strict=True):
        assert post.started - started >= planned.at - SLACK  # never early
    assert writer.posts[0].body == "Hi https://demo.example/x"
    assert writer.posts[0].thread_root is None
    assert writer.posts[1].thread_root == writer.posts[0].new_id  # the server's id, from the map
    assert writer.posts[2].thread_root == opening_message.id  # the opening maps to itself


async def test_a_late_message_is_posted_at_once_and_none_is_skipped() -> None:
    messages = [msg(n) for n in range(4)]
    pkg = package_of(*messages)
    plan = plan_of(
        Post(at=0.0, message=messages[0]),
        Post(at=0.02, message=messages[1]),
        Post(at=0.04, message=messages[2]),
        Post(at=0.40, message=messages[3]),
    )
    sleeps = Sleeps()
    writer = FakeWriter(sleeps.events)
    writer.post_delay = 0.08  # each write outlasts the next message's time

    async def really_sleep(seconds: float) -> None:
        await sleeps(seconds)
        await asyncio.sleep(seconds)

    await cycle(pkg, plan, writer, sleep=really_sleep)

    assert [p.message.id for p in writer.posts] == [m.id for m in messages]  # none skipped
    events = writer.events
    third_done = events.index(("post", messages[2].id))
    waits_before = [e for e in events[:third_done] if e[0] == "sleep" and e[1] > 0.001]
    assert waits_before == []  # the second and third had passed their time: no wait
    # The positive: the fourth is in the future, so it is waited for.
    fourth_start = events.index(("post_start", messages[3].id))
    waits_for_fourth = [
        e for e in events[third_done:fourth_start] if e[0] == "sleep" and e[1] > 0.05
    ]
    assert waits_for_fourth


async def test_a_skipped_messages_reply_goes_top_level_and_it_gets_no_reactions(caplog) -> None:
    caplog.set_level(logging.WARNING)
    root = msg(1, reactions={"thumbsup": ["rui"]})
    reply = msg(2, root=root.id, reactions={"heart": ["petra"]})
    pkg = package_of(root, reply)
    plan = plan_of(Post(at=0.0, message=root), Post(at=0.02, message=reply))
    writer = FakeWriter()
    writer.failures[("post", root.id)] = FOREVER

    await cycle(pkg, plan, writer)

    assert writer.attempts[("post", root.id)] == 4
    assert [p.message.id for p in writer.posts] == [reply.id]
    assert writer.posts[0].thread_root is None  # its root was skipped: top level
    assert [(r["message"].id, r["person"], r["emoji"]) for r in writer.reacts] == [
        (reply.id, "petra", "heart")  # the reply's reaction happens; the root's never does
    ]
    assert writer.reacts[0]["posted"] == writer.posts[0].new_id
    skipped = warnings_named(caplog, "replay write skipped")
    assert [str(r.seedId) for r in skipped] == [str(root.id)]  # type: ignore[attr-defined]


async def test_reactions_follow_their_post_by_their_delay_whatever_the_pace() -> None:
    first = msg(1, reactions={"thumbsup": ["rui"]})
    second, third = msg(2), msg(3)
    pkg = package_of(first, second, third)
    plan = plan_of(
        Post(at=0.0, message=first), Post(at=0.02, message=second), Post(at=0.04, message=third)
    )
    timings = dataclasses.replace(FAST, reaction_delay=(0.08, 0.08), end_pause=0.4)
    writer = FakeWriter()

    await cycle(pkg, plan, writer, timings=timings)

    assert len(writer.reacts) == 1
    reaction, posted_first, posted_third = writer.reacts[0], writer.posts[0], writer.posts[2]
    assert reaction["posted"] == posted_first.new_id
    assert reaction["at"] - posted_first.ended >= 0.08 - SLACK  # not before its delay
    assert reaction["at"] > posted_third.ended  # after the later posts have gone
    assert reaction["at"] - posted_first.ended < 0.3  # and on its own clock, not the cycle's end


async def test_a_drawing_never_holds_up_the_posts() -> None:
    messages = [msg(n) for n in range(3)]
    pkg = package_of(*messages)
    design = a_design(shapes=2)
    plan = plan_of(
        *(Post(at=0.02 * n, message=m) for n, m in enumerate(messages)),
        drawings=[Drawing(at=0.0, design=design, gaps=(0.01, 0.01))],
    )
    writer = FakeWriter()
    writer.create_gate = asyncio.Event()
    timings = dataclasses.replace(FAST, end_pause=0.5)

    running = asyncio.create_task(
        run_cycle(pkg, plan, writer, a_status(), origin=ORIGIN, rng=seeded_rng(), timings=timings)
    )
    for _ in range(300):
        if len(writer.posts) == 3:
            break
        await asyncio.sleep(0.01)

    assert writer.create_started.is_set()  # the drawing is running, and held
    assert len(writer.posts) == 3  # and every post was made behind it
    assert not [e for e in writer.events if e[0] == "name"]  # it has gone no further
    writer.create_gate.set()
    await asyncio.wait_for(running, 5)
    shapes = [e for e in writer.events if e[0] == "shape"]
    assert len(shapes) == 2  # then the drawing finishes
    assert ("leave",) in writer.events


async def test_status_counts_successes_and_the_last_time() -> None:
    messages = [msg(n) for n in range(4)]
    pkg = package_of(*messages)
    plan = plan_of(*(Post(at=0.03 * n, message=m) for n, m in enumerate(messages)))
    writer = FakeWriter()
    writer.failures[("post", messages[3].id)] = FOREVER
    status = a_status()

    await cycle(pkg, plan, writer, status=status)

    assert (status.posted, status.total) == (3, 4)  # the skipped one is not posted
    third_time = writer.posts[2].wall
    fourth_attempt = writer.attempt_walls[-1]
    assert status.last_posted_at is not None
    assert (
        third_time <= status.last_posted_at <= fourth_attempt
    )  # the third's, not the skipped one's


@pytest.mark.parametrize("last_fails", [False, True], ids=["last-posted", "last-skipped"])
async def test_a_cycle_ends_end_pause_after_the_last_post_with_pending_work_cancelled(
    last_fails: bool,
) -> None:
    first = msg(1, reactions={"thumbsup": ["rui"]})  # its reaction is due in 5 s
    last = msg(2)
    pkg = package_of(first, last)
    plan = plan_of(
        Post(at=0.0, message=first),
        Post(at=0.03, message=last),
        drawings=[Drawing(at=0.0, design=a_design(), gaps=(0.01, 0.01, 0.01))],
    )
    timings = dataclasses.replace(FAST, reaction_delay=(5.0, 5.0), end_pause=0.15)
    writer = FakeWriter()
    writer.create_gate = asyncio.Event()  # a drawing that never gets past its first write
    if last_fails:
        writer.failures[("post", last.id)] = FOREVER
    before = asyncio.all_tasks()

    await cycle(pkg, plan, writer, timings=timings)
    returned = time.monotonic()
    await asyncio.sleep(0.05)

    assert writer.create_started.is_set()  # the drawing was pending when the cycle ended
    assert returned - writer.attempt_ends[-1] >= 0.15 - SLACK  # not sooner than the pause
    assert returned - writer.attempt_ends[-1] < 1.0  # and not held for the 5 s reaction
    assert writer.cancelled == ["map"]  # the held drawing was cancelled
    assert writer.reacts == []
    assert not (asyncio.all_tasks() - before - {asyncio.current_task()})  # no reaction left waiting


# --- run_forever -----------------------------------------------------------------


async def test_it_starts_with_a_reset_and_resets_after_each_cycle() -> None:
    events: list[str] = []
    resets: list[datetime] = []
    seen: list[tuple] = []
    status = Status(cycle_id=None, cycle_started_at=None, posted=0, total=0, last_posted_at=None)
    sleeps = Sleeps()

    async def reset() -> str:
        events.append("reset")
        resets.append(datetime.now(UTC))
        return f"c{len(resets)}"

    async def run(cycle_id: str) -> None:
        events.append(f"cycle:{cycle_id}")
        seen.append((status.cycle_id, status.cycle_started_at, status.posted, status.total,
                     status.last_posted_at, datetime.now(UTC)))  # fmt: skip
        status.posted, status.total, status.last_posted_at = 7, 9, datetime.now(UTC)

    await run_forever(reset=reset, cycle=run, status=status, timings=FAST, sleep=sleeps, cycles=2)

    assert events == ["reset", "cycle:c1", "reset", "cycle:c2"]
    assert [s[0] for s in seen] == ["c1", "c2"]  # the status names the cycle the reset returned
    for (_, started, posted, total, last, entered), reset_returned in zip(
        seen, resets, strict=True
    ):
        assert reset_returned <= started <= entered  # when the reset returned
        assert (posted, total, last) == (0, 0, None)  # a new cycle starts from nothing
    assert sleeps.durations == []  # a cycle is followed by the next reset at once


async def test_a_failed_reset_is_retried_every_30_seconds_and_no_cycle_runs_until_one_succeeds(
    caplog,
) -> None:
    caplog.set_level(logging.WARNING)
    events: list = []
    sleeps = Sleeps(events)
    attempts = {"n": 0}

    async def reset() -> str:
        attempts["n"] += 1
        events.append("reset")
        if attempts["n"] <= 2:
            raise RuntimeError("the stores are still starting")
        return "c1"

    async def run(cycle_id: str) -> None:
        events.append(f"cycle:{cycle_id}")

    status = Status(cycle_id=None, cycle_started_at=None, posted=0, total=0, last_posted_at=None)
    await run_forever(reset=reset, cycle=run, status=status, sleep=sleeps, cycles=1)

    assert sleeps.durations == [30.0, 30.0]  # the plan's own default, not a scaled one
    assert events == ["reset", ("sleep", 30.0), "reset", ("sleep", 30.0), "reset", "cycle:c1"]
    assert len([r for r in caplog.records if r.levelno >= logging.WARNING]) >= 2  # each is logged
