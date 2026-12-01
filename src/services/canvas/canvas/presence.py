"""Presence in a design: the payload rule and the shapes the server relays (doc 03 §3.2).

A client says where its pointer is and what it has selected, as JSON. The server never
trusts who it says it is: `relayed` stamps the handshake principal's `userId` and the
socket's own `sid` as `connectionId`, and keeps nothing a client added. Nothing here is
stored; presence is an event that is relayed and forgotten.
"""

from __future__ import annotations

import math
import uuid
from collections.abc import Iterable
from dataclasses import dataclass
from typing import Any

#: The issue's limit on one event's selection.
MAX_SELECTION = 100

#: Shape ids are UUID v7 (36 characters). Without a cap per id, one event could carry
#: 100 ids of a megabyte each. Assumed in plan decision 9.
MAX_SHAPE_ID = 64

_PRESENCE_PREFIX = "presence:"


@dataclass(frozen=True)
class Awareness:
    """One connection's state: `cursor` holds exactly `x` and `y`, or is `None`."""

    cursor: dict[str, float] | None
    selection: tuple[str, ...]


def _is_coordinate(value: object) -> bool:
    # `bool` is an `int` in Python, so it is refused first.
    if isinstance(value, bool) or not isinstance(value, int | float):
        return False
    try:
        return math.isfinite(value)
    except OverflowError:
        # A JSON integer too large for a float: not a coordinate, so the payload is dropped.
        return False


def _clean_cursor(cursor: object) -> tuple[bool, dict[str, float] | None]:
    """`(valid, cursor)`: `None` is a valid cursor (the pointer left)."""
    if cursor is None:
        return True, None
    if not isinstance(cursor, dict):
        return False, None
    x, y = cursor.get("x"), cursor.get("y")
    if not (_is_coordinate(x) and _is_coordinate(y)):
        return False, None
    return True, {"x": x, "y": y}


def clean_awareness(payload: object) -> Awareness | None:
    """The state a payload carries, with anything extra stripped; `None` means drop it."""
    if not isinstance(payload, dict) or "cursor" not in payload or "selection" not in payload:
        return None
    valid, cursor = _clean_cursor(payload["cursor"])
    if not valid:
        return None
    selection = payload["selection"]
    if not isinstance(selection, list) or len(selection) > MAX_SELECTION:
        return None
    for shape_id in selection:
        if not isinstance(shape_id, str) or not 1 <= len(shape_id) <= MAX_SHAPE_ID:
            return None
    return Awareness(cursor=cursor, selection=tuple(selection))


def relayed(user_id: uuid.UUID, connection_id: str, state: Awareness) -> dict[str, Any]:
    """The `awareness_update` event: the server's ids and the cleaned state, nothing else."""
    return {
        "userId": str(user_id),
        "connectionId": connection_id,
        "cursor": state.cursor,
        "selection": list(state.selection),
    }


def peer(user_id: uuid.UUID, connection_id: str) -> dict[str, str]:
    """The `peer_joined` and `peer_left` event."""
    return {"userId": str(user_id), "connectionId": connection_id}


def presence_rooms_of(rooms: Iterable[str]) -> list[str]:
    """The presence rooms among a connection's rooms."""
    return [room for room in rooms if room.startswith(_PRESENCE_PREFIX)]
