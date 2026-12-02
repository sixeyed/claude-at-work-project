"""`mentions_changed` and the socket's mention writes (issue gh-29, Req 10, doc 02 §3.2).

A mention made, removed or seen sends `mentions_changed {channelId}` to the person's
own room (`user:{workspace}:{user}`) after the commit — a signal to refetch, never a
count, and never to the channel's room. Over the socket, `send_message`,
`edit_message` and `delete_message` go through the same rules and the same refusal as
REST.

Against the same uvicorn-on-an-ephemeral-port fixture as the other socket tests. A
"hears nothing" check always follows a positive receive in the same test, so the server
has finished fanning out by then. Other events (`message_received`, `read_receipt_updated`)
may arrive too; each check here looks only at `mentions_changed`.
"""

from __future__ import annotations

import time
import uuid

import httpx
import pytest
import socketio

WAIT = 5
QUIET = 1

ALAN = uuid.uuid4()
TOO_MANY = "A message can mention at most 20 people."


def tok(user_id) -> str:
    return f"<@{user_id}>"


def crowd(count: int) -> str:
    return " ".join(tok(uuid.uuid4()) for _ in range(count))


async def connected(url: str, token: str) -> socketio.AsyncSimpleClient:
    client = socketio.AsyncSimpleClient()
    await client.connect(
        url, namespace="/messaging", auth={"token": token}, transports=["websocket"]
    )
    return client


async def hears(client: socketio.AsyncSimpleClient, name: str = "mentions_changed") -> dict:
    """The payload of the next `name` event, whatever else arrives first."""
    deadline = time.monotonic() + WAIT
    while True:
        event, payload = await client.receive(timeout=max(deadline - time.monotonic(), 0.01))
        if event == name:
            return payload


async def hears_no_mention_event(client: socketio.AsyncSimpleClient) -> None:
    """Nothing named `mentions_changed` for `QUIET` — other events are ignored."""
    deadline = time.monotonic() + QUIET
    while time.monotonic() < deadline:
        try:
            event, _ = await client.receive(timeout=max(deadline - time.monotonic(), 0.01))
        except socketio.exceptions.TimeoutError:
            return
        assert event != "mentions_changed", "a mentions_changed arrived that should not have"


def rest(url: str, headers: dict[str, str]) -> httpx.AsyncClient:
    return httpx.AsyncClient(base_url=url, headers=headers)


async def make_channel(client, name="general", **body) -> dict:
    response = await client.post("/api/v1/channels", json={"name": name, **body})
    assert response.status_code == 201, response.text
    return response.json()


async def send(client, channel_id, body, **extra) -> dict:
    response = await client.post(
        f"/api/v1/channels/{channel_id}/messages", json={"body": body, **extra}
    )
    assert response.status_code == 201, response.text
    return response.json()


async def new_count(client) -> int:
    response = await client.get("/api/v1/mentions/count")
    assert response.status_code == 200, response.text
    return response.json()["newCount"]


async def close(*clients) -> None:
    for client in clients:
        await client.disconnect()


# --- REST writes -------------------------------------------------------------------


async def test_a_rest_mention_tells_grace_in_every_tab_and_not_the_room(realtime_url, tokens):
    """Grace's two tabs hear it; Alan, in the channel's room, hears the message and nothing more."""
    async with rest(realtime_url, tokens.header()) as ada_rest:
        channel = await make_channel(ada_rest)
        grace_1 = await connected(realtime_url, tokens.mint(user_id=tokens.GRACE))
        grace_2 = await connected(realtime_url, tokens.mint(user_id=tokens.GRACE))
        alan = await connected(realtime_url, tokens.mint(user_id=ALAN))
        ada = await connected(realtime_url, tokens.mint())
        assert (await alan.call("join_channel", channel["id"], timeout=WAIT))["ok"]

        await send(ada_rest, channel["id"], f"{tok(tokens.GRACE)} can you look?")

        for tab in (grace_1, grace_2):
            assert await hears(tab) == {"channelId": channel["id"]}
        assert await hears(alan, "message_received")
        await hears_no_mention_event(alan)
        await hears_no_mention_event(ada)

    await close(grace_1, grace_2, alan, ada)


async def test_the_event_follows_the_commit(realtime_url, tokens):
    """*Where the rules meet* #5: on receipt, the count Grace reads is already 1."""
    async with rest(realtime_url, tokens.header()) as ada_rest:
        channel = await make_channel(ada_rest)
        grace = await connected(realtime_url, tokens.mint(user_id=tokens.GRACE))

        await send(ada_rest, channel["id"], f"{tok(tokens.GRACE)} look")
        await hears(grace)

        async with rest(realtime_url, tokens.header(user_id=tokens.GRACE)) as grace_rest:
            assert await new_count(grace_rest) == 1

    await close(grace)


async def test_a_rest_edit_and_delete_tell_who_changed(realtime_url, tokens):
    """The twins of the socket's: an edit tells who was removed and added; a delete who was left."""
    async with rest(realtime_url, tokens.header()) as ada_rest:
        channel = await make_channel(ada_rest)
        sent = await send(ada_rest, channel["id"], f"{tok(tokens.GRACE)} look")
        grace = await connected(realtime_url, tokens.mint(user_id=tokens.GRACE))
        alan = await connected(realtime_url, tokens.mint(user_id=ALAN))

        response = await ada_rest.patch(
            f"/api/v1/messages/{sent['id']}",
            json={"body": f"{tok(ALAN)} look", "version": sent["version"]},
        )
        assert response.status_code == 200, response.text

        assert await hears(grace) == {"channelId": channel["id"]}
        assert await hears(alan) == {"channelId": channel["id"]}

        response = await ada_rest.delete(f"/api/v1/messages/{sent['id']}")
        assert response.status_code == 200, response.text

        assert await hears(alan) == {"channelId": channel["id"]}
        await hears_no_mention_event(grace)

    await close(grace, alan)


async def test_an_edit_that_changes_no_one_tells_no_one(realtime_url, tokens):
    """Grace first hears the send's event (the positive), then an edit keeping her token tells her nothing."""
    async with rest(realtime_url, tokens.header()) as ada_rest:
        channel = await make_channel(ada_rest)
        grace = await connected(realtime_url, tokens.mint(user_id=tokens.GRACE))
        assert (await grace.call("join_channel", channel["id"], timeout=WAIT))["ok"]

        sent = await send(ada_rest, channel["id"], f"{tok(tokens.GRACE)} look")
        assert await hears(grace) == {"channelId": channel["id"]}
        await hears(grace, "message_received")

        response = await ada_rest.patch(
            f"/api/v1/messages/{sent['id']}",
            json={"body": f"{tok(tokens.GRACE)} look, please", "version": sent["version"]},
        )
        assert response.status_code == 200, response.text

        assert (await hears(grace, "message_edited"))["body"] == f"{tok(tokens.GRACE)} look, please"
        await hears_no_mention_event(grace)

    await close(grace)


# --- socket writes -----------------------------------------------------------------


async def test_a_socket_send_mentions_like_rest(realtime_url, tokens):
    async with rest(realtime_url, tokens.header(user_id=tokens.GRACE)) as grace_rest:
        ada = await connected(realtime_url, tokens.mint())
        grace = await connected(realtime_url, tokens.mint(user_id=tokens.GRACE))
        async with rest(realtime_url, tokens.header()) as ada_rest:
            channel = await make_channel(ada_rest)

        ack = await ada.call(
            "send_message",
            {"channelId": channel["id"], "body": f"{tok(tokens.GRACE)} {tok(tokens.ADA)} hi"},
            timeout=WAIT,
        )

        assert ack["ok"] is True, ack
        assert await hears(grace) == {"channelId": channel["id"]}
        assert await new_count(grace_rest) == 1
        await hears_no_mention_event(ada)

    await close(ada, grace)


async def test_a_socket_edit_tells_who_was_added_and_removed(realtime_url, tokens):
    async with rest(realtime_url, tokens.header()) as ada_rest:
        channel = await make_channel(ada_rest)
        sent = await send(ada_rest, channel["id"], f"{tok(tokens.GRACE)} look")
        ada = await connected(realtime_url, tokens.mint())
        grace = await connected(realtime_url, tokens.mint(user_id=tokens.GRACE))
        alan = await connected(realtime_url, tokens.mint(user_id=ALAN))

        ack = await ada.call(
            "edit_message",
            {"messageId": sent["id"], "body": f"{tok(ALAN)} look", "version": sent["version"]},
            timeout=WAIT,
        )

        assert ack["ok"] is True, ack
        assert await hears(grace) == {"channelId": channel["id"]}
        assert await hears(alan) == {"channelId": channel["id"]}

    await close(ada, grace, alan)


async def test_a_socket_delete_tells_who_was_removed(realtime_url, tokens):
    async with rest(realtime_url, tokens.header()) as ada_rest:
        channel = await make_channel(ada_rest)
        sent = await send(ada_rest, channel["id"], f"{tok(tokens.GRACE)} {tok(ALAN)} look")
        ada = await connected(realtime_url, tokens.mint())
        grace = await connected(realtime_url, tokens.mint(user_id=tokens.GRACE))
        alan = await connected(realtime_url, tokens.mint(user_id=ALAN))

        ack = await ada.call("delete_message", {"messageId": sent["id"]}, timeout=WAIT)

        assert ack["ok"] is True, ack
        assert await hears(grace) == {"channelId": channel["id"]}
        assert await hears(alan) == {"channelId": channel["id"]}

    await close(ada, grace, alan)


async def test_a_socket_send_past_twenty_is_refused(realtime_url, tokens):
    async with rest(realtime_url, tokens.header()) as ada_rest:
        channel = await make_channel(ada_rest)
        ada = await connected(realtime_url, tokens.mint())

        ack = await ada.call(
            "send_message", {"channelId": channel["id"], "body": crowd(21)}, timeout=WAIT
        )

        assert ack["ok"] is False, ack
        assert ack["problem"]["status"] == 400
        assert ack["problem"]["errors"]["body"] == [TOO_MANY]
        history = await ada_rest.get(f"/api/v1/channels/{channel['id']}/messages")
        assert history.json()["items"] == []

    await close(ada)


async def test_a_socket_edit_past_twenty_is_refused(realtime_url, tokens):
    async with rest(realtime_url, tokens.header()) as ada_rest:
        channel = await make_channel(ada_rest)
        sent = await send(ada_rest, channel["id"], f"{tok(tokens.GRACE)} look")
        ada = await connected(realtime_url, tokens.mint())

        ack = await ada.call(
            "edit_message",
            {"messageId": sent["id"], "body": crowd(21), "version": sent["version"]},
            timeout=WAIT,
        )

        assert ack["ok"] is False, ack
        assert ack["problem"]["status"] == 400
        assert ack["problem"]["errors"]["body"] == [TOO_MANY]
        kept = (await ada_rest.get(f"/api/v1/messages/{sent['id']}")).json()
        assert (kept["body"], kept["version"]) == (sent["body"], sent["version"])

    await close(ada)


# --- seen --------------------------------------------------------------------------


async def test_reading_over_the_socket_tells_every_tab(realtime_url, tokens):
    async with rest(realtime_url, tokens.header()) as ada_rest:
        channel = await make_channel(ada_rest)
        sent = await send(ada_rest, channel["id"], f"{tok(tokens.GRACE)} look")
        tab_1 = await connected(realtime_url, tokens.mint(user_id=tokens.GRACE))
        tab_2 = await connected(realtime_url, tokens.mint(user_id=tokens.GRACE))

        ack = await tab_1.call(
            "mark_read", {"channelId": channel["id"], "messageId": sent["id"]}, timeout=WAIT
        )

        assert ack["ok"] is True, ack
        for tab in (tab_1, tab_2):
            assert await hears(tab) == {"channelId": channel["id"]}
        async with rest(realtime_url, tokens.header(user_id=tokens.GRACE)) as grace_rest:
            assert await new_count(grace_rest) == 0

    await close(tab_1, tab_2)


async def test_opening_a_thread_in_one_tab_tells_the_other(realtime_url, tokens):
    async with rest(realtime_url, tokens.header()) as ada_rest:
        channel = await make_channel(ada_rest)
        root = await send(ada_rest, channel["id"], "a root")
        await send(ada_rest, channel["id"], f"{tok(tokens.GRACE)} reply", threadRootId=root["id"])
        other_tab = await connected(realtime_url, tokens.mint(user_id=tokens.GRACE))

        async with rest(realtime_url, tokens.header(user_id=tokens.GRACE)) as grace_rest:
            response = await grace_rest.post(f"/api/v1/messages/{root['id']}/thread/seen")

            assert response.status_code == 204
            assert await hears(other_tab) == {"channelId": channel["id"]}
            assert await new_count(grace_rest) == 0

    await close(other_tab)


async def test_clicking_in_one_tab_tells_the_other(realtime_url, tokens):
    async with rest(realtime_url, tokens.header()) as ada_rest:
        channel = await make_channel(ada_rest)
        sent = await send(ada_rest, channel["id"], f"{tok(tokens.GRACE)} look")
        other_tab = await connected(realtime_url, tokens.mint(user_id=tokens.GRACE))

        async with rest(realtime_url, tokens.header(user_id=tokens.GRACE)) as grace_rest:
            response = await grace_rest.post(f"/api/v1/mentions/{sent['id']}/seen")

            assert response.status_code == 204
            assert await hears(other_tab) == {"channelId": channel["id"]}
            assert await new_count(grace_rest) == 0

    await close(other_tab)


# --- access ------------------------------------------------------------------------


async def test_removing_grace_tells_her_and_adding_her_back_tells_her(realtime_url, tokens):
    """Decision 21: a person added to or removed from a channel refetches at once."""
    async with rest(realtime_url, tokens.header()) as ada_rest:
        channel = await make_channel(ada_rest, "launch-plans", kind="private")
        members = f"/api/v1/channels/{channel['id']}/members"
        await ada_rest.post(members, json={"userId": str(tokens.GRACE)})
        await send(ada_rest, channel["id"], f"{tok(tokens.GRACE)} look")
        grace = await connected(realtime_url, tokens.mint(user_id=tokens.GRACE))
        alan = await connected(realtime_url, tokens.mint(user_id=ALAN))

        removed = await ada_rest.delete(f"{members}/{tokens.GRACE}")
        assert removed.status_code == 204, removed.text
        assert await hears(grace) == {"channelId": channel["id"]}

        added = await ada_rest.post(members, json={"userId": str(tokens.GRACE)})
        assert added.status_code == 201, added.text
        assert await hears(grace) == {"channelId": channel["id"]}
        await hears_no_mention_event(alan)

    await close(grace, alan)


async def test_archiving_tells_every_holder(realtime_url, tokens):
    """Everyone with a row in the channel hears it; Ada, with none, does not."""
    async with rest(realtime_url, tokens.header()) as ada_rest:
        channel = await make_channel(ada_rest)
        await send(ada_rest, channel["id"], f"{tok(tokens.GRACE)} {tok(ALAN)} look")
        grace = await connected(realtime_url, tokens.mint(user_id=tokens.GRACE))
        alan = await connected(realtime_url, tokens.mint(user_id=ALAN))
        ada = await connected(realtime_url, tokens.mint())

        archived = await ada_rest.delete(f"/api/v1/channels/{channel['id']}")
        assert archived.status_code == 200, archived.text

        assert await hears(grace) == {"channelId": channel["id"]}
        assert await hears(alan) == {"channelId": channel["id"]}
        await hears_no_mention_event(ada)

    await close(grace, alan, ada)


@pytest.mark.parametrize("path", ["rest", "socket"])
async def test_the_other_workspace_never_hears_it(realtime_url, tokens, path):
    """Grace in another workspace shares an id with nobody's room: she hears nothing."""
    async with rest(realtime_url, tokens.header()) as ada_rest:
        channel = await make_channel(ada_rest)
        here = await connected(realtime_url, tokens.mint(user_id=tokens.GRACE))
        there = await connected(
            realtime_url, tokens.mint(user_id=tokens.GRACE, workspace_id=tokens.OTHER_WORKSPACE)
        )
        body = f"{tok(tokens.GRACE)} look"

        if path == "rest":
            await send(ada_rest, channel["id"], body)
        else:
            sender = await connected(realtime_url, tokens.mint())
            ack = await sender.call(
                "send_message", {"channelId": channel["id"], "body": body}, timeout=WAIT
            )
            assert ack["ok"] is True, ack
            await sender.disconnect()

        assert await hears(here) == {"channelId": channel["id"]}
        await hears_no_mention_event(there)

    await close(here, there)
