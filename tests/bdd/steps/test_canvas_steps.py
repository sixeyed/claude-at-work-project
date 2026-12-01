"""Step definitions for canvas.feature.

Named `test_*` for the reason the other step modules give: `scenarios()` generates its
test functions into this module. Signing in, creating and renaming a design, opening one
from the Designs page, reloading and the network drops are in `steps/conftest.py`; only
what drawing together introduced is here.

No selectors. A step says what a person did; `pages/chat_page.py` knows what to click.

**"Without reloading" is a property of the steps, not of a phrase.** Nothing in this
module navigates or reloads, so a row appearing in another person's layers panel can only
have got there over the socket. If a step here ever called `open()`, the scenario would
still pass and would stop testing anything.

Every rule — the shape operations, the handshake, the size limit, the folds and the order
of the layers — is proven lower down (register D32): Canvas's `test_sync.py` and
`test_snapshots.py`, and the Vitest `shapes`, `canvasSync`, `useCanvasDoc` and
`DesignEditor` tests.
"""

from __future__ import annotations

import pytest
from pytest_bdd import parsers, scenarios, then, when

from bdd.pages.chat_page import ChatPage

pytestmark = pytest.mark.bdd

scenarios("../features/canvas.feature")

_SHAPES = {"a rectangle": "rect", "an ellipse": "ellipse"}


# --- when -----------------------------------------------------------------


@when(parsers.re(r"(?P<who>Ada|Grace) draws (?P<shape>a rectangle|an ellipse)$"))
def draws(request: pytest.FixtureRequest, who: str, shape: str) -> None:
    person: ChatPage = request.getfixturevalue(who.lower())
    person.draw_shape(_SHAPES[shape])


@when(parsers.re(r'Grace fills "(?P<label>[^"]*)" with "(?P<colour>[^"]*)"$'))
def grace_fills(grace: ChatPage, label: str, colour: str) -> None:
    grace.fill_layer(label, colour)


# --- then -----------------------------------------------------------------


@then(parsers.re(r"(?P<who>Ada|Grace)'s canvas is connected$"))
def canvas_is_connected(request: pytest.FixtureRequest, who: str) -> None:
    """Joined, not merely connected: the server enters the rooms before it acknowledges, so
    a scenario that drew before this would be drawing into a room nobody had joined yet."""
    person: ChatPage = request.getfixturevalue(who.lower())
    person.wait_for_canvas_joined()


@then("Grace's canvas is offline")
def graces_canvas_is_offline(grace: ChatPage) -> None:
    """The outage has to be real before anything is drawn into it. Without it the ellipse
    would simply arrive live and the recovery scenario would pass with nothing recovered."""
    grace.wait_for_canvas_disconnected()
    assert grace.has_canvas_offline_banner()


@then(parsers.re(r'(?P<who>Ada|Grace)\'s layers panel lists "(?P<label>[^"]*)" without reloading$'))
def layers_list(request: pytest.FixtureRequest, who: str, label: str) -> None:
    person: ChatPage = request.getfixturevalue(who.lower())
    assert person.has_layer(label), f"{who}'s layers panel has no {label!r}"


@then(
    parsers.re(
        r'Ada\'s layers panel shows "(?P<label>[^"]*)" filled with "(?P<colour>[^"]*)"'
        r"(?: without reloading)?$"
    )
)
def ada_layer_fill(ada: ChatPage, label: str, colour: str) -> None:
    assert ada.has_layer_fill(label, colour), f"Ada's {label!r} is not filled {colour}"
