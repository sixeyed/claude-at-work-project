"""The replay's writes, over httpx and the `/canvas` socket (D60).

Each is the call a person's browser would make, with that person's own token from
`act-as`: a message and a reaction are REST (which publish to the room after commit, as the
socket's `send_message` does, so a visitor sees them live); a design is created and named over
REST, then drawn over the socket, which is the only way shapes get in. Every error leaves as
`WriteFailed`, never carrying a token: the runner decides what to retry from `outcome_unknown`.
"""

from __future__ import annotations

import logging
import uuid
from typing import TYPE_CHECKING, Any

import httpx
import socketio

from seed.load import _ids
from seed.model import Design, SeedMessage
from seed.package import Package
from seed.replay.runner import WriteFailed
from seed.replay.tokens import TokenBook
from shared import ServiceTokenSource, ServiceTokenUnavailableError

if TYPE_CHECKING:
    from seed.replay.command import ReplaySettings

_log = logging.getLogger("collabhub.demo.replay")
NAMESPACE = "/canvas"
#: Socket.IO's own loggers print each packet at INFO, and the handshake packet holds a token.
#: Both clients get this one, which says nothing below WARNING.
_QUIET = logging.getLogger("seed.replay.socket")
_QUIET.setLevel(logging.WARNING)

# Refused or failed before the request could have been applied.
_NOT_SENT = (
    httpx.ConnectError,
    httpx.ConnectTimeout,
    httpx.PoolTimeout,
    httpx.UnsupportedProtocol,
)


def as_write_failed(error: httpx.HTTPError | httpx.Response) -> WriteFailed:
    """What a failed call tells the runner about whether it can have been applied.

    A failure before anything was sent (no connection, no pool slot) or a 4xx the server
    refused is known not to have been; any other transport error (the answer was lost) or a 5xx
    (`send_message` commits, then publishes and enqueues, so a 5xx can follow a commit) may have
    been, and a create is then not retried.
    """
    if isinstance(error, httpx.Response):
        return WriteFailed(status=error.status_code, outcome_unknown=error.status_code >= 500)
    return WriteFailed(status=None, outcome_unknown=not isinstance(error, _NOT_SENT))


class _Joined:
    """A design's open socket and whose it is."""

    def __init__(self, client: socketio.AsyncClient, user_id: uuid.UUID, workspace_id: uuid.UUID):
        self.client, self.user_id, self.workspace_id = client, user_id, workspace_id


class ApiWriter:
    """`Writer` over Auth's `act-as`, Messaging's and Canvas's APIs and the `/canvas` socket."""

    def __init__(self, settings: ReplaySettings, pkg: Package) -> None:
        self._settings = settings
        self._bible = pkg.bible
        self._ids = _ids(pkg.bible)
        # Connect 5 s; a write may take 30 s to answer.
        self._http = httpx.AsyncClient(timeout=httpx.Timeout(30.0, connect=5.0))
        self._service = ServiceTokenSource(
            token_url=f"{settings.auth_url}/api/v1/auth/service-token",
            client_id=settings.client_id,
            client_secret=settings.client_secret,
            http=self._http,
        )
        self._tokens = TokenBook(act_as=self._act_as)
        self._joined: dict[uuid.UUID, _Joined] = {}

    async def aclose(self) -> None:
        for document in list(self._joined):
            await self._close(document)
        await self._http.aclose()

    # --- who -------------------------------------------------------------------------

    def _workspace_of_channel(self, channel: str) -> uuid.UUID:
        return self._ids.workspaces[self._bible.channel(channel).workspace]

    async def _act_as(self, user_id: uuid.UUID, workspace_id: uuid.UUID) -> tuple[str, float]:
        try:
            service = await self._service.token()
        except ServiceTokenUnavailableError:
            raise WriteFailed(status=None, outcome_unknown=False) from None
        try:
            response = await self._http.post(
                f"{self._settings.auth_url}/api/v1/internal/demo/act-as",
                headers={"Authorization": f"Bearer {service}"},
                json={"userId": str(user_id), "workspaceId": str(workspace_id)},
            )
        except httpx.HTTPError:
            # Nothing has been written whatever happened: only a token was asked for.
            raise WriteFailed(status=None, outcome_unknown=False) from None
        if response.status_code == 401:
            self._service.invalidate()
        if not response.is_success:
            raise WriteFailed(status=response.status_code, outcome_unknown=False)
        try:
            body = response.json()
            return str(body["accessToken"]), float(body["expiresIn"])
        except (ValueError, KeyError, TypeError):
            raise WriteFailed(status=response.status_code, outcome_unknown=False) from None

    async def _request(
        self,
        method: str,
        url: str,
        *,
        user_id: uuid.UUID,
        workspace_id: uuid.UUID,
        json: dict[str, Any] | None = None,
    ) -> httpx.Response:
        token = await self._tokens.token(user_id, workspace_id)
        try:
            response = await self._http.request(
                method, url, headers={"Authorization": f"Bearer {token}"}, json=json
            )
        except httpx.HTTPError as error:
            raise as_write_failed(error) from None
        if not response.is_success:
            if response.status_code == 401:
                self._tokens.invalidate(user_id, workspace_id)
            raise as_write_failed(response)
        return response

    @staticmethod
    def _id_of(response: httpx.Response) -> uuid.UUID:
        """The new row's id; a success with no readable id may still have written it."""
        try:
            return uuid.UUID(str(response.json()["id"]))
        except (ValueError, KeyError, TypeError):
            raise WriteFailed(status=response.status_code, outcome_unknown=True) from None

    # --- messages --------------------------------------------------------------------

    async def post(
        self, message: SeedMessage, body: str, thread_root: uuid.UUID | None
    ) -> uuid.UUID:
        payload: dict[str, Any] = {"body": body}
        if thread_root is not None:
            payload["threadRootId"] = str(thread_root)
        response = await self._request(
            "POST",
            f"{self._settings.messaging_url}/api/v1/channels/{self._ids.channels[message.channel]}/messages",
            user_id=self._ids.users[message.author],
            workspace_id=self._workspace_of_channel(message.channel),
            json=payload,
        )
        return self._id_of(response)

    async def react(self, message: SeedMessage, posted: uuid.UUID, person: str, emoji: str) -> None:
        await self._request(
            "POST",
            f"{self._settings.messaging_url}/api/v1/messages/{posted}/reactions",
            user_id=self._ids.users[person],
            workspace_id=self._workspace_of_channel(message.channel),
            json={"emoji": emoji},
        )

    # --- designs ---------------------------------------------------------------------

    def _owner(self, design: Design) -> tuple[uuid.UUID, uuid.UUID]:
        return self._ids.users[design.owner], self._ids.workspaces[design.workspace]

    async def create_design(self, design: Design) -> uuid.UUID:
        user_id, workspace_id = self._owner(design)
        response = await self._request(
            "POST",
            f"{self._settings.canvas_url}/api/v1/documents",
            user_id=user_id,
            workspace_id=workspace_id,
        )
        return self._id_of(response)

    async def name_design(self, design: Design, document: uuid.UUID) -> None:
        user_id, workspace_id = self._owner(design)
        await self._request(
            "PATCH",
            f"{self._settings.canvas_url}/api/v1/documents/{document}",
            user_id=user_id,
            workspace_id=workspace_id,
            json={"name": design.name},
        )

    async def join(self, design: Design, document: uuid.UUID) -> None:
        """Open the owner's socket to Canvas and join the design.

        A retry after a half-open socket must not leave two connected, so any client already
        held for this design is closed first, and a client that fails to join is closed too.
        """
        await self._close(document)
        user_id, workspace_id = self._owner(design)
        token = await self._tokens.token(user_id, workspace_id)
        client = socketio.AsyncClient(reconnection=False, logger=_QUIET, engineio_logger=_QUIET)
        try:
            await client.connect(
                self._settings.canvas_url,
                namespaces=[NAMESPACE],
                socketio_path="canvas/socket.io",
                auth={"token": token},
                transports=["websocket"],
                wait_timeout=10,
            )
            ack = await client.call("join_document", str(document), namespace=NAMESPACE, timeout=10)
        except (socketio.exceptions.SocketIOError, OSError, TimeoutError):
            self._tokens.invalidate(user_id, workspace_id)  # a refused handshake is a bad token
            await _disconnect(client)
            raise WriteFailed(status=None, outcome_unknown=True) from None
        if not (isinstance(ack, dict) and ack.get("ok") is True):
            await _disconnect(client)
            problem = ack.get("problem") if isinstance(ack, dict) else None
            status = problem.get("status") if isinstance(problem, dict) else None
            raise WriteFailed(status=status, outcome_unknown=False)
        self._joined[document] = _Joined(client, user_id, workspace_id)

    async def cursor(self, document: uuid.UUID, at: tuple[float, float] | None) -> None:
        joined = self._socket(document)
        pointer = None if at is None else {"x": at[0], "y": at[1]}
        try:
            await joined.client.emit(
                "awareness_update",
                (str(document), {"cursor": pointer, "selection": []}),
                namespace=NAMESPACE,
            )
        except (socketio.exceptions.SocketIOError, OSError):
            raise WriteFailed(status=None, outcome_unknown=True) from None

    async def shape(self, document: uuid.UUID, update: bytes) -> None:
        joined = self._socket(document)
        try:
            ack = await joined.client.call(
                "sync_update", (str(document), update), namespace=NAMESPACE, timeout=30
            )
        except (socketio.exceptions.SocketIOError, OSError, TimeoutError):
            raise WriteFailed(status=None, outcome_unknown=True) from None
        if not (isinstance(ack, dict) and ack.get("ok") is True):
            problem = ack.get("problem") if isinstance(ack, dict) else None
            status = problem.get("status") if isinstance(problem, dict) else None
            raise WriteFailed(status=status, outcome_unknown=status is None or status >= 500)

    async def leave(self, document: uuid.UUID) -> None:
        await self._close(document)

    def _socket(self, document: uuid.UUID) -> _Joined:
        joined = self._joined.get(document)
        if joined is None:
            raise WriteFailed(status=None, outcome_unknown=False)
        return joined

    async def _close(self, document: uuid.UUID) -> None:
        joined = self._joined.pop(document, None)
        if joined is not None:
            await _disconnect(joined.client)


async def _disconnect(client: socketio.AsyncClient) -> None:
    try:
        await client.disconnect()
    except (socketio.exceptions.SocketIOError, OSError):
        _log.debug("closing a socket that was already gone")
