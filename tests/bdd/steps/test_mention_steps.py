"""Step definitions for mentions.feature.

Named `test_*` for the reason the other step modules give: `scenarios()` generates its
test functions into this module. This is the only module that calls `scenarios()` on
`mentions.feature`.

Only the phrasings this feature introduced are here; signing in, creating channels,
looking at a channel and reloading are in `steps/conftest.py`. The rules behind a
mention — who counts, the limit, what makes one seen — are proven in Messaging and
Vitest (register D32); this journey proves the picker in Ada's box, Grace's own room, and
that the second-to-last checks are the server's (a reload, then a different channel).

No selectors. A step says what a person saw; `pages/chat_page.py` knows where.
"""

from __future__ import annotations

import pytest
from pytest_bdd import parsers, scenarios, then, when

from bdd.pages.chat_page import ChatPage
from bdd.steps.conftest import GRACE_NAME

pytestmark = pytest.mark.bdd

scenarios("../features/mentions.feature")


@when(parsers.re(r'Ada mentions Grace in "(?P<channel>[^"]*)" with "(?P<text>[^"]*)"'))
def ada_mentions_grace(ada: ChatPage, channel: str, text: str) -> None:
    ada.mention(GRACE_NAME, channel, text)


@then(
    parsers.re(r'Grace sees (?P<count>\d+) mentions? on "(?P<name>[^"]*)" without reloading'),
    converters={"count": int},
)
def grace_sees_mention_badge(grace: ChatPage, count: int, name: str) -> None:
    """Grace's page never navigates, so only an inbound event can have put it there."""
    assert grace.has_mention_badge(name, count)


@then(
    parsers.re(r"Grace sees (?P<count>\d+) new mentions? in her Mentions without reloading"),
    converters={"count": int},
)
def grace_sees_total(grace: ChatPage, count: int) -> None:
    assert grace.mentions_total(count)


@when("Grace opens her Mentions")
def grace_opens_mentions(grace: ChatPage) -> None:
    grace.open_mentions()


@when(parsers.re(r'Grace follows the mention "(?P<text>[^"]*)"'))
def grace_follows(grace: ChatPage, text: str) -> None:
    grace.follow_mention(text)


@then(parsers.parse('Grace sees no mentions on "{name}"'))
def grace_sees_no_mention_badge(grace: ChatPage, name: str) -> None:
    assert grace.lacks_mention_badge(name)


@then("Grace sees no new mentions in her Mentions")
def grace_sees_no_total(grace: ChatPage) -> None:
    assert grace.lacks_new_mentions()


@then(parsers.re(r'Grace\'s Mentions list "(?P<text>[^"]*)" as seen'))
def graces_list_has_it_as_seen(grace: ChatPage, text: str) -> None:
    assert grace.has_seen_mention(text)
