"""`seed replay <package>`: what it refuses before it touches anything (gh-52, plan Task 3,
decision 33).

The command is the component's entry point. It reads its environment, and a bad or missing
setting is exit 2 naming the variable — as `seed reset` refuses — before the package is read or
any store opened. The package path here does not exist, so a build that read it first would
fail with `FileNotFoundError` instead of returning 2.

At red `main(["replay", …])` is argparse's `SystemExit: 2, invalid choice: 'replay'`; the tests
expect a *returned* 2 and the variable's name, so they fail.
"""

from __future__ import annotations

import dataclasses
from pathlib import Path

import pytest
from seed.cli import main

GOOD = {
    "DEMO_MODE": "1",
    "DEMO_CYCLE_HOURS": "6",
    "APP_ORIGIN": "http://demo.example",
    "AUTH_INTERNAL_URL": "http://collabhub-auth:8000",
    "MESSAGING_INTERNAL_URL": "http://collabhub-messaging:8000",
    "CANVAS_INTERNAL_URL": "http://collabhub-canvas:8000",
    "DEMO_SERVICE_CLIENT_ID": "demo",
    "DEMO_SERVICE_CLIENT_SECRET": "a-secret",
    "DEMO_PORT": "8000",
    "AUTH_POSTGRES_DSN": "postgresql+asyncpg://a",
    "MESSAGING_POSTGRES_DSN": "postgresql+asyncpg://m",
    "CANVAS_POSTGRES_DSN": "postgresql+asyncpg://c",
    "ASSET_POSTGRES_DSN": "postgresql+asyncpg://s",
    "REDIS_CACHE_URL": "redis://r/0",
    "REDIS_STREAMS_URL": "redis://r/2",
    "ELASTICSEARCH_URL": "http://es:9200",
    "OBJECT_STORE_ENDPOINT": "http://garage:3900",
    "OBJECT_STORE_ACCESS_KEY": "key",
    "OBJECT_STORE_SECRET_KEY": "secret",
}
NOWHERE = "/nonexistent/seed.tar.gz"


@pytest.fixture
def environment(monkeypatch):
    """A clean environment holding only `GOOD`: nothing from the developer's shell leaks in."""
    for name in (*GOOD, "DEMO_OPENING_DAYS", "OBJECT_STORE_BUCKET"):
        monkeypatch.delenv(name, raising=False)
    for name, value in GOOD.items():
        monkeypatch.setenv(name, value)
    return monkeypatch


def refuses(argv: list[str], capsys) -> tuple[int, str]:
    code = main(argv)
    return code, capsys.readouterr().err


def test_without_DEMO_MODE_it_refuses_before_touching_anything(environment, capsys) -> None:  # noqa: N802
    environment.delenv("DEMO_MODE")

    code, err = refuses(["replay", NOWHERE], capsys)

    assert code == 2
    assert "DEMO_MODE" in err
    assert not Path(NOWHERE).exists()


@pytest.mark.parametrize("hours", ["0", "-1", "six"])
def test_a_bad_cycle_length_is_refused(environment, capsys, hours: str) -> None:
    from seed.replay.command import replay_settings

    environment.setenv("DEMO_CYCLE_HOURS", hours)

    code, err = refuses(["replay", NOWHERE], capsys)

    assert code == 2
    assert "DEMO_CYCLE_HOURS" in err
    with pytest.raises(ValueError, match="DEMO_CYCLE_HOURS"):
        replay_settings({**GOOD, "DEMO_CYCLE_HOURS": hours})


def test_a_fractional_cycle_length_is_accepted_and_six_hours_is_the_default() -> None:
    from seed.replay.command import replay_settings

    short = replay_settings({**GOOD, "DEMO_CYCLE_HOURS": "0.5"})
    unset = replay_settings({k: v for k, v in GOOD.items() if k != "DEMO_CYCLE_HOURS"})

    # Field names and units are the code-writer's; the values are the plan's, in hours or seconds.
    assert any(v in (0.5, 1800) for v in dataclasses.asdict(short).values())
    assert any(v in (6, 21600) for v in dataclasses.asdict(unset).values())


def test_a_missing_client_secret_is_refused(environment, capsys) -> None:
    from seed.replay.command import replay_settings

    environment.delenv("DEMO_SERVICE_CLIENT_SECRET")

    code, err = refuses(["replay", NOWHERE], capsys)

    assert code == 2
    assert "DEMO_SERVICE_CLIENT_SECRET" in err
    with pytest.raises(ValueError, match="DEMO_SERVICE_CLIENT_SECRET"):
        replay_settings({k: v for k, v in GOOD.items() if k != "DEMO_SERVICE_CLIENT_SECRET"})
    # The positive: with it, the settings are read.
    assert replay_settings(GOOD) is not None
