"""Canvas service entry point.

`create_app` builds everything from a `Settings` object and hangs it on
`app.state`, so a test can point an app at a throwaway database without patching
module globals. Like Asset, Canvas verifies tokens against Auth's published JWKS
(Conventions §5.1); tests pass a `StaticKeySource`.

What exists is the REST half of docs/design/03-canvas-service.md §3.1 that
designs need to be created, listed, opened and renamed (`routers/documents.py`),
and the Socket.IO `/canvas` namespace that relays Yjs updates between everyone
with a design open (`realtime.py`). `create_app` still returns a plain `FastAPI`
— the integration tests that need no socket drive it over `httpx.ASGITransport`,
and `python -m canvas.openapi` builds the document from it — and
`build_asgi_app` wraps it for the server that actually listens.
"""

from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

import redis.asyncio as aioredis
import socketio
from fastapi import FastAPI

from canvas.db import build_engine, build_sessions
from canvas.realtime import SOCKETIO_PATH, RealtimeContext, build_server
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


def build_asgi_app(settings: Settings, *, key_source: KeySource | None = None):
    """The app the server actually runs: Socket.IO wrapping FastAPI.

    **Constructed with `other_asgi_app` and nothing else, deliberately.**
    `socketio.ASGIApp` handles the `lifespan` scope itself and only delegates it
    down when it was given neither `on_startup` nor `on_shutdown`. Adding either
    would silently stop `create_app`'s lifespan running, leaking a connection pool
    and a Redis client per process with no error anywhere. Anything the socket layer
    needs at startup belongs in the FastAPI lifespan underneath.

    Engine.io is served at `/canvas/socket.io`, because Messaging owns `/socket.io`
    on the one origin. Everything that is not that path falls through to FastAPI, so
    `/health/live` and the REST routes answer as before.
    """
    app = create_app(settings, key_source=key_source)
    context = RealtimeContext(
        settings=settings, sessions=app.state.sessions, security=app.state.security
    )
    sio = build_server(context)
    return socketio.ASGIApp(sio, other_asgi_app=app, socketio_path=SOCKETIO_PATH)


def asgi_factory():
    """Uvicorn entry point: `uvicorn canvas.main:asgi_factory --factory`.

    One factory, not one live and one dead — `app_factory` is gone rather than left
    beside this, so nothing can start a process with no socket server in it.
    """
    return build_asgi_app(Settings())
