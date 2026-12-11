"""`scripts/build.sh demo` and a bare build (gh-52, plan Task 5, decision 24).

The real script runs under `/bin/bash` (3.2 on macOS) with a `PATH` holding only fakes: a
`docker` that records its arguments, a `git` that answers `rev-parse`, and a `gh` that writes
`seed-v999.tar.gz` and its `.sha256` into the `--dir` it is given and records that it ran.
Nothing touches the network or Docker. The package lands where the real script puts it —
`build/seed/` under the repo, which is ignored — so the test removes `seed-v999.*` before and
after, or a leftover would make the script skip its download.

Until `build.sh` knows `demo`, each positive fails on `unknown component 'demo'`.
"""

from __future__ import annotations

import hashlib
import shutil
import subprocess
from collections.abc import Iterator
from pathlib import Path

import pytest

REPO = Path(__file__).resolve().parents[5]
BASH = "/bin/bash"
PACKAGES = REPO / "build" / "seed"
PACKAGE_BYTES = b"a fake seed package"
GOOD = hashlib.sha256(PACKAGE_BYTES).hexdigest()
WRONG = "0" * 64
FAKE_DOCKER = '#!/bin/bash\nprintf \'%s\\n\' "$*" >>"$FAKE_DOCKER_LOG"\n'
FAKE_GIT = "#!/bin/bash\necho 0123456789abcdef\n"
# Writes the package and its checksum into the `--dir` it is given, and records the call.
FAKE_GH = """#!/bin/bash
printf '%s\\n' "$*" >>"$FAKE_GH_LOG"
while [ $# -gt 0 ]; do
  [ "$1" = "--dir" ] && dir="$2"
  shift
done
mkdir -p "$dir"
printf '%s' 'a fake seed package' >"$dir/seed-v999.tar.gz"
printf '%s  seed-v999.tar.gz\\n' "$FAKE_DIGEST" >"$dir/seed-v999.tar.gz.sha256"
"""
# `shasum -a 256 FILE`, which Linux runners may not have: the same answer from `sha256sum`.
FAKE_SHASUM = '#!/bin/bash\nshift 2\nexec sha256sum "$@"\n'


@pytest.fixture(autouse=True)
def no_package_left() -> Iterator[None]:
    def clean() -> None:
        for leftover in PACKAGES.glob("seed-v999.*"):
            leftover.unlink()

    clean()
    yield
    clean()


class Built:
    def __init__(self, done: subprocess.CompletedProcess[str], docker: Path, gh: Path) -> None:
        self.done = done
        self._docker, self._gh = docker, gh

    @property
    def docker(self) -> list[str]:
        return self._docker.read_text().splitlines() if self._docker.exists() else []

    @property
    def builds(self) -> list[str]:
        return [c for c in self.docker if c.startswith("build ")]

    @property
    def gh(self) -> list[str]:
        return self._gh.read_text().splitlines() if self._gh.exists() else []


def build(tmp_path: Path, *args: str, digest: str = GOOD, **env: str) -> Built:
    bindir = tmp_path / "fakebin"
    bindir.mkdir(exist_ok=True)
    fakes = {"docker": FAKE_DOCKER, "git": FAKE_GIT, "gh": FAKE_GH}
    if not shutil.which("shasum"):
        fakes["shasum"] = FAKE_SHASUM
    for name, body in fakes.items():
        fake = bindir / name
        fake.write_text(body)
        fake.chmod(0o755)
    for tool in ("bash", "dirname", "tr", "sed", "cat", "basename", "mkdir", "cut", "rm",
                 "sha256sum", "shasum", "head", "tail", "grep", "awk", "wc", "uname", "date"):  # fmt: skip
        found = shutil.which(tool)
        if found and not (bindir / tool).exists():
            (bindir / tool).symlink_to(found)
    docker, gh = tmp_path / "docker.log", tmp_path / "gh.log"
    docker.write_text("")
    gh.write_text("")
    full = {
        "PATH": str(bindir),
        "HOME": str(tmp_path),
        "IMAGE_TAG": "t",
        "IMAGE_REGISTRY": "",
        "SEED_VERSION": "999",
        "FAKE_DOCKER_LOG": str(docker),
        "FAKE_GH_LOG": str(gh),
        "FAKE_DIGEST": digest,
        **env,
    }
    done = subprocess.run(  # noqa: S603 — argv is the test's own: /bin/bash and literals
        [BASH, "scripts/build.sh", *args],
        env=full,
        cwd=REPO,
        text=True,
        capture_output=True,
        check=False,
        timeout=60,
    )
    return Built(done, docker, gh)


def test_build_demo_fetches_the_package_and_passes_it_to_the_image(tmp_path: Path) -> None:
    built = build(tmp_path, "demo")

    assert built.done.returncode == 0, built.done.stderr
    assert len(built.gh) == 1
    assert "seed-v999" in built.gh[0]
    (call,) = built.builds
    assert "docker/demo/Dockerfile" in call
    assert "--build-arg SEED_PACKAGE=build/seed/seed-v999.tar.gz" in call
    assert "--tag collabhub/demo:t" in call
    assert (PACKAGES / "seed-v999.tar.gz").read_bytes() == PACKAGE_BYTES


def test_a_package_with_a_bad_checksum_is_refused_before_docker_runs(tmp_path: Path) -> None:
    refused = build(tmp_path, "demo", digest=WRONG)

    assert refused.done.returncode != 0
    assert "checksum mismatch" in refused.done.stderr  # seed.sh's own words
    assert refused.builds == []

    # The positive: the matching checksum builds, so the refusal was the checksum's.
    for leftover in PACKAGES.glob("seed-v999.*"):
        leftover.unlink()
    (tmp_path / "again").mkdir()
    accepted = build(tmp_path / "again", "demo", digest=GOOD)
    assert accepted.done.returncode == 0, accepted.done.stderr
    assert len(accepted.builds) == 1
    assert "collabhub/demo:t" in accepted.builds[0]


def test_a_bare_build_adds_demo_only_in_demo_mode(tmp_path: Path) -> None:
    (tmp_path / "ordinary").mkdir()
    (tmp_path / "demo").mkdir()

    ordinary = build(tmp_path / "ordinary")
    demo = build(tmp_path / "demo", DEMO_MODE="1")

    assert ordinary.done.returncode == 0, ordinary.done.stderr
    assert demo.done.returncode == 0, demo.done.stderr
    assert len(ordinary.builds) == 6  # the six components, as before
    assert ordinary.gh == []  # no release download for an ordinary build
    assert not [c for c in ordinary.builds if "collabhub/demo:" in c]
    assert len(demo.builds) == 7
    assert len([c for c in demo.builds if "collabhub/demo:" in c]) == 1
    assert len(demo.gh) == 1


def test_the_frontend_is_built_with_its_version_the_image_tag(tmp_path: Path) -> None:
    """The SPA shows the version it was built as; Vite inlines it, so it is a build arg."""
    built = build(tmp_path, "frontend", IMAGE_TAG="v0.3.0")

    assert built.done.returncode == 0, built.done.stderr
    (call,) = built.builds
    assert "--build-arg VITE_APP_VERSION=v0.3.0" in call


def test_only_the_frontend_gets_the_version_arg(tmp_path: Path) -> None:
    built = build(tmp_path, "auth")

    assert built.done.returncode == 0, built.done.stderr
    (call,) = built.builds
    assert "VITE_APP_VERSION" not in call


def test_every_image_names_the_repo_it_was_built_from(tmp_path: Path) -> None:
    """ghcr.io links a package to its repo by this label, and a package pushed from that repo's
    workflow may only be written by it once linked."""
    built = build(tmp_path, DEMO_MODE="1")

    assert built.done.returncode == 0, built.done.stderr
    assert len(built.builds) == 7
    for call in built.builds:
        assert (
            "--label org.opencontainers.image.source=https://github.com/sixeyed/claude-at-work-project"
            in call
        ), call
