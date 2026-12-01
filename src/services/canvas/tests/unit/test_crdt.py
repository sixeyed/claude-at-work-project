"""Folding, diffing and validating Yjs updates with `pycrdt` (doc 03 §2, D11).

Canvas treats an update as opaque bytes on the wire and uses `pycrdt` only here. The
clients in these tests are `pycrdt` docs; that a browser's `yjs` bytes read the same is
proven only by the journey's reload (plan, *What no test covers*).

`pycrdt` is imported inside the helpers, never at module top, so the red names
`canvas.crdt` — the module the code-writer creates — and not the library.
"""

from __future__ import annotations

from typing import Any

from canvas.crdt import diff, fold, is_update, state_vector


def _doc() -> Any:
    from pycrdt import Doc, Map

    doc = Doc()
    doc.get("shapes", type=Map)
    return doc


def _shapes(doc: Any) -> dict[str, Any]:
    from pycrdt import Map

    return dict(doc.get("shapes", type=Map).items())


def _edit(doc: Any, key: str, value: Any) -> bytes:
    """The update for one write to `shapes`: the state vector before, the diff after."""
    from pycrdt import Map

    before = doc.get_state()
    doc.get("shapes", type=Map)[key] = value
    return doc.get_update(before)


def _applied(*updates: bytes) -> Any:
    doc = _doc()
    for update in updates:
        doc.apply_update(update)
    return doc


def test_folding_keeps_every_update() -> None:
    prior = _edit(_doc(), "first", 1)
    folded_prior = fold(None, [prior])

    second = _edit(_doc(), "second", 2)
    third = _edit(_doc(), "third", 3)
    folded = fold(folded_prior.state, [second, third])

    assert _shapes(_applied(folded.state)) == {"first": 1, "second": 2, "third": 3}


def test_folding_an_empty_state_with_one_update_holds_it() -> None:
    only = _edit(_doc(), "only", "x")

    assert _shapes(_applied(fold(None, [only]).state)) == {"only": "x"}


def test_the_state_vector_is_the_folded_docs() -> None:
    first = _edit(_doc(), "a", 1)
    second = _edit(_doc(), "b", 2)
    reference = _applied(first, second)

    assert fold(None, [first, second]).state_vector == reference.get_state()
    assert state_vector(None, [first, second]) == reference.get_state()
    # A state plus a log gives the same vector as the log alone.
    base = fold(None, [first]).state
    assert state_vector(base, [second]) == reference.get_state()


def test_the_diff_holds_only_what_the_client_lacks() -> None:
    one = _edit(_doc(), "one", 1)
    two = _edit(_doc(), "two", 2)
    client = _applied(one)

    missing = diff(None, [one, two], client.get_state())

    client.apply_update(missing)
    assert _shapes(client) == {"one": 1, "two": 2}
    # Alone onto an empty doc it is only `two`: `one` is not in it.
    assert _shapes(_applied(missing)) == {"two": 2}


def test_the_diff_for_an_empty_client_is_everything() -> None:
    one = _edit(_doc(), "one", 1)
    two = _edit(_doc(), "two", 2)

    everything = diff(None, [one, two], _doc().get_state())

    assert _shapes(_applied(everything)) == {"one": 1, "two": 2}


def test_garbage_is_not_an_update() -> None:
    assert is_update(b"this is not a yjs update") is False


def test_a_string_is_not_an_update() -> None:
    assert is_update("hello") is False
    assert is_update(None) is False


def test_a_real_update_is_one() -> None:
    assert is_update(_edit(_doc(), "k", "v")) is True
