"""Folding, diffing and validating Yjs updates with `pycrdt` (design doc 03 §2; register D11).

Canvas treats an update as opaque bytes on the wire: it appends, relays and acks them
without reading one. `pycrdt` is used only in this module, for three things — folding
the log into one state, answering a `sync_step1` with what the client lacks, and
checking that a payload is an update before it is stored (plan decision 9).

Every function builds a throwaway `Doc` and returns bytes. Nothing here holds a document
between calls, so there is no cache to go stale and no state to lose in a restart.
"""

from __future__ import annotations

from collections.abc import Sequence
from dataclasses import dataclass

from pycrdt import Doc


@dataclass(frozen=True)
class Folded:
    """A design's whole state as one update, and its state vector."""

    state: bytes
    state_vector: bytes


def _doc(state: bytes | None, updates: Sequence[bytes]) -> Doc:
    doc = Doc()
    if state is not None:
        doc.apply_update(state)
    for update in updates:
        doc.apply_update(update)
    return doc


def fold(state: bytes | None, updates: Sequence[bytes]) -> Folded:
    """The snapshot with the log applied on top, as one state and its vector."""
    doc = _doc(state, updates)
    return Folded(state=doc.get_update(), state_vector=doc.get_state())


def state_vector(state: bytes | None, updates: Sequence[bytes]) -> bytes:
    """What the server holds, as a Yjs state vector — the body of `sync_step1`."""
    return _doc(state, updates).get_state()


def diff(state: bytes | None, updates: Sequence[bytes], client_state_vector: bytes) -> bytes:
    """What the client lacks: the server's state, less what its vector already covers."""
    return _doc(state, updates).get_update(client_state_vector)


def is_update(data: object) -> bool:
    """Whether `data` is bytes a Yjs doc accepts, decided by applying it to an empty one.

    Anything else — a string, `None`, bytes that do not decode — is `False`. One
    undecodable row in the log would make every later fold of that design fail, and so
    every join (plan decision 9).
    """
    if not isinstance(data, bytes | bytearray | memoryview):
        return False
    try:
        Doc().apply_update(bytes(data))
    except (KeyboardInterrupt, SystemExit):
        raise
    # BLE001: the Rust core reports some malformed input as a panic, which pyo3
    # raises as a `BaseException` that is not an `Exception`. Whatever the failure,
    # the answer is the same: this is not an update.
    except BaseException:  # noqa: BLE001
        return False
    return True
