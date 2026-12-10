"""The demo reset's pure rules: which messages are the opening, how it moves to now, and how
the environment's switches are read (register D59).

Nothing here touches a store, so each rule is a unit test over an in-memory `Package`.
"""

from __future__ import annotations

from collections.abc import Mapping
from dataclasses import replace
from datetime import datetime, timedelta

from pydantic import TypeAdapter, ValidationError

from seed.package import Package

#: How many days of the corpus a reset loads, counted from its first message.
OPENING_DAYS = 14

#: The newest opening message lands this long before the reset began.
_LATEST_BEFORE_NOW = timedelta(minutes=1)


def cutoff(pkg: Package, *, days: int = OPENING_DAYS) -> datetime | None:
    """The instant the opening ends and the replay begins: the first message plus `days`.

    "First" is the least `created_at`, not the first in the list; None for a package with no
    messages. `opening` keeps what is before it and `seed.replay.plan.replayed` what is at or
    after it, so the two meet at one instant by construction.
    """
    if not pkg.messages:
        return None
    return min(m.created_at for m in pkg.messages) + timedelta(days=days)


def opening(pkg: Package, *, days: int = OPENING_DAYS) -> Package:
    """The messages dated before the cutoff, and no designs.

    The cutoff is strict. A reply whose root is not kept is dropped with it, so a thread
    never loads without its root.
    """
    end = cutoff(pkg, days=days)
    if end is None:
        return replace(pkg, designs=[])
    early = [m for m in pkg.messages if m.created_at < end]
    kept_ids = {m.id for m in early}
    kept = [m for m in early if m.thread_root is None or m.thread_root in kept_ids]
    return replace(pkg, messages=kept, designs=[])


def moved_to(pkg: Package, now: datetime) -> Package:
    """Every message moved by one shift, so the newest is a minute before `now`.

    One delta keeps every gap, order and id; reactions, read markers and mentions take their
    time from their message when the loader writes them.
    """
    if not pkg.messages:
        return pkg
    shift = (now - _LATEST_BEFORE_NOW) - max(m.created_at for m in pkg.messages)
    return replace(
        pkg,
        messages=[m.model_copy(update={"created_at": m.created_at + shift}) for m in pkg.messages],
    )


def demo_mode_on(environ: Mapping[str, str]) -> bool:
    """`DEMO_MODE` as every service's `Settings.demo_mode` reads it; unset or empty is off."""
    raw = environ.get("DEMO_MODE", "")
    if raw == "":
        return False
    try:
        return TypeAdapter(bool).validate_python(raw)
    except ValidationError as exc:
        raise ValueError(f"DEMO_MODE={raw!r} is not a boolean") from exc


def opening_days(environ: Mapping[str, str]) -> int:
    """`DEMO_OPENING_DAYS`: unset or empty is 14, otherwise a positive integer."""
    raw = environ.get("DEMO_OPENING_DAYS", "")
    if raw == "":
        return OPENING_DAYS
    try:
        days = int(raw)
    except ValueError:
        days = 0
    if days < 1:
        raise ValueError(f"DEMO_OPENING_DAYS={raw!r} is not a positive integer")
    return days
