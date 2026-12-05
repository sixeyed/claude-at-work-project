"""The demo reset's pure rules: which messages are the opening, how it moves to now, and how
the environment switches are read (gh-51, plan Task 1, decisions 19, 20, 23).

Every test imports `seed.demo` inside itself through the `demo` fixture, so a file that
cannot import it fails each test on `No module named 'seed.demo'` — right, since every test
needs the module. The packages are built in memory, spread over days and handed over **out of
time order**, so "the first message" by list position and by time are different messages.
"""

from __future__ import annotations

from datetime import UTC, datetime, timedelta
from pathlib import Path

import pytest
from seed.ids import uuid7_at
from seed.model import Bible, Design, DesignShape, SeedMessage, load_yaml
from seed.package import Package

BIBLE = load_yaml(Path(__file__).resolve().parents[1] / "fixtures/story/bible.yaml", Bible)
F = datetime(2026, 9, 14, 10, tzinfo=UTC)  # the first message, by time
DAY = timedelta(days=1)


@pytest.fixture
def demo():
    import seed.demo

    return seed.demo


def at(when: datetime, body: str, root=None, reactions=None, channel="general") -> SeedMessage:
    return SeedMessage(id=uuid7_at(when), scene="S", channel=channel, author="ada", created_at=when,
                       body=body, thread_root=root, reactions=reactions or {})  # fmt: skip


def package_of(messages: list[SeedMessage], designs=None) -> Package:
    return Package(manifest={}, bible=BIBLE, facts=[], bait=[], messages=messages,
                   designs=designs or [])  # fmt: skip


def spread() -> dict[str, SeedMessage]:
    """Messages across three weeks; F is the earliest by time."""
    return {
        "f": at(F, "first", reactions={"thumbsup": ["rui"]}),
        "last_kept": at(F + 13 * DAY + timedelta(hours=23, minutes=59, seconds=59), "kept at the edge"),
        "on_cutoff": at(F + 14 * DAY, "exactly on the cutoff"),
        "after": at(F + 15 * DAY, "after"),
        "mid": at(F + 3 * DAY, "middle"),
    }  # fmt: skip


def out_of_order(rows: dict[str, SeedMessage]) -> Package:
    # The package lists a late message first, so the first *in the list* is not the first in time.
    order = ["after", "last_kept", "mid", "on_cutoff", "f"]
    return package_of([rows[k] for k in order])


def ids_of(pkg: Package) -> set:
    return {m.id for m in pkg.messages}


def test_the_opening_is_every_message_before_the_cutoff(demo) -> None:
    rows = spread()

    opening = demo.opening(out_of_order(rows))

    assert ids_of(opening) == {rows["f"].id, rows["last_kept"].id, rows["mid"].id}
    # Reactions travel with the kept rows.
    kept = {m.id: m for m in opening.messages}
    assert kept[rows["f"].id].reactions == {"thumbsup": ["rui"]}
    # Everything else about the package is as given.
    assert opening.bible == BIBLE
    assert demo.OPENING_DAYS == 14


def test_days_moves_the_cutoff(demo) -> None:
    rows = spread()
    pkg = out_of_order(rows)

    short = demo.opening(pkg, days=1)
    long = demo.opening(pkg, days=20)

    assert ids_of(short) == {rows["f"].id}
    assert rows["after"].id in ids_of(long)
    assert ids_of(long) == {m.id for m in pkg.messages}


def test_a_reply_after_the_cutoff_is_left_out_though_its_root_is_in(demo) -> None:
    root = at(F, "root")
    late = at(F + 20 * DAY, "late reply", root=root.id)

    opening = demo.opening(package_of([late, root]))

    assert ids_of(opening) == {root.id}


def test_a_reply_in_the_opening_keeps_its_root(demo) -> None:
    root = at(F, "root")
    reply = at(F + DAY, "reply", root=root.id)

    opening = demo.opening(package_of([reply, root]))

    assert ids_of(opening) == {root.id, reply.id}
    assert {m.id: m.thread_root for m in opening.messages}[reply.id] == root.id


def test_a_reply_whose_root_is_not_kept_is_dropped(demo) -> None:
    """A root after the cutoff cannot be in the opening, so a reply to it never is (even
    if its own date were earlier: replies cannot predate their roots, but the rule is stated)."""
    kept = at(F, "kept")
    root = at(F + 20 * DAY, "late root")
    orphan = at(F + 2 * DAY, "reply dated early", root=root.id)

    opening = demo.opening(package_of([kept, root, orphan]))

    assert ids_of(opening) == {kept.id}


def test_the_opening_has_no_designs(demo) -> None:
    design = Design(id="service-map", workspace="collabhub", owner="petra", name="Service map",
                    created=F.date(),
                    shapes=[DesignShape(type="rect", x=1, y=1, width=10, height=10)])  # fmt: skip
    pkg = package_of([at(F, "a")], designs=[design])
    assert pkg.designs  # the positive: the input has one

    opening = demo.opening(pkg)

    assert opening.designs == []
    assert len(opening.messages) == 1
    assert pkg.designs == [design]  # not mutated


def test_moving_puts_the_latest_message_one_minute_before_now(demo) -> None:
    rows = spread()
    now = datetime(2026, 12, 5, 12, tzinfo=UTC)
    pkg = out_of_order(rows)  # the latest by time (`after`) is the first in the list

    moved = demo.moved_to(pkg, now)

    assert max(m.created_at for m in moved.messages) == now - timedelta(seconds=60)
    assert moved.messages[-1].created_at != now - timedelta(seconds=60)  # not the last listed
    assert pkg.messages[0].created_at == F + 15 * DAY  # the input is untouched


def test_moving_keeps_order_gaps_and_ids(demo) -> None:
    a = at(F, "a")
    b = at(F + timedelta(minutes=1), "b", root=a.id)
    c = at(F + timedelta(minutes=1, hours=3), "c")
    d = at(F + timedelta(minutes=1, hours=3, days=2), "d", reactions={"eyes": ["rui"]})
    now = datetime(2026, 12, 5, 12, tzinfo=UTC)

    moved = demo.moved_to(package_of([d, a, c, b]), now)

    by_id = {m.id: m for m in moved.messages}
    assert [
        by_id[x.id].created_at - by_id[y.id].created_at for x, y in ((b, a), (c, b), (d, c))
    ] == [
        timedelta(minutes=1),
        timedelta(hours=3),
        timedelta(days=2),
    ]
    # The earliest moved by the same delta as the latest: now - 1 min - the whole span.
    assert by_id[a.id].created_at == now - timedelta(minutes=1) - (d.created_at - a.created_at)
    for before in (a, b, c, d):
        after = by_id[before.id]
        assert (after.body, after.thread_root, after.reactions) == (
            before.body,
            before.thread_root,
            before.reactions,
        )
    assert [m.id for m in moved.messages] == [m.id for m in (d, a, c, b)]  # list order kept


@pytest.mark.parametrize("value", ["1", "true", "True"])
def test_demo_mode_on_reads_the_services_values_on(demo, value) -> None:
    assert demo.demo_mode_on({"DEMO_MODE": value}) is True


@pytest.mark.parametrize(
    "environ", [{}, {"DEMO_MODE": ""}, {"DEMO_MODE": "0"}, {"DEMO_MODE": "false"}]
)
def test_demo_mode_on_reads_the_services_values_off(demo, environ) -> None:
    assert demo.demo_mode_on(environ) is False
    # The positive: the same call with it on says on, so "off" is a reading and not a constant.
    assert demo.demo_mode_on({**environ, "DEMO_MODE": "1"}) is True


def test_demo_mode_on_refuses_a_value_pydantic_refuses(demo) -> None:
    with pytest.raises(ValueError, match="DEMO_MODE"):
        demo.demo_mode_on({"DEMO_MODE": "maybe"})


@pytest.mark.parametrize("environ", [{}, {"DEMO_OPENING_DAYS": ""}])
def test_opening_days_defaults_to_14(demo, environ) -> None:
    assert demo.opening_days(environ) == 14
    assert demo.opening_days({"DEMO_OPENING_DAYS": "7"}) == 7  # the positive: it is read


@pytest.mark.parametrize("value", ["0", "-1", "two", "1.5"])
def test_opening_days_refuses_anything_but_a_positive_integer(demo, value) -> None:
    with pytest.raises(ValueError, match="DEMO_OPENING_DAYS"):
        demo.opening_days({"DEMO_OPENING_DAYS": value})
