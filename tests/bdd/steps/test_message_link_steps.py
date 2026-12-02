"""Step definitions for message_links.feature.

Named `test_*` for the reason the other step modules give: `scenarios()` generates
its test functions into this module, and a module pytest does not collect is a
feature file that silently never runs.

Only the four phrasings this feature introduced are here. Signing in, creating a
channel, sending, `Grace has sent {count} messages`, `Ada sees "…" highlighted`,
`Ada is looking at …` and `Ada sees "…" in the channel` are in `steps/conftest.py`.

The link Ada copies is kept in `copied`, a function-scoped fixture, so one scenario's
link cannot reach the next. The `When` that opens it reads it; a `When` that never
copied one is a `KeyError`, not a pass.

No selectors. A step says what a person did or saw; `pages/chat_page.py` knows where.
"""

from __future__ import annotations

import pytest
from pytest_bdd import given, parsers, scenarios, then, when

from bdd.pages.chat_page import ChatPage

pytestmark = pytest.mark.bdd

scenarios("../features/message_links.feature")


@pytest.fixture
def copied() -> dict[str, str]:
    """The link Ada copied in this scenario; empty until she has."""
    return {}


@given(parsers.re(r'Ada has copied the link to "(?P<body>[^"]*)"'))
def ada_has_copied(ada: ChatPage, copied: dict[str, str], body: str) -> None:
    copied["url"] = ada.copy_link_to(body)


@when("Ada opens the link she copied")
def ada_opens_the_link(ada: ChatPage, copied: dict[str, str]) -> None:
    ada.open_link(copied["url"])


@then("Ada can jump to the latest message")
def ada_can_jump(ada: ChatPage) -> None:
    assert ada.can_jump_to_latest()


@when("Ada jumps to the latest message")
def ada_jumps(ada: ChatPage) -> None:
    ada.jump_to_latest()
