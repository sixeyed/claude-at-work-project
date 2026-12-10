"""Messaging with an R1 that accepts the connection and never answers (gh-52, Req 15; plan Task 2).

Every authenticated request reads the denylist from R1. With a socket timeout of redis-py's own
default that read costs about 5 s; with `shared.cache_client`'s 1 s it costs about 1 s and the
request goes through (the denylist fails open, Conventions §5.2). The status is asserted beside
the time, so a build that times out and then answers 500 fails too.
"""

from __future__ import annotations

from testkit.silent import silent_redis, timed

WITHIN = 3  # seconds: one R1 timeout of 1 s, with room for the request around it


async def test_an_ordinary_read_answers_within_3_seconds_when_r1_is_silent(
    client_for, ada: dict[str, str]
) -> None:
    async with silent_redis() as silent, client_for(redis_cache_url=silent) as client:
        resp, elapsed = await timed(client.get("/api/v1/channels", headers=ada))

    assert resp.status_code == 200, resp.text
    assert elapsed < WITHIN, elapsed
