"""The rules the Canvas socket applies to an update: its size, when the log folds, room names.

Pure functions over values in hand (register D32). The numbers are literals on purpose:
a test that read `MAX_UPDATE_BYTES` to build its boundary would move with a wrong constant.
That the socket *applies* these rules is proven in `tests/integration/test_sync.py`.
"""

from __future__ import annotations

import uuid

from canvas.rules import (
    MAX_UPDATE_BYTES,
    doc_room,
    presence_room,
    should_fold,
    update_too_large,
)


def test_the_limit_is_one_binary_megabyte() -> None:
    assert MAX_UPDATE_BYTES == 1_048_576


def test_an_update_of_exactly_the_limit_is_accepted() -> None:
    assert update_too_large(b"\x00" * 1_048_576) is False


def test_an_update_one_byte_over_is_too_large() -> None:
    assert update_too_large(b"\x00" * 1_048_577) is True


def test_a_small_update_is_not_too_large() -> None:
    assert update_too_large(b"\x00") is False


def test_the_log_folds_at_the_threshold_not_before() -> None:
    assert should_fold(199, 200) is False
    assert should_fold(200, 200) is True
    assert should_fold(201, 200) is True


def test_rooms_are_named_for_the_design() -> None:
    design = uuid.uuid4()

    assert doc_room(design) == f"doc:{design}"
    assert presence_room(design) == f"presence:{design}"
    assert doc_room(str(design)) == f"doc:{design}"
