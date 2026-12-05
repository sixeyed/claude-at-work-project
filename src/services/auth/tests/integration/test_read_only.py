"""Auth's user write routes refuse a viewer, in every mode (gh-50, Req 6; plan Task 2).

The walk: every non-GET route that takes a user principal is found from the app's own
dependency tree (`testkit.routes`), called with a viewer's token and refused with the
literal read-only detail, then called with a member's token and *not* refused that way.
Demo mode is off throughout — the rule is the role's, not the mode's. A new write route
that forgets `require_writer` fails here without anyone editing this file.
"""

from __future__ import annotations

import uuid
from typing import Any

import jwt
from fastapi import FastAPI

from auth.main import create_app
from auth.settings import Settings
from testkit import dexflow
from testkit.apps import asgi_client
from testkit.dex import ADA, DEX_PASSWORD
from testkit.routes import concrete, user_writes

READ_ONLY = "This demo is read-only."
LOGOUT = ("POST", "/api/v1/auth/logout")


def _viewer_header(app: FastAPI, signed_in: dict[str, Any]) -> dict[str, str]:
    """A viewer-roled token for the signed-in user's own workspace."""
    claims = jwt.decode(signed_in["accessToken"], options={"verify_signature": False})
    token = app.state.token_issuer.access_token(
        user_id=uuid.UUID(claims["sub"]),
        display_name=claims["name"],
        email=claims["email"],
        workspace_id=uuid.UUID(claims["wsp"]),
        roles=["viewer"],
    )
    return {"Authorization": f"Bearer {token.value}"}


def _detail(response: Any) -> Any:
    return response.json().get("detail") if response.content else None


async def test_every_user_write_route_refuses_a_viewer(app_settings: Settings, engine) -> None:
    app = create_app(app_settings)
    async with asgi_client(app) as client:
        ada = await dexflow.sign_in(client, email=ADA, password=DEX_PASSWORD)
        viewer = _viewer_header(app, ada)
        member = {"Authorization": f"Bearer {ada['accessToken']}"}

        everything = user_writes(app)
        walked = [route for route in everything if route != LOGOUT]

        # (a) the walk reaches what it should
        assert ("PATCH", "/api/v1/users/me") in walked
        assert ("PATCH", "/api/v1/users/me/preferences") in walked
        assert ("POST", "/api/v1/workspaces/{workspace_id}/members") in walked
        assert ("PATCH", "/api/v1/workspaces/{workspace_id}/members/{user_id}") in walked
        assert ("DELETE", "/api/v1/workspaces/{workspace_id}/members/{user_id}") in walked
        # (d) the one exemption is a real route, and the only one
        assert LOGOUT in everything
        assert set(everything) - set(walked) == {LOGOUT}

        not_refused: list[str] = []
        refused_a_member: list[str] = []
        for method, path in walked:
            url = concrete(path)
            as_viewer = await client.request(method, url, headers=viewer, json={})
            as_member = await client.request(method, url, headers=member, json={})
            # (b) every route answers the viewer with the literal refusal
            if as_viewer.status_code != 403 or _detail(as_viewer) != READ_ONLY:
                not_refused.append(f"{method} {path} -> {as_viewer.status_code}")
            # (c) and never answers a member with it
            if _detail(as_member) == READ_ONLY:
                refused_a_member.append(f"{method} {path}")

    assert not_refused == []
    assert refused_a_member == []


async def test_a_viewer_may_log_out(app_settings: Settings, engine) -> None:
    """Decision 8: logout changes no content, so a viewer token is not refused there."""
    app = create_app(app_settings)
    async with asgi_client(app) as client:
        ada = await dexflow.sign_in(client, email=ADA, password=DEX_PASSWORD)
        resp = await client.post("/api/v1/auth/logout", headers=_viewer_header(app, ada))

    assert resp.status_code == 204, resp.text
