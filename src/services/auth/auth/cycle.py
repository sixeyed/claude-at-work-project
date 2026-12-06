"""The demo cycle (D59): which run of the demo a visitor's SPA is looking at.

`seed reset` writes a new UUID v7 here, last, once it has emptied and reloaded every store.
The SPA reads it from `GET /auth/config` and starts again when it changes. The key lives in
R1, so a reset's own flush of R1 removes the old one before the new one is written.
"""

from __future__ import annotations

from redis.asyncio import Redis
from redis.exceptions import RedisError

DEMO_CYCLE_KEY = "demo:cycle"


async def read_cycle(redis: Redis) -> str | None:
    """The current cycle, or None when there is none or R1 cannot be reached.

    Fails open, like the token denylist (Conventions §5.2): a page load never fails because
    the cache is down, and the SPA treats null as "no news".
    """
    try:
        value = await redis.get(DEMO_CYCLE_KEY)
    except RedisError:
        return None
    return value or None
