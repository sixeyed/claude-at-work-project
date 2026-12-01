"""The Socket.IO ack helpers every real-time service shares (Conventions §6).

No design doc defines an error shape for a socket acknowledgement; Conventions §4.2
stops at HTTP. This is it: deliberately the same Problem Details body a REST call
would have returned — less `instance` and `traceId`, which a socket has no use for —
under a key named for what it is. Messaging and Canvas both use these, so the SPA has
one error vocabulary for every socket.

**Acknowledged handlers never raise.** A raising Socket.IO handler drops the client's
acknowledgement callback and the browser waits forever. `acked` converts a
`ProblemException` into an error ack instead, and anything unexpected into a 500-shaped
one. `connect` is the deliberate exception: raising `ConnectionRefusedError` is how it
refuses a handshake.
"""

from __future__ import annotations

import logging
from functools import wraps
from typing import Any
from urllib.parse import parse_qs

from shared.problems import ProblemException, problem_body

_log = logging.getLogger("collabhub.realtime")


def ok_ack(data: Any = None) -> dict[str, Any]:
    return {"ok": True} if data is None else {"ok": True, "data": data}


def problem_ack(exc: ProblemException) -> dict[str, Any]:
    # No `instance` and no `traceId`: a socket handler has no request path, and
    # an invented trace id correlates with nothing.
    return {"ok": False, "problem": problem_body(exc)}


def acked(handler):
    """Turn a `ProblemException` into an error ack rather than a lost callback.

    Socket.IO swallows an exception from a handler, and the client's callback is
    simply never invoked — so a bug that would be a 500 over HTTP is a hung
    spinner here. Anything unexpected becomes a generic 500-shaped ack and goes
    to the log, exactly as `install_problem_handlers` does for HTTP.
    """

    @wraps(handler)
    async def wrapper(*args: Any, **kwargs: Any) -> dict[str, Any]:
        try:
            return await handler(*args, **kwargs)
        except ProblemException as exc:
            return problem_ack(exc)
        # BLE001: this wrapper is the last line before the socket, and its whole
        # job is that nothing escapes it as an unhandled event error.
        except Exception:  # noqa: BLE001
            _log.exception("unhandled error in socket handler %s", handler.__name__)
            return problem_ack(ProblemException(500))

    return wrapper


def handshake_token(environ: dict[str, Any], auth: dict[str, Any] | None) -> str | None:
    """The handshake token, from the `auth` payload or the query string.

    Conventions §6 allows both. The `auth` payload is what the SPA sends; the
    query-string fallback is for clients that cannot set it, and it is worth
    remembering that a query string ends up in access logs — which is why it is
    the fallback and not the primary.
    """
    if auth and auth.get("token"):
        return str(auth["token"])

    query = parse_qs(environ.get("QUERY_STRING", ""))
    values = query.get("access_token")
    return values[0] if values else None
