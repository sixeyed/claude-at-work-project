"""Canvas refuses a viewer every write and sends nothing about it (gh-50, Req 6 to 8; plan Task 3).

The **walk** finds every non-GET user route from the app's own dependency tree
(`testkit.routes`) and calls it as a viewer and as a member with demo mode off. The
**socket** tests join a viewer to a design beside real members and read what each side
hears: the viewer receives every update and cursor, its own `sync_update` is refused with
the read-only detail, and its join, leave, disconnect and cursor reach nobody (D51).

Every negative is anchored on a positive that could have arrived by then — a member's next
event, read first — and each presence test joins its viewers first, so "silence" is never a
viewer who was never in the room.
"""

from __future__ import annotations

import asyncio
from typing import Any

import httpx
from sqlalchemy import text

from canvas.main import create_app
from testkit.apps import asgi_client
from testkit.routes import VIEWER_USER_ID, concrete, user_writes
from testkit.tokens import Tokens

READ_ONLY = "This demo is read-only."
AWARENESS = {"awareness_update"}
CURSOR = {"x": 10.5, "y": 20}


def viewer_header(tokens: Tokens) -> dict[str, str]:
    return tokens.header(
        user_id=VIEWER_USER_ID, name="Demo viewer", email="viewer@demo.invalid", roles=("viewer",)
    )


def state(*selection: str) -> dict[str, Any]:
    return {"cursor": CURSOR, "selection": list(selection)}


def relayed(user_id: Any, client: Any, payload: dict[str, Any]) -> tuple[str, tuple[Any, ...]]:
    return (
        "awareness_update",
        (
            {
                "userId": str(user_id),
                "connectionId": client.sid,
                "cursor": payload["cursor"],
                "selection": payload["selection"],
            },
        ),
    )


def peer_event(name: str, user_id: Any, client: Any) -> tuple[str, tuple[Any, ...]]:
    return name, ({"userId": str(user_id), "connectionId": client.sid},)


async def joined(yclient, url: str, headers: dict[str, str], design_id: str):
    client = await yclient(url, headers)
    ack = await client.join(design_id)
    assert ack["ok"] is True, ack
    await client.handshake(design_id)
    return client


async def updates(engine) -> int:
    async with engine.connect() as connection:
        return int(await connection.scalar(text("SELECT count(*) FROM document_updates")))


def _detail(response: httpx.Response) -> Any:
    return response.json().get("detail") if response.content else None


# --- the walk -----------------------------------------------------------------------


async def test_every_user_write_route_refuses_a_viewer(
    app_settings, tokens: Tokens, engine
) -> None:
    app = create_app(app_settings, key_source=tokens.key_source())
    walked = user_writes(app)
    viewer, member = viewer_header(tokens), tokens.header()

    assert {("POST", "/api/v1/documents"), ("PATCH", "/api/v1/documents/{document_id}")} <= set(
        walked
    )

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


# --- sync ---------------------------------------------------------------------------


async def test_a_viewer_joins_and_syncs_but_its_update_is_refused(
    canvas_url, tokens, ada, grace, make_design, yclient, engine
):
    design = await make_design(canvas_url, ada)
    member = await joined(yclient, canvas_url, ada, design)
    viewer = await yclient(canvas_url, viewer_header(tokens))

    # Joining and the sync handshake work: `sync_step1` arrives, and its own gets a `sync_step2`.
    assert (await viewer.join(design))["ok"] is True
    await viewer.handshake(design)

    before = await updates(engine)
    refused = await viewer.send(design, viewer.edit("rect", {"x": 1}))
    after_refusal = await updates(engine)

    assert refused["ok"] is False, refused
    assert refused["problem"]["status"] == 403
    assert refused["problem"]["detail"] == READ_ONLY
    assert after_refusal == before

    # Anchor: a member's update, sent after the viewer's, is the first Ada hears — so the
    # viewer's was never relayed to her — and the viewer receives it too (Req 7).
    editor = await joined(yclient, canvas_url, grace, design)
    update = editor.edit("circle", {"r": 3})
    assert await editor.send(design, update) == {"ok": True}

    assert await member.next_event() == ("update", (update,))
    await member.silent(1)
    assert await viewer.next_event() == ("update", (update,))
    assert await updates(engine) == before + 1


# --- presence -----------------------------------------------------------------------


async def test_a_viewer_join_tells_no_one_and_a_members_does(
    canvas_url, tokens, ada, grace, make_design, yclient
):
    design = await make_design(canvas_url, ada)
    watcher = await joined(yclient, canvas_url, ada, design)
    viewer = await yclient(canvas_url, viewer_header(tokens))
    assert (await viewer.join(design))["ok"] is True
    member = await yclient(canvas_url, grace)
    assert (await member.join(design))["ok"] is True

    # Grace's join is the first presence event Ada hears: the viewer's would have come first.
    assert await watcher.next_presence() == peer_event("peer_joined", tokens.GRACE, member)
    await watcher.presence_silent(1)


async def test_a_viewer_leaving_or_disconnecting_tells_no_one(
    canvas_url, tokens, ada, grace, make_design, yclient
):
    design = await make_design(canvas_url, ada)
    watcher = await joined(yclient, canvas_url, ada, design)
    leaver = await joined(yclient, canvas_url, grace, design)
    viewer_a = await joined(yclient, canvas_url, viewer_header(tokens), design)
    viewer_b = await joined(yclient, canvas_url, viewer_header(tokens), design)

    assert await viewer_a.client.call("leave_document", design, timeout=10) == {"ok": True}
    await viewer_b.close()
    await asyncio.sleep(0.5)  # the disconnect has been handled by now
    gone = peer_event("peer_left", tokens.GRACE, leaver)  # built before anything closes
    assert await leaver.client.call("leave_document", design, timeout=10) == {"ok": True}

    # Grace's leave is the only `peer_left` Ada hears, and the first.
    assert await watcher.next_presence(only={"peer_left"}) == gone
    await watcher.presence_silent(1, only={"peer_left"})


async def test_a_viewer_hears_awareness_but_sends_none(
    canvas_url, tokens, ada, grace, make_design, yclient
):
    design = await make_design(canvas_url, ada)
    watcher = await joined(yclient, canvas_url, ada, design)
    member = await joined(yclient, canvas_url, grace, design)
    viewer = await joined(yclient, canvas_url, viewer_header(tokens), design)
    seen, mine, later = state("a"), state("viewer"), state("b")

    await watcher.say(design, seen)
    assert await viewer.next_presence(5, only=AWARENESS) == relayed(tokens.ADA, watcher, seen)

    await viewer.say(design, mine)
    await asyncio.sleep(0.5)  # the viewer's, if it were relayed, is long since sent
    await member.say(design, later)

    # Grace's is the first awareness Ada hears; the viewer's would have come before it.
    assert await watcher.next_presence(5, only=AWARENESS) == relayed(tokens.GRACE, member, later)
    await watcher.presence_silent(1, only=AWARENESS)


async def test_two_viewer_tabs_never_see_each_other(
    canvas_url, tokens, ada, grace, make_design, yclient
):
    design = await make_design(canvas_url, ada)
    tab_a = await joined(yclient, canvas_url, viewer_header(tokens), design)
    tab_b = await joined(yclient, canvas_url, viewer_header(tokens), design)
    await tab_b.say(design, state("tab-b"))
    await asyncio.sleep(0.5)
    member = await joined(yclient, canvas_url, grace, design)
    moved = state("member")
    await member.say(design, moved)

    # Tab A's first presence events are the member's join and cursor: tab B's join and
    # cursor, sent earlier, never arrived.
    assert await tab_a.next_presence() == peer_event("peer_joined", tokens.GRACE, member)
    assert await tab_a.next_presence() == relayed(tokens.GRACE, member, moved)
    await tab_a.presence_silent(1)
