"""`DEMO_MODE` in the deploy scripts (gh-50, Req 1 and 14; plan Task 4).

`demo_enabled` and `demo_helm_args` in `scripts/lib/common.sh`, and `preview_seed_demo` in
`scripts/lib/preview.sh`, each run under `/bin/bash` (3.2 on macOS) as a subprocess with an
environment built from nothing, so no developer's `DEMO_MODE` or `NAMESPACE` reaches it.
Neither bash nor the fake `seed.sh` touches the network or Docker.

Until the functions exist each test fails on its own `command not found`.
"""

from __future__ import annotations

import shutil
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
printf 'DEMO_MODE=%s\\n' "${DEMO_MODE-unset}" >>"$FAKE_SEED_LOG"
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


# --- deploy.sh really uses them ------------------------------------------------
#
# The helpers above could be defined and never called. These run the real `scripts/deploy.sh`
# with fakes for every tool it reaches, all appending to one log so order can be read.

FAKE_LOGGER = """#!/bin/bash
printf '%s %s\\n' "$(basename "$0")" "$*" >>"$FAKE_LOG"
"""
# `k3d cluster get` must succeed (the cluster "exists"); every other fake just records.
FAKE_SEED_LOGGING = """#!/bin/bash
printf 'seed.sh %s\\n' "$*" >>"$FAKE_LOG"
"""


def _fakes(tmp_path: Path, *names: str) -> Path:
    bindir = tmp_path / "fakebin"
    bindir.mkdir(exist_ok=True)
    for name in names:
        fake = bindir / name
        fake.write_text(FAKE_LOGGER)
        fake.chmod(0o755)
    for tool in (
        "bash",
        "dirname",
        "git",
        "tr",
        "sed",
        "cat",
        "basename",
        "sleep",
        "rm",
        "mkdir",
        "ps",
        "shasum",
        "sha1sum",
        "wc",
        "awk",
        "grep",
        "head",
        "tail",
        "kill",
        "date",
        "uname",
        "mktemp",
        "cut",
        "nohup",
    ):
        found = shutil.which(tool)
        if found and not (bindir / tool).exists():
            (bindir / tool).symlink_to(found)
    return bindir


def _deploy(
    tmp_path: Path, bindir: Path, *args: str, **env: str
) -> tuple[subprocess.CompletedProcess[str], list[str]]:
    log = tmp_path / "all.log"
    log.write_text("")  # each run starts with an empty record
    out = tmp_path / "deploy.out"
    err = tmp_path / "deploy.err"
    seed = tmp_path / "seed-fake.sh"
    seed.write_text(FAKE_SEED_LOGGING)
    seed.chmod(0o755)
    full = {
        "PATH": str(bindir),
        "HOME": str(tmp_path),
        "IMAGE_TAG": "t",
        "FAKE_LOG": str(log),
        "SEED_SH": str(seed),
        "PREVIEW_STATE_ROOT": str(tmp_path / "state"),
        **env,
    }
    # Output goes to files, not pipes: a tunnel the run leaves behind would hold a pipe open.
    with out.open("w") as out_file, err.open("w") as err_file:
        done = subprocess.run(  # noqa: S603 — argv is the test's own: /bin/bash and literals
            [BASH, "scripts/deploy.sh", *args],
            env=full,
            cwd=REPO,
            text=True,
            stdout=out_file,
            stderr=err_file,
            check=False,
            timeout=60,
        )
    result = subprocess.CompletedProcess(
        done.args, done.returncode, out.read_text(), err.read_text()
    )
    return result, log.read_text().splitlines()


def _upgrades(calls: list[str]) -> list[str]:
    return [c for c in calls if c.startswith("helm ") and " upgrade " in c and "collabhub " in c]


def test_deploy_app_sets_demo_enabled_only_when_DEMO_MODE_is_on(tmp_path: Path) -> None:  # noqa: N802
    bindir = _fakes(tmp_path, "helm", "kubectl", "docker", "curl")

    off, off_calls = _deploy(tmp_path, bindir, "app")
    on, on_calls = _deploy(tmp_path, bindir, "app", DEMO_MODE="1")

    assert off.returncode == 0, off.stderr
    assert on.returncode == 0, on.stderr
    # The app chart's release is installed in both runs: the positive for the absence.
    assert len(_upgrades(off_calls)) == 1, off_calls
    assert len(_upgrades(on_calls)) == 1, on_calls
    assert "demo.enabled" not in _upgrades(off_calls)[0]
    assert "--set demo.enabled=true" in _upgrades(on_calls)[0]


def test_deploy_app_refuses_a_bad_DEMO_MODE_before_installing(tmp_path: Path) -> None:  # noqa: N802
    bindir = _fakes(tmp_path, "helm", "kubectl", "docker", "curl")

    done, calls = _deploy(tmp_path, bindir, "app", DEMO_MODE="yes")

    assert done.returncode != 0
    assert "DEMO_MODE" in done.stderr
    assert _upgrades(calls) == []


def _preview_up(tmp_path: Path, **env: str) -> tuple[subprocess.CompletedProcess[str], list[str]]:
    # `cloudflared` is the real tool's stand-in from the preview tests, trimmed: it prints the
    # banner a quick tunnel prints, then stays up. `k3d cluster get` succeeding says the
    # cluster exists; the build script's `docker` is a recorder.
    bindir = _fakes(tmp_path, "helm", "kubectl", "docker", "curl", "k3d")
    tunnel = bindir / "cloudflared"
    tunnel.write_text(
        "#!/bin/bash\n"
        'echo "2026-10-15T10:00:01Z INF |  https://fake-$$-tunnel.trycloudflare.com  |" >&2\n'
        "while :; do sleep 1; done\n"
    )
    tunnel.chmod(0o755)
    try:
        return _deploy(tmp_path, bindir, "preview", "up", BRANCH="demo-wiring", **env)
    finally:
        # Stop the tunnels the run started: the fake never exits by itself.
        subprocess.run(  # noqa: S603 — argv is the test's own: /bin/bash and literals
            [BASH, "scripts/deploy.sh", "preview", "down"],
            env={
                "PATH": str(bindir),
                "HOME": str(tmp_path),
                "IMAGE_TAG": "t",
                "FAKE_LOG": str(tmp_path / "down.log"),
                "BRANCH": "demo-wiring",
                "PREVIEW_STATE_ROOT": str(tmp_path / "state"),
            },
            cwd=REPO,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
            check=False,
            timeout=60,
        )


def test_preview_up_seeds_with_demo_after_the_app_is_installed(tmp_path: Path) -> None:
    done, calls = _preview_up(tmp_path, DEMO_MODE="1")

    assert done.returncode == 0, done.stderr + "\n".join(calls)
    upgrades = _upgrades(calls)
    assert upgrades, calls
    assert "--set demo.enabled=true" in upgrades[-1]
    seeds = [i for i, c in enumerate(calls) if c.startswith("seed.sh ")]
    assert [calls[i] for i in seeds] == ["seed.sh --target k3d --reset"], calls
    # Seeded after the app release went in, not before: the Messaging pod must be there.
    assert seeds[0] > calls.index(upgrades[-1])


def test_an_ordinary_preview_up_installs_the_app_and_does_not_seed(tmp_path: Path) -> None:
    done, calls = _preview_up(tmp_path)

    assert done.returncode == 0, done.stderr + "\n".join(calls)
    # The positive: the app release was installed, without the demo flag.
    upgrades = _upgrades(calls)
    assert upgrades, calls
    assert "demo.enabled" not in upgrades[-1]
    assert not [c for c in calls if c.startswith("seed.sh ")]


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


def test_a_demo_preview_resets(tmp_path: Path) -> None:
    """`NAMESPACE`, `APP_ORIGIN` and `DEMO_MODE` are shell variables of the caller, not
    exported (gh-51 decision 32): the function passes them to the seed script itself, and
    `seed reset` refuses without `DEMO_MODE`."""
    fake, log = _fake_seed(tmp_path)

    done = _run(
        tmp_path,
        f"NAMESPACE=preview-x; APP_ORIGIN=https://x.example; SEED_SH={fake}; preview_seed_demo",
        DEMO_MODE="1",
        FAKE_SEED_LOG=str(log),
    )

    assert done.returncode == 0, done.stderr
    assert log.read_text().splitlines() == [
        "--target k3d --reset",
        "NAMESPACE=preview-x",
        "APP_ORIGIN=https://x.example",
        "DEMO_MODE=1",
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
    assert log.read_text().splitlines()[0] == "--target k3d --reset"
