"""The rule for a presence payload, and the shapes the server relays (issue Req 1, 2, 3; plan Task 1).

Pure functions over values in hand (register D32). The limits are literals on purpose: a test
that read `MAX_SELECTION` to build its boundary would move with a wrong constant. That the
socket *applies* these rules is proven in `tests/integration/test_presence.py`.
"""

from __future__ import annotations

import uuid
from typing import Any

import pytest

from canvas.presence import (
    MAX_SELECTION,
    MAX_SHAPE_ID,
    Awareness,
    clean_awareness,
    peer,
    presence_rooms_of,
    relayed,
)


def _valid(**changes: Any) -> dict[str, Any]:
    payload: dict[str, Any] = {"cursor": {"x": 1.5, "y": -2}, "selection": ["a"]}
    payload.update(changes)
    return payload


def test_the_limits_are_the_issues() -> None:
    assert MAX_SELECTION == 100
    assert MAX_SHAPE_ID == 64


def test_a_cursor_and_a_selection_are_kept() -> None:
    """A rule that dropped everything would fail this."""
    assert clean_awareness({"cursor": {"x": 1.5, "y": -2}, "selection": ["a"]}) == Awareness(
        cursor={"x": 1.5, "y": -2}, selection=("a",)
    )


def test_integer_coordinates_are_kept() -> None:
    """A `float`-only check would drop `x: 3`."""
    state = clean_awareness({"cursor": {"x": 3, "y": 0}, "selection": []})

    assert state is not None
    assert state.cursor == {"x": 3, "y": 0}


def test_a_huge_integer_that_fits_a_float_is_kept() -> None:
    """Guards a fix that drops every big int: 10**300 is finite as a float."""
    state = clean_awareness({"cursor": {"x": 10**300, "y": 0}, "selection": []})

    assert state is not None
    assert state.cursor == {"x": 10**300, "y": 0}


def test_a_null_cursor_and_an_empty_selection_are_kept() -> None:
    """The "pointer left" and "nothing selected" state: a rule requiring a cursor drops it."""
    assert clean_awareness({"cursor": None, "selection": []}) == Awareness(
        cursor=None, selection=()
    )


def test_a_hundred_ids_are_kept_and_a_hundred_and_one_are_not() -> None:
    """Both sides of 100: `<` for `<=` fails the first, no limit fails the second."""
    hundred = [f"s{n}" for n in range(100)]

    kept = clean_awareness({"cursor": None, "selection": hundred})

    assert kept is not None
    assert kept.selection == tuple(hundred)
    assert clean_awareness({"cursor": None, "selection": [*hundred, "one-more"]}) is None


def test_an_id_of_64_characters_is_kept_and_65_or_empty_are_not() -> None:
    """Each side of the per-id cap, and the empty id, on their own."""
    sixty_four = "x" * 64

    kept = clean_awareness({"cursor": None, "selection": [sixty_four]})

    assert kept is not None
    assert kept.selection == (sixty_four,)
    assert clean_awareness({"cursor": None, "selection": ["x" * 65]}) is None
    assert clean_awareness({"cursor": None, "selection": [""]}) is None


@pytest.mark.parametrize(
    "payload",
    [
        pytest.param(None, id="none"),
        pytest.param([], id="a list"),
        pytest.param("cursor", id="a string"),
        pytest.param({"selection": []}, id="no cursor key"),
        pytest.param({"cursor": None}, id="no selection key"),
        pytest.param(_valid(cursor=[1, 2]), id="cursor a list"),
        pytest.param(_valid(cursor={"x": 1}), id="cursor without y"),
        pytest.param(_valid(cursor={"y": 1}), id="cursor without x"),
        pytest.param(_valid(cursor={"x": "1", "y": 2}), id="x a string"),
        pytest.param(_valid(cursor={"x": 1, "y": "2"}), id="y a string"),
        pytest.param(_valid(cursor={"x": True, "y": 2}), id="x a bool"),
        pytest.param(_valid(cursor={"x": 1, "y": False}), id="y a bool"),
        pytest.param(_valid(cursor={"x": float("nan"), "y": 2}), id="x nan"),
        pytest.param(_valid(cursor={"x": 1, "y": float("nan")}), id="y nan"),
        pytest.param(_valid(cursor={"x": float("inf"), "y": 2}), id="x inf"),
        pytest.param(_valid(cursor={"x": 1, "y": float("-inf")}), id="y -inf"),
        pytest.param(_valid(cursor={"x": 10**400, "y": 2}), id="x an int too large for a float"),
        pytest.param(_valid(cursor={"x": 1, "y": -(10**400)}), id="y an int too large for a float"),
        pytest.param(_valid(selection="abc"), id="selection a string"),
        pytest.param(_valid(selection={"a": 1}), id="selection a dict"),
        pytest.param(_valid(selection=None), id="selection null"),
        pytest.param(_valid(selection=[1]), id="an id that is an int"),
        pytest.param(_valid(selection=["a", None]), id="an id that is null"),
    ],
)
def test_a_payload_of_the_wrong_shape_is_dropped(payload: object) -> None:
    """Each wrong shape alone, the rest valid: the control proves the rest is valid."""
    assert clean_awareness(_valid()) is not None

    assert clean_awareness(payload) is None


def test_extra_keys_are_stripped_not_dropped() -> None:
    """Spoofing: a payload carrying `userId` has it ignored, and the event still goes."""
    state = clean_awareness(
        {
            "cursor": {"x": 1, "y": 2, "name": "Mallory"},
            "selection": ["a"],
            "userId": str(uuid.uuid4()),
            "connectionId": "forged",
            "name": "Mallory",
        }
    )

    assert state == Awareness(cursor={"x": 1, "y": 2}, selection=("a",))


def test_relayed_carries_the_server_ids_and_nothing_else() -> None:
    """A build that merged the payload into the event would carry more keys."""
    user = uuid.uuid4()
    state = Awareness(cursor={"x": 1, "y": 2}, selection=("a", "b"))

    event = relayed(user, "sid-1", state)

    assert event == {
        "userId": str(user),
        "connectionId": "sid-1",
        "cursor": {"x": 1, "y": 2},
        "selection": ["a", "b"],
    }
    assert isinstance(event["selection"], list)


def test_relayed_keeps_a_null_cursor() -> None:
    event = relayed(uuid.uuid4(), "sid-1", Awareness(cursor=None, selection=()))

    assert event["cursor"] is None
    assert event["selection"] == []


def test_peer_is_the_two_ids() -> None:
    user = uuid.uuid4()

    assert peer(user, "sid-9") == {"userId": str(user), "connectionId": "sid-9"}


def test_presence_rooms_of_lists_only_presence_rooms() -> None:
    """A build that also returned `doc:` rooms, or the sid's own room, fails."""
    rooms = ["abc-sid", "doc:1", "presence:1", "presence:2"]

    assert presence_rooms_of(rooms) == ["presence:1", "presence:2"]
    assert presence_rooms_of(["abc-sid", "doc:1"]) == []
