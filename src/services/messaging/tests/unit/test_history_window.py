"""The history rules: which page a request asks for, how a window splits, which message can anchor one (doc 02 §3.1.1, gh-19).

Pure functions over the request's parameters and a loaded row — never a session.
The route that uses them is proven in `tests/integration/test_history_window.py`.
"""

from __future__ import annotations

import uuid
from datetime import UTC, datetime

import pytest

from messaging.messages import HistoryParamsError, history_mode, is_anchor, window_sizes


@pytest.mark.parametrize(
    ("limit", "expected"),
    [(50, (25, 25)), (10, (5, 5)), (3, (1, 2)), (2, (1, 1)), (200, (100, 100))],
)
def test_window_is_half_older_and_the_rest_from_the_anchor(limit, expected):
    """Breaks if the extra row of an odd limit goes to the older side, or a side is filled from the other."""
    older, from_anchor = window_sizes(limit)

    assert (older, from_anchor) == expected
    assert older + from_anchor == limit


def test_a_window_of_one_is_the_anchor_alone():
    """Breaks if a limit of 1 asks for an older row and drops the anchor itself."""
    assert window_sizes(1) == (0, 1)


def test_modes():
    """Each input on its own: a cursor makes `older`, `newer` needs it, `around` is its own mode."""
    anchor = uuid.uuid4()

    assert history_mode(has_cursor=False, around=None, direction="older") == "latest"
    assert history_mode(has_cursor=True, around=None, direction="older") == "older"
    assert history_mode(has_cursor=True, around=None, direction="newer") == "newer"
    assert history_mode(has_cursor=False, around=anchor, direction="older") == "around"


def test_around_with_a_cursor_is_refused():
    """Breaks if a cursor silently wins over `around`, serving a page the caller didn't ask for."""
    with pytest.raises(HistoryParamsError) as refused:
        history_mode(has_cursor=True, around=uuid.uuid4(), direction="older")

    assert refused.value.field == "around"
    assert refused.value.message


def test_around_with_newer_is_refused():
    """Breaks if `direction=newer` is ignored next to `around`."""
    with pytest.raises(HistoryParamsError) as refused:
        history_mode(has_cursor=False, around=uuid.uuid4(), direction="newer")

    assert refused.value.field == "direction"


def test_newer_without_a_cursor_is_refused():
    """Newer than what? Refused — while `older` without a cursor is simply the latest page."""
    with pytest.raises(HistoryParamsError) as refused:
        history_mode(has_cursor=False, around=None, direction="newer")

    assert refused.value.field == "direction"
    assert history_mode(has_cursor=False, around=None, direction="older") == "latest"


def test_an_anchor_is_a_top_level_message_in_this_channel(a_message):
    """Each input flipped alone: absent, elsewhere, a reply — refused; a tombstone, a live one — accepted."""
    live = a_message()
    channel_id = live.channel_id
    tombstone = a_message(
        channel_id=channel_id, deleted_at=datetime(2026, 9, 15, 10, 0, tzinfo=UTC)
    )
    reply = a_message(channel_id=channel_id, thread_root_id=live.id)
    elsewhere = a_message(channel_id=uuid.uuid4())

    assert is_anchor(live, channel_id=channel_id) is True
    assert is_anchor(tombstone, channel_id=channel_id) is True
    assert is_anchor(None, channel_id=channel_id) is False
    assert is_anchor(elsewhere, channel_id=channel_id) is False
    assert is_anchor(reply, channel_id=channel_id) is False
