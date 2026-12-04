"""Placing a scene's messages in time.

Timestamps strictly increase (history pages and ids sort on them) and each one
falls inside its author's working day — 09:00 to 18:00, Monday to Friday, in the
author's own time zone — so Cora in Tokyo answers Rui in Lisbon the next morning,
as a distributed team does. Gaps follow the style analysis: design threads reply
in about 1.3 hours at the median, chatter in minutes.
"""

from __future__ import annotations

import math
from datetime import UTC, datetime, time, timedelta
from random import Random
from zoneinfo import ZoneInfo

from seed.model import Person, Scene

DAY_START = time(9)
DAY_END = time(18)
_THREADED = {"architecture", "incidents", "delivery"}


def _gap(scene: Scene, rng: Random) -> timedelta:
    median_minutes = 78 if scene.channel in _THREADED and scene.thread else 4
    minutes = median_minutes * math.exp(rng.gauss(0, 1.0))
    return timedelta(minutes=min(max(minutes, 0.25), 60 * 30))


def _working(ts: datetime, person: Person, rng: Random) -> datetime:
    """`ts`, or the start of the person's next working stretch after it."""
    zone = ZoneInfo(person.timezone)
    local = ts.astimezone(zone)
    for _ in range(14):
        if local.weekday() < 5 and DAY_START <= local.time() < DAY_END:
            return local.astimezone(UTC)
        if local.weekday() < 5 and local.time() < DAY_START:
            local = local.replace(hour=9, minute=0, second=0, microsecond=0)
        else:
            local = (local + timedelta(days=1)).replace(hour=9, minute=0, second=0, microsecond=0)
        local += timedelta(minutes=rng.randint(0, 50), seconds=rng.randint(0, 59))
    raise ValueError(f"no working time found for {person.id} after {ts}")


def place_in_time(
    scene: Scene, authors: list[str], people: dict[str, Person], rng: Random
) -> list[datetime]:
    """One UTC timestamp per message, strictly increasing, each in its author's working day."""
    day = scene.week + timedelta(days=rng.randint(0, 4))
    current = datetime.combine(day, time(rng.randint(6, 14), rng.randint(0, 59)), tzinfo=UTC)
    times: list[datetime] = []
    for i, author in enumerate(authors):
        candidate = current if i == 0 else current + _gap(scene, rng)
        placed = _working(candidate, people[author], rng)
        if times and placed <= times[-1]:
            placed = times[-1] + timedelta(seconds=rng.randint(1, 20))
            placed = _working(placed, people[author], rng)
        times.append(placed)
        current = placed
    return times
