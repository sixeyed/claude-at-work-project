"""`POST /api/v1/internal/demo/act-as`: a user token for the demo replay (gh-52, Req 1, 2; plan Task 1).

Apps are built from `testkit.auth.build_settings` with a `demo` service client (scope `demo:act`)
beside `worker`, demo mode on unless a test says otherwise. A service token comes from the app's
own `POST /api/v1/auth/service-token`. The scope is the literal `"demo:act"`, never an import from
`auth.routers.internal`.

Until the route exists every request is a 404 with Problem detail `Not Found`; each test below
tells that apart from its own answer by the status or the detail it asserts.
"""

from __future__ import annotations

import logging
import uuid
from datetime import UTC, datetime
from typing import Any

import httpx
import jwt
import pytest

from auth.main import create_app
from auth.models import User, Workspace, WorkspaceMember
from auth.settings import Settings
from shared import uuid7
from testkit.apps import asgi_client
from testkit.auth import A_SIGNING_KEY, WORKER_SECRET, build_settings

DEMO_SECRET = "demo-test-secret"
VIEWER_ID = uuid.UUID("00000000-0000-7000-8000-00000000d3e0")
URL = "/api/v1/internal/demo/act-as"
NO_SUCH_MEMBER = "No such member."


def _claims(token: str) -> dict[str, Any]:
    return jwt.decode(token, options={"verify_signature": False})


@pytest.fixture
def settings(postgres_dsn: str, redis_url: str, dex_issuer: str) -> Settings:
    return build_settings(
        postgres_dsn,
        redis_url,
        dex_issuer,
        auth_signing_key=A_SIGNING_KEY,
        demo_mode=True,
        auth_service_clients=[
            {"client_id": "demo", "secret": DEMO_SECRET, "scopes": ["demo:act"]},
            {"client_id": "worker", "secret": WORKER_SECRET, "scopes": ["assets:write-variants"]},
        ],
    )


@pytest.fixture
async def people(sessions) -> dict[str, uuid.UUID]:
    """Petra owns W1; Rui is a member of W1 only; the viewer is a `viewer` in W1; a deleted
    member of W1; W2 is a workspace Rui is not in. `stranger` is a user nobody gave a row."""
    ids = {name: uuid7() for name in ("w1", "w2", "petra", "rui", "ghost")} | {
        "viewer": VIEWER_ID,
        "stranger": uuid7(),
    }
    now = datetime.now(UTC)
    async with sessions() as session, session.begin():
        for name, label in (("petra", "Petra"), ("rui", "Rui"), ("ghost", "Ghost")):
            session.add(User(id=ids[name], email=f"{name}@example.test", display_name=label))
        session.add(User(id=VIEWER_ID, email="viewer@demo.invalid", display_name="Demo viewer"))
        session.add(
            User(id=ids["stranger"], email="stranger@example.test", display_name="Stranger")
        )
        session.add(Workspace(id=ids["w1"], name="W1", created_at=now))
        session.add(Workspace(id=ids["w2"], name="W2", created_at=now))
        await session.flush()
        ghost = await session.get(User, ids["ghost"])
        ghost.deleted_at = now
        for who, workspace, role in (
            ("petra", "w1", "owner"),
            ("rui", "w1", "member"),
            ("viewer", "w1", "viewer"),
            ("ghost", "w1", "member"),
        ):
            session.add(WorkspaceMember(workspace_id=ids[workspace], user_id=ids[who], role=role))
    return ids


async def service_token(client: httpx.AsyncClient, client_id: str, secret: str) -> str:
    resp = await client.post(
        "/api/v1/auth/service-token",
        json={"grantType": "client_credentials", "clientId": client_id, "clientSecret": secret},
    )
    assert resp.status_code == 200, resp.text
    return resp.json()["accessToken"]


def bearer(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


async def act_as(
    client: httpx.AsyncClient, token: str | None, user: uuid.UUID, workspace: uuid.UUID
) -> httpx.Response:
    headers = bearer(token) if token else {}
    return await client.post(
        URL, headers=headers, json={"userId": str(user), "workspaceId": str(workspace)}
    )


async def test_act_as_mints_a_15_minute_token_with_the_persons_role(
    settings: Settings, engine, people
) -> None:
    async with asgi_client(create_app(settings)) as client:
        token = await service_token(client, "demo", DEMO_SECRET)

        rui = await act_as(client, token, people["rui"], people["w1"])
        petra = await act_as(client, token, people["petra"], people["w1"])

        assert rui.status_code == 200, rui.text
        claims = _claims(rui.json()["accessToken"])
        assert claims["sub"] == str(people["rui"])
        assert claims["wsp"] == str(people["w1"])
        assert claims["roles"] == ["member"]
        assert claims["aud"] == "collabhub"
        assert claims["exp"] - claims["iat"] == 900
        assert 890 <= rui.json()["expiresIn"] <= 900
        assert petra.status_code == 200, petra.text
        assert _claims(petra.json()["accessToken"])["roles"] == ["owner"]
        # The token is a real one: the service's own verifier takes it.
        info = await client.get("/api/v1/auth/userinfo", headers=bearer(rui.json()["accessToken"]))
        assert info.status_code == 200, info.text
        assert info.json()["sub"] == str(people["rui"])


async def test_the_viewer_a_non_member_and_an_unknown_user_are_one_404(
    settings: Settings, engine, people
) -> None:
    async with asgi_client(create_app(settings)) as client:
        token = await service_token(client, "demo", DEMO_SECRET)

        refused = {
            "the viewer": await act_as(client, token, VIEWER_ID, people["w1"]),
            "a non-member": await act_as(client, token, people["rui"], people["w2"]),
            "an unknown user": await act_as(client, token, uuid.uuid4(), people["w1"]),
            "a user with no row in the workspace": await act_as(
                client, token, people["stranger"], people["w1"]
            ),
            "a deleted member": await act_as(client, token, people["ghost"], people["w1"]),
        }
        allowed = await act_as(client, token, people["rui"], people["w1"])

    for what, resp in refused.items():
        assert resp.status_code == 404, (what, resp.text)
        assert resp.json().get("detail") == NO_SUCH_MEMBER, what
    # The positive: the same call for a real member is let through.
    assert allowed.status_code == 200, allowed.text


async def test_a_token_without_demo_act_is_403_and_with_it_200(
    settings: Settings, engine, people
) -> None:
    app = create_app(settings)
    async with asgi_client(app) as client:
        demo = await service_token(client, "demo", DEMO_SECRET)
        worker = await service_token(client, "worker", WORKER_SECRET)
        user = app.state.token_issuer.access_token(
            user_id=people["rui"],
            display_name="Rui",
            email="rui@example.test",
            workspace_id=people["w1"],
            roles=["member"],
        ).value

        no_token = await act_as(client, None, people["rui"], people["w1"])
        as_user = await act_as(client, user, people["rui"], people["w1"])
        as_worker = await act_as(client, worker, people["rui"], people["w1"])
        as_demo = await act_as(client, demo, people["rui"], people["w1"])

    assert no_token.status_code == 401, no_token.text
    assert as_user.status_code == 401, as_user.text
    assert as_worker.status_code == 403, as_worker.text
    assert as_demo.status_code == 200, as_demo.text


async def test_outside_demo_mode_it_is_a_bare_404_whatever_is_sent(
    settings: Settings, engine, people
) -> None:
    off_settings = settings.model_copy(update={"demo_mode": False})
    async with (
        asgi_client(create_app(off_settings)) as off,
        asgi_client(create_app(settings)) as on,
    ):
        demo_off = await service_token(off, "demo", DEMO_SECRET)
        demo_on = await service_token(on, "demo", DEMO_SECRET)

        with_token = await act_as(off, demo_off, people["rui"], people["w1"])
        no_token = await act_as(off, None, people["rui"], people["w1"])
        malformed = await off.post(URL, headers=bearer(demo_off), json={"nonsense": 1})
        # The positive: the same request in demo mode is let through.
        allowed = await act_as(on, demo_on, people["rui"], people["w1"])

    for resp in (with_token, no_token, malformed):
        assert resp.status_code == 404, resp.text
        # A bare 404: the stock not-found Problem, with no `detail` to tell it from another 404.
        assert resp.json()["status"] == 404
        assert "detail" not in resp.json(), resp.text
    assert allowed.status_code == 200, allowed.text


async def test_it_is_logged_without_the_token(
    settings: Settings, engine, people, caplog: pytest.LogCaptureFixture
) -> None:
    caplog.set_level(logging.INFO)
    async with asgi_client(create_app(settings)) as client:
        token = await service_token(client, "demo", DEMO_SECRET)

        resp = await act_as(client, token, people["rui"], people["w1"])

    assert resp.status_code == 200, resp.text
    issued = [r for r in caplog.records if r.getMessage() == "act-as token issued"]
    assert len(issued) == 1, caplog.text
    record = issued[0]
    assert record.levelname == "INFO"
    assert str(record.userId) == str(people["rui"])  # type: ignore[attr-defined]
    assert str(record.workspaceId) == str(people["w1"])  # type: ignore[attr-defined]
    assert record.client == "demo"  # type: ignore[attr-defined]
    # Neither token's text is anywhere in what was logged.
    for secret in (resp.json()["accessToken"], token):
        assert secret not in caplog.text
