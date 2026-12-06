"""Demo mode on Auth: the config route, the viewer token, the six dark routes (gh-50, Req 1 to 5 and 9).

Each test builds the app it needs from `testkit.auth.build_settings`, with `demo_mode` on or
off, against the same database. The viewer's rows are inserted by the `viewer_rows`
fixture, which imports the viewer's constants *inside* itself: until Auth defines them, a
test that uses the fixture errors at setup and every other test runs and fails on its own
assertion.
"""

from __future__ import annotations

import uuid
from datetime import UTC, datetime, timedelta
from typing import Any

import httpx
import jwt
import pytest

from auth.main import create_app
from auth.settings import Settings
from shared import uuid7
from testkit import dexflow
from testkit.apps import asgi_client
from testkit.dex import ADA, DEX_PASSWORD, GRACE

VIEWER_ID = uuid.UUID("00000000-0000-7000-8000-00000000d3e0")
A_CHALLENGE = "c" * 43


def _claims(token: str) -> dict[str, Any]:
    return jwt.decode(token, options={"verify_signature": False})


def _on(app_settings: Settings) -> Settings:
    return app_settings.model_copy(update={"demo_mode": True})


@pytest.fixture
async def viewer_rows(sessions) -> dict[str, uuid.UUID]:
    """The viewer, `Alpha` (older) and `CollabHub` it belongs to, and `Beta` it does not."""
    from auth.identities import VIEWER, VIEWER_DISPLAY_NAME, VIEWER_EMAIL, VIEWER_USER_ID
    from auth.models import User, Workspace, WorkspaceMember

    now = datetime.now(UTC)
    ids = {"alpha": uuid7(), "collabhub": uuid7(), "beta": uuid7()}
    async with sessions() as session, session.begin():
        session.add(User(id=VIEWER_USER_ID, email=VIEWER_EMAIL, display_name=VIEWER_DISPLAY_NAME))
        session.add(Workspace(id=ids["alpha"], name="Alpha", created_at=now - timedelta(days=2)))
        session.add(
            Workspace(id=ids["collabhub"], name="CollabHub", created_at=now - timedelta(days=1))
        )
        session.add(Workspace(id=ids["beta"], name="Beta", created_at=now - timedelta(days=3)))
        await session.flush()
        for name in ("alpha", "collabhub"):
            session.add(
                WorkspaceMember(workspace_id=ids[name], user_id=VIEWER_USER_ID, role=VIEWER)
            )
    return ids


async def _viewer(client: httpx.AsyncClient, **body: Any) -> httpx.Response:
    return await client.post("/api/v1/auth/viewer", json=body)


# --- /auth/config -----------------------------------------------------------


async def test_config_says_demo_mode_in_both_modes(
    app_settings: Settings, engine, redis_cache
) -> None:
    # `redis_cache` flushes R1, so a `demo:cycle` another test left cannot change the answer.
    async with asgi_client(create_app(_on(app_settings))) as on:
        shown_on = await on.get("/api/v1/auth/config")
    async with asgi_client(create_app(app_settings)) as off:
        shown_off = await off.get("/api/v1/auth/config")

    assert shown_on.status_code == 200, shown_on.text
    assert shown_on.json() == {"demoMode": True, "cycleId": None}
    assert shown_off.status_code == 200, shown_off.text
    assert shown_off.json() == {"demoMode": False, "cycleId": None}


async def test_config_carries_the_cycle_from_r1_in_demo_mode(
    app_settings: Settings, engine, redis_cache
) -> None:
    """gh-51 Req 8: the key is the literal `demo:cycle`, as the seed tool writes it."""
    cycle = str(uuid7())
    await redis_cache.set("demo:cycle", cycle)

    async with asgi_client(create_app(_on(app_settings))) as on:
        shown = await on.get("/api/v1/auth/config")
        await redis_cache.delete("demo:cycle")
        absent = await on.get("/api/v1/auth/config")
    async with asgi_client(create_app(app_settings)) as off:
        await redis_cache.set("demo:cycle", cycle)
        ordinary = await off.get("/api/v1/auth/config")

    assert shown.status_code == 200, shown.text
    assert shown.json() == {"demoMode": True, "cycleId": cycle}
    assert absent.json() == {"demoMode": True, "cycleId": None}
    # Outside demo mode R1 is not read at all (plan decision 25), though the key is there.
    assert ordinary.json() == {"demoMode": False, "cycleId": None}


async def test_config_cycle_is_null_when_r1_is_unreachable(
    app_settings: Settings, engine, redis_cache
) -> None:
    """Fail open (Req 8, Conventions §5.2): a Redis error is a null cycle, never a 500.

    Passes before the build — `cycleId` is always null — and fails a build that lets a
    `RedisError` reach the handler. The positive half is the test above."""
    await redis_cache.set("demo:cycle", str(uuid7()))
    down = app_settings.model_copy(
        update={"demo_mode": True, "redis_cache_url": "redis://127.0.0.1:1/0"}
    )

    async with asgi_client(create_app(down)) as on:
        shown = await on.get("/api/v1/auth/config")

    assert shown.status_code == 200, shown.text
    assert shown.json() == {"demoMode": True, "cycleId": None}


# --- the six routes that go dark ----------------------------------------------

_SIX = [
    pytest.param(
        "GET", "/api/v1/auth/login/dex", {"params": {"codeChallenge": A_CHALLENGE}}, id="login"
    ),
    pytest.param(
        "GET",
        "/api/v1/auth/callback/dex",
        {"params": {"code": "a-code", "state": "a-state"}},
        id="callback",
    ),
    pytest.param(
        "POST",
        "/api/v1/auth/token",
        {"json": {"grantType": "authorization_code", "code": "a-code", "codeVerifier": "v" * 43}},
        id="token",
    ),
    pytest.param("POST", "/api/v1/auth/refresh", {}, id="refresh"),
    pytest.param(
        "POST",
        "/api/v1/auth/switch-workspace",
        {"json": {"workspaceId": str(uuid.uuid4())}},
        id="switch-workspace",
    ),
    pytest.param("POST", "/api/v1/auth/logout", {}, id="logout"),
]


@pytest.mark.parametrize(("method", "path", "request_kwargs"), _SIX)
async def test_each_sign_in_route_is_404_in_demo_mode_and_answers_with_it_off(
    app_settings: Settings,
    engine,
    method: str,
    path: str,
    request_kwargs: dict[str, Any],
) -> None:
    async with asgi_client(create_app(app_settings)) as off:
        answered = await off.request(method, path, **request_kwargs)
    async with asgi_client(create_app(_on(app_settings))) as on:
        dark = await on.request(method, path, **request_kwargs)

    # The positive half: with demo mode off the route is there and says something else.
    assert answered.status_code != 404, answered.text
    assert dark.status_code == 404, (dark.status_code, dark.text)
    assert "location" not in dark.headers


async def test_a_malformed_request_to_a_dark_route_is_still_404(
    app_settings: Settings, engine
) -> None:
    """Decision 11: the gate runs before any parameter, so a login with no challenge is 404."""
    async with asgi_client(create_app(app_settings)) as off:
        malformed_off = await off.get("/api/v1/auth/login/dex")
    async with asgi_client(create_app(_on(app_settings))) as on:
        malformed_on = await on.get("/api/v1/auth/login/dex")

    assert malformed_off.status_code in (400, 422)
    assert malformed_on.status_code == 404


# --- /auth/viewer ---------------------------------------------------------------


async def test_the_viewer_route_is_404_with_demo_off_and_200_with_it_on(
    app_settings: Settings, engine, viewer_rows
) -> None:
    async with asgi_client(create_app(app_settings)) as off:
        refused = await _viewer(off)
    async with asgi_client(create_app(_on(app_settings))) as on:
        issued = await _viewer(on)

    assert refused.status_code == 404, refused.text
    assert issued.status_code == 200, issued.text
    assert issued.json()["tokenType"] == "Bearer"


async def test_a_bare_viewer_request_lands_in_collabhub(
    app_settings: Settings, engine, viewer_rows
) -> None:
    async with asgi_client(create_app(_on(app_settings))) as on:
        resp = await on.post("/api/v1/auth/viewer")
        with_body = await _viewer(on)

    for answer in (resp, with_body):
        assert answer.status_code == 200, answer.text
        claims = _claims(answer.json()["accessToken"])
        assert claims["wsp"] == str(viewer_rows["collabhub"])
        assert claims["roles"] == ["viewer"]
        assert claims["sub"] == str(VIEWER_ID)
        assert claims["name"] == "Demo viewer"
        assert claims["exp"] - claims["iat"] == 900
        assert 890 <= answer.json()["expiresIn"] <= 900


async def test_a_named_workspace_is_honoured(app_settings: Settings, engine, viewer_rows) -> None:
    async with asgi_client(create_app(_on(app_settings))) as on:
        resp = await _viewer(on, workspaceId=str(viewer_rows["alpha"]))

    assert resp.status_code == 200, resp.text
    claims = _claims(resp.json()["accessToken"])
    assert claims["wsp"] == str(viewer_rows["alpha"])
    assert claims["roles"] == ["viewer"]


async def test_a_workspace_the_viewer_is_not_in_is_404(
    app_settings: Settings, engine, viewer_rows
) -> None:
    async with asgi_client(create_app(_on(app_settings))) as on:
        member_of = await _viewer(on, workspaceId=str(viewer_rows["alpha"]))
        not_member = await _viewer(on, workspaceId=str(viewer_rows["beta"]))
        unknown = await _viewer(on, workspaceId=str(uuid.uuid4()))

    assert member_of.status_code == 200
    for refused in (not_member, unknown):
        assert refused.status_code == 404, refused.text
        assert refused.json()["detail"] == "No such workspace."


async def test_the_viewer_route_sets_no_cookie(app_settings: Settings, engine, viewer_rows) -> None:
    async with asgi_client(create_app(_on(app_settings))) as on:
        resp = await _viewer(on)
    async with asgi_client(create_app(app_settings)) as off:
        signed_in = await dexflow.sign_in(off, email=ADA, password=DEX_PASSWORD)

    assert resp.status_code == 200, resp.text
    assert "set-cookie" not in resp.headers
    # The positive: a real sign-in does set the refresh cookie, so the absence means something.
    assert signed_in["refreshCookie"]


async def test_a_viewer_token_verifies_on_userinfo(
    app_settings: Settings, engine, viewer_rows
) -> None:
    async with asgi_client(create_app(_on(app_settings))) as on:
        token = (await _viewer(on)).json()["accessToken"]
        resp = await on.get("/api/v1/auth/userinfo", headers={"Authorization": f"Bearer {token}"})

    assert resp.status_code == 200, resp.text
    assert resp.json()["roles"] == ["viewer"]
    assert resp.json()["sub"] == str(VIEWER_ID)


# --- `viewer` is not a role anyone can be given ---------------------------------


async def test_viewer_is_not_a_grantable_role(client: httpx.AsyncClient) -> None:
    """Passes at red — pins decision 9. It fails a build that adds `VIEWER` to `ROLES`."""
    ada = await dexflow.sign_in(client, email=ADA, password=DEX_PASSWORD)
    grace = await dexflow.sign_in(client, email=GRACE, password=DEX_PASSWORD)
    headers = {"Authorization": f"Bearer {ada['accessToken']}"}
    workspace = _claims(ada["accessToken"])["wsp"]
    grace_id = _claims(grace["accessToken"])["sub"]
    added = await client.post(
        f"/api/v1/workspaces/{workspace}/members",
        headers=headers,
        json={"email": GRACE, "role": "member"},
    )
    assert added.status_code == 201, added.text
    url = f"/api/v1/workspaces/{workspace}/members/{grace_id}"

    as_viewer = await client.patch(url, headers=headers, json={"role": "viewer"})
    as_admin = await client.patch(url, headers=headers, json={"role": "admin"})

    assert as_viewer.status_code == 400, as_viewer.text
    assert "role" in as_viewer.json()["errors"]
    assert as_admin.status_code == 200, as_admin.text
