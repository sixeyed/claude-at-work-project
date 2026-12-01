"""The Canvas rules — the design-name rule and the role a caller has on a design.

Pure functions over values already in hand (register D32): no session, no app.
That a route *applies* the name rule, and answers 400 with it, is proven once in
`tests/integration/test_documents.py`.
"""

from __future__ import annotations

import uuid

import pytest

from canvas.rules import NAME_MAX, UNTITLED, DesignNameError, clean_name, role_for

BLANK = "A design needs a name."
TOO_LONG = "A design name can be at most 100 characters."


def test_the_constants_are_the_ones_the_issue_names() -> None:
    assert UNTITLED == "Untitled design"
    assert NAME_MAX == 100


def test_a_name_is_trimmed() -> None:
    assert clean_name(" \t Homepage \n") == "Homepage"


def test_internal_whitespace_is_kept() -> None:
    assert clean_name("Home   page") == "Home   page"


@pytest.mark.parametrize("raw", ["", "   ", " \t\n "])
def test_an_empty_or_blank_name_is_refused(raw: str) -> None:
    with pytest.raises(DesignNameError) as refused:
        clean_name(raw)

    assert refused.value.message == BLANK


def test_one_character_is_allowed() -> None:
    assert clean_name("a") == "a"


def test_100_code_points_are_allowed_and_101_are_not() -> None:
    assert clean_name("a" * 100) == "a" * 100

    with pytest.raises(DesignNameError) as refused:
        clean_name("a" * 101)

    assert refused.value.message == TOO_LONG


def test_length_counts_code_points_not_utf16_or_bytes() -> None:
    # 100 of these are 200 UTF-16 units and 400 UTF-8 bytes, and 100 code points.
    assert clean_name("😀" * 100) == "😀" * 100

    with pytest.raises(DesignNameError) as refused:
        clean_name("😀" * 101)

    assert refused.value.message == TOO_LONG


def test_the_length_is_counted_after_trimming() -> None:
    assert clean_name("  " + "a" * 100 + "  ") == "a" * 100


def test_the_owner_is_owner_and_anyone_else_is_editor() -> None:
    owner, other = uuid.uuid4(), uuid.uuid4()

    assert role_for(owner, owner) == "owner"
    assert role_for(owner, other) == "editor"
