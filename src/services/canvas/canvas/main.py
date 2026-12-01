"""Canvas service entry point.

`create_app` builds everything from a `Settings` object and hangs it on
`app.state`, so a test can point an app at a throwaway database without patching
module globals. Like Asset, Canvas verifies tokens against Auth's published JWKS
(Conventions §5.1); tests pass a `StaticKeySource`.

What exists is the REST half of docs/design/03-canvas-service.md §3.1 that
designs need to be created, listed, opened and renamed (`routers/documents.py`).
The Socket.IO `/canvas` namespace is not implemented, and neither storage
strategy from that doc's Open Decisions (D10) has been chosen — nothing here
commits to one.
"""

from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

import redis.asyncio as aioredis
from fastapi import FastAPI

from canvas.db import build_engine, build_sessions
from canvas.routers import documents as document_routes
from canvas.settings import Settings
from shared import (
    Denylist,
    JwksClient,
    KeySource,
    SecurityConfig,
    build_health_router,
    install_cors,
    install_problem_handlers,
    install_security,
    postgres_check,
    redis_check,
)


def create_app(settings: Settings, *, key_source: KeySource | None = None) -> FastAPI:
    """Build the app. `key_source` defaults to Auth's published JWKS."""
    engine = build_engine(settings.postgres_dsn)
    redis_client = aioredis.from_url(settings.redis_cache_url, decode_responses=True)
    keys = key_source or JwksClient(settings.auth_jwks_url)

    @asynccontextmanager
    async def lifespan(app: FastAPI) -> AsyncIterator[None]:
        yield
        # Only close what this function opened; an injected source is the
        # caller's to dispose of.
        if key_source is None and isinstance(keys, JwksClient):
            await keys.aclose()
        await engine.dispose()
        await redis_client.aclose()

    app = FastAPI(title="CollabHub Canvas", version="0.1.0", lifespan=lifespan)

    app.state.settings = settings
    app.state.sessions = build_sessions(engine)
    app.state.denylist = Denylist(redis_client)

    install_cors(app, origins=settings.cors_allowed_origins)
    install_problem_handlers(app)
    install_security(
        app,
        key_source=keys,
        config=SecurityConfig(
            issuer=settings.auth_issuer,
            audience=settings.auth_audience,
            internal_audience=settings.auth_internal_audience,
        ),
        denylist=app.state.denylist,
    )

    app.include_router(
        build_health_router(
            {
                "postgres": postgres_check(settings.postgres_dsn),
                "redis-cache": redis_check(settings.redis_cache_url),
                "redis-realtime": redis_check(settings.redis_realtime_url),
            }
        )
    )
    app.include_router(document_routes.router)
    return app


def app_factory() -> FastAPI:
    """Uvicorn entry point: `uvicorn canvas.main:app_factory --factory`."""
    return create_app(Settings())
