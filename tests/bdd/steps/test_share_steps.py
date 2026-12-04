"""Step definitions for sharing.feature.

Named `test_*` for the reason the other step modules give: `scenarios()` generates
its test functions into this module, and a module pytest does not collect is a
feature file that silently never runs.

Only the four phrasings this feature introduced are here. Signing in, creating a
channel, `Grace is looking at the "…" channel`, creating and renaming a design and
`Grace sees "…" in the channel without reloading` are in `steps/conftest.py`.

No selectors. A step says what a person did or saw; `pages/chat_page.py` knows where.
"""

from __future__ import annotations

import pytest
from pytest_bdd import parsers, scenarios, then, when

from bdd.pages.chat_page import ChatPage

pytestmark = pytest.mark.bdd

scenarios("../features/sharing.feature")


@when(parsers.parse('Ada shares the design to "{name}"'))
def ada_shares_the_design(ada: ChatPage, name: str) -> None:
    ada.share_design_to(name)


@then(parsers.parse('Ada sees her design was shared to "{name}"'))
def ada_sees_it_was_shared(ada: ChatPage, name: str) -> None:
    assert ada.has_share_notice(f"Shared to #{name}"), (
        f"Ada's design does not say it was shared to #{name}"
    )


@when(parsers.parse('Grace opens the link in "{body}"'))
def grace_opens_the_link(grace: ChatPage, body: str) -> None:
    grace.open_link_in(body)


@then(parsers.re(r'Grace is looking at the design "(?P<name>[^"]*)" without reloading'))
def grace_is_looking_without_reloading(grace: ChatPage, name: str) -> None:
    """Her own fetch of the design first — the server's answer — then the page marker.

    A full page load would have wiped the marker `open_link_in` set, so the title can only
    be there with the marker still set if the router opened the design in place.
    """
    assert grace.has_design_title(name), f"Grace is not looking at a design titled {name!r}"
    assert grace.stayed_in_page(), "Grace's page was reloaded to open the link"
