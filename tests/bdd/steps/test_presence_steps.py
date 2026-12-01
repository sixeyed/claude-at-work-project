"""Step definitions for presence.feature.

Named `test_*` for the reason the other step modules give: `scenarios()` generates its
test functions into this module. Signing in, creating and renaming a design, opening one
from the Designs page, drawing a shape and "canvas is connected" are in `steps/conftest.py`;
only what seeing each other introduced is here.

No selectors. A step says what a person did; `pages/chat_page.py` knows what to click. The
names are what Auth stores for the demo accounts (`GRACE_NAME`), never a literal.

Every rule — the payload, the throttle, the timeout, the header's order and cut-off, the
colours, the spoofing — is proven lower down (register D32): Canvas's `test_presence.py`
and the Vitest `presence`, `presenceStore`, `awarenessClient`, `PresenceBar` and
`DesignEditor.presence` tests.
"""

from __future__ import annotations

import pytest
from pytest_bdd import parsers, scenarios, then, when

from bdd.pages.chat_page import ChatPage
from bdd.steps.conftest import GRACE_NAME

pytestmark = pytest.mark.bdd

scenarios("../features/presence.feature")

#: The one shape the journey draws, whose row Grace selects and Ada reads her chip on.
_LAYER = "Rectangle"


# --- when -----------------------------------------------------------------


@when("Grace points at the canvas")
def grace_points(grace: ChatPage) -> None:
    grace.point_at_canvas()


@when(parsers.re(r'Grace selects "(?P<label>[^"]*)" in her layers panel$'))
def grace_selects(grace: ChatPage, label: str) -> None:
    grace.select_layer(label)


@when("Grace goes back to her Designs page")
def grace_goes_back(grace: ChatPage) -> None:
    """Leaving by navigation, not by closing the window: her context lives for the whole
    run and every later scenario needs it. The tab-close path is Canvas's disconnect test."""
    grace.go_to_designs()


# --- then -----------------------------------------------------------------


@then("Ada sees Grace's cursor on the canvas")
def ada_sees_cursor(ada: ChatPage) -> None:
    assert ada.has_remote_cursor(GRACE_NAME), f"Ada sees no cursor named {GRACE_NAME!r}"


@then(parsers.re(r'Ada\'s layers panel shows Grace\'s initials on "(?P<label>[^"]*)"$'))
def ada_sees_chip(ada: ChatPage, label: str) -> None:
    assert ada.has_selection_chip(label, GRACE_NAME), f"no chip for {GRACE_NAME!r} on {label!r}"


@then("Ada sees Grace in the design's header")
def ada_sees_avatar(ada: ChatPage) -> None:
    assert ada.has_presence_avatar(GRACE_NAME), f"{GRACE_NAME!r} is not in Ada's header"


@then("Ada no longer sees Grace in the design")
def ada_no_longer_sees(ada: ChatPage) -> None:
    """The cursor is already hidden by now — Grace's pointer left the stage to click her
    row — so this rests on the header and the chip, each seen positively earlier. They go
    on `peer_left`: the 30 s timeout is longer than the wait."""
    assert ada.lacks_presence_of(_LAYER, GRACE_NAME), f"Ada still sees {GRACE_NAME!r}"
