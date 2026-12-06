"""`scripts/seed.sh --reset`, and what the loader is given (gh-51, plan Task 4, decisions 22, 31).

The real script runs under `/bin/bash` (3.2 on macOS), as `test_demo_scripts.py` runs
`deploy.sh`, with a `PATH` holding only fakes: a `kubectl` that records its arguments and
answers `get secret … -o jsonpath={.data.KEY}` with a fixed value, a `uv` that records what
the script would have run and the environment it was run with, and a `sleep` that does not
sleep. The package is a real file with its `.sha256`. Nothing touches the network or Docker.
"""

from __future__ import annotations

import hashlib
import shutil
import subprocess
from pathlib import Path

import pytest

REPO = Path(__file__).resolve().parents[5]
BASH = "/bin/bash"

FAKE_KUBECTL = """#!/bin/bash
printf '%s\\n' "$*" >>"$FAKE_KUBECTL_LOG"
case "$*" in
  *"get secret"*)
    last=${@: -1}
    key=${last##*.data.}
    key=${key%\\}*}
    case "$key" in
      POSTGRES_DSN) value='postgresql+asyncpg://u:p@postgres:5432/db' ;;
      OBJECT_STORE_ACCESS_KEY) value=AK ;;
      OBJECT_STORE_SECRET_KEY) value=SK ;;
      *) value="value-of-$key" ;;
    esac
    printf '%s' "$value" | base64
    ;;
esac
"""
FAKE_UV = """#!/bin/bash
{
  printf 'ARGV=%s\\n' "$*"
  for name in DEMO_MODE REDIS_CACHE_URL REDIS_STREAMS_URL ELASTICSEARCH_URL \\
      OBJECT_STORE_ENDPOINT OBJECT_STORE_ACCESS_KEY OBJECT_STORE_SECRET_KEY \\
      ASSET_POSTGRES_DSN AUTH_POSTGRES_DSN; do
    printf '%s=%s\\n' "$name" "${!name-unset}"
  done
} >"$FAKE_UV_LOG"
"""
FAKE_SLEEP = "#!/bin/bash\nexit 0\n"
# `shasum -a 256 FILE`, which Linux runners may not have: the same answer from `sha256sum`.
FAKE_SHASUM = '#!/bin/bash\nshift 2\nexec sha256sum "$@"\n'


class Run:
    def __init__(self, done: subprocess.CompletedProcess[str], uv_log: Path, kubectl_log: Path):
        self.done = done
        self.uv_log = uv_log
        self.kubectl_log = kubectl_log

    @property
    def uv(self) -> dict[str, str]:
        """What the fake `uv` recorded, `NAME=value` by name; empty if it never ran."""
        if not self.uv_log.exists():
            return {}
        pairs = (line.split("=", 1) for line in self.uv_log.read_text().splitlines())
        return dict(pairs)  # type: ignore[arg-type]

    @property
    def forwards(self) -> list[str]:
        if not self.kubectl_log.exists():
            return []
        return [
            line for line in self.kubectl_log.read_text().splitlines() if "port-forward" in line
        ]


def _seed(tmp_path: Path, *args: str, **env: str) -> Run:
    bindir = tmp_path / "fakebin"
    bindir.mkdir()
    fakes = [("kubectl", FAKE_KUBECTL), ("uv", FAKE_UV), ("sleep", FAKE_SLEEP)]
    if not shutil.which("shasum"):  # Linux runners: the same answer from `sha256sum`
        fakes.append(("shasum", FAKE_SHASUM))
    for name, body in fakes:
        fake = bindir / name
        fake.write_text(body)
        fake.chmod(0o755)
    tools = ("bash", "dirname", "cut", "sed", "base64", "mkdir", "cat", "tr", "basename")
    for tool in (*tools, "sha256sum", "shasum"):
        found = shutil.which(tool)
        if found:
            (bindir / tool).symlink_to(found)

    package = tmp_path / "seed-v1.tar.gz"
    package.write_bytes(b"a package")
    digest = hashlib.sha256(package.read_bytes()).hexdigest()
    (tmp_path / "seed-v1.tar.gz.sha256").write_text(f"{digest}  seed-v1.tar.gz\n")

    uv_log, kubectl_log = tmp_path / "uv.log", tmp_path / "kubectl.log"
    full = {
        "PATH": str(bindir),
        "HOME": str(tmp_path),
        "IMAGE_TAG": "t",
        "NAMESPACE": "preview-x",
        "APP_ORIGIN": "https://x.example",
        "FAKE_UV_LOG": str(uv_log),
        "FAKE_KUBECTL_LOG": str(kubectl_log),
        **env,
    }
    done = subprocess.run(  # noqa: S603 — argv is the test's own: /bin/bash and literals
        [BASH, "scripts/seed.sh", "--target", "k3d", "--package", str(package), *args],
        env=full,
        cwd=REPO,
        text=True,
        capture_output=True,
        check=False,
        timeout=60,
    )
    return Run(done, uv_log, kubectl_log)


def _package(tmp_path: Path) -> str:
    return str(tmp_path / "seed-v1.tar.gz")


def test_reset_on_k3d_runs_seed_reset_with_every_store(tmp_path: Path) -> None:
    ran = _seed(tmp_path, "--reset", DEMO_MODE="1")

    assert ran.done.returncode == 0, ran.done.stderr
    assert ran.uv["ARGV"] == f"run --all-packages seed reset {_package(tmp_path)}"
    assert ran.uv["DEMO_MODE"] == "1"
    assert ran.uv["REDIS_CACHE_URL"] == "redis://localhost:56380/0"
    assert ran.uv["REDIS_STREAMS_URL"] == "redis://localhost:56379/0"
    assert ran.uv["ELASTICSEARCH_URL"] == "http://localhost:59200"
    assert ran.uv["OBJECT_STORE_ENDPOINT"] == "http://localhost:53900"
    assert ran.uv["OBJECT_STORE_ACCESS_KEY"] == "AK"
    assert ran.uv["OBJECT_STORE_SECRET_KEY"] == "SK"
    # The Asset DSN names the in-cluster host; the reset reaches it through the forward.
    assert ran.uv["ASSET_POSTGRES_DSN"] == "postgresql+asyncpg://u:p@localhost:55432/db"
    forwarded = " | ".join(ran.forwards)
    for service, ports in (
        ("svc/postgres", "55432:5432"),
        ("svc/redis-streams", "56379:6379"),
        ("svc/elasticsearch", "59200:9200"),
        ("svc/redis-cache", "56380:6379"),
        ("svc/garage", "53900:3900"),
    ):
        assert f"{service} {ports}" in forwarded, forwarded


def test_reset_passes_DEMO_MODE_through_and_never_makes_it_up(tmp_path: Path) -> None:  # noqa: N802
    """The positive half is the test above (`DEMO_MODE=1`): unset in, unset out."""
    ran = _seed(tmp_path, "--reset")

    assert ran.done.returncode == 0, ran.done.stderr
    assert ran.uv["ARGV"] == f"run --all-packages seed reset {_package(tmp_path)}"
    assert ran.uv["DEMO_MODE"] == "unset"


def test_load_on_k3d_gives_the_loader_elasticsearch_and_no_reset_stores(tmp_path: Path) -> None:
    ran = _seed(tmp_path)

    assert ran.done.returncode == 0, ran.done.stderr
    assert ran.uv["ARGV"] == f"run --all-packages seed load {_package(tmp_path)}"
    assert ran.uv["ELASTICSEARCH_URL"] == "http://localhost:59200"
    forwarded = " | ".join(ran.forwards)
    assert "svc/elasticsearch 59200:9200" in forwarded  # the positive: Elasticsearch is forwarded
    assert "svc/redis-cache" not in forwarded
    assert "svc/garage" not in forwarded


@pytest.mark.parametrize("other", ["--force", "--demo"])
@pytest.mark.parametrize("reset_first", [True, False])
def test_reset_with_force_or_demo_is_refused(tmp_path: Path, other: str, reset_first: bool) -> None:
    args = ("--reset", other) if reset_first else (other, "--reset")

    ran = _seed(tmp_path, *args, DEMO_MODE="1")

    assert ran.done.returncode != 0
    assert "--reset" in ran.done.stderr
    assert other in ran.done.stderr
    assert ran.uv == {}  # `uv` never ran
