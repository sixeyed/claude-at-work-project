"""The route walk's own check: `user_writes` finds user write routes and nothing else.

Green by design (plan Task 3): the helper is the test-writer's, and this proves it before
three services' walks lean on it.
"""

from __future__ import annotations

import uuid

from fastapi import APIRouter, Depends, FastAPI

from shared import ServicePrincipal, UserPrincipal, require_service, require_user
from testkit.routes import concrete, user_writes


def _app() -> FastAPI:
    app = FastAPI()
    router = APIRouter()

    async def _wrapped(principal: UserPrincipal = Depends(require_user)) -> UserPrincipal:
        return principal

    @router.post("/things")
    async def create(principal: UserPrincipal = Depends(require_user)) -> None: ...

    @router.get("/things")
    async def read(principal: UserPrincipal = Depends(require_user)) -> None: ...

    @router.patch("/things/{thing_id}")
    async def through_a_helper(principal: UserPrincipal = Depends(_wrapped)) -> None: ...

    @router.post("/open")
    async def anyone() -> None: ...

    @router.post("/api/v1/internal/things")
    async def internal(
        principal: ServicePrincipal = Depends(require_service("things:write")),
    ) -> None: ...

    app.include_router(router)
    return app


def test_it_finds_a_user_post_and_skips_its_get() -> None:
    found = user_writes(_app())

    assert ("POST", "/things") in found
    assert ("GET", "/things") not in found


def test_it_finds_a_route_whose_dependency_is_nested() -> None:
    assert ("PATCH", "/things/{thing_id}") in user_writes(_app())


def test_it_skips_a_route_without_a_user_and_a_service_route() -> None:
    found = user_writes(_app())

    assert ("POST", "/open") not in found
    assert ("POST", "/api/v1/internal/things") not in found


def test_concrete_fills_parameters_with_uuids_and_an_emoji_with_a_name() -> None:
    path = concrete("/api/v1/messages/{message_id}/reactions/{emoji}")

    _, _, _, _, message_id, _, emoji = path.split("/")
    assert uuid.UUID(message_id).version == 7
    assert emoji == "thumbsup"
    assert concrete("/a/{x}") != concrete("/a/{x}")
