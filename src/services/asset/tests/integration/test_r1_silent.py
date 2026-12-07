"""Asset with an R1 that accepts the connection and never answers (gh-52, Req 15; plan Task 2).

Asset has no user read route, so the request is `POST /api/v1/assets/upload-url`. Every
authenticated request reads the denylist from R1; a silent one must cost about the 1 s of
`shared.cache_client`'s timeout, not redis-py's default 5 s, and the request must go through (the
denylist fails open, Conventions §5.2). The status is asserted beside the time, so a build that
times out and then answers 500 fails too.
"""

from __future__ import annotations

from testkit.silent import silent_redis, timed

WITHIN = 3  # seconds: one R1 timeout of 1 s, with room for the request around it


async def test_an_ordinary_request_answers_within_3_seconds_when_r1_is_silent(
    client_for, ada: dict[str, str]
) -> None:
    body = {
        "fileName": "diagram.png",
        "contentType": "image/png",
        "sizeBytes": 1000,
        "purpose": "attachment",
    }
    async with silent_redis() as silent, client_for(redis_cache_url=silent) as client:
        resp, elapsed = await timed(
            client.post("/api/v1/assets/upload-url", json=body, headers=ada)
        )

    assert resp.status_code == 201, resp.text
    assert elapsed < WITHIN, elapsed
