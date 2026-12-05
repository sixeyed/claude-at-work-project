"""The read-only rule: a `viewer` is refused every write, in every mode (issue Req 6; plan Task 1).

`refuse_read_only` is the pure half (sockets call it on a principal they already hold);
`require_writer` is the dependency every user write route takes in place of `require_user`.
The HTTP tests build the same two-route app `test_security.py` builds for the internal
audience, with a denylist that answers ACTIVE — R1 is not reachable at this layer, and the
denylist is not what these tests are about.
"""

from __future__ import annotations

import uuid
from datetime import UTC, datetime, timedelta

import pytest
import redis.asyncio as aioredis
from fastapi import Depends, FastAPI

from shared import (
    Denylist,
    ProblemException,
    SecurityConfig,
    UserPrincipal,
    install_problem_handlers,
    install_security,
    require_user,
)
from shared.denylist import TokenState
from shared.security import is_read_only, refuse_read_only, require_writer
from testkit.apps import asgi_client
from testkit.tokens import ISSUER, Tokens

READ_ONLY_DETAIL = "This demo is read-only."


class _ActiveDenylist(Denylist):
    """Every token is active: R1 is out of reach at the unit layer."""

    def __init__(self) -> None:
        super().__init__(aioredis.from_url("redis://denylist.invalid:6379/0"))

    async def state(self, token_id: str) -> TokenState:
        return TokenState.ACTIVE


def _principal(*roles: str) -> UserPrincipal:
    return UserPrincipal(
        user_id=uuid.uuid4(),
        workspace_id=uuid.uuid4(),
        roles=tuple(roles),
        token_id="jti",
        display_name="Someone",
        email="someone@collabhub.example",
        expires_at=datetime.now(UTC) + timedelta(minutes=15),
        claims={},
    )


def _refusal(principal: UserPrincipal) -> tuple[int, str | None] | None:
    """What `refuse_read_only` raises, or None when it lets the principal through."""
    try:
        refuse_read_only(principal)
    except ProblemException as problem:
        return problem.status, problem.detail
    return None


def test_a_viewer_is_refused_with_the_read_only_detail() -> None:
    with pytest.raises(ProblemException) as raised:
        refuse_read_only(_principal("viewer"))

    assert raised.value.status == 403
    assert raised.value.detail == READ_ONLY_DETAIL


def test_a_viewer_among_other_roles_is_still_refused() -> None:
    """A set test: the viewer role is refused wherever it sits in the list."""
    assert is_read_only(_principal("member", "viewer")) is True
    assert _refusal(_principal("member", "viewer")) == (403, READ_ONLY_DETAIL)
    assert _refusal(_principal("viewer", "admin")) == (403, READ_ONLY_DETAIL)


@pytest.mark.parametrize("roles", [("owner",), ("admin",), ("member",), ("guest",), ()])
def test_every_other_role_may_write(roles: tuple[str, ...]) -> None:
    assert is_read_only(_principal(*roles)) is False
    assert _refusal(_principal(*roles)) is None
    # The positive half: the same call refuses the viewer.
    assert is_read_only(_principal("viewer")) is True
    assert _refusal(_principal("viewer")) == (403, READ_ONLY_DETAIL)


def _app(tokens: Tokens) -> FastAPI:
    app = FastAPI()
    install_problem_handlers(app)
    install_security(
        app,
        key_source=tokens.key_source(),
        config=SecurityConfig(issuer=ISSUER),
        denylist=_ActiveDenylist(),
    )

    @app.post("/things")
    async def write(principal: UserPrincipal = Depends(require_writer)) -> dict[str, str]:
        return {"user": str(principal.user_id)}

    @app.get("/things")
    async def read(principal: UserPrincipal = Depends(require_user)) -> dict[str, str]:
        return {"user": str(principal.user_id)}

    return app


async def test_require_writer_refuses_a_viewer_over_http_and_lets_a_member_through(
    tokens: Tokens,
) -> None:
    async with asgi_client(_app(tokens)) as client:
        viewer = await client.post("/things", headers=tokens.header(roles=("viewer",)))
        member = await client.post("/things", headers=tokens.header(roles=("member",)))

    assert viewer.status_code == 403
    assert viewer.json()["detail"] == READ_ONLY_DETAIL
    assert member.status_code == 200


async def test_require_user_still_lets_a_viewer_read(tokens: Tokens) -> None:
    async with asgi_client(_app(tokens)) as client:
        viewer = await client.get("/things", headers=tokens.header(roles=("viewer",)))
        refused = await client.post("/things", headers=tokens.header(roles=("viewer",)))

    assert viewer.status_code == 200
    # The positive for the guard above: the same token is refused on the write route.
    assert refused.status_code == 403


async def test_an_invalid_token_is_a_401_before_the_role_is_read(tokens: Tokens) -> None:
    good = tokens.mint(roles=("viewer",))
    header, payload, _signature = good.split(".")
    forged = f"{header}.{payload}.{'A' * 342}"

    async with asgi_client(_app(tokens)) as client:
        resp = await client.post("/things", headers={"Authorization": f"Bearer {forged}"})
        valid = await client.post("/things", headers={"Authorization": f"Bearer {good}"})

    assert resp.status_code == 401
    assert valid.status_code == 403
