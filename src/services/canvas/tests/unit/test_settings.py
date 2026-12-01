"""Canvas's settings and the socket app they build (issue Req 15; plan decisions 3, 5, 10).

Built from `Settings` as `test_app.py` does. `build_asgi_app` is imported inside its test,
so the settings tests run at red and only that one names the missing export.
"""

from __future__ import annotations

from canvas.settings import Settings


def _settings(**overrides: object) -> Settings:
    return Settings(
        postgres_dsn="postgresql+asyncpg://collabhub:collabhub@postgres:5432/collabhub_canvas",
        redis_cache_url="redis://redis-cache:6379/0",
        redis_realtime_url="redis://redis-rt:6379/0",
        auth_issuer="http://localhost:8001",
        auth_jwks_url="http://auth:8000/.well-known/jwks.json",
        **overrides,  # type: ignore[arg-type]
    )


def test_ping_defaults_are_python_socketios() -> None:
    settings = _settings()

    assert settings.canvas_socket_ping_interval_seconds == 25
    assert settings.canvas_socket_ping_timeout_seconds == 20


def test_the_ping_is_configurable() -> None:
    settings = _settings(
        canvas_socket_ping_interval_seconds=2, canvas_socket_ping_timeout_seconds=3
    )

    assert settings.canvas_socket_ping_interval_seconds == 2
    assert settings.canvas_socket_ping_timeout_seconds == 3


def test_the_snapshot_interval_setting_is_gone() -> None:
    assert not hasattr(_settings(), "canvas_snapshot_interval_seconds")
    # The count trigger stays: only the timer was dropped.
    assert _settings().canvas_snapshot_every_updates == 200


def test_the_backplane_is_canvass_own() -> None:
    from canvas.main import build_asgi_app

    asgi = build_asgi_app(_settings())

    assert asgi.engineio_path == "/canvas/socket.io/"
    assert asgi.engineio_server.manager.channel == "canvas"
    assert asgi.engineio_server.eio.max_http_buffer_size == 2_097_152
    assert asgi.engineio_server.eio.transports == ["websocket"]
