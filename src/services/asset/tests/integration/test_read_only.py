"""Asset refuses a viewer every user write route, in every mode (gh-50, Req 6; plan Task 3).

The walk: every non-GET route that takes a user principal is found from the app's own
dependency tree (`testkit.routes`) and called as a viewer and as a member, demo mode off.
The internal routes take a service token and are never walked.
"""

from __future__ import annotations

from typing import Any

import httpx

from asset.main import create_app
from testkit.apps import asgi_client
from testkit.routes import VIEWER_USER_ID, concrete, user_writes
from testkit.tokens import Tokens

READ_ONLY = "This demo is read-only."


def _detail(response: httpx.Response) -> Any:
    return response.json().get("detail") if response.content else None


async def test_every_user_write_route_refuses_a_viewer(
    app_settings, tokens: Tokens, engine
) -> None:
    app = create_app(app_settings, key_source=tokens.key_source())
    walked = user_writes(app)
    viewer = tokens.header(
        user_id=VIEWER_USER_ID, name="Demo viewer", email="viewer@demo.invalid", roles=("viewer",)
    )
    member = tokens.header()

    assert {
        ("POST", "/api/v1/assets/upload-url"),
        ("POST", "/api/v1/assets/{asset_id}/confirm"),
    } <= set(walked)
    assert not [path for _, path in walked if "/internal/" in path]

    not_refused: list[str] = []
    refused_a_member: list[str] = []
    async with asgi_client(app) as client:
        for method, path in walked:
            url = concrete(path)
            as_viewer = await client.request(method, url, headers=viewer, json={})
            as_member = await client.request(method, url, headers=member, json={})
            if as_viewer.status_code != 403 or _detail(as_viewer) != READ_ONLY:
                not_refused.append(f"{method} {path} -> {as_viewer.status_code}")
            if _detail(as_member) == READ_ONLY:
                refused_a_member.append(f"{method} {path}")

    assert not_refused == []
    assert refused_a_member == []
