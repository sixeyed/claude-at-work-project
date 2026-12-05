"""Which workspace a bare `POST /auth/viewer` lands in (issue Req 4; plan Task 2, decision 10).

`CollabHub` wins by name; otherwise the earliest-created workspace, tie broken on id.
The memberships are built in memory — no session, no database.
"""

from __future__ import annotations

import uuid
from datetime import UTC, datetime, timedelta

from auth.identities import Membership, viewer_membership
from auth.models import Workspace

T0 = datetime(2026, 1, 1, tzinfo=UTC)


def _member(name: str, created_at: datetime, workspace_id: uuid.UUID | None = None) -> Membership:
    return Membership(
        workspace=Workspace(id=workspace_id or uuid.uuid4(), name=name, created_at=created_at),
        role="viewer",
    )


def test_collabhub_wins_over_an_older_workspace() -> None:
    alpha = _member("Alpha", T0)
    collabhub = _member("CollabHub", T0 + timedelta(days=1))

    assert viewer_membership([alpha, collabhub]) is collabhub
    assert viewer_membership([collabhub, alpha]) is collabhub


def test_without_collabhub_the_earliest_created_wins() -> None:
    """Passed in an order unlike their `created_at` order: not `found[0]`, not `found[-1]`."""
    middle = _member("Middle", T0 + timedelta(days=1))
    oldest = _member("Oldest", T0)
    newest = _member("Newest", T0 + timedelta(days=2))

    assert viewer_membership([middle, oldest, newest]) is oldest
    assert viewer_membership([newest, middle, oldest]) is oldest


def test_equal_created_at_breaks_on_id() -> None:
    low = _member("Low", T0, uuid.UUID(int=1))
    high = _member("High", T0, uuid.UUID(int=2))

    assert viewer_membership([high, low]) is low
    assert viewer_membership([low, high]) is low


def test_no_membership_is_none() -> None:
    assert viewer_membership([]) is None
