"""Presence on the Canvas socket, at its boundary (issue Req 1 to 6; plan Task 2).

Against a real uvicorn with real Postgres and Redis, and `pycrdt` clients standing in for
the browser (`YClient` in `conftest.py`, which keeps presence events apart from sync
events). Presence is a JSON event the server stamps with the handshake's `userId` and the
socket's `sid`, relays to `presence:{id}` skipping the sender, and never stores.

**Every negative here is anchored**: "nothing was relayed" is asserted only after a
positive event shows the relay could have reached that client by then — a third client
receiving the same event, or the next valid event arriving first.

Readers that care about one kind of event pass `only=`, which reads and discards the other
presence events (a `peer_joined` that a join caused, say). Readers that count joins and
leaves read them all, so an extra or a repeated one fails the test.
"""

from __future__ import annotations

from typing import Any

import pytest
from sqlalchemy import text

AWARENESS = {"awareness_update"}
CURSOR = {"x": 10.5, "y": 20}


def state(*selection: str, cursor: dict[str, Any] | None = None) -> dict[str, Any]:
    """A valid payload: the cursor given (or `CURSOR`) and these shape ids."""
    return {"cursor": CURSOR if cursor is None else cursor, "selection": list(selection)}


def relayed(user_id: Any, client: Any, payload: dict[str, Any]) -> tuple[str, tuple[Any, ...]]:
    """What a peer receives when `client` says `payload`: exactly the four keys."""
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
    """Connect, join and finish the handshake: a client that is ready to edit."""
    client = await yclient(url, headers)
    ack = await client.join(design_id)
    assert ack["ok"] is True, ack
    await client.handshake(design_id)
    return client


async def awareness(client, wait: float = 5):
    """The next relayed `awareness_update`, skipping join and leave notices."""
    return await client.next_presence(wait, only=AWARENESS)


# --- the relay -----------------------------------------------------------------------


async def test_awareness_reaches_the_others_with_the_servers_ids(
    canvas_url, tokens, ada, grace, hopper, make_design, yclient
):
    """Req 1, 2: Grace and Hopper each get Ada's state under Ada's `userId` and her `sid`;
    Ada, the sender, is skipped — and Hopper's receipt is the anchor for that silence."""
    design = await make_design(canvas_url, ada)
    sender = await joined(yclient, canvas_url, ada, design)
    peer = await joined(yclient, canvas_url, grace, design)
    third = await joined(yclient, canvas_url, hopper, design)
    payload = state("s1", "s2")

    await sender.say(design, payload)

    expected = relayed(tokens.ADA, sender, payload)
    assert await awareness(peer) == expected
    assert await awareness(third) == expected
    await sender.presence_silent(1, only=AWARENESS)


async def test_ids_and_names_in_the_payload_are_ignored(
    canvas_url, tokens, ada, grace, make_design, yclient
):
    """Spoofing: a payload that names another user, another connection and a name is
    relayed as Ada's own four keys — a build that merged the payload fails on each."""
    design = await make_design(canvas_url, ada)
    sender = await joined(yclient, canvas_url, ada, design)
    peer = await joined(yclient, canvas_url, grace, design)
    forged = {
        "userId": str(tokens.GRACE),
        "connectionId": "forged",
        "name": "Mallory",
        "cursor": {"x": 1, "y": 2, "name": "Mallory"},
        "selection": ["s1"],
    }

    await sender.say(design, forged)

    _, (body,) = await awareness(peer)
    assert body == {
        "userId": str(tokens.ADA),
        "connectionId": sender.sid,
        "cursor": {"x": 1, "y": 2},
        "selection": ["s1"],
    }


async def test_a_second_tab_is_its_own_connection(
    canvas_url, tokens, ada, grace, make_design, yclient
):
    """Req 12: one person's two tabs relay as one `userId` and two `connectionId`s."""
    design = await make_design(canvas_url, ada)
    watcher = await joined(yclient, canvas_url, grace, design)
    tab_one = await joined(yclient, canvas_url, ada, design)
    tab_two = await joined(yclient, canvas_url, ada, design)
    one, two = state("one"), state("two", cursor={"x": 5, "y": 6})

    await tab_one.say(design, one)
    first = await awareness(watcher)
    await tab_two.say(design, two)
    second = await awareness(watcher)

    assert first == relayed(tokens.ADA, tab_one, one)
    assert second == relayed(tokens.ADA, tab_two, two)
    assert tab_one.sid != tab_two.sid


# --- what is dropped -----------------------------------------------------------------


async def test_a_design_not_joined_is_dropped(
    canvas_url, tokens, ada, grace, hopper, make_design, yclient
):
    """Req 3: Ada has joined A, not B. Her update to B reaches Grace, who is in B, never;
    her next one to A reaches Hopper (the anchor). Once she joins B, B works."""
    design_a = await make_design(canvas_url, ada)
    design_b = await make_design(canvas_url, ada)
    sender = await joined(yclient, canvas_url, ada, design_a)
    in_a = await joined(yclient, canvas_url, hopper, design_a)
    in_b = await joined(yclient, canvas_url, grace, design_b)
    to_b, to_a = state("for-b"), state("for-a")

    await sender.say(design_b, to_b)
    await sender.say(design_a, to_a)

    assert await awareness(in_a) == relayed(tokens.ADA, sender, to_a)
    await in_b.presence_silent(1, only=AWARENESS)
    await sender.say(design_b, to_b)  # still not joined: dropped again
    await sender.client.call("join_document", design_b, timeout=10)
    await sender.say(design_b, to_b)
    assert await in_b.next_presence() == peer_event("peer_joined", tokens.ADA, sender)
    assert await in_b.next_presence() == relayed(tokens.ADA, sender, to_b)


@pytest.mark.parametrize(
    "bad",
    [
        pytest.param(lambda d: (d, state(*[f"s{n}" for n in range(101)])), id="101 ids"),
        pytest.param(lambda d: (d, ["not", "a", "dict"]), id="not a dict"),
        pytest.param(lambda d: (d, {"cursor": None}), id="no selection"),
        pytest.param(lambda d: (d,), id="one argument only"),
        pytest.param(lambda d: (d, state("a"), "extra"), id="three arguments"),
        pytest.param(lambda d: (5, state("a")), id="a design id that is not a string"),
    ],
)
async def test_a_malformed_update_is_dropped_and_nothing_comes_back(
    canvas_url, tokens, ada, grace, make_design, yclient, bad
):
    """Req 3: the bad update, then a valid one. Grace's next awareness is the valid one
    (so the bad one was dropped, not relayed), nothing else follows, and the sender —
    who joined last, so has no join notices — is sent nothing back."""
    design = await make_design(canvas_url, ada)
    watcher = await joined(yclient, canvas_url, grace, design)
    sender = await joined(yclient, canvas_url, ada, design)
    valid = state("ok")

    await sender.say_raw(*bad(design))
    await sender.say(design, valid)

    assert await awareness(watcher) == relayed(tokens.ADA, sender, valid)
    await watcher.presence_silent(1, only=AWARENESS)
    await sender.presence_silent(1)
    await sender.silent(1)


# --- joining and leaving -------------------------------------------------------------


async def test_a_join_tells_the_others_who_joined(
    canvas_url, tokens, ada, grace, hopper, make_design, yclient
):
    """Req 4: both who were there get `peer_joined` with Grace's ids; Grace's own queue
    has none — anchored by the other two receiving it."""
    design = await make_design(canvas_url, ada)
    first = await joined(yclient, canvas_url, ada, design)
    second = await joined(yclient, canvas_url, hopper, design)
    joiner = await joined(yclient, canvas_url, grace, design)

    # Ada was there before Hopper came, so she hears of him first, then of Grace.
    event, (body,) = await first.next_presence()
    assert (event, body["connectionId"]) == ("peer_joined", second.sid)
    assert await first.next_presence() == peer_event("peer_joined", tokens.GRACE, joiner)
    assert await second.next_presence() == peer_event("peer_joined", tokens.GRACE, joiner)
    await joiner.presence_silent(1)


async def test_a_refused_join_tells_no_one(
    canvas_url, tokens, ada, grace, other_workspace, make_design, yclient
):
    """Req 4: "authorized, rooms entered" comes first. Grace's join of another
    workspace's design (404) and of one that does not exist announce nothing — to the
    member sitting in that foreign design, nor to Ada. Her real join then does."""
    import uuid

    mine = await make_design(canvas_url, ada)
    foreign = await make_design(canvas_url, other_workspace)
    resident = await joined(yclient, canvas_url, other_workspace, foreign)
    watcher = await joined(yclient, canvas_url, ada, mine)
    newcomer = await yclient(canvas_url, grace)

    refused = [await newcomer.join(foreign), await newcomer.join(str(uuid.uuid4()))]
    assert [ack["ok"] for ack in refused] == [False, False]
    assert (await newcomer.join(mine))["ok"] is True

    assert await watcher.next_presence() == peer_event("peer_joined", tokens.GRACE, newcomer)
    await resident.presence_silent(1)


async def test_a_repeat_join_is_announced_again(
    canvas_url, tokens, ada, grace, make_design, yclient
):
    """Decision 16: the SPA rejoins after a 413, and that prompts a re-send, which is
    harmless. A build that remembered who had joined would stay quiet."""
    design = await make_design(canvas_url, ada)
    watcher = await joined(yclient, canvas_url, ada, design)
    joiner = await joined(yclient, canvas_url, grace, design)
    announced = peer_event("peer_joined", tokens.GRACE, joiner)
    assert await watcher.next_presence() == announced

    assert (await joiner.join(design))["ok"] is True

    assert await watcher.next_presence() == announced


async def test_leaving_tells_the_others_once(
    canvas_url, tokens, ada, grace, hopper, make_design, yclient
):
    """Req 5: Grace's leave reaches Ada as `peer_left`. Leaving again, then closing the
    tab, says nothing more: Hopper's later join is the next thing Ada hears."""
    design = await make_design(canvas_url, ada)
    leaver = await joined(yclient, canvas_url, grace, design)
    watcher = await joined(yclient, canvas_url, ada, design)

    assert await leaver.client.call("leave_document", design, timeout=10) == {"ok": True}

    assert await watcher.next_presence() == peer_event("peer_left", tokens.GRACE, leaver)
    assert await leaver.client.call("leave_document", design, timeout=10) == {"ok": True}
    await leaver.close()
    newcomer = await joined(yclient, canvas_url, hopper, design)
    event, (body,) = await watcher.next_presence()
    assert (event, body["connectionId"]) == ("peer_joined", newcomer.sid)


async def test_leaving_a_design_never_joined_tells_no_one(
    canvas_url, tokens, ada, grace, hopper, make_design, yclient
):
    """Req 5: `peer_left` only for a connection that was in the room. Grace never joined;
    her leave is acked and silent — Hopper's join is the next thing Ada hears."""
    design = await make_design(canvas_url, ada)
    watcher = await joined(yclient, canvas_url, ada, design)
    stranger = await yclient(canvas_url, grace)

    assert await stranger.client.call("leave_document", design, timeout=10) == {"ok": True}

    newcomer = await joined(yclient, canvas_url, hopper, design)
    event, (body,) = await watcher.next_presence()
    assert (event, body["connectionId"]) == ("peer_joined", newcomer.sid)


async def test_a_disconnect_tells_each_joined_design_once(
    canvas_url, tokens, ada, grace, hopper, make_design, yclient
):
    """Req 5: Grace is in A and B; Ada in A, Hopper in B. Closing her socket gives each
    one `peer_left` for her — and then a newcomer's join in both is the next thing each
    hears, so there was no second one."""
    design_a = await make_design(canvas_url, ada)
    design_b = await make_design(canvas_url, ada)
    leaver = await joined(yclient, canvas_url, grace, design_a)
    assert (await leaver.join(design_b))["ok"] is True
    in_a = await joined(yclient, canvas_url, ada, design_a)
    in_b = await joined(yclient, canvas_url, hopper, design_b)

    # `sid` is None once the client has closed, so the expectation is built first.
    left = peer_event("peer_left", tokens.GRACE, leaver)
    assert left[1][0]["connectionId"]
    await leaver.close()

    assert await in_a.next_presence() == left
    assert await in_b.next_presence() == left
    newcomer = await yclient(canvas_url, grace)
    assert (await newcomer.join(design_a))["ok"] is True
    assert (await newcomer.join(design_b))["ok"] is True
    for watcher in (in_a, in_b):
        event, (body,) = await watcher.next_presence()
        assert (event, body["connectionId"]) == ("peer_joined", newcomer.sid)


# --- across pods, and nothing kept ---------------------------------------------------


async def test_presence_crosses_pods(
    serve_canvas, tokens, ada, grace, hopper, make_design, yclient
):
    """R2 carries presence like it carries updates, `skip_sid` included: Ada and Hopper
    on pod 1, Grace on pod 2. Her join, Ada's state and her disconnect each cross over."""
    async with serve_canvas() as first, serve_canvas() as second:
        design = await make_design(first, ada)
        sender = await joined(yclient, first, ada, design)
        local = await joined(yclient, first, hopper, design)
        event, (body,) = await sender.next_presence()
        assert (event, body["connectionId"]) == ("peer_joined", local.sid)

        remote = await joined(yclient, second, grace, design)

        assert await sender.next_presence(5) == peer_event("peer_joined", tokens.GRACE, remote)
        payload = state("across")
        await sender.say(design, payload)
        expected = relayed(tokens.ADA, sender, payload)
        assert await awareness(remote, 5) == expected
        assert await awareness(local, 5) == expected
        await sender.presence_silent(1, only=AWARENESS)
        gone = peer_event("peer_left", tokens.GRACE, remote)  # before close: sid is then None
        assert gone[1][0]["connectionId"]
        await remote.close()
        assert await sender.next_presence(5) == gone


async def test_presence_stores_nothing(
    canvas_url, ada, grace, hopper, make_design, yclient, engine, redis_cache
):
    """Req 3: after a relay, a leave and a disconnect — each proven to have happened —
    R1 holds no new key and the design's tables have no new row."""

    async def counts() -> list[int]:
        found = []
        async with engine.connect() as connection:
            for table in ("documents", "document_updates", "document_state"):
                result = await connection.execute(text(f"SELECT count(*) FROM {table}"))  # noqa: S608
                found.append(result.scalar_one())
        return found

    design = await make_design(canvas_url, ada)
    sender = await joined(yclient, canvas_url, ada, design)
    leaver = await joined(yclient, canvas_url, grace, design)
    closer = await joined(yclient, canvas_url, hopper, design)
    rows_before, keys_before = await counts(), sorted(await redis_cache.keys("*"))

    await sender.say(design, state("kept?"))
    assert (await awareness(leaver))[0] == "awareness_update"
    assert await leaver.client.call("leave_document", design, timeout=10) == {"ok": True}
    await closer.close()
    seen = [(await sender.next_presence(only={"peer_left"}))[0] for _ in range(2)]

    assert seen == ["peer_left", "peer_left"]
    assert await counts() == rows_before
    assert sorted(await redis_cache.keys("*")) == keys_before
