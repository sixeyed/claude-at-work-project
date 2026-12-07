"""Which failed writes can have changed something (gh-52, plan Task 3, decision 37).

`as_write_failed` turns an httpx error or a non-2xx response into the runner's `WriteFailed`.
A failure before anything was sent — no connection, no pool slot, a 4xx the server refused —
is known not to have applied. Any other transport error, or a 5xx, may have been applied, so a
create is not retried after it (a retry could post a second copy). The two tests are each
other's positive. Built on httpx's own types, with no I/O.

Every test needs `seed.replay.writer`, imported at the top, so the red for the file is
`ModuleNotFoundError: No module named 'seed.replay'`.
"""

from __future__ import annotations

import httpx
import pytest
from seed.replay.writer import as_write_failed


@pytest.mark.parametrize(
    ("error", "status"),
    [
        (httpx.ConnectError("refused"), None),
        (httpx.ConnectTimeout("slow"), None),
        (httpx.PoolTimeout("busy"), None),
        (httpx.Response(404), 404),
        (httpx.Response(401), 401),
        (httpx.Response(422), 422),
    ],
    ids=["connect", "connect-timeout", "pool", "404", "401", "422"],
)
def test_a_failure_before_anything_was_sent_is_known_not_applied(error, status) -> None:
    failed = as_write_failed(error)

    assert failed.outcome_unknown is False
    assert failed.status == status


@pytest.mark.parametrize(
    ("error", "status"),
    [
        (httpx.ReadTimeout("slow"), None),
        (httpx.ReadError("reset"), None),
        (httpx.RemoteProtocolError("hung up"), None),
        (httpx.WriteError("broken pipe"), None),
        (httpx.Response(500), 500),
        (httpx.Response(503), 503),
    ],
    ids=["read-timeout", "read-error", "remote-protocol", "write-error", "500", "503"],
)
def test_a_failure_after_the_request_was_sent_is_unknown(error, status) -> None:
    failed = as_write_failed(error)

    assert failed.outcome_unknown is True
    assert failed.status == status
