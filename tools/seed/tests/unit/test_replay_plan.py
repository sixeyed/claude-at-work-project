"""The replay's schedule: which messages, when, which reactions and designs (gh-52, plan Task 3).

Packages are built in memory, from the test bible, with the lists **out of time order**, so a
build that trusts list position fails. F is the first message by time; the opening is the first
14 days. Every test needs `seed.replay.plan`, which is imported at the top, so the red for the
file is `ModuleNotFoundError: No module named 'seed.replay'`.

Nothing from the missing module drives a test: the plan's constants are written as literals.
"""

from __future__ import annotations

import random
from datetime import UTC, date, datetime, timedelta
from pathlib import Path

import pytest
from seed import demo
from seed.ids import uuid7_at
from seed.model import Bible, Design, DesignShape, SeedMessage, load_yaml
from seed.package import Package
from seed.replay.plan import (
    CyclePlan,
    Drawing,
    Post,
    Reaction,
    Timings,
    design_times,
    plan_cycle,
    post_times,
    reactions_for,
    replayed,
    unpostable,
)

BIBLE = load_yaml(Path(__file__).resolve().parents[1] / "fixtures/story/bible.yaml", Bible)
F = datetime(2026, 9, 14, 10, tzinfo=UTC)
DAY = timedelta(days=1)
HOUR = timedelta(hours=1)


def at(when, body="x", *, root=None, channel="general", author="petra", scene="S", reactions=None,
       seq=0) -> SeedMessage:  # fmt: skip
    return SeedMessage(id=uuid7_at(when, seq), scene=scene, channel=channel, author=author,
                       created_at=when, body=body, thread_root=root, reactions=reactions or {})  # fmt: skip


def package_of(messages, designs=None) -> Package:
    return Package(manifest={}, bible=BIBLE, facts=[], bait=[], messages=messages,
                   designs=designs or [])  # fmt: skip


def a_design(i: int = 0, shapes: int = 2) -> Design:
    return Design(
        id=f"d{i}", workspace="collabhub", owner="petra", name=f"Design {i}",
        created=date(2026, 12, 2),
        shapes=[DesignShape(type="rect", x=10 * n, y=20 * n, width=5, height=5) for n in range(shapes)],
    )  # fmt: skip


def seeded_rng(seed: int) -> random.Random:
    return random.Random(seed)  # noqa: S311 — a schedule, not a secret


class Bounds:
    """An rng whose `uniform` answers a bound of its range: the edge a seeded rng rarely hits."""

    def __init__(self, which: str) -> None:
        self.which = which

    def uniform(self, low: float, high: float) -> float:
        return low if self.which == "low" else high


# --- which messages ------------------------------------------------------------


def test_replayed_and_the_opening_split_at_one_cutoff() -> None:
    before = at(F + 14 * DAY - timedelta(seconds=1), "just before")
    exact = at(F + 14 * DAY, "on the cutoff")
    after = at(F + 20 * DAY, "later")
    first = at(F, "first")
    pkg = package_of([after, exact, before, first])  # not in time order

    opened = {m.id for m in demo.opening(pkg, days=14).messages}
    replay = {m.id for m in replayed(pkg, days=14)}

    assert demo.cutoff(pkg, days=14) == F + 14 * DAY
    assert opened == {first.id, before.id}
    assert replay == {exact.id, after.id}
    # No share, no reply: each message is in exactly one of the two.
    assert opened | replay == {m.id for m in pkg.messages}
    assert opened & replay == set()


def test_shares_and_their_replies_are_not_replayed() -> None:
    start = at(F, "first")
    root = at(F + 15 * DAY, "{name} {link}", scene="design-share:d1")
    reply = at(F + 15 * DAY + HOUR, "nice", root=root.id, scene="design-share:d1")
    other_scene = at(F + 15 * DAY + 2 * HOUR, "also nice", root=root.id, scene="S2")
    plain = at(F + 16 * DAY, "an ordinary message")
    pkg = package_of([other_scene, plain, reply, root, start])

    kept = {m.id for m in replayed(pkg, days=14)}

    assert kept == {plain.id}


# --- when ------------------------------------------------------------------------


def test_messages_go_in_seed_order_whatever_the_list_order() -> None:
    first = at(F, "a")
    second = at(F + HOUR, "b")
    tie_low = at(F + 2 * HOUR, "c", seq=0)
    tie_high = at(F + 2 * HOUR, "d", seq=1)
    assert tie_low.id < tie_high.id

    posts = post_times([tie_high, second, tie_low, first], cycle=21600.0)

    assert [p.message.id for p in posts] == [first.id, second.id, tie_low.id, tie_high.id]
    assert all(isinstance(p, Post) for p in posts)
    assert posts[2].at == posts[3].at  # a tie has no gap between them


def test_a_gap_over_two_hours_is_capped_before_scaling() -> None:
    stamps = [F]
    for gap in (
        timedelta(hours=1, minutes=59),
        2 * HOUR,
        2 * HOUR + timedelta(minutes=1),
        10 * HOUR,
    ):
        stamps.append(stamps[-1] + gap)
    messages = [at(t, str(i)) for i, t in enumerate(stamps)]

    posts = post_times(list(reversed(messages)), cycle=21600.0)

    capped = [7140.0, 7200.0, 7200.0, 7200.0]  # 1h59m, 2h, then 2h1m and 10h both cut to 2h
    scale = 21600.0 / sum(capped)
    expected = [0.0]
    for gap in capped:
        expected.append(expected[-1] + gap * scale)
    assert [p.at for p in posts] == pytest.approx(expected)


@pytest.mark.parametrize("cycle", [21600.0, 1800.0])
def test_the_first_is_at_zero_and_the_last_at_the_end_of_the_cycle(cycle: float) -> None:
    messages = [at(F + n * HOUR * n, str(n)) for n in range(5)]  # gaps grow: 1, 3, 5, 7 hours

    posts = post_times(messages, cycle=cycle)

    assert posts[0].at == 0
    assert posts[-1].at == pytest.approx(cycle)


def test_one_message_or_none_is_at_zero() -> None:
    only = at(F)

    assert [p.at for p in post_times([only], cycle=21600.0)] == [0.0]
    assert post_times([], cycle=21600.0) == []


def test_designs_start_evenly_across_the_first_fifth_in_file_order() -> None:
    designs = [a_design(i) for i in range(7)]

    drawings = design_times(designs, cycle=21600.0, rng=seeded_rng(1))

    assert [d.design.id for d in drawings] == [d.id for d in designs]
    assert [d.at for d in drawings] == pytest.approx([(i + 0.5) / 7 * 4320 for i in range(7)])
    assert drawings[0].at == pytest.approx(308.57, abs=0.01)
    assert drawings[-1].at == pytest.approx(4011.43, abs=0.01)
    assert all(isinstance(d, Drawing) for d in drawings)


def test_shape_gaps_are_between_2_and_3_seconds() -> None:
    design = a_design(shapes=4)

    low = design_times([design], cycle=21600.0, rng=Bounds("low"))[0]
    high = design_times([design], cycle=21600.0, rng=Bounds("high"))[0]
    seeded = design_times([design] * 20, cycle=21600.0, rng=seeded_rng(3))

    assert low.gaps == (2.0, 2.0, 2.0, 2.0)
    assert high.gaps == (3.0, 3.0, 3.0, 3.0)
    assert all(len(d.gaps) == 4 and all(2.0 <= g <= 3.0 for g in d.gaps) for d in seeded)
    assert len({g for d in seeded for g in d.gaps}) > 1  # drawn from the rng, not a constant


# --- reactions -------------------------------------------------------------------


def test_one_reaction_per_person_and_emoji_5_to_90_seconds_after() -> None:
    message = at(F, reactions={"thumbsup": ["rui", "petra"], "heart": ["rui"]})
    wanted = {("rui", "thumbsup"), ("petra", "thumbsup"), ("rui", "heart")}

    low = reactions_for(message, Bounds("low"))
    high = reactions_for(message, Bounds("high"))
    seeded = reactions_for(message, seeded_rng(5))

    for found in (low, high, seeded):
        assert {(r.person, r.emoji) for r in found} == wanted
        assert len(found) == 3
        assert all(isinstance(r, Reaction) for r in found)
    assert {r.delay for r in low} == {5.0}
    assert {r.delay for r in high} == {90.0}
    assert all(5.0 <= r.delay <= 90.0 for r in seeded)
    assert reactions_for(at(F), seeded_rng(5)) == []  # the positive's other side: none, none


# --- who can post ----------------------------------------------------------------


def test_unpostable_follows_messagings_visibility_rule() -> None:
    cases = {
        "workspace": at(F, channel="general", author="mira"),  # northwind only, in collabhub
        "bot_in_public": at(F, channel="general", author="factory-bot"),  # public: posts
        "outsider_in_private": at(F, channel="leads", author="ada"),  # not a member
        "member_in_private": at(F, channel="leads", author="petra"),
        "outsider_in_dm": at(F, channel="dm-petra-rui", author="ada"),
        "member_in_dm": at(F, channel="dm-ada-tess", author="ada"),
    }
    pkg = package_of(list(cases.values()))

    named = {m.id for m in unpostable(pkg, pkg.messages)}

    assert named == {
        cases["workspace"].id,
        cases["outsider_in_private"].id,
        cases["outsider_in_dm"].id,
    }


# --- the issue's numbers, as production runs them ----------------------------------


def test_default_timings_are_the_issues_numbers() -> None:
    """Req 12 (retries 2, 4, 8 s) and Req 13 (a minute's pause) as the runner reads them."""
    t = Timings()
    assert t.reaction_delay == (5.0, 90.0)
    assert t.shape_gap == (2.0, 3.0)
    assert tuple(t.retry_delays) == (2.0, 4.0, 8.0)
    assert t.end_pause == 60.0
    assert t.reset_retry == 30.0


# --- the whole plan --------------------------------------------------------------


def test_plan_cycle_puts_the_posts_drawings_and_opening_together() -> None:
    opened = at(F, "opening")
    later = at(F + 15 * DAY, "later")
    later2 = at(F + 15 * DAY + HOUR, "later still")
    share = at(F + 16 * DAY, "{link}", scene="design-share:d0")
    designs = [a_design(0), a_design(1)]
    pkg = package_of([later2, share, opened, later], designs)

    plan = plan_cycle(pkg, days=14, cycle=3600.0, rng=seeded_rng(2), timings=Timings())

    assert isinstance(plan, CyclePlan)
    assert [p.message.id for p in plan.posts] == [later.id, later2.id]
    assert [p.at for p in plan.posts] == pytest.approx([0.0, 3600.0])
    assert [d.design.id for d in plan.drawings] == ["d0", "d1"]
    assert [d.at for d in plan.drawings] == pytest.approx([0.25 * 720, 0.75 * 720])
    assert plan.opening_ids == frozenset({opened.id})
