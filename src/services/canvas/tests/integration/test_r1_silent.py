"""Canvas with an R1 that accepts the connection and never answers (gh-52, Req 15; plan Task 2).

Every authenticated request reads the denylist from R1; a silent one must cost about the 1 s of
`shared.cache_client`'s timeout, not redis-py's default 5 s, and the request must go through (the
denylist fails open, Conventions §5.2). The status is asserted beside the time, so a build that
times out and then answers 500 fails too.
"""

from __future__ import annotations

import httpx

from testkit.apps import asgi_client
from testkit.silent import silent_redis, timed

WITHIN = 3  # seconds: one R1 timeout of 1 s, with room for the request around it


async def test_an_ordinary_read_answers_within_3_seconds_when_r1_is_silent(
    app_settings, tokens, engine, ada: dict[str, str]
) -> None:
    from canvas.main import create_app

    async with silent_redis() as silent:
        settings = app_settings.model_copy(update={"redis_cache_url": silent})
        async with asgi_client(create_app(settings, key_source=tokens.key_source())) as client:
            resp, elapsed = await timed(client.get("/api/v1/documents", headers=ada))

    assert isinstance(resp, httpx.Response)
    assert resp.status_code == 200, resp.text
    assert elapsed < WITHIN, elapsed
