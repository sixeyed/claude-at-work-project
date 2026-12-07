"""`DEMO_MODE` in the deploy scripts (gh-50, Req 1 and 14; plan Task 4).

`demo_enabled` and `demo_helm_args` in `scripts/lib/common.sh`, run under `/bin/bash` (3.2 on
macOS) as a subprocess with an environment built from nothing, so no developer's `DEMO_MODE`
or `NAMESPACE` reaches it; and the real `deploy.sh`, with fakes for every tool it reaches.
Nothing here touches the network or Docker.

gh-52 (plan Task 5, decision 19): `preview_seed_demo` is gone — the `demo` component resets the
stores itself when it starts — and so are its two tests. `deploy.sh infra` carries the demo
flag too, since the `demo` client and Secret live in the deps chart, and `deploy.sh app` checks
the `demo` image only in demo mode.
"""

from __future__ import annotations

import hashlib
import shutil
import subprocess
from pathlib import Path

import pytest

REPO = Path(__file__).resolve().parents[5]
BASH = "/bin/bash"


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


# --- deploy.sh really uses them ------------------------------------------------
#
# The helpers above could be defined and never called. These run the real `scripts/deploy.sh`
# with fakes for every tool it reaches, all appending to one log so order can be read.

# Writes `seed-v999.tar.gz` and its matching `.sha256` into the `--dir` it is given.
FAKE_GH = f"""#!/bin/bash
while [ $# -gt 0 ]; do
  [ "$1" = "--dir" ] && dir="$2"
  shift
done
mkdir -p "$dir"
printf '%s' 'a fake seed package' >"$dir/seed-v999.tar.gz"
printf '%s  seed-v999.tar.gz\\n' '{hashlib.sha256(b"a fake seed package").hexdigest()}' >"$dir/seed-v999.tar.gz.sha256"
"""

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
    # A demo preview builds the `demo` image, which downloads the seed package first (gh-52
    # decision 24). `gh` is the tool that does it, so the fake writes a package and its checksum.
    gh = bindir / "gh"
    gh.write_text(FAKE_GH)
    gh.chmod(0o755)
    try:
        return _deploy(tmp_path, bindir, "preview", "up", BRANCH="demo-wiring", **env)
    finally:
        for leftover in (REPO / "build" / "seed").glob("seed-v999.*"):
            leftover.unlink()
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


def _deps_upgrades(calls: list[str]) -> list[str]:
    return [
        c for c in calls if c.startswith("helm ") and " upgrade " in c and "collabhub-deps" in c
    ]


def _demo_builds(calls: list[str]) -> list[str]:
    # Trailing space: `docker buildx imagetools inspect` (deploy.sh's image check) is not a build.
    return [c for c in calls if c.startswith("docker build ") and "collabhub/demo:" in c]


def test_a_demo_preview_installs_both_charts_in_demo_mode_and_seeds_nothing(tmp_path: Path) -> None:
    """gh-52 decision 19: the `demo` component resets the stores when it starts, so the host
    no longer seeds after the install (it would race the component for the seed lock). The
    demo client and Secret live in the deps chart, so both charts carry the switch, and the
    `demo` image is built."""
    done, calls = _preview_up(tmp_path, DEMO_MODE="1", SEED_VERSION="999")

    assert done.returncode == 0, done.stderr + "\n".join(calls)
    app, deps = _upgrades(calls), _deps_upgrades(calls)
    assert app, calls
    assert deps, calls
    assert "--set demo.enabled=true" in app[-1]
    assert "--set demo.enabled=true" in deps[-1]
    assert not [c for c in calls if c.startswith("seed.sh ")]
    assert len(_demo_builds(calls)) == 1


def test_an_ordinary_preview_up_installs_the_app_and_does_not_seed(tmp_path: Path) -> None:
    done, calls = _preview_up(tmp_path)

    assert done.returncode == 0, done.stderr + "\n".join(calls)
    # The positive: both releases were installed, without the demo flag, and the images built.
    app, deps = _upgrades(calls), _deps_upgrades(calls)
    assert app, calls
    assert deps, calls
    assert "demo.enabled" not in app[-1]
    assert "demo.enabled" not in deps[-1]
    assert [c for c in calls if c.startswith("docker build")]
    assert _demo_builds(calls) == []
    assert not [c for c in calls if c.startswith("seed.sh ")]


def test_deploy_infra_sets_demo_enabled_only_when_DEMO_MODE_is_on(tmp_path: Path) -> None:  # noqa: N802
    bindir = _fakes(tmp_path, "helm", "kubectl", "docker", "curl")

    off, off_calls = _deploy(tmp_path, bindir, "infra")
    on, on_calls = _deploy(tmp_path, bindir, "infra", DEMO_MODE="1")

    assert off.returncode == 0, off.stderr
    assert on.returncode == 0, on.stderr
    # The deps release is installed in both runs: the positive for the absence.
    assert len(_deps_upgrades(off_calls)) == 1, off_calls
    assert len(_deps_upgrades(on_calls)) == 1, on_calls
    assert "demo.enabled" not in _deps_upgrades(off_calls)[0]
    assert "--set demo.enabled=true" in _deps_upgrades(on_calls)[0]


def test_deploy_app_checks_the_demo_image_only_in_demo_mode(tmp_path: Path) -> None:
    bindir = _fakes(tmp_path, "helm", "kubectl", "docker", "curl")

    off, off_calls = _deploy(tmp_path, bindir, "app")
    on, on_calls = _deploy(tmp_path, bindir, "app", DEMO_MODE="1")

    def inspected(calls: list[str]) -> list[str]:
        return [c for c in calls if c.startswith("docker buildx imagetools inspect")]

    assert off.returncode == 0, off.stderr
    assert on.returncode == 0, on.stderr
    assert len(inspected(off_calls)) == 6  # the six components, as before
    assert not [c for c in inspected(off_calls) if "collabhub/demo:" in c]
    assert len(inspected(on_calls)) == 7
    assert len([c for c in inspected(on_calls) if "collabhub/demo:" in c]) == 1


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
