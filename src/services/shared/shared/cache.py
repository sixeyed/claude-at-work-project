"""R1's client: one second to connect, one second to answer, no retries (Conventions §5.2).

The token denylist fails open when R1 is unreachable. That is only as good as how fast
"unreachable" is decided: redis-py's own default is a 5-second socket timeout, so an R1
that accepts a connection and never answers made every request that reads it wait about
five seconds before failing open. One second makes the fail-open (and the 503 on the
sensitive operations) fast.

No `retry` is passed, so the connection retries nothing and a silent R1 costs one second,
not several. `shared.jobs.JobQueue.from_url` does the same for R3.
"""

from __future__ import annotations

import redis.asyncio as aioredis

R1_TIMEOUT_SECONDS = 1.0


def cache_client(url: str) -> aioredis.Redis:
    """The R1 (cache and token denylist) client every service builds from its URL."""
    return aioredis.from_url(
        url,
        decode_responses=True,
        socket_connect_timeout=R1_TIMEOUT_SECONDS,
        socket_timeout=R1_TIMEOUT_SECONDS,
    )
