"""`seed load` writes nothing dated after the load: the story runs past today, and the
assistant must never read a message from the future.

`as_of(pkg, end)` is the pure cut; `seed load` cuts at now unless `--until` says otherwise.
The packages are handed over out of time order, so the cut is by time, not by position.
"""

from __future__ import annotations

import argparse
from datetime import UTC, date, datetime, timedelta
from pathlib import Path

import pytest
from seed.ids import uuid7_at
from seed.model import Bible, Design, DesignShape, SeedMessage, load_yaml
from seed.package import Package

BIBLE = load_yaml(Path(__file__).resolve().parents[1] / "fixtures/story/bible.yaml", Bible)
END = datetime(2026, 12, 10, 12, tzinfo=UTC)
MINUTE = timedelta(minutes=1)


def at(when: datetime, body: str, root=None) -> SeedMessage:
    return SeedMessage(id=uuid7_at(when), scene="S", channel="general", author="ada",
                       created_at=when, body=body, thread_root=root)  # fmt: skip


def design(created: date, name: str) -> Design:
    shape = DesignShape(type="rect", x=0, y=0, width=10, height=10)
    return Design(id=name, workspace="collabhub", owner="petra", name=name, created=created,
                  shapes=[shape])  # fmt: skip


def package_of(messages, designs=()) -> Package:
    return Package(manifest={}, bible=BIBLE, facts=[], bait=[], messages=list(messages),
                   designs=list(designs))  # fmt: skip


def bodies(pkg: Package) -> list[str]:
    return sorted(m.body for m in pkg.messages)


def test_messages_from_the_cutoff_on_are_left_out():
    from seed.load import as_of

    later = at(END + MINUTE, "tomorrow's news")
    exactly = at(END, "on the stroke")
    earlier = at(END - MINUTE, "already said")
    cut = as_of(package_of([later, exactly, earlier]), END)
    assert bodies(cut) == ["already said"]


def test_a_reply_after_the_cutoff_is_left_out_though_its_root_stays():
    from seed.load import as_of

    root = at(END - 10 * MINUTE, "a question")
    early = at(END - MINUTE, "an early answer", root=root.id)
    late = at(END + MINUTE, "a late answer", root=root.id)
    cut = as_of(package_of([late, root, early]), END)
    assert bodies(cut) == ["a question", "an early answer"]


def test_designs_made_after_the_cutoff_are_left_out_and_earlier_ones_kept():
    from seed.load import as_of

    made = design(date(2026, 12, 1), "made")
    planned = design(date(2026, 12, 20), "planned")
    cut = as_of(package_of([], [planned, made]), END)
    assert [d.name for d in cut.designs] == ["made"]


def test_a_cutoff_after_the_story_keeps_everything():
    from seed.load import as_of

    pkg = package_of([at(END - MINUTE, "said")], [design(date(2026, 12, 1), "made")])
    cut = as_of(pkg, END + timedelta(days=365))
    assert bodies(cut) == ["said"]
    assert [d.name for d in cut.designs] == ["made"]


def _load_parser() -> argparse.ArgumentParser:
    from seed import stages  # noqa: F401 — registers the commands
    from seed.cli import COMMANDS

    parser = argparse.ArgumentParser()
    COMMANDS["load"][1](parser)
    return parser


def test_until_is_read_as_a_utc_instant():
    args = _load_parser().parse_args(["pkg.tar.gz", "--until", "2026-12-10T12:00:00Z"])
    assert args.until == END


def test_until_without_a_zone_is_refused():
    # The same instant with its zone is accepted, so the refusal below is about the zone.
    _load_parser().parse_args(["pkg.tar.gz", "--until", "2026-12-10T12:00:00+00:00"])
    with pytest.raises(SystemExit):
        _load_parser().parse_args(["pkg.tar.gz", "--until", "2026-12-10T12:00:00"])


def test_seed_load_cuts_at_now_when_no_until_is_given(monkeypatch):
    import seed.load as load_module

    seen = {}

    async def fake_load(pkg, dsns, streams_url, **kwargs):
        seen.update(kwargs)
        return load_module.LoadReport(users=0)

    monkeypatch.setattr(load_module, "load", fake_load)
    monkeypatch.setattr(load_module, "read_package", lambda path: None)
    for name in ("AUTH_POSTGRES_DSN", "MESSAGING_POSTGRES_DSN", "REDIS_STREAMS_URL"):
        monkeypatch.setenv(name, "unused://")
    args = _load_parser().parse_args(["pkg.tar.gz"])

    before = datetime.now(UTC)
    assert load_module.run(args) == 0
    assert before <= seen["until"] <= datetime.now(UTC)
