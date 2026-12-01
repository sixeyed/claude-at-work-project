"""Step definitions for designs.feature.

Named `test_*` for the reason the other step modules give: `scenarios()` generates
its test functions into this module. `Ada is signed in` lives in `steps/conftest.py`;
only what this feature introduced is here.

No selectors. A step says what a person did; `pages/chat_page.py` knows what to click.
"""

from __future__ import annotations

import pytest
from pytest_bdd import parsers, scenarios, then, when

from bdd.pages.chat_page import ChatPage

pytestmark = pytest.mark.bdd

scenarios("../features/designs.feature")


# --- when -----------------------------------------------------------------


@when("Ada creates a new design")
def ada_creates_a_design(ada: ChatPage) -> None:
    ada.create_design()


@when(parsers.parse('Ada renames the design to "{name}"'))
def ada_renames_the_design(ada: ChatPage, name: str) -> None:
    ada.rename_design(name)


@when(parsers.parse('Grace opens "{name}" from her Designs page'))
def grace_opens_from_her_designs(grace: ChatPage, name: str) -> None:
    """Grace loads the app fresh, so everything she reads on the way is the server's."""
    grace.open()
    grace.open_design_from_list(name)


# --- then -----------------------------------------------------------------


@then(parsers.re(r'(?P<who>Ada|Grace) is looking at the design "(?P<name>[^"]*)"'))
def is_looking_at_the_design(request: pytest.FixtureRequest, who: str, name: str) -> None:
    """The title of the open design, on that person's own page.

    For Grace this is her own fetch of a design she never touched: a name only Ada's
    cache held would not be here.
    """
    person: ChatPage = request.getfixturevalue(who.lower())
    assert person.has_design_title(name), f"{who} is not looking at a design titled {name!r}"
