"""Step definitions for panels.feature.

Named `test_*` for the reason the other step modules give: `scenarios()` generates its test
functions into this module, and a module pytest does not collect is a feature file that
silently never runs. This is the only module that calls `scenarios()` on `panels.feature`.

**`ada` is overridden here**, as `test_session_steps.py` overrides it, for one reason: what
these scenarios change is *remembered by the browser* — a widened, hidden sidebar in
`localStorage`. Every other feature shares one signed-in browser for Ada for the whole run, and
a hidden sidebar left in it would hide the sidebar from every later scenario. `ada_own_context`
is a browser of her own with nothing stored, and it is thrown away afterwards. Playwright's
default 1280 by 720 viewport is wide, which is where the panels are.

The limits, the window's fit, the keyboard, the right column, the dot and the page keys are
proven lower down (register D32); this is the journey only a real browser shows: a drag, a
reload and `localStorage` together.

No selectors. A step says what a person did; the page objects know what to click.
"""

from __future__ import annotations

from collections.abc import Iterator

import pytest
from playwright.sync_api import BrowserContext
from pytest_bdd import parsers, scenarios, then, when

from bdd.pages.chat_page import ChatPage

pytestmark = pytest.mark.bdd

scenarios("../features/panels.feature")


# --- fixtures -------------------------------------------------------------


@pytest.fixture
def ada(ada_own_context: BrowserContext, base_url: str) -> Iterator[ChatPage]:
    """Ada in a browser of her own — see the module docstring."""
    page = ada_own_context.new_page()
    yield ChatPage(page, base_url)
    page.close()


# --- when -----------------------------------------------------------------


@when(parsers.parse("Ada drags the sidebar's edge {dx:d} pixels to the right"))
def ada_drags_the_sidebar_edge(ada: ChatPage, dx: int) -> None:
    ada.drag_sidebar_edge(dx)


@when("Ada hides the sidebar")
def ada_hides_the_sidebar(ada: ChatPage) -> None:
    ada.hide_sidebar()


@when("Ada shows the sidebar")
def ada_shows_the_sidebar(ada: ChatPage) -> None:
    ada.show_sidebar()


# --- then -----------------------------------------------------------------


@then(parsers.parse("Ada's sidebar is {width:d} pixels wide"))
def ada_sidebar_is_wide(ada: ChatPage, width: int) -> None:
    assert ada.has_sidebar_width(width), f"the sidebar is {ada.sidebar_width()}px wide"


@then("Ada's sidebar is hidden")
def ada_sidebar_is_hidden(ada: ChatPage) -> None:
    assert ada.sidebar_is_hidden(), f"the sidebar is {ada.sidebar_width()}px wide"
