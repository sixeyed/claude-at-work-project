"""The component's `/status` and `/healthz` (gh-52, Req 14; plan Task 3, decision 32).

Served through httpx's `ASGITransport`, so no socket opens. `status_app` shows a live `Status`
object — the runner mutates it as the cycle goes — and `/healthz` follows `alive()`.

Every test needs `seed.replay.status`, imported at the top, so the red for the file is
`ModuleNotFoundError: No module named 'seed.replay'`.
"""

from __future__ import annotations

from datetime import UTC, datetime

import httpx
from seed.replay.status import Status, status_app

STARTED = datetime(2026, 12, 5, 12, 0, 0, tzinfo=UTC)
LAST = datetime(2026, 12, 5, 12, 3, 20, tzinfo=UTC)


def client(status: Status, alive=lambda: True) -> httpx.AsyncClient:
    return httpx.AsyncClient(
        transport=httpx.ASGITransport(app=status_app(status, alive)), base_url="http://demo"
    )


def instant(value: str) -> datetime:
    return datetime.fromisoformat(value)


async def test_status_reports_the_cycle() -> None:
    status = Status(cycle_id="c1", cycle_started_at=STARTED, posted=0, total=0, last_posted_at=None)
    async with client(status) as http:
        before = await http.get("/status")
        status.total, status.posted, status.last_posted_at = 40, 12, LAST
        during = await http.get("/status")

    assert before.status_code == 200
    assert before.json().keys() == {"cycleId", "cycleStartedAt", "posted", "total", "lastPostedAt"}
    assert before.json()["cycleId"] == "c1"
    assert instant(before.json()["cycleStartedAt"]) == STARTED
    assert before.json()["lastPostedAt"] is None  # nothing posted yet
    assert (before.json()["posted"], before.json()["total"]) == (0, 0)
    assert (during.json()["posted"], during.json()["total"]) == (12, 40)
    assert instant(during.json()["lastPostedAt"]) == LAST
    assert instant(during.json()["lastPostedAt"]).utcoffset().total_seconds() == 0
    assert status.as_json() == during.json()


async def test_status_before_the_first_cycle_is_all_nulls_and_zeros() -> None:
    status = Status(cycle_id=None, cycle_started_at=None, posted=0, total=0, last_posted_at=None)
    async with client(status) as http:
        resp = await http.get("/status")

    assert resp.json() == {
        "cycleId": None,
        "cycleStartedAt": None,
        "posted": 0,
        "total": 0,
        "lastPostedAt": None,
    }


async def test_healthz_is_200_while_the_loop_lives_and_503_after() -> None:
    status = Status(cycle_id="c1", cycle_started_at=STARTED, posted=0, total=0, last_posted_at=None)
    loop = {"alive": True}
    async with client(status, alive=lambda: loop["alive"]) as http:
        up = await http.get("/healthz")
        loop["alive"] = False
        down = await http.get("/healthz")
        still_reports = await http.get("/status")  # a dead loop does not hide the last status

    assert up.status_code == 200
    assert up.json() == {"status": "ok"}
    assert down.status_code == 503
    assert still_reports.status_code == 200
