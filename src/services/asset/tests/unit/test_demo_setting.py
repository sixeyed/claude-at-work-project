"""`DEMO_MODE` is a setting on Asset (issue Req 1; plan Task 1, decision 13)."""

from __future__ import annotations

import pytest

from asset.settings import Settings


def _settings() -> Settings:
    return Settings(
        postgres_dsn="postgresql+asyncpg://collabhub:collabhub@postgres:5432/collabhub_asset",
        redis_cache_url="redis://redis-cache:6379/0",
        redis_streams_url="redis://redis-streams:6379/0",
        auth_issuer="http://localhost:8001",
        auth_jwks_url="http://auth:8000/.well-known/jwks.json",
        object_store_endpoint="http://garage:3900",
        object_store_public_endpoint="http://localhost:3900",
    )


def test_demo_mode_defaults_to_false(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("DEMO_MODE", raising=False)

    assert _settings().demo_mode is False


def test_demo_mode_reads_DEMO_MODE(monkeypatch: pytest.MonkeyPatch) -> None:  # noqa: N802
    monkeypatch.setenv("DEMO_MODE", "1")
    assert _settings().demo_mode is True

    monkeypatch.setenv("DEMO_MODE", "0")
    assert _settings().demo_mode is False
