"""Mention rules (issue gh-29, Req 2-4) — token parsing, who counts, and the diff.

No database: `sync` and the queries behind it are proven in
`tests/integration/test_mentions.py`. What is here is every rule that can be a
pure function over the text, the channel's kind and the member ids.
"""

from __future__ import annotations

import uuid

import pytest

from messaging import mentions

GRACE = uuid.UUID("11111111-2222-4333-8444-555555555555")
ALAN = uuid.UUID("aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee")
ADA = uuid.uuid4()
OTHER = uuid.uuid4()


def test_a_token_is_found_by_its_id():
    """Breaks if the parser reads anything but `<@uuid>` — the server never reads a name."""
    assert mentions.parse(f"hi <@{GRACE}> can you look?") == [GRACE]


def test_each_person_is_found_once_in_order():
    """Req 4: the same person twice counts once; order is first appearance, not sorted."""
    body = f"<@{ALAN}> and <@{GRACE}> and <@{ALAN}> again <@{GRACE}>"

    assert mentions.parse(body) == [ALAN, GRACE]


@pytest.mark.parametrize(
    "body",
    [
        pytest.param("<@abc>", id="not-a-uuid"),
        pytest.param(f"<@{GRACE}", id="no-closing-bracket"),
        pytest.param("@grace", id="a-name"),
        pytest.param(str(GRACE), id="a-bare-uuid"),
        pytest.param(f"<@{GRACE.hex}>", id="no-hyphens"),
        pytest.param(f"<{GRACE}>", id="no-at"),
    ],
)
def test_a_malformed_token_is_text(body):
    """Decision 13: anything but `<@` + a hyphenated UUID + `>` is text, and mentions nobody."""
    assert mentions.parse(body) == []


def test_a_well_formed_token_beside_a_malformed_one_is_still_found():
    """The guard's positive: the parser is not just returning `[]` for everything odd."""
    assert mentions.parse(f"<@abc> <@{GRACE}>") == [GRACE]


def test_an_uppercase_id_is_the_same_person():
    """Decision 13: hex in any case; the same id in two cases is one person, as a UUID."""
    body = f"<@{str(GRACE).upper()}> <@{GRACE}>"

    assert mentions.parse(body) == [GRACE]


def test_a_tombstone_mentions_nobody(a_message):
    """A delete removes every mention: breaks if `mentioned_in` reads a deleted row's body."""
    body = f"<@{GRACE}> please look"
    live = a_message(body=body)
    deleted = a_message(body=body, deleted_at=live.created_at)

    assert mentions.mentioned_in(live) == [GRACE]
    assert mentions.mentioned_in(deleted) == []


def test_a_public_channel_counts_anyone_but_the_author():
    """Decision 9: Messaging cannot tell a workspace member from a stranger, so it does not try."""
    result = mentions.eligible(
        [GRACE, ADA, OTHER], author_id=ADA, kind="public", member_ids=frozenset()
    )

    assert result == {GRACE, OTHER}


@pytest.mark.parametrize("kind", ["private", "dm"])
def test_a_private_channel_counts_members_but_the_author(kind):
    """Decision 10: a member yes; a non-member no; the author, though a member, no."""
    result = mentions.eligible(
        [GRACE, ALAN, ADA],
        author_id=ADA,
        kind=kind,
        member_ids={GRACE, ADA},
    )

    assert result == {GRACE}


def test_diff_adds_removes_and_keeps():
    """Decision 14: removed → row deleted; added → new row; kept → in neither set."""
    a, b, c = uuid.uuid4(), uuid.uuid4(), uuid.uuid4()

    change = mentions.diff([a, b], [b, c])

    assert change.added == frozenset({c})
    assert change.removed == frozenset({a})
    assert b not in change.added | change.removed
    assert change.affected == frozenset({a, c})


def test_diff_of_the_same_people_changes_no_one():
    """The guard for `test_diff_adds_removes_and_keeps`: nothing affected, so nobody is told."""
    a = uuid.uuid4()

    change = mentions.diff([a], [a])

    assert change.affected == frozenset()


def test_the_limit_is_twenty():
    """The issue fixes it (Req 4): a constant, not configuration."""
    assert mentions.MAX_MENTIONS == 20
