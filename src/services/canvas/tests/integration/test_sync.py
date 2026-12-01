"""The Canvas socket protocol, at its boundary (issue Req 8, 9, 12, 13, 15; plan Task 2).

Against a real uvicorn on an ephemeral port, with real Postgres and Redis, and `pycrdt`
docs standing in for the browser. Not `ASGITransport`: it cannot carry a WebSocket.

**Every negative here is anchored.** "Nothing was relayed" is asserted only after a
positive event proves the relay could have reached that client by then — a third client
receiving the same update, or the next small update arriving first.

The tests that need a held lock (`LOCK TABLE …`) open their own connection through the
`engine` fixture and release it explicitly, so a failing assertion cannot leave the
server's next statement waiting on it for the rest of the session.
"""

from __future__ import annotations

import asyncio
import uuid
from typing import Any

import httpx
import pytest
import socketio
from sqlalchemy import text

NOT_FOUND = "No such design."
TOO_LARGE = "That change is too large."
NOT_AN_UPDATE = "That is not a Yjs update."


async def rows(engine, design_id: str) -> list[bytes]:
    async with engine.connect() as connection:
        result = await connection.execute(
            text('SELECT "update" FROM document_updates WHERE document_id = :id ORDER BY seq'),
            {"id": uuid.UUID(design_id)},
        )
        return [bytes(row[0]) for row in result]


async def joined(yclient, url: str, headers: dict[str, str], design_id: str):
    """Connect, join and finish the handshake: a client that is ready to edit."""
    client = await yclient(url, headers)
    ack = await client.join(design_id)
    assert ack["ok"] is True, ack
    await client.handshake(design_id)
    return client


def _held(update: bytes) -> dict[str, Any]:
    from pycrdt import Doc, Map

    doc = Doc()
    doc.apply_update(update)
    return dict(doc.get("shapes", type=Map).items())


# --- reaching the socket --------------------------------------------------------------


async def test_the_socket_is_served_at_canvas_socket_io(canvas_url, ada, yclient):
    client = await yclient(canvas_url, ada)

    assert client.client.connected


async def test_the_default_socket_io_path_is_not_canvass(canvas_url):
    """`/socket.io` is Messaging's on the one origin, so here it falls through to FastAPI."""
    async with httpx.AsyncClient(base_url=canvas_url) as rest:
        response = await rest.get("/socket.io/", params={"EIO": "4", "transport": "polling"})

    assert response.status_code == 404


async def test_no_token_is_refused(canvas_url):
    client = socketio.AsyncSimpleClient()

    with pytest.raises(socketio.exceptions.ConnectionError):
        await client.connect(
            canvas_url,
            namespace="/canvas",
            socketio_path="canvas/socket.io",
            transports=["websocket"],
        )


async def test_a_token_in_the_query_string_connects(canvas_url, tokens):
    client = socketio.AsyncSimpleClient()
    await client.connect(
        f"{canvas_url}?access_token={tokens.mint()}",
        namespace="/canvas",
        socketio_path="canvas/socket.io",
        transports=["websocket"],
    )

    assert client.connected

    await client.disconnect()


async def test_polling_is_refused(canvas_url, tokens):
    """D30: WebSocket only."""
    client = socketio.AsyncSimpleClient()

    with pytest.raises(socketio.exceptions.ConnectionError):
        await client.connect(
            canvas_url,
            namespace="/canvas",
            socketio_path="canvas/socket.io",
            auth={"token": tokens.mint()},
            transports=["polling"],
        )


# --- joining -------------------------------------------------------------------------


async def test_joining_acks_the_role(canvas_url, ada, grace, make_design, yclient):
    design = await make_design(canvas_url, ada)
    owner = await yclient(canvas_url, ada)
    editor = await yclient(canvas_url, grace)

    assert await owner.join(design) == {"ok": True, "data": {"role": "owner"}}
    assert await editor.join(design) == {"ok": True, "data": {"role": "editor"}}
    event, (state_vector,) = await editor.next_event()
    assert event == "sync_step1"
    assert isinstance(state_vector, bytes)


async def test_a_missing_a_foreign_and_a_malformed_design_ack_the_same_404(
    canvas_url, ada, other_workspace, make_design, yclient
):
    """Req 13. The Problem `detail` is asserted: a 404 from no handler at all is no ack."""
    foreign = await make_design(canvas_url, other_workspace)
    client = await yclient(canvas_url, ada)

    acks = [
        await client.join(str(uuid.uuid4())),
        await client.join(foreign),
        await client.join("not-a-uuid"),
    ]

    for ack in acks:
        assert ack["ok"] is False
        assert ack["problem"]["status"] == 404
        assert ack["problem"]["detail"] == NOT_FOUND
    assert acks[0] == acks[1] == acks[2]


async def test_sending_to_a_design_you_have_not_joined_is_404_and_stores_nothing(
    canvas_url, ada, grace, make_design, yclient, engine
):
    """Decision 15: a design id someone guessed is not a way to write to it."""
    mine = await make_design(canvas_url, ada)
    other = await make_design(canvas_url, ada)
    client = await joined(yclient, canvas_url, grace, mine)

    refused = await client.send(other, client.edit("a", 1))
    stepped = await client.client.call("sync_step1", (other, client.doc.get_state()), timeout=10)
    accepted = await client.send(mine, client.edit("b", 2))

    assert refused["ok"] is False
    assert refused["problem"] == {**refused["problem"], "status": 404, "detail": NOT_FOUND}
    assert stepped["ok"] is False
    assert stepped["problem"]["detail"] == NOT_FOUND
    assert await rows(engine, other) == []
    # The positive half: the same client, joined to the other design, is stored.
    assert accepted == {"ok": True}
    assert len(await rows(engine, mine)) == 1


# --- the handshake -------------------------------------------------------------------


async def test_the_handshake_gives_each_side_what_it_lacks(
    canvas_url, ada, grace, make_design, yclient, engine
):
    from pycrdt import Doc, Map

    design = await make_design(canvas_url, ada)
    seed = Doc()
    seed_map = seed.get("shapes", type=Map)
    before = seed.get_state()
    seed_map["seeded"] = "by the log"
    update = seed.get_update(before)
    # A log with no `document_state`: the first joiner's state is the empty doc plus it.
    async with engine.begin() as connection:
        await connection.execute(
            text('INSERT INTO document_updates (document_id, "update") VALUES (:id, :u)'),
            {"id": uuid.UUID(design), "u": update},
        )

    client = await yclient(canvas_url, grace)
    client.edit("mine", "made before joining")
    assert (await client.join(design))["ok"] is True
    await client.handshake(design)

    # She received what the server held…
    assert client.held() == {"seeded": "by the log", "mine": "made before joining"}
    # …and the server stored what she held (the join folded the seeded row away).
    stored = await rows(engine, design)
    assert len(stored) == 1
    assert _held(stored[0]) == {"mine": "made before joining"}


async def test_the_handshake_sends_only_what_the_other_side_lacks(
    canvas_url, ada, grace, make_design, yclient, engine
):
    """Both halves are diffs: the server's vector is its real state, and neither side
    repeats what the other holds. Wrong builds: an empty `sync_step1` vector; a
    `sync_step2` that is the full state; the client's full state stored."""
    from pycrdt import Doc, Map

    design = await make_design(canvas_url, ada)
    seed = Doc()
    seed_map = seed.get("shapes", type=Map)
    before = seed.get_state()
    seed_map["a"] = "held by both"
    shared_update = seed.get_update(before)
    async with engine.begin() as connection:
        await connection.execute(
            text('INSERT INTO document_updates (document_id, "update") VALUES (:id, :u)'),
            {"id": uuid.UUID(design), "u": shared_update},
        )

    client = await yclient(canvas_url, grace)
    client.doc.apply_update(shared_update)  # she already holds `a`
    client.edit("b", "hers alone")
    assert (await client.join(design))["ok"] is True
    await client.handshake(design)

    # The vector the server offered is the state of a doc holding `a`, not an empty one.
    assert client.server_vector == seed.get_state()
    assert client.server_vector != Doc().get_state()
    # The server sent nothing she holds: applied to an empty doc, its diff has no `a`.
    assert _held(client.received) == {}
    # And she sent only `b`.
    stored = await rows(engine, design)
    assert len(stored) == 1
    assert _held(stored[0]) == {"b": "hers alone"}


# --- acknowledging and relaying --------------------------------------------------------


async def test_the_ack_waits_for_the_append(canvas_url, ada, grace, make_design, yclient, engine):
    """Req 9: no ack and no relay while the append cannot commit; both once it can."""
    design = await make_design(canvas_url, ada)
    sender = await joined(yclient, canvas_url, ada, design)
    peer = await joined(yclient, canvas_url, grace, design)
    update = sender.edit("held", 1)

    async with engine.connect() as connection:
        await connection.execute(text("LOCK TABLE document_updates IN EXCLUSIVE MODE"))
        pending = asyncio.create_task(sender.send(design, update))
        await peer.silent(1)
        assert not pending.done(), "acked before the append committed"
        await connection.rollback()

    assert await asyncio.wait_for(pending, 5) == {"ok": True}
    assert await rows(engine, design) == [update]
    assert await peer.next_event() == ("update", (update,))


async def test_an_update_reaches_others_not_the_sender(
    canvas_url, ada, grace, hopper, make_design, yclient
):
    design = await make_design(canvas_url, ada)
    sender = await joined(yclient, canvas_url, ada, design)
    peer = await joined(yclient, canvas_url, grace, design)
    third = await joined(yclient, canvas_url, hopper, design)
    update = sender.edit("shape", {"x": 1})

    assert await sender.send(design, update) == {"ok": True}

    assert await peer.next_event() == ("update", (update,))
    # The anchor: Hopper, on the same pod as Ada, has it — so it could have reached Ada.
    assert await third.next_event() == ("update", (update,))
    await sender.silent(1)


async def test_a_second_tab_of_the_same_user_is_a_peer(canvas_url, ada, make_design, yclient):
    design = await make_design(canvas_url, ada)
    tab_one = await joined(yclient, canvas_url, ada, design)
    tab_two = await joined(yclient, canvas_url, ada, design)
    update = tab_one.edit("shape", 1)

    await tab_one.send(design, update)

    assert await tab_two.next_event() == ("update", (update,))
    await tab_one.silent(1)


async def test_a_joiner_is_in_the_room_before_the_state_is_read(
    canvas_url, ada, grace, make_design, yclient, engine
):
    """The rooms are entered first, so an update appended while the joiner reads state
    still reaches them live. Held by locking `document_state`, which the join reads."""
    design = await make_design(canvas_url, ada)
    writer = await joined(yclient, canvas_url, ada, design)
    reader = await yclient(canvas_url, grace)

    async with engine.connect() as connection:
        await connection.execute(text("LOCK TABLE document_state IN ACCESS EXCLUSIVE MODE"))
        joining = asyncio.create_task(reader.join(design))
        received = None
        try:
            for n in range(15):
                await writer.send(design, writer.edit(f"k{n}", n))
                try:
                    received = await reader.next_event(0.3)
                except socketio.exceptions.TimeoutError:
                    continue
                break
            still_joining = not joining.done()
        finally:
            await connection.rollback()

    assert received is not None, "the joiner heard nothing while its state read was pending"
    assert received[0] == "update"
    assert still_joining, "the join had finished: the lock held nothing back"
    assert (await asyncio.wait_for(joining, 10))["ok"] is True


async def test_peers_on_two_pods_see_each_other(serve_canvas, ada, grace, make_design, yclient):
    """Req 8: relayed through R2, whichever pod each is connected to."""
    async with serve_canvas() as first, serve_canvas() as second:
        design = await make_design(first, ada)
        sender = await joined(yclient, first, ada, design)
        peer = await joined(yclient, second, grace, design)
        update = sender.edit("shape", "across pods")

        assert await sender.send(design, update) == {"ok": True}

        assert await peer.next_event(2) == ("update", (update,))


async def test_every_change_survives_a_restart(serve_canvas, ada, grace, make_design, yclient):
    """Req 9: acked edits, every pod stopped, a new one served: a fresh joiner holds them all."""
    async with serve_canvas() as before:
        design = await make_design(before, ada)
        writer = await joined(yclient, before, ada, design)
        for n in range(3):
            assert await writer.send(design, writer.edit(f"edit{n}", n)) == {"ok": True}
        await writer.close()

    async with serve_canvas() as after:
        reader = await joined(yclient, after, grace, design)

        assert reader.held() == {"edit0": 0, "edit1": 1, "edit2": 2}


# --- refusals ------------------------------------------------------------------------


async def test_an_update_over_the_limit_is_refused(
    canvas_url, ada, grace, make_design, yclient, engine
):
    """Req 12: refused with an error ack, stored nowhere, relayed to no one."""
    design = await make_design(canvas_url, ada)
    sender = await joined(yclient, canvas_url, ada, design)
    peer = await joined(yclient, canvas_url, grace, design)
    big = sender.edit("big", "x" * 1_100_000)
    assert len(big) > 1_048_576

    refused = await sender.send(design, big)

    assert refused["ok"] is False
    assert refused["problem"]["status"] == 413
    assert refused["problem"]["detail"] == TOO_LARGE
    assert await rows(engine, design) == []
    # Anchored: the next small update is the first thing the peer receives.
    small = sender.edit("small", 1)
    assert await sender.send(design, small) == {"ok": True}
    assert await peer.next_event() == ("update", (small,))


async def test_a_large_update_under_the_limit_is_accepted(
    canvas_url, ada, make_design, yclient, engine
):
    """Decision 10: engine.io's default frame limit (1,000,000) would close the socket."""
    design = await make_design(canvas_url, ada)
    sender = await joined(yclient, canvas_url, ada, design)
    update = sender.edit("large", "y" * 1_040_000)
    assert 1_000_000 < len(update) <= 1_048_576

    assert await sender.send(design, update) == {"ok": True}

    assert await rows(engine, design) == [update]


@pytest.mark.parametrize("payload", [b"this is not a yjs update", "just a string"])
async def test_a_payload_that_is_not_an_update_is_refused(
    canvas_url, ada, grace, make_design, yclient, engine, payload
):
    """Decision 9: one undecodable row would make every later fold of the design fail."""
    design = await make_design(canvas_url, ada)
    sender = await joined(yclient, canvas_url, ada, design)
    peer = await joined(yclient, canvas_url, grace, design)

    refused = await sender.send(design, payload)

    assert refused["ok"] is False
    assert refused["problem"]["status"] == 400
    assert refused["problem"]["detail"] == NOT_AN_UPDATE
    assert await rows(engine, design) == []
    small = sender.edit("small", 1)
    assert await sender.send(design, small) == {"ok": True}
    assert await peer.next_event() == ("update", (small,))


async def test_leaving_stops_the_relay(canvas_url, ada, grace, hopper, make_design, yclient):
    design = await make_design(canvas_url, ada)
    sender = await joined(yclient, canvas_url, ada, design)
    leaver = await joined(yclient, canvas_url, grace, design)
    anchor = await joined(yclient, canvas_url, hopper, design)

    assert await leaver.client.call("leave_document", design, timeout=10) == {"ok": True}
    update = sender.edit("after", 1)
    await sender.send(design, update)

    assert await anchor.next_event() == ("update", (update,))
    await leaver.silent(1)
