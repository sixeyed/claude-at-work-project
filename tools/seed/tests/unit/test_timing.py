"""Placing a scene's messages in time: increasing, and inside each author's working day."""

# S311 waived: a seeded Random picks chat timing and is reproducible on purpose; nothing here is a secret.
# ruff: noqa: S311

from __future__ import annotations

from datetime import date
from itertools import pairwise
from pathlib import Path
from random import Random
from zoneinfo import ZoneInfo

from seed.model import Bible, Scene, load_yaml
from seed.timing import place_in_time

BIBLE = load_yaml(Path(__file__).resolve().parents[1] / "fixtures/story/bible.yaml", Bible)
PEOPLE = {p.id: p for p in BIBLE.people}


def scene(channel: str = "general", thread: bool = False) -> Scene:
    return Scene(
        id="S-x",
        week=date(2026, 9, 14),
        channel=channel,
        participants=["rui", "cora"],
        thread=thread,
    )


def test_scene_timestamps_strictly_increase():
    authors = ["rui", "cora"] * 100
    times = place_in_time(scene(), authors, PEOPLE, Random(1))
    assert len(times) == 200
    assert all(a < b for a, b in pairwise(times))


def test_timestamps_in_working_hours():
    authors = ["rui", "cora"] * 30
    for author, ts in zip(
        authors,
        place_in_time(scene("architecture", thread=True), authors, PEOPLE, Random(2)),
        strict=True,
    ):
        local = ts.astimezone(ZoneInfo(PEOPLE[author].timezone))
        assert local.weekday() < 5, (author, local)
        assert 9 <= local.hour < 18, (author, local)


def test_timestamps_are_utc_and_start_in_the_scene_week():
    times = place_in_time(scene(), ["rui"], PEOPLE, Random(3))
    assert times[0].tzinfo is not None
    assert times[0].utcoffset().total_seconds() == 0
    assert date(2026, 9, 14) <= times[0].date() <= date(2026, 9, 20)
