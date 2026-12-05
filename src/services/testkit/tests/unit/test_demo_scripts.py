"""`DEMO_MODE` in the deploy scripts (gh-50, Req 1 and 14; plan Task 4).

`demo_enabled` and `demo_helm_args` in `scripts/lib/common.sh`, and `preview_seed_demo` in
`scripts/lib/preview.sh`, each run under `/bin/bash` (3.2 on macOS) as a subprocess with an
environment built from nothing, so no developer's `DEMO_MODE` or `NAMESPACE` reaches it.
Neither bash nor the fake `seed.sh` touches the network or Docker.

Until the functions exist each test fails on its own `command not found`.
"""

from __future__ import annotations

import subprocess
from pathlib import Path

import pytest

REPO = Path(__file__).resolve().parents[5]
BASH = "/bin/bash"

# Records what it was run with: its arguments on the first line, and the two variables the
# real seed.sh reads (`NAMESPACE` to port-forward from, `APP_ORIGIN` for the design links).
FAKE_SEED = """#!/bin/bash
printf '%s\\n' "$*" >"$FAKE_SEED_LOG"
printf 'NAMESPACE=%s\\n' "${NAMESPACE-unset}" >>"$FAKE_SEED_LOG"
printf 'APP_ORIGIN=%s\\n' "${APP_ORIGIN-unset}" >>"$FAKE_SEED_LOG"
"""


def _run(tmp_path: Path, snippet: str, **env: str) -> subprocess.CompletedProcess[str]:
    script = (
        "set -u; . scripts/lib/common.sh; "
        "[ ! -f scripts/lib/preview.sh ] || . scripts/lib/preview.sh; " + snippet
    )
    full = {"PATH": "/usr/bin:/bin", "HOME": str(tmp_path), "IMAGE_TAG": "t", **env}
    done = subprocess.run(  # noqa: S603 — argv is the test's own: /bin/bash and literals
        [BASH, "-c", script],
        env=full,
        cwd=REPO,
        text=True,
        capture_output=True,
        check=False,
        timeout=30,
    )
    # 127 is a function that isn't there — the red this file is waiting on.
    assert done.returncode != 127, f"missing: {done.stderr.strip()}"
    return done


def _fake_seed(tmp_path: Path) -> tuple[Path, Path]:
    fake = tmp_path / "seed.sh"
    fake.write_text(FAKE_SEED)
    fake.chmod(0o755)
    log = tmp_path / "seed.log"
    log.touch()
    return fake, log


@pytest.mark.parametrize("value", ["1", "true"])
def test_DEMO_MODE_on_adds_the_helm_flag(tmp_path: Path, value: str) -> None:  # noqa: N802
    flag = _run(tmp_path, "demo_helm_args", DEMO_MODE=value)
    enabled = _run(tmp_path, "demo_enabled", DEMO_MODE=value)

    assert flag.returncode == 0, flag.stderr
    assert flag.stdout.splitlines() == ["--set", "demo.enabled=true"]
    assert enabled.returncode == 0, enabled.stderr


@pytest.mark.parametrize("env", [{}, {"DEMO_MODE": ""}, {"DEMO_MODE": "0"}, {"DEMO_MODE": "false"}])
def test_unset_empty_0_and_false_add_nothing(tmp_path: Path, env: dict[str, str]) -> None:
    flag = _run(tmp_path, "demo_helm_args", **env)
    enabled = _run(tmp_path, "demo_enabled", **env)
    # The positive: the same call with the switch on does add the flag.
    on = _run(tmp_path, "demo_helm_args", DEMO_MODE="1")

    assert flag.returncode == 0, flag.stderr
    assert flag.stdout == ""
    assert enabled.returncode == 1
    assert enabled.stderr == ""  # off is an answer, not an error
    assert on.stdout != ""


@pytest.mark.parametrize("value", ["yes", "on", "2", "enabled"])
def test_any_other_value_is_refused(tmp_path: Path, value: str) -> None:
    flag = _run(tmp_path, "demo_helm_args", DEMO_MODE=value)
    enabled = _run(tmp_path, "demo_enabled", DEMO_MODE=value)

    for refused in (flag, enabled):
        assert refused.returncode != 0
        assert refused.stdout == ""
        assert "DEMO_MODE" in refused.stderr
        assert value in refused.stderr


def test_a_demo_preview_seeds_with_demo_and_force(tmp_path: Path) -> None:
    """`NAMESPACE` and `APP_ORIGIN` are shell variables of the caller, not exported: the
    function passes them to the seed script itself."""
    fake, log = _fake_seed(tmp_path)

    done = _run(
        tmp_path,
        f"NAMESPACE=preview-x; APP_ORIGIN=https://x.example; SEED_SH={fake}; preview_seed_demo",
        DEMO_MODE="1",
        FAKE_SEED_LOG=str(log),
    )

    assert done.returncode == 0, done.stderr
    assert log.read_text().splitlines() == [
        "--target k3d --demo --force",
        "NAMESPACE=preview-x",
        "APP_ORIGIN=https://x.example",
    ]


@pytest.mark.parametrize("env", [{}, {"DEMO_MODE": "0"}, {"DEMO_MODE": "false"}])
def test_an_ordinary_preview_does_not_seed(tmp_path: Path, env: dict[str, str]) -> None:
    fake, log = _fake_seed(tmp_path)

    done = _run(
        tmp_path,
        f"NAMESPACE=preview-x; APP_ORIGIN=https://x.example; SEED_SH={fake}; preview_seed_demo",
        FAKE_SEED_LOG=str(log),
        **env,
    )
    assert done.returncode == 0, done.stderr
    assert log.read_text() == ""  # the seed script was never run

    # The positive: the same call with the switch on runs the script.
    seeded = _run(
        tmp_path,
        f"NAMESPACE=preview-x; APP_ORIGIN=https://x.example; SEED_SH={fake}; preview_seed_demo",
        FAKE_SEED_LOG=str(log),
        DEMO_MODE="1",
    )

    assert seeded.returncode == 0, seeded.stderr
    assert log.read_text().splitlines()[0] == "--target k3d --demo --force"
