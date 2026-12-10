"""`seed.load.loaded_members`: who the loader makes a member of a channel (gh-52, plan Task 3).

Added by the test-writer: the plan names `loaded_members(bible, channel_id)` as the one rule
shared by `_load_messaging` and the replay's `unpostable`, and its interface is pinned here on
its own. Each test imports it inside itself, so a build without it fails each on `cannot import
name 'loaded_members'` — right, since every test needs it.
"""

from __future__ import annotations

from pathlib import Path

import pytest
from seed.model import Bible, load_yaml

BIBLE = load_yaml(Path(__file__).resolve().parents[1] / "fixtures/story/bible.yaml", Bible)


@pytest.fixture
def loaded_members():
    from seed.load import loaded_members

    return loaded_members


def test_factory_bot_is_a_member_of_delivery_and_of_no_other_channel(loaded_members) -> None:
    assert "factory-bot" in BIBLE.members_of("general")  # the bible lists it...
    assert "factory-bot" not in loaded_members(
        BIBLE, "general"
    )  # ...the loader does not make it one
    assert "factory-bot" in BIBLE.members_of("delivery")
    assert "factory-bot" in loaded_members(BIBLE, "delivery")  # the positive: only here


def test_everyone_else_in_the_bible_is_loaded_in_the_bibles_order(loaded_members) -> None:
    assert loaded_members(BIBLE, "leads") == ["petra", "rui", "asha"]
    assert loaded_members(BIBLE, "dm-petra-rui") == ["petra", "rui"]
    assert loaded_members(BIBLE, "delivery") == BIBLE.members_of("delivery")
    assert loaded_members(BIBLE, "general") == [
        m for m in BIBLE.members_of("general") if m != "factory-bot"
    ]
