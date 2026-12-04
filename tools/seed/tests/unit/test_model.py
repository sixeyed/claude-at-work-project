"""The story's schema: cross-references and the story's date range."""

from __future__ import annotations

from datetime import date

import pytest
from pydantic import ValidationError
from seed.model import Bible, Channel, Fact, Person, Workspace


def a_person(pid: str, **overrides) -> Person:
    fields = {
        "id": pid,
        "name": pid.title(),
        "role": "engineer",
        "voice": "terse",
        "workspaces": ["collabhub"],
        "tester": False,
        "dex_username": None,
        "timezone": "Europe/London",
    }
    return Person(**(fields | overrides))


def a_bible(**overrides) -> Bible:
    fields = {
        "people": [a_person("petra"), a_person("rui")],
        "workspaces": [Workspace(id="collabhub", name="CollabHub")],
        "channels": [
            Channel(
                id="general", workspace="collabhub", name="general", kind="public", members="all"
            )
        ],
        "start": date(2026, 6, 19),
        "end": date(2026, 12, 31),
    }
    return Bible(**(fields | overrides))


def test_a_valid_bible_loads():
    assert len(a_bible().people) == 2


def test_bible_rejects_unknown_member():
    leads = Channel(
        id="leads", workspace="collabhub", name="leads", kind="private", members=["petra", "nobody"]
    )
    with pytest.raises(ValidationError, match="nobody"):
        a_bible(channels=[leads])


def test_bible_rejects_a_channel_in_an_unknown_workspace():
    stray = Channel(id="x", workspace="elsewhere", name="x", kind="public", members="all")
    with pytest.raises(ValidationError, match="elsewhere"):
        a_bible(channels=[stray])


@pytest.mark.parametrize(
    ("start", "end"),
    [(date(2026, 6, 18), date(2026, 12, 31)), (date(2026, 6, 19), date(2027, 1, 1))],
)
def test_bible_rejects_dates_outside_story(start, end):
    with pytest.raises(ValidationError, match="story"):
        a_bible(start=start, end=end)


def test_person_rejects_an_unknown_timezone():
    with pytest.raises(ValidationError, match="timezone"):
        a_person("cody", timezone="Mars/Olympus")


def test_fact_visible_to_must_name_a_channel_or_workspace():
    bible = a_bible()
    ok = Fact(
        id="F-D30",
        statement="WebSocket only.",
        decided=date(2026, 9, 14),
        source=["D30"],
        visible_to="collabhub",
        stated="explicit",
        questions=["Do we support long-polling?"],
    )
    ok.check_against(bible)
    bad = ok.model_copy(update={"visible_to": "private:#nowhere"})
    with pytest.raises(ValueError, match="nowhere"):
        bad.check_against(bible)
