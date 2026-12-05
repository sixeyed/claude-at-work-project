"""Messaging refuses a viewer every write, in every mode (gh-50, Req 6 and 7; plan Task 3).

Two halves. The **walk** finds every non-GET user route from the app's own dependency tree
(`testkit.routes`) and calls it as a viewer and as a member, with demo mode off — a new
write route that forgets `require_writer` fails it without anyone editing it. The **socket**
tests drive `send_message`, `edit_message`, `delete_message`, `mark_read` and `typing` as a
viewer against a served app. A refused write acks
`{"ok": false, "problem": {"status": 403, "detail": "This demo is read-only."}}`;
`typing` has no ack, so a viewer's is dropped.

The viewer is the fixed shared user (plan decision 10); its id is a literal here so the test
does not import the constant it checks.
"""

from __future__ import annotations

import asyncio
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from typing import Any

import httpx
import socketio
from sqlalchemy import text

from messaging.main import create_app
from messaging.settings import Settings
from testkit.apps import asgi_client
from testkit.routes import VIEWER_USER_ID, concrete, user_writes
from testkit.tokens import Tokens

READ_ONLY = "This demo is read-only."
WAIT = 5


def viewer_token(tokens: Tokens) -> str:
    return tokens.mint(
        user_id=VIEWER_USER_ID,
        name="Demo viewer",
        email="viewer@demo.invalid",
        roles=("viewer",),
    )


def viewer_header(tokens: Tokens) -> dict[str, str]:
    return {"Authorization": f"Bearer {viewer_token(tokens)}"}


@asynccontextmanager
async def connected(url: str, token: str) -> AsyncIterator[socketio.AsyncSimpleClient]:
    client = socketio.AsyncSimpleClient()
    await client.connect(
        url, namespace="/messaging", auth={"token": token}, transports=["websocket"]
    )
    try:
        yield client
    finally:
        await client.disconnect()


async def make_channel(url: str, headers: dict[str, str], name: str = "general", **body: Any):
    async with httpx.AsyncClient(base_url=url, headers=headers) as client:
        response = await client.post("/api/v1/channels", json={"name": name, **body})
    assert response.status_code == 201, response.text
    return response.json()


async def count(engine, table: str, where: str = "true", **params: Any) -> int:
    async with engine.connect() as connection:
        found = await connection.scalar(
            text(f"SELECT count(*) FROM {table} WHERE {where}"),  # noqa: S608
            params,
        )
    return int(found)


def _detail(response: httpx.Response) -> Any:
    return response.json().get("detail") if response.content else None


# --- the walk -----------------------------------------------------------------------


async def test_every_user_write_route_refuses_a_viewer(
    app_settings: Settings, tokens: Tokens, engine
) -> None:
    app = create_app(app_settings, key_source=tokens.key_source())
    walked = user_writes(app)
    viewer, member = viewer_header(tokens), tokens.header()

    # (a) the walk reaches every write route the issue names
    named = {
        ("POST", "/api/v1/channels"),
        ("POST", "/api/v1/channels/dm"),
        ("PATCH", "/api/v1/channels/{channel_id}"),
        ("DELETE", "/api/v1/channels/{channel_id}"),
        ("POST", "/api/v1/channels/{channel_id}/members"),
        ("DELETE", "/api/v1/channels/{channel_id}/members/{user_id}"),
        ("POST", "/api/v1/channels/{channel_id}/messages"),
        ("PATCH", "/api/v1/messages/{message_id}"),
        ("DELETE", "/api/v1/messages/{message_id}"),
        ("POST", "/api/v1/messages/{message_id}/reactions"),
        ("DELETE", "/api/v1/messages/{message_id}/reactions/{emoji}"),
        ("POST", "/api/v1/channels/{channel_id}/read"),
        ("POST", "/api/v1/messages/{message_id}/thread/seen"),
        ("POST", "/api/v1/mentions/{message_id}/seen"),
    }
    assert named <= set(walked), sorted(named - set(walked))

    not_refused: list[str] = []
    refused_a_member: list[str] = []
    async with asgi_client(app) as client:
        for method, path in walked:
            url = concrete(path)
            as_viewer = await client.request(method, url, headers=viewer, json={})
            as_member = await client.request(method, url, headers=member, json={})
            # (b) the viewer is refused with the literal detail
            if as_viewer.status_code != 403 or _detail(as_viewer) != READ_ONLY:
                not_refused.append(f"{method} {path} -> {as_viewer.status_code}")
            # (c) a member never is
            if _detail(as_member) == READ_ONLY:
                refused_a_member.append(f"{method} {path}")

    assert not_refused == []
    assert refused_a_member == []


# --- role before visibility ---------------------------------------------------------


async def test_a_viewer_write_to_a_private_channel_is_403_and_a_read_is_404(
    client: httpx.AsyncClient, tokens: Tokens, grace: dict[str, str]
) -> None:
    """The 403 answers every write, so it tells the viewer nothing; the 404 of a read stays."""
    private = await client.post(
        "/api/v1/channels", headers=grace, json={"name": "leads", "kind": "private"}
    )
    assert private.status_code == 201, private.text
    channel = private.json()["id"]
    viewer = viewer_header(tokens)

    write = await client.post(
        f"/api/v1/channels/{channel}/messages", headers=viewer, json={"body": "hello?"}
    )
    read = await client.get(f"/api/v1/channels/{channel}/messages", headers=viewer)
    members_read = await client.get(f"/api/v1/channels/{channel}/messages", headers=grace)

    assert write.status_code == 403, write.text
    assert _detail(write) == READ_ONLY
    assert read.status_code == 404, read.text
    assert _detail(read) == "No such channel."
    # The positive: the channel exists, and its member reads it.
    assert members_read.status_code == 200


# --- the socket ----------------------------------------------------------------------


async def test_a_viewer_send_is_refused_and_nothing_is_stored(
    realtime_url: str, tokens: Tokens, engine
) -> None:
    channel = await make_channel(realtime_url, tokens.header())
    async with (
        connected(realtime_url, viewer_token(tokens)) as viewer,
        connected(realtime_url, tokens.mint()) as ada,
    ):
        # Precondition: a viewer may join a channel it can see.
        assert (await viewer.call("join_channel", channel["id"], timeout=WAIT))["ok"] is True

        refused = await viewer.call(
            "send_message", {"channelId": channel["id"], "body": "let me in"}, timeout=WAIT
        )
        stored_after_refusal = await count(engine, "messages")
        sent = await ada.call(
            "send_message", {"channelId": channel["id"], "body": "a member may"}, timeout=WAIT
        )

    assert refused["ok"] is False, refused
    assert refused["problem"]["status"] == 403
    assert refused["problem"]["detail"] == READ_ONLY
    assert stored_after_refusal == 0
    # The positive: the same send by a member lands.
    assert sent["ok"] is True
    assert await count(engine, "messages") == 1


async def test_a_viewer_cannot_edit_or_delete(realtime_url: str, tokens: Tokens, engine) -> None:
    """Today's 403 for a non-author says `Only the author…`, so the detail tells them apart."""
    channel = await make_channel(realtime_url, tokens.header())
    async with (
        connected(realtime_url, tokens.mint()) as ada,
        connected(realtime_url, viewer_token(tokens)) as viewer,
    ):
        sent = (
            await ada.call(
                "send_message", {"channelId": channel["id"], "body": "original"}, timeout=WAIT
            )
        )["data"]

        edit = await viewer.call(
            "edit_message",
            {"messageId": sent["id"], "body": "defaced", "version": sent["version"]},
            timeout=WAIT,
        )
        delete = await viewer.call("delete_message", {"messageId": sent["id"]}, timeout=WAIT)

    for refused in (edit, delete):
        assert refused["ok"] is False, refused
        assert refused["problem"]["status"] == 403
        assert refused["problem"]["detail"] == READ_ONLY
    async with engine.connect() as connection:
        row = (
            await connection.execute(
                text("SELECT body, deleted_at FROM messages WHERE id = :id"), {"id": sent["id"]}
            )
        ).one()
    assert (row.body, row.deleted_at) == ("original", None)


async def test_a_viewer_mark_read_is_refused_and_moves_no_marker(
    realtime_url: str, tokens: Tokens, engine
) -> None:
    channel = await make_channel(realtime_url, tokens.header())
    async with (
        connected(realtime_url, tokens.mint()) as ada,
        connected(realtime_url, viewer_token(tokens)) as viewer,
    ):
        sent = (
            await ada.call(
                "send_message", {"channelId": channel["id"], "body": "read me"}, timeout=WAIT
            )
        )["data"]
        payload = {"channelId": channel["id"], "messageId": sent["id"]}

        refused = await viewer.call("mark_read", payload, timeout=WAIT)
        viewer_rows = await count(engine, "channel_reads", "user_id = :user", user=VIEWER_USER_ID)
        allowed = await ada.call("mark_read", payload, timeout=WAIT)

    assert refused["ok"] is False, refused
    assert refused["problem"]["status"] == 403
    assert refused["problem"]["detail"] == READ_ONLY
    assert viewer_rows == 0
    # The positive: a member's mark_read acks, and writes its marker.
    assert allowed["ok"] is True
    assert await count(engine, "channel_reads", "user_id = :user", user=tokens.ADA) == 1


async def test_a_viewers_typing_is_dropped_while_a_members_reaches_the_room(
    realtime_url: str, tokens: Tokens
) -> None:
    channel = await make_channel(realtime_url, tokens.header())
    async with (
        connected(realtime_url, tokens.mint()) as ada,
        connected(realtime_url, viewer_token(tokens)) as viewer,
        connected(realtime_url, tokens.mint(user_id=tokens.GRACE)) as grace,
    ):
        assert (await ada.call("join_channel", channel["id"], timeout=WAIT))["ok"] is True

        await viewer.emit("typing", {"channelId": channel["id"]})
        await asyncio.sleep(0.5)  # the viewer's, if it were fanned out, is long since sent
        await grace.emit("typing", {"channelId": channel["id"]})

        typists: list[str] = []
        event, payload = await ada.receive(timeout=WAIT)
        typists.append(payload["userId"])
        assert event == "user_typing"
        # Anchored on Grace's arrival: drain what else comes in the next second.
        while True:
            try:
                _, more = await ada.receive(timeout=1)
            except socketio.exceptions.TimeoutError:
                break
            typists.append(more["userId"])

    assert str(tokens.GRACE) in typists
    assert str(VIEWER_USER_ID) not in typists
