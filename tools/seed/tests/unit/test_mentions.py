"""Naming a teammate becomes an `@handle` for about half the messages, and a cast member's
`@handle` becomes the `<@userId>` token messaging stores since gh-29."""

from __future__ import annotations

import uuid
from datetime import UTC, datetime, timedelta
from pathlib import Path

from seed.ids import uuid7_at
from seed.mentions import MENTION_FRACTION, name_mentions, tokenise
from seed.model import Bible, SeedMessage, load_yaml

from messaging import mentions as messaging_mentions

ADA = uuid.UUID("0190e1a0-0000-7000-8000-000000000001")
RUI = uuid.UUID("0190e1a0-0000-7000-8000-000000000002")
USERS = {"ada": ADA, "rui": RUI}


def test_a_cast_handle_becomes_a_token():
    assert tokenise("@ada can you try it?", USERS) == f"<@{ADA}> can you try it?"


def test_every_handle_in_a_message_is_tokenised():
    assert tokenise("@ada and @rui, see above", USERS) == f"<@{ADA}> and <@{RUI}>, see above"


def test_the_token_is_one_messagings_parser_reads():
    assert messaging_mentions.parse(tokenise("thanks @rui!", USERS)) == [RUI]


def test_handles_in_code_are_left_as_text():
    body = "run `@ada` or\n```\n@rui\n```\nthen ping @ada"
    assert tokenise(body, USERS) == f"run `@ada` or\n```\n@rui\n```\nthen ping <@{ADA}>"


def test_broadcasts_and_unknown_handles_are_left_as_text():
    body = "@here the @mentions feature, tagged @presence, thanks to @nobody"
    assert tokenise(body, USERS) == body


def test_an_email_address_or_scoped_package_is_not_a_mention():
    body = "mail ada@example.com about @ada/ui"
    assert tokenise(body, USERS) == body


def test_a_handle_is_matched_whatever_its_case():
    assert tokenise("@Ada, over to you", USERS) == f"<@{ADA}>, over to you"


# --- naming a teammate becomes an @mention, for about half the messages -----------------

BIBLE = load_yaml(Path(__file__).resolve().parents[1] / "fixtures/story/bible.yaml", Bible)
T = datetime(2026, 9, 14, 10, tzinfo=UTC)


def said(body: str, author: str = "petra", channel: str = "general", i: int = 0) -> SeedMessage:
    ts = T + timedelta(seconds=i)
    return SeedMessage(id=uuid7_at(ts, i), scene="S", channel=channel, author=author,
                       created_at=ts, body=body)  # fmt: skip


def every(m: SeedMessage) -> str:
    return name_mentions(m, BIBLE, fraction=1.0).body


def test_half_is_the_fraction():
    assert MENTION_FRACTION == 0.5


def test_a_teammate_addressed_by_name_becomes_a_handle():
    assert every(said("Rui, could you take the preview down?")) == (
        "@rui, could you take the preview down?"
    )


def test_a_teammate_named_mid_sentence_becomes_a_handle():
    assert every(said("I think Tess had a thread on this")) == "I think @tess had a thread on this"


def test_only_the_first_naming_of_each_person_changes():
    assert every(said("Rui, see what Cody said. Cody, thoughts? Rui?")) == (
        "@rui, see what @cody said. Cody, thoughts? Rui?"
    )


def test_the_author_naming_themselves_is_left():
    assert every(said("Petra here, back tomorrow")) == "Petra here, back tomorrow"


def test_a_possessive_is_left():
    assert every(said("Rui's review is in")) == "Rui's review is in"


def test_a_name_in_code_is_left():
    assert every(said("set `Rui` as owner")) == "set `Rui` as owner"


def test_an_existing_handle_is_not_doubled():
    assert every(said("@rui and Rui")) == "@rui and Rui"


def test_someone_outside_a_private_channel_is_left():
    body = "Cody would know, ask him"
    assert every(said(body, author="petra", channel="leads")) == body


def test_someone_from_another_workspace_is_left():
    body = "Mira from Northwind liked it"
    assert every(said(body, author="petra", channel="general")) == body


def test_fraction_zero_changes_nothing():
    m = said("Rui, could you take the preview down?")
    assert name_mentions(m, BIBLE, fraction=0.0) == m


def test_the_choice_is_the_same_every_run():
    messages = [said(f"Rui, take {i}", i=i) for i in range(40)]
    first = [name_mentions(m, BIBLE).body for m in messages]
    assert first == [name_mentions(m, BIBLE).body for m in messages]


def test_about_half_of_the_namings_become_mentions():
    messages = [said(f"Rui, take {i}", i=i) for i in range(400)]
    mentioned = sum(name_mentions(m, BIBLE).body.startswith("@rui") for m in messages)
    assert 160 <= mentioned <= 240
