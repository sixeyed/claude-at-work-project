"""The Canvas app is wired: its OpenAPI document, CORS, and who may call a route.

Built from settings like `test_health.py`; nothing here touches a database, so a
request that needs a user is refused before any SQL.
"""

from __future__ import annotations

import uuid

import httpx
import pytest

from canvas.main import create_app
from canvas.settings import Settings

ORIGIN = "http://localhost:5173"


def _settings(**overrides: object) -> Settings:
    return Settings(
        postgres_dsn="postgresql+asyncpg://collabhub:collabhub@postgres:5432/collabhub_canvas",
        redis_cache_url="redis://redis-cache:6379/0",
        redis_realtime_url="redis://redis-rt:6379/0",
        auth_issuer="http://localhost:8001",
        auth_jwks_url="http://auth:8000/.well-known/jwks.json",
        **overrides,  # type: ignore[arg-type]
    )


def _client(settings: Settings) -> httpx.AsyncClient:
    return httpx.AsyncClient(
        transport=httpx.ASGITransport(app=create_app(settings)), base_url="http://test"
    )


def test_the_openapi_document_describes_the_four_routes() -> None:
    from canvas.openapi import document

    doc = document()

    assert {"get", "post"} <= set(doc["paths"]["/api/v1/documents"])
    assert {"get", "patch"} <= set(doc["paths"]["/api/v1/documents/{document_id}"])
    response = doc["components"]["schemas"]["DocumentResponse"]
    assert set(response["properties"]) == {
        "id",
        "name",
        "ownerId",
        "createdAt",
        "updatedAt",
        "myRole",
    }


async def test_cors_is_installed_from_settings() -> None:
    preflight = {"Access-Control-Request-Method": "GET"}
    async with _client(_settings(cors_allowed_origins=[ORIGIN])) as client:
        allowed = await client.options("/api/v1/documents", headers={"Origin": ORIGIN, **preflight})
        refused = await client.options(
            "/api/v1/documents", headers={"Origin": "http://elsewhere.test", **preflight}
        )

    assert allowed.headers.get("access-control-allow-origin") == ORIGIN
    assert "access-control-allow-origin" not in refused.headers


@pytest.mark.parametrize(
    ("method", "path", "body"),
    [
        ("POST", "/api/v1/documents", None),
        ("GET", "/api/v1/documents", None),
        ("GET", f"/api/v1/documents/{uuid.uuid4()}", None),
        ("PATCH", f"/api/v1/documents/{uuid.uuid4()}", {"name": "x"}),
    ],
)
async def test_every_route_needs_a_user_token(method: str, path: str, body: dict | None) -> None:
    async with _client(_settings()) as client:
        response = await client.request(method, path, json=body)

    assert response.status_code == 401
    assert response.headers["content-type"].startswith("application/problem+json")
