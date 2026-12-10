"""The component's `/status` and `/healthz`, served on its own port inside the cluster (D60).

No Service and no ingress rule reach it; a person uses `kubectl port-forward`. `Status` is the
runner's live record of the cycle in progress, so the route shows it as it changes.
"""

from __future__ import annotations

from collections.abc import Callable
from dataclasses import dataclass
from datetime import UTC, datetime

from fastapi import FastAPI
from fastapi.responses import JSONResponse


def _iso(when: datetime | None) -> str | None:
    return when.astimezone(UTC).isoformat() if when is not None else None


@dataclass
class Status:
    cycle_id: str | None
    cycle_started_at: datetime | None
    posted: int = 0
    total: int = 0
    last_posted_at: datetime | None = None

    def as_json(self) -> dict:
        return {
            "cycleId": self.cycle_id,
            "cycleStartedAt": _iso(self.cycle_started_at),
            "posted": self.posted,
            "total": self.total,
            "lastPostedAt": _iso(self.last_posted_at),
        }


def status_app(status: Status, alive: Callable[[], bool]) -> FastAPI:
    """`GET /status` is the live `Status`; `GET /healthz` is 200 while `alive()`, else 503."""
    app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)

    @app.get("/status")
    async def read_status() -> dict:
        return status.as_json()

    @app.get("/healthz")
    async def healthz() -> JSONResponse:
        if alive():
            return JSONResponse({"status": "ok"})
        return JSONResponse({"status": "stopped"}, status_code=503)

    return app
