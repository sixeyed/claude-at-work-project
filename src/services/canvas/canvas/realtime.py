"""The Socket.IO `/canvas` namespace — joining a design and relaying Yjs updates (doc 03 §3.2).

**An update is opaque bytes on the wire.** The server appends it to `document_updates`,
relays it to everyone else in `doc:{id}` over R2, then acks — in that order, so an ack
means the change is durable. `pycrdt` is read only to fold the log (`canvas.crdt`), to
answer a `sync_step1`, and to refuse a payload that is not an update.

**Rooms are entered before state is read.** `join_document` puts the connection in
`doc:{id}` first, then reads and sends the state. An update appended between the two
reaches the joiner live; Yjs applies it once whether or not the state read held it. The
other order leaves a window where it reaches neither.

**`sync_step1` is emitted before the join's ack**, because python-socketio sends the ack
when the handler returns. The SPA's provider never depends on that order.

**A connection can only write to a design it has joined.** `sync_step1` and `sync_update`
from a connection not in `doc:{id}` get the same 404 as a design that does not exist, or
any socket could write to any design id it had guessed (Conventions §5.4). A missing,
foreign and malformed design id are one answer, never a 403.

**The workspace is the token's `wsp`** and nothing from an event payload.

**Presence is relayed and never stored.** `awareness_update` carries a pointer and a
selection as JSON. The server stamps the handshake principal's `userId` and the socket's
`sid` as `connectionId`, and relays to `presence:{id}` skipping the sender; a connection
that has not joined, or a payload of the wrong shape, is dropped silently, with no ack
(there is none to carry an error). `join_document` sends `peer_joined`, `leave_document`
and `disconnect` send `peer_left`. No Postgres write, no R1 key (plan decisions 9 to 16).

**A `viewer` (D58) reads and never writes or announces.** It joins `doc:` and `presence:`
like anyone and hears every update and every peer, but its `peer_joined`, `peer_left` and
`awareness_update` are not relayed, so it is never in a design's "who's here", and its
`sync_update` is refused with the read-only 403 before anything else is looked at.
"""

from __future__ import annotations

import logging
import uuid
from dataclasses import dataclass
from typing import Any

import socketio
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from canvas import crdt, documents, updates
from canvas.presence import clean_awareness, peer, presence_rooms_of, relayed
from canvas.rules import (
    MAX_UPDATE_BYTES,
    doc_room,
    presence_room,
    role_for,
    should_fold,
    update_too_large,
)
from canvas.settings import Settings
from shared import (
    ProblemException,
    SecurityContext,
    is_read_only,
    refuse_read_only,
    socket_allowed_origins,
    verify_user_token,
)
from shared.realtime import acked, handshake_token, ok_ack

_log = logging.getLogger("collabhub.canvas.realtime")

#: Conventions §6: one namespace per feature area.
NAMESPACE = "/canvas"

#: The R2 pub/sub channel this service's backplane uses. Not the default (`socketio`),
#: which Messaging would otherwise share: see `messaging.realtime.BACKPLANE_CHANNEL`.
BACKPLANE_CHANNEL = "canvas"

#: Messaging owns `/socket.io` on the one origin, so Canvas's engine.io lives beside it.
SOCKETIO_PATH = "canvas/socket.io"

#: engine.io **closes the socket** on a frame over its limit, before any handler runs,
#: and its default is 1,000,000 — under `MAX_UPDATE_BYTES`. Twice the update limit lets
#: every update the SPA may send, with its framing, reach the handler, where it is
#: acked; the SPA never sends more (`canvasSync.ts`). A client that does is
#: disconnected, which is engine.io's answer and not a loop: nothing resends it.
MAX_FRAME_BYTES = 2 * MAX_UPDATE_BYTES

_NO_SUCH_DESIGN = "No such design."
_NOT_A_VECTOR = "That is not a Yjs state vector."


@dataclass(frozen=True)
class RealtimeContext:
    """Everything the socket server needs, taken from the app that owns it."""

    settings: Settings
    sessions: async_sessionmaker[AsyncSession]
    security: SecurityContext


def _not_found() -> ProblemException:
    return ProblemException.not_found(_NO_SUCH_DESIGN)


async def _principal(server: socketio.AsyncServer, sid: str):
    session = await server.get_session(sid, namespace=NAMESPACE)
    return session["principal"]


def _joined_design(server: socketio.AsyncServer, sid: str, document_id: object) -> uuid.UUID:
    """The design id, if this connection has joined it — else the 404.

    Membership of the room is the proof: it was entered only after `join_document`
    authorized the design.
    """
    if not isinstance(document_id, str):
        raise _not_found()
    if doc_room(document_id) not in server.rooms(sid, namespace=NAMESPACE):
        raise _not_found()
    try:
        return uuid.UUID(document_id)
    except ValueError:
        raise _not_found() from None


def build_server(context: RealtimeContext) -> socketio.AsyncServer:
    """The `/canvas` namespace, wired to R2 and to this app's database."""
    server = socketio.AsyncServer(
        async_mode="asgi",
        client_manager=socketio.AsyncRedisManager(
            context.settings.redis_realtime_url, channel=BACKPLANE_CHANNEL
        ),
        # Never the bare list: see `messaging.realtime.build_server` for why an empty
        # `cors_allowed_origins` must become a same-origin predicate.
        cors_allowed_origins=socket_allowed_origins(context.settings.cors_allowed_origins),
        # WebSocket only (register D30): polling needs every request on one pod.
        transports=["websocket"],
        ping_interval=context.settings.canvas_socket_ping_interval_seconds,
        ping_timeout=context.settings.canvas_socket_ping_timeout_seconds,
        max_http_buffer_size=MAX_FRAME_BYTES,
    )
    _register_handshake(server, context)
    _register_join_and_leave(server, context)
    _register_sync(server, context)
    _register_presence(server)
    return server


def _register_handshake(server: socketio.AsyncServer, context: RealtimeContext) -> None:
    @server.event(namespace=NAMESPACE)
    async def connect(sid: str, environ: dict[str, Any], auth: dict[str, Any] | None) -> None:
        """Authenticate the handshake, or refuse it (as Messaging's `connect` does)."""
        token = handshake_token(environ, auth)
        if token is None:
            raise ConnectionRefusedError("A Bearer access token is required.")

        try:
            # `sensitive=False`: the canvas socket is outside Conventions §5.2's
            # fail-closed set, so an unreachable R1 accepts the token.
            principal = await verify_user_token(context.security, token, sensitive=False)
        except ProblemException as exc:
            raise ConnectionRefusedError(exc.detail or exc.title) from exc

        # `namespace=NAMESPACE`: a session saved under the default `/` is invisible
        # to a `/canvas` handler, which looks exactly like "the principal vanished".
        await server.save_session(sid, {"principal": principal}, namespace=NAMESPACE)
        _log.info("socket connected", extra={"userId": str(principal.user_id)})

    @server.event(namespace=NAMESPACE)
    async def disconnect(sid: str, *_: Any) -> None:
        # Rooms are released by Socket.IO itself, *after* this handler returns, and the
        # session is still readable: so the connection's presence rooms are listed here
        # (plan decision 14). A connection that joined no design reads nothing more.
        rooms = presence_rooms_of(server.rooms(sid, namespace=NAMESPACE))
        principal = await _principal(server, sid) if rooms else None
        if principal is not None and not is_read_only(principal):
            for room in rooms:
                await server.emit(
                    "peer_left",
                    peer(principal.user_id, sid),
                    room=room,
                    skip_sid=sid,
                    namespace=NAMESPACE,
                )
        _log.info("socket disconnected")


def _register_join_and_leave(server: socketio.AsyncServer, context: RealtimeContext) -> None:
    @server.event(namespace=NAMESPACE)
    @acked
    async def join_document(sid: str, document_id: str) -> dict[str, Any]:
        """Authorize, enter the rooms, fold a log if there is one, send `sync_step1`.

        The order is the contract (plan decision 14): authorize → enter `doc:` and
        `presence:` → fold if the log has rows → read state → emit `sync_step1` to this
        connection → return the ack.
        """
        principal = await _principal(server, sid)
        try:
            design_id = uuid.UUID(document_id)
        except (ValueError, AttributeError, TypeError):
            raise _not_found() from None

        async with context.sessions() as session:
            # The token's workspace, never one from the payload (CH001).
            document = await documents.get_document(session, principal.workspace_id, design_id)
        if document is None:
            raise _not_found()

        await server.enter_room(sid, doc_room(design_id), namespace=NAMESPACE)
        await server.enter_room(sid, presence_room(design_id), namespace=NAMESPACE)
        # Before the fold and `sync_step1`; on every authorized join, a repeat included
        # (plan decisions 16, 32). A repeat only prompts the others to send their state.
        # A viewer joins silently (D58): it is in both rooms and hears everything, but
        # tells no one it is there.
        if not is_read_only(principal):
            await server.emit(
                "peer_joined",
                peer(principal.user_id, sid),
                room=presence_room(design_id),
                skip_sid=sid,
                namespace=NAMESPACE,
            )

        async with context.sessions() as session:
            if await updates.log_size(session, design_id) > 0:
                await updates.fold_document(session, design_id)
        async with context.sessions() as session:
            state, log = await updates.load_state(session, design_id)

        await server.emit("sync_step1", crdt.state_vector(state, log), to=sid, namespace=NAMESPACE)
        return ok_ack({"role": role_for(document.owner_id, principal.user_id)})

    @server.event(namespace=NAMESPACE)
    @acked
    async def leave_document(sid: str, document_id: str) -> dict[str, Any]:
        """Leave both rooms. No authorization: leaving a room you should not be in is the
        correct outcome, not something to refuse.

        `peer_left` goes out once per design: only if the connection was in the presence
        room, so leaving twice, or leaving and then closing the tab, tells no one again.
        """
        was_present = isinstance(document_id, str) and presence_room(document_id) in server.rooms(
            sid, namespace=NAMESPACE
        )
        await server.leave_room(sid, doc_room(document_id), namespace=NAMESPACE)
        await server.leave_room(sid, presence_room(document_id), namespace=NAMESPACE)
        principal = await _principal(server, sid)
        if was_present and not is_read_only(principal):
            await server.emit(
                "peer_left",
                peer(principal.user_id, sid),
                room=presence_room(document_id),
                skip_sid=sid,
                namespace=NAMESPACE,
            )
        return ok_ack()


def _register_presence(server: socketio.AsyncServer) -> None:
    @server.event(namespace=NAMESPACE)
    async def awareness_update(sid: str, *args: Any) -> None:
        """Relay a pointer and a selection to the others in the design.

        Not `@acked`: there is no ack, and nothing is sent back for a drop. A connection
        that has not joined, or a payload of the wrong shape, is dropped (plan decisions
        6, 10). The ids are the server's: the principal's and this socket's `sid`.
        """
        if len(args) != 2 or not isinstance(args[0], str):
            return
        room = presence_room(args[0])
        if room not in server.rooms(sid, namespace=NAMESPACE):
            return
        state = clean_awareness(args[1])
        if state is None:
            return
        principal = await _principal(server, sid)
        if is_read_only(principal):
            # A viewer is never in a design's "who's here" (D58); it still hears the rest.
            return
        await server.emit(
            "awareness_update",
            relayed(principal.user_id, sid, state),
            room=room,
            skip_sid=sid,
            namespace=NAMESPACE,
        )


def _register_sync(server: socketio.AsyncServer, context: RealtimeContext) -> None:
    @server.event(namespace=NAMESPACE)
    @acked
    async def sync_step1(sid: str, document_id: str, client_vector: bytes) -> dict[str, Any]:
        """Answer the client's state vector with what it lacks, as `sync_step2`."""
        design_id = _joined_design(server, sid, document_id)
        if not isinstance(client_vector, bytes | bytearray):
            raise ProblemException.validation_error(_NOT_A_VECTOR)

        async with context.sessions() as session:
            state, log = await updates.load_state(session, design_id)
        try:
            missing = crdt.diff(state, log, bytes(client_vector))
        except (KeyboardInterrupt, SystemExit):
            raise
        # BLE001: pycrdt reports a malformed vector as a pyo3 panic, a `BaseException`.
        except BaseException:  # noqa: BLE001
            raise ProblemException.validation_error(_NOT_A_VECTOR) from None

        await server.emit("sync_step2", missing, to=sid, namespace=NAMESPACE)
        return ok_ack()

    @server.event(namespace=NAMESPACE)
    @acked
    async def sync_update(sid: str, document_id: str, update: bytes) -> dict[str, Any]:
        """Append, commit, relay to everyone else, then ack.

        Order: joined? → size → decodes? → append + commit → emit `update` to `doc:{id}`
        skipping the sender → fold if the log reached its threshold → ack.
        """
        # The role first (D58): a viewer reads the room but changes nothing, not even the
        # delete-set diff a handshake can produce.
        refuse_read_only(await _principal(server, sid))
        design_id = _joined_design(server, sid, document_id)
        if isinstance(update, bytes | bytearray) and update_too_large(update):
            raise ProblemException(413, detail="That change is too large.")
        if not crdt.is_update(update):
            raise ProblemException.validation_error("That is not a Yjs update.")
        payload = bytes(update)

        async with context.sessions() as session:
            await updates.append_update(session, design_id, payload)

        await server.emit(
            "update", payload, room=doc_room(design_id), skip_sid=sid, namespace=NAMESPACE
        )

        # After the relay, so peers never wait for it; only this sender's ack does, once
        # per `canvas_snapshot_every_updates`. A fold that raises here gives the sender
        # a 500 ack for an update that *is* stored and relayed; the SPA acts only on a
        # 413, so that is harmless, and the next join or threshold folds the log anyway.
        async with context.sessions() as session:
            size = await updates.log_size(session, design_id)
        if should_fold(size, context.settings.canvas_snapshot_every_updates):
            async with context.sessions() as session:
                await updates.fold_document(session, design_id)
        return ok_ack()
