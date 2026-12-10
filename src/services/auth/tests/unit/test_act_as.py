"""Who `act-as` may mint a token for (gh-52, plan Task 1, decision 12).

`identities.act_as_membership(user, found)` is the one rule: the membership if there is a user, a
membership, the user is not the demo viewer (by id) and the membership is not a `viewer` role
(by role). Models are built in memory — no session, no database.

Every test imports the rule inside itself through the `rule` fixture, so a build without it fails
each test on `cannot import name 'act_as_membership'` — right, since every test needs it.
"""

from __future__ import annotations

import uuid
from datetime import UTC, datetime

import pytest

from auth.identities import Membership
from auth.models import User, Workspace

VIEWER_ID = uuid.UUID("00000000-0000-7000-8000-00000000d3e0")


@pytest.fixture
def rule():
    from auth.identities import act_as_membership

    return act_as_membership


def _user(user_id: uuid.UUID | None = None) -> User:
    uid = user_id or uuid.uuid4()
    return User(id=uid, email=f"{uid}@example.test", display_name="Someone")


def _membership(role: str) -> Membership:
    workspace = Workspace(
        id=uuid.uuid4(), name="CollabHub", created_at=datetime(2026, 1, 1, tzinfo=UTC)
    )
    return Membership(workspace=workspace, role=role)


def test_a_member_and_an_owner_pass_with_their_role(rule) -> None:
    member = _membership("member")
    owner = _membership("owner")

    assert rule(_user(), member) is member
    assert rule(_user(), owner) is owner


def test_the_viewer_is_refused_by_id_and_by_role(rule) -> None:
    ordinary = _user()
    member = _membership("member")

    # By id: the viewer's own id, whatever role the row says.
    assert rule(_user(VIEWER_ID), _membership("member")) is None
    # By role: any other user holding the `viewer` role.
    assert rule(ordinary, _membership("viewer")) is None
    # The positive: that other id with an ordinary role is let through.
    assert rule(ordinary, member) is member


def test_no_user_or_no_membership_is_refused(rule) -> None:
    member = _membership("member")

    assert rule(None, member) is None
    assert rule(_user(), None) is None
    # The positive: both present is let through.
    assert rule(_user(), member) is member
