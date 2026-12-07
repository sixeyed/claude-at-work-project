"""`designs.shape_updates`: a design drawn one shape at a time (gh-52, plan Task 3, decision 26).

The replay sends a design's shapes as Yjs updates, one per shape. Applying them all, in order,
to an empty document must give exactly what the loader stores for the same design
(`design_state`): the same shape ids, fields and `z`. Every test imports the function inside
itself, so a build without it fails each on `cannot import name 'shape_updates'`.
"""

from __future__ import annotations

from datetime import date

import pytest
from pycrdt import Doc, Map
from seed.designs import design_state, shape_ids
from seed.model import Design, DesignShape


@pytest.fixture
def shape_updates():
    from seed.designs import shape_updates

    return shape_updates


def a_design() -> Design:
    return Design(
        id="map",
        workspace="collabhub",
        owner="petra",
        name="Service map",
        created=date(2026, 12, 2),
        shapes=[
            DesignShape(type="rect", x=10, y=20, width=100, height=50, fill="#fcc419"),
            DesignShape(type="ellipse", x=200, y=40, width=60, height=60, stroke="#e03131"),
            DesignShape(type="text", x=15, y=130, width=90, height=20, text="Auth"),
        ],
    )


def shapes_after(*updates: bytes) -> dict[str, dict]:
    doc = Doc()
    for update in updates:
        doc.apply_update(update)
    return {k: dict(v.items()) for k, v in doc.get("shapes", type=Map).items()}


def test_applying_every_shape_update_gives_the_designs_state(shape_updates) -> None:
    design = a_design()

    updates = shape_updates(design)

    assert len(updates) == 3
    assert all(isinstance(u, bytes) for u in updates)
    drawn = shapes_after(*updates)
    assert drawn == shapes_after(design_state(design))
    assert set(drawn) == set(shape_ids(design))  # the loader's ids: a design is one design
    assert [drawn[sid]["z"] for sid in shape_ids(design)] == [0, 1, 2]


def test_each_update_adds_exactly_one_shape(shape_updates) -> None:
    design = a_design()
    updates = shape_updates(design)

    seen: set[str] = set()
    for n, _ in enumerate(updates, start=1):
        now = set(shapes_after(*updates[:n]))
        assert len(now) == n
        assert len(now - seen) == 1  # one new shape, and it is the nth in the design
        assert (now - seen) == {shape_ids(design)[n - 1]}
        seen = now
    # The positive: an update alone, without its predecessors, is not the whole drawing.
    assert len(shapes_after(updates[-1])) <= 1
