"""A Redis that accepts every connection and never answers (gh-52, Req 15).

An unreachable R1 is the easy case: the connection is refused at once. The one that stalls a
request is a server that takes the connection and says nothing — a paused container, a firewall
that drops. `silent_redis()` is that, without a container: a listening socket that never reads or
writes, so a client with no socket timeout waits on it for as long as its own default allows.

`timed()` runs a call under a hard 30-second ceiling and says how long it took, so a test can
assert "within 3 seconds" and a build with no timeout fails on the bound, not by hanging the run.
"""

from __future__ import annotations

import asyncio
import time
from collections.abc import AsyncIterator, Awaitable
from contextlib import asynccontextmanager

#: The most a call under `timed` may take before the test is failed outright.
CEILING_SECONDS = 30


@asynccontextmanager
async def silent_redis() -> AsyncIterator[str]:
    """Yield `redis://127.0.0.1:<port>/0` for a server that holds every connection open."""
    held: list[asyncio.StreamWriter] = []

    async def hold(_reader: asyncio.StreamReader, writer: asyncio.StreamWriter) -> None:
        held.append(writer)

    server = await asyncio.start_server(hold, "127.0.0.1", 0)
    port = server.sockets[0].getsockname()[1]
    try:
        yield f"redis://127.0.0.1:{port}/0"
    finally:
        server.close()
        for writer in held:
            writer.close()
        await server.wait_closed()


async def timed[T](call: Awaitable[T]) -> tuple[T, float]:
    """Await `call` for at most `CEILING_SECONDS`; return its result and the seconds it took."""
    started = time.monotonic()
    result = await asyncio.wait_for(call, CEILING_SECONDS)
    return result, time.monotonic() - started
