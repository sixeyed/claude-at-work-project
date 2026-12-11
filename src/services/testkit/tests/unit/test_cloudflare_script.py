"""Named tunnels for previews: `scripts/lib/cloudflare.sh` and the named mode of
`scripts/lib/preview.sh` (ch10 plan 04, Tasks 3 and 4).

Each test runs the real bash under `/bin/bash` with an environment built from nothing and
fakes on `PATH`: a `curl` that plays Cloudflare's API from a routes file — and answers any
other URL as a liveness probe — and a `cloudflared` that records what it was started with.
Nothing touches the network.

The fake `curl` records every request: its method and path, its body, its argv, and the
`Authorization` header it was given through `-H @file` or `-H @-`. So a test can say the
token never reached argv, where `ps` would show it.
"""

from __future__ import annotations

import contextlib
import hashlib
import json
import os
import shlex
import signal
import subprocess
import time
from collections.abc import Iterator
from datetime import UTC, datetime, timedelta
from pathlib import Path

import pytest

REPO = Path(__file__).resolve().parents[5]
BASH = "/bin/bash"
API = "https://api.cloudflare.com/client/v4"
TOKEN = "cf-api-token-not-real"
TUNNEL_TOKEN = "tunnel-run-token-not-real"
ACCT, ZONE, DOMAIN = "acct1", "zone1", "example.test"

# Routes: "METHOD<TAB>path regex<TAB>response file", first match wins. The path is what
# follows /client/v4, query included. No match is Cloudflare's failure envelope.
FAKE_CURL = r"""#!/bin/bash
method=GET url="" body="" auth="" header_next=0 write=0
for arg in "$@"; do
    if [ "$header_next" = 1 ]; then
        header_next=0
        case "$arg" in
            @-) auth="$(cat)" ;;
            @*) auth="$(cat "${arg#@}")" ;;
            *) auth="$auth$arg" ;;
        esac
        continue
    fi
    case "$arg" in
        -H | --header) header_next=1 ;;
        --write-out | -w) write=1 ;;
        https://* | http://*) url="$arg" ;;
    esac
done
prev=""
for arg in "$@"; do
    case "$prev" in
        -X | --request) method="$arg" ;;
        -d | --data | --data-raw | --data-binary) body="$arg"; [ "$method" = GET ] && method=POST ;;
    esac
    prev="$arg"
done
case "$url" in
https://api.cloudflare.com/client/v4/*)
    path="${url#https://api.cloudflare.com/client/v4}"
    until mkdir "$FAKE_API_LOG.lock" 2>/dev/null; do sleep 0.01; done
    n=$(( $(wc -l <"$FAKE_API_LOG") + 1 ))
    printf '%s %s\n' "$method" "$path" >>"$FAKE_API_LOG"
    rmdir "$FAKE_API_LOG.lock"
    printf '%s' "$body" >"$FAKE_API_DIR/$n.body"
    printf '%s\n' "$@" >"$FAKE_API_DIR/$n.argv"
    printf '%s' "$auth" >"$FAKE_API_DIR/$n.auth"
    while IFS="$(printf '\t')" read -r m re file; do
        [ "$m" = "$method" ] || continue
        if printf '%s' "$path" | grep -Eq "$re"; then
            cat "$file"
            [ "$write" = 1 ] && printf '200'
            exit 0
        fi
    done <"$FAKE_API_ROUTES"
    printf '{"success":false,"errors":[{"code":7003,"message":"no fake route for %s %s"}],"result":null}' "$method" "$path"
    [ "$write" = 1 ] && printf '404'
    exit 0
    ;;
esac
printf '%s\n' "$url" >>"$FAKE_CURL_ASKED"
code="$(awk -v u="$url" '$1 == u { print $2 }' "$FAKE_CURL_CODES" | tail -n 1)"
code="${code:-200}"
[ "$write" = 1 ] && printf '%s' "$code"
[ "$code" = 000 ] && exit 6
exit 0
"""

FAKE_CLOUDFLARED = """#!/bin/bash
echo $$ >>"$FAKE_CLOUDFLARED_PIDS"
printf '%s\\n' "$*" >>"$FAKE_CLOUDFLARED_ARGS"
printf '%s\\n' "${TUNNEL_TOKEN:-}" >>"$FAKE_CLOUDFLARED_TOKENS"
[ -n "${FAKE_CLOUDFLARED_NO_CONNECT:-}" ] ||
    echo "2026-12-03T10:00:00Z INF Registered tunnel connection" >&2
while :; do sleep 1; done
"""


def _sha6(text: str) -> str:
    return hashlib.sha1(text.encode(), usedforsecurity=False).hexdigest()[:6]


def _iso(ago: timedelta) -> str:
    return (datetime.now(UTC) - ago).strftime("%Y-%m-%dT%H:%M:%S.%fZ")


def ok(result: object) -> dict:
    return {"success": True, "errors": [], "messages": [], "result": result}


def _gone(pid: int) -> bool:
    try:
        os.kill(pid, 0)
    except ProcessLookupError:
        return True
    return False


def _wait_until(condition, seconds: float = 8.0) -> bool:
    deadline = time.monotonic() + seconds
    while time.monotonic() < deadline:
        if condition():
            return True
        time.sleep(0.05)
    return condition()


class Api:
    """The fake Cloudflare: routes in, requests out."""

    def __init__(self, root: Path) -> None:
        self.dir = root / "api"
        self.dir.mkdir()
        self.routes = root / "api-routes"
        self.log = root / "api-log"
        self.routes.touch()
        self.log.touch()
        self._n = 0

    def route(self, method: str, path_re: str, body: dict) -> None:
        self._n += 1
        file = self.dir / f"response-{self._n}.json"
        file.write_text(json.dumps(body))
        with self.routes.open("a") as out:
            out.write(f"{method}\t{path_re}\t{file}\n")

    def requests(self) -> list[dict]:
        seen = []
        for n, line in enumerate(self.log.read_text().splitlines(), start=1):
            method, path = line.split(" ", 1)
            body = (self.dir / f"{n}.body").read_text()
            seen.append(
                {
                    "method": method,
                    "path": path,
                    "body": json.loads(body) if body else None,
                    "argv": (self.dir / f"{n}.argv").read_text(),
                    "auth": (self.dir / f"{n}.auth").read_text(),
                }
            )
        return seen

    def calls(self, method: str) -> list[str]:
        return [r["path"] for r in self.requests() if r["method"] == method]


class Sandbox:
    def __init__(self, root: Path) -> None:
        self.root = root
        self.bin = root / "bin"
        self.bin.mkdir()
        for name, text in (("curl", FAKE_CURL), ("cloudflared", FAKE_CLOUDFLARED)):
            (self.bin / name).write_text(text)
            (self.bin / name).chmod(0o755)
        self.api = Api(root)
        self.files = {
            name: root / f"fake-{name}"
            for name in ("pids", "args", "tokens", "curl-codes", "curl-asked")
        }
        for file in self.files.values():
            file.touch()
        self.state = root / "state"
        self.procs: list[subprocess.Popen[str]] = []

    def env(self, **extra: str) -> dict[str, str]:
        jq = next(
            (
                str(Path(p))
                for p in ("/opt/homebrew/bin", "/usr/local/bin")
                if Path(p, "jq").exists()
            ),
            None,
        )
        path = [str(self.bin), "/usr/bin", "/bin", *([jq] if jq else [])]
        env = {
            "PATH": ":".join(path),
            "HOME": str(self.root),
            "TMPDIR": str(self.root),
            "PREVIEW_STATE_ROOT": str(self.state),
            "CLOUDFLARE_API_TOKEN": TOKEN,
            "CLOUDFLARE_ACCOUNT_ID": ACCT,
            "CLOUDFLARE_ZONE_ID": ZONE,
            "PREVIEW_DOMAIN": DOMAIN,
            "GITHUB_RUN_ID": "4242",
            "FAKE_API_DIR": str(self.api.dir),
            "FAKE_API_ROUTES": str(self.api.routes),
            "FAKE_API_LOG": str(self.api.log),
            "FAKE_CLOUDFLARED_PIDS": str(self.files["pids"]),
            "FAKE_CLOUDFLARED_ARGS": str(self.files["args"]),
            "FAKE_CLOUDFLARED_TOKENS": str(self.files["tokens"]),
            "FAKE_CURL_CODES": str(self.files["curl-codes"]),
            "FAKE_CURL_ASKED": str(self.files["curl-asked"]),
        }
        env.update(extra)
        return {k: v for k, v in env.items() if v != ""}

    def fn(self, snippet: str, **extra: str) -> subprocess.CompletedProcess[str]:
        script = (
            "set -u; . scripts/lib/common.sh; . scripts/lib/preview.sh; "
            "[ ! -f scripts/lib/cloudflare.sh ] || . scripts/lib/cloudflare.sh; " + snippet
        )
        done = subprocess.run(  # noqa: S603 — argv is the test's own
            [BASH, "-c", script],
            env=self.env(**extra),
            cwd=REPO,
            text=True,
            capture_output=True,
            timeout=30,
            check=False,
        )
        assert done.returncode != 127, f"missing: {done.stderr.strip()}"
        return done

    def spawn_cloudflared(self) -> subprocess.Popen[str]:
        proc = subprocess.Popen(  # noqa: S603 — the fake and literals
            [BASH, str(self.bin / "cloudflared"), "tunnel", "--no-autoupdate", "run"],
            env=self.env(),
            text=True,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
        )
        self.procs.append(proc)
        assert _wait_until(lambda: str(proc.pid) in self.files["pids"].read_text().split())
        return proc

    def pids(self) -> list[int]:
        return [int(p) for p in self.files["pids"].read_text().split()]

    def close(self) -> None:
        for pid in self.pids():
            with contextlib.suppress(ProcessLookupError):
                os.kill(pid, signal.SIGKILL)
        for proc in self.procs:
            if proc.poll() is None:
                proc.kill()
            proc.wait(timeout=5)


@pytest.fixture
def sb(tmp_path: Path) -> Iterator[Sandbox]:
    sandbox = Sandbox(tmp_path)
    yield sandbox
    sandbox.close()


def _no_token_in_argv(sb: Sandbox) -> None:
    requests = sb.api.requests()
    assert requests, "no API request was made"
    for request in requests:
        assert TOKEN not in request["argv"], f"token in argv of {request['path']}"
        assert f"Authorization: Bearer {TOKEN}" in request["auth"], request["path"]


TUNNELS = f"^/accounts/{ACCT}/cfd_tunnel"
CNAMES = f"^/zones/{ZONE}/dns_records"


# --- the API calls (Task 3) --------------------------------------------------


def test_create_makes_a_remotely_managed_tunnel(sb: Sandbox) -> None:
    sb.api.route("POST", f"{TUNNELS}$", ok({"id": "t-1", "name": "collabhub-preview-x-1"}))

    done = sb.fn("cf_tunnel_create collabhub-preview-x-1")

    assert done.returncode == 0, done.stderr
    assert done.stdout.strip() == "t-1"
    (request,) = sb.api.requests()
    assert request["method"] == "POST"
    assert request["body"] == {"name": "collabhub-preview-x-1", "config_src": "cloudflare"}
    _no_token_in_argv(sb)


def test_configure_routes_both_hosts_then_404s(sb: Sandbox) -> None:
    sb.api.route("PUT", f"{TUNNELS}/t-1/configurations$", ok({}))

    done = sb.fn("cf_tunnel_configure t-1 app.example.test s3.example.test http://localhost:8080")

    assert done.returncode == 0, done.stderr
    (request,) = sb.api.requests()
    assert request["method"] == "PUT"
    assert request["body"]["config"]["ingress"] == [
        {"hostname": "app.example.test", "service": "http://localhost:8080"},
        {"hostname": "s3.example.test", "service": "http://localhost:8080"},
        {"service": "http_status:404"},
    ]


def test_the_run_token_is_fetched_for_the_tunnel(sb: Sandbox) -> None:
    sb.api.route("GET", f"{TUNNELS}/t-1/token$", ok(TUNNEL_TOKEN))

    done = sb.fn("cf_tunnel_token t-1")

    assert done.returncode == 0, done.stderr
    assert done.stdout.strip() == TUNNEL_TOKEN


def test_dns_upsert_creates_a_proxied_cname_when_there_is_none(sb: Sandbox) -> None:
    sb.api.route("GET", f"{CNAMES}\\?.*name=app\\.example\\.test", ok([]))
    sb.api.route("POST", f"{CNAMES}$", ok({"id": "r-new"}))

    done = sb.fn("cf_dns_upsert app.example.test t-1")

    assert done.returncode == 0, done.stderr
    (body,) = [r["body"] for r in sb.api.requests() if r["method"] == "POST"]
    assert body == {
        "type": "CNAME",
        "name": "app.example.test",
        "content": "t-1.cfargotunnel.com",
        "proxied": True,
    }


def test_dns_upsert_moves_an_existing_cname_to_this_tunnel(sb: Sandbox) -> None:
    """The last `up` owns the hostname: a delivery run's preview hands over to the PR's."""
    sb.api.route(
        "GET",
        f"{CNAMES}\\?.*name=app\\.example\\.test",
        ok([{"id": "r-1", "name": "app.example.test", "content": "t-0.cfargotunnel.com"}]),
    )
    sb.api.route("PUT", f"{CNAMES}/r-1$", ok({"id": "r-1"}))

    done = sb.fn("cf_dns_upsert app.example.test t-1")

    assert done.returncode == 0, done.stderr
    assert sb.api.calls("POST") == []
    (put,) = [r for r in sb.api.requests() if r["method"] == "PUT"]
    assert put["body"]["content"] == "t-1.cfargotunnel.com"
    assert put["body"]["proxied"] is True


@pytest.mark.parametrize(("points_at", "deleted"), [("t-1", True), ("t-2", False)])
def test_dns_delete_only_when_it_still_points_at_this_tunnel(
    sb: Sandbox, points_at: str, deleted: bool
) -> None:
    """A `down` after a newer `up` must leave the newer preview its hostname."""
    sb.api.route(
        "GET",
        f"{CNAMES}\\?.*name=app\\.example\\.test",
        ok([{"id": "r-1", "name": "app.example.test", "content": f"{points_at}.cfargotunnel.com"}]),
    )
    sb.api.route("DELETE", f"{CNAMES}/r-1$", ok({"id": "r-1"}))

    done = sb.fn("cf_dns_delete_if_ours app.example.test t-1")

    assert done.returncode == 0, done.stderr
    assert sb.api.calls("DELETE") == ([f"/zones/{ZONE}/dns_records/r-1"] if deleted else [])


def test_deleting_a_tunnel_clears_its_connections_first(sb: Sandbox) -> None:
    sb.api.route("DELETE", f"{TUNNELS}/t-1/connections$", ok(None))
    sb.api.route("DELETE", f"{TUNNELS}/t-1$", ok({"id": "t-1"}))

    done = sb.fn("cf_tunnel_delete t-1")

    assert done.returncode == 0, done.stderr
    assert sb.api.calls("DELETE") == [
        f"/accounts/{ACCT}/cfd_tunnel/t-1/connections",
        f"/accounts/{ACCT}/cfd_tunnel/t-1",
    ]


def test_the_sweep_deletes_only_old_idle_preview_tunnels(sb: Sandbox) -> None:
    """A hosted runner that ends without `down` leaves its tunnel. Young ones may be
    mid-`up`; connected ones are serving; other names are not ours."""
    old, young = timedelta(hours=2), timedelta(minutes=5)
    live = [{"id": "c-1"}]
    sb.api.route(
        "GET",
        f"{TUNNELS}\\?",
        ok(
            [
                {
                    "id": "a",
                    "name": "collabhub-preview-a-1",
                    "created_at": _iso(old),
                    "connections": [],
                },
                {
                    "id": "b",
                    "name": "collabhub-preview-b-1",
                    "created_at": _iso(young),
                    "connections": [],
                },
                {
                    "id": "c",
                    "name": "collabhub-preview-c-1",
                    "created_at": _iso(old),
                    "connections": live,
                },
                {"id": "o", "name": "other-tunnel", "created_at": _iso(old), "connections": []},
                {
                    "id": "d",
                    "name": "collabhub-preview-d-1",
                    "created_at": _iso(old),
                    "connections": [],
                },
            ]
        ),
    )
    sb.api.route(
        "GET",
        f"{CNAMES}\\?",
        ok(
            [
                {"id": "r-d", "name": "d-collabhub.example.test", "content": "d.cfargotunnel.com"},
                {"id": "r-c", "name": "c-collabhub.example.test", "content": "c.cfargotunnel.com"},
                {"id": "r-x", "name": "www.example.test", "content": "d.cfargotunnel.com"},
            ]
        ),
    )
    for path in ("[ad]/connections", "[ad]", ""):
        sb.api.route("DELETE", f"{TUNNELS}/{path}$" if path else f"{CNAMES}/r-d$", ok(None))

    done = sb.fn("cf_sweep")

    assert done.returncode == 0, done.stderr
    deleted = sb.api.calls("DELETE")
    assert f"/accounts/{ACCT}/cfd_tunnel/a" in deleted
    assert f"/accounts/{ACCT}/cfd_tunnel/d" in deleted
    assert f"/zones/{ZONE}/dns_records/r-d" in deleted
    for kept in ("b", "c", "o"):
        assert f"/accounts/{ACCT}/cfd_tunnel/{kept}" not in deleted
    assert f"/zones/{ZONE}/dns_records/r-x" not in deleted, "only *-collabhub* records"
    assert f"/zones/{ZONE}/dns_records/r-c" not in deleted
    _no_token_in_argv(sb)


def test_an_api_error_dies_with_cloudflares_message(sb: Sandbox) -> None:
    sb.api.route(
        "POST",
        f"{TUNNELS}$",
        {"success": False, "errors": [{"code": 10000, "message": "Authentication error"}]},
    )

    done = sb.fn("cf_tunnel_create collabhub-preview-x-1")

    assert done.returncode == 1
    assert "Authentication error" in done.stderr
    assert TOKEN not in done.stderr + done.stdout


def test_the_token_goes_to_curl_on_stdin(sb: Sandbox) -> None:
    """`-H @-`: the header comes from stdin, so no file ever holds the token."""
    sb.api.route("POST", f"{TUNNELS}$", ok({"id": "t-1"}))

    sb.fn("cf_tunnel_create collabhub-preview-x-1")

    (request,) = sb.api.requests()
    assert "@-" in request["argv"].split("\n")
    holding = [
        p for p in sb.root.rglob("*") if p.is_file() and TOKEN in p.read_text(errors="ignore")
    ]
    assert [p for p in holding if sb.api.dir not in p.parents] == []


@pytest.mark.parametrize("created_at", [None, "2026-12-03T10:00:00+00:00", "yesterday"])
def test_the_sweep_keeps_a_tunnel_whose_age_it_cannot_read(sb: Sandbox, created_at) -> None:
    """Unreadable is young: never deleted, and the sweep carries on (review finding 2)."""
    sb.api.route(
        "GET",
        f"{TUNNELS}\\?",
        ok(
            [
                {
                    "id": "q",
                    "name": "collabhub-preview-q-1",
                    "created_at": created_at,
                    "connections": [],
                },
                {
                    "id": "a",
                    "name": "collabhub-preview-a-1",
                    "created_at": _iso(timedelta(hours=2)),
                    "connections": [],
                },
            ]
        ),
    )
    sb.api.route("GET", f"{CNAMES}\\?", ok([]))
    sb.api.route("DELETE", f"{TUNNELS}/a(/connections)?$", ok(None))

    done = sb.fn("cf_sweep; echo after=$?")

    assert "after=0" in done.stdout, done.stderr
    deleted = sb.api.calls("DELETE")
    assert f"/accounts/{ACCT}/cfd_tunnel/q" not in deleted
    assert f"/accounts/{ACCT}/cfd_tunnel/a" in deleted, "one bad timestamp must not stop the sweep"


def test_a_sweep_that_cannot_read_the_listing_fails_rather_than_sweeping_nothing(
    sb: Sandbox,
) -> None:
    """jq 1.8 once broke the filter and the sweep returned 0, so leftover tunnels piled up
    with nothing said. A filter that errors is a failed sweep, which `up` logs."""
    sb.api.route(
        "GET",
        f"{TUNNELS}\\?",
        ok([{"id": "n", "name": 42, "created_at": _iso(timedelta(hours=2)), "connections": []}]),
    )

    done = sb.fn("cf_sweep; echo after=$?")

    assert "after=0" not in done.stdout
    assert "can't read the tunnel list" in done.stderr


def test_a_failing_sweep_is_logged_and_up_carries_on(sb: Sandbox) -> None:
    """The sweep is housekeeping: a refused listing must not cost a preview."""
    sb.api.route(
        "GET",
        f"{TUNNELS}\\?",
        {"success": False, "errors": [{"code": 9109, "message": "Unauthorized"}]},
    )

    done = sb.fn("preview_sweep; echo carried-on")

    assert "carried-on" in done.stdout
    assert "sweep skipped" in done.stderr
    assert "Unauthorized" in done.stderr


def test_deleting_a_tunnel_that_is_already_gone_is_done(sb: Sandbox) -> None:
    """Another run's sweep may have deleted it while this machine slept (finding 3)."""
    gone = {"success": False, "errors": [{"code": 1003, "message": "Tunnel not found"}]}
    sb.api.route("DELETE", f"{TUNNELS}/t-1/connections$", gone)
    sb.api.route("DELETE", f"{TUNNELS}/t-1$", gone)
    sb.api.route("GET", f"{TUNNELS}/t-1$", gone)

    done = sb.fn("cf_tunnel_delete t-1; echo after=$?")

    assert "after=0" in done.stdout, done.stderr


def test_a_tunnel_that_still_exists_and_will_not_delete_is_an_error(sb: Sandbox) -> None:
    refused = {"success": False, "errors": [{"code": 1022, "message": "has active connections"}]}
    sb.api.route("DELETE", f"{TUNNELS}/t-1/connections$", ok(None))
    sb.api.route("DELETE", f"{TUNNELS}/t-1$", refused)
    sb.api.route("GET", f"{TUNNELS}/t-1$", ok({"id": "t-1", "deleted_at": None}))

    done = sb.fn("cf_tunnel_delete t-1")

    assert done.returncode == 1
    assert "has active connections" in done.stderr


# --- named mode in preview.sh (Task 4) --------------------------------------

BRANCH = "feature/gh-34"
LABEL = "feature-gh-34-collabhub"
NAMESPACE = "preview-feature-gh-34"


def _start_routes(sb: Sandbox) -> None:
    sb.api.route("POST", f"{TUNNELS}$", ok({"id": "t-9"}))
    sb.api.route("PUT", f"{TUNNELS}/t-9/configurations$", ok({}))
    sb.api.route("GET", f"{TUNNELS}/t-9/token$", ok(TUNNEL_TOKEN))
    sb.api.route("GET", f"{CNAMES}\\?", ok([]))
    sb.api.route("POST", f"{CNAMES}$", ok({"id": "r-1"}))


def test_named_start_runs_one_cloudflared_with_the_token_in_its_env(sb: Sandbox) -> None:
    _start_routes(sb)
    directory = sb.state / NAMESPACE

    done = sb.fn(f"preview_start_named {shlex.quote(str(directory))} {shlex.quote(BRANCH)}")

    assert done.returncode == 0, done.stderr
    assert len(sb.pids()) == 1
    assert sb.files["args"].read_text().splitlines() == ["tunnel --no-autoupdate run"]
    assert sb.files["tokens"].read_text().splitlines() == [TUNNEL_TOKEN]
    assert (directory / "mode").read_text().strip() == "named"
    assert (directory / "tunnel.id").read_text().strip() == "t-9"
    assert (directory / "app.url").read_text().strip() == f"https://{LABEL}.{DOMAIN}"
    assert (directory / "s3.url").read_text().strip() == f"https://{LABEL}-s3.{DOMAIN}"
    (create,) = [
        r for r in sb.api.requests() if r["method"] == "POST" and "cfd_tunnel" in r["path"]
    ]
    assert create["body"]["name"] == f"collabhub-{NAMESPACE}-4242"
    cnames = [r["body"]["name"] for r in sb.api.requests() if r["path"].endswith("/dns_records")]
    assert sorted(cnames) == [f"{LABEL}-s3.{DOMAIN}", f"{LABEL}.{DOMAIN}"]
    for file in directory.iterdir():
        text = file.read_text(errors="ignore")
        assert TOKEN not in text, file.name
        assert TUNNEL_TOKEN not in text, file.name


def _named_state(sb: Sandbox, tunnel: str) -> Path:
    directory = sb.state / NAMESPACE
    directory.mkdir(parents=True)
    proc = sb.spawn_cloudflared()
    (directory / "mode").write_text("named\n")
    (directory / "tunnel.id").write_text(f"{tunnel}\n")
    (directory / "tunnel.pid").write_text(f"{proc.pid}\n")
    (directory / "app.url").write_text(f"https://{LABEL}.{DOMAIN}\n")
    (directory / "s3.url").write_text(f"https://{LABEL}-s3.{DOMAIN}\n")
    (directory / "hosts").write_text(f"{LABEL}.{DOMAIN}\n{LABEL}-s3.{DOMAIN}\n")
    return directory


def test_named_liveness_needs_no_token(sb: Sandbox) -> None:
    """The acceptance agent asks `preview url`, and it is never given the token."""
    directory = _named_state(sb, "t-9")
    quoted = shlex.quote(str(directory))
    no_token = {"CLOUDFLARE_API_TOKEN": "", "CLOUDFLARE_ACCOUNT_ID": "", "CLOUDFLARE_ZONE_ID": ""}

    live = sb.fn(f"preview_tunnels_live {quoted}", **no_token)
    sb.files["curl-codes"].write_text(f"https://{LABEL}-s3.{DOMAIN} 530\n")
    dead = sb.fn(f"preview_tunnels_live {quoted}", **no_token)

    assert live.returncode == 0, live.stderr
    assert dead.returncode == 1
    assert sb.api.requests() == []


def test_named_stop_deletes_its_tunnel_and_leaves_a_newer_ones_cnames(sb: Sandbox) -> None:
    """A delivery run's preview ends after the PR's preview has taken the hostnames."""
    directory = _named_state(sb, "t-old")
    (proc,) = sb.procs
    for label in (LABEL, f"{LABEL}-s3"):
        sb.api.route(
            "GET",
            f"{CNAMES}\\?.*name={label}\\.example\\.test",
            ok(
                [
                    {
                        "id": f"r-{label}",
                        "name": f"{label}.{DOMAIN}",
                        "content": "t-new.cfargotunnel.com",
                    }
                ]
            ),
        )
    sb.api.route("DELETE", f"{TUNNELS}/t-old/connections$", ok(None))
    sb.api.route("DELETE", f"{TUNNELS}/t-old$", ok({"id": "t-old"}))

    done = sb.fn(f"preview_stop_named {shlex.quote(str(directory))}")

    assert done.returncode == 0, done.stderr
    # The fake is this test's child: a zombie until reaped, so ask Popen, not kill(0).
    assert _wait_until(lambda: proc.poll() is not None), "cloudflared should be stopped"
    assert sb.api.calls("DELETE") == [
        f"/accounts/{ACCT}/cfd_tunnel/t-old/connections",
        f"/accounts/{ACCT}/cfd_tunnel/t-old",
    ]


def test_a_named_start_that_never_connects_can_still_be_cleaned_up(sb: Sandbox) -> None:
    """The CNAMEs move before cloudflared connects: `down` must find them anyway (finding 1)."""
    _start_routes(sb)
    directory = sb.state / NAMESPACE

    start = sb.fn(
        f"preview_start_named {shlex.quote(str(directory))} {shlex.quote(BRANCH)} 1",
        FAKE_CLOUDFLARED_NO_CONNECT="1",
    )
    assert start.returncode == 1
    sb.api.routes.write_text("")  # `up`'s answers are done; these are `down`'s.
    for label in (LABEL, f"{LABEL}-s3"):
        sb.api.route(
            "GET",
            f"{CNAMES}\\?.*name={label}\\.example\\.test",
            ok(
                [
                    {
                        "id": f"r-{label}",
                        "name": f"{label}.{DOMAIN}",
                        "content": "t-9.cfargotunnel.com",
                    }
                ]
            ),
        )
        sb.api.route("DELETE", f"{CNAMES}/r-{label}$", ok(None))
    sb.api.route("DELETE", f"{TUNNELS}/t-9/connections$", ok(None))
    sb.api.route("DELETE", f"{TUNNELS}/t-9$", ok({"id": "t-9"}))

    stop = sb.fn(f"preview_stop_named {shlex.quote(str(directory))}")

    assert stop.returncode == 0, stop.stderr
    deleted = sb.api.calls("DELETE")
    assert f"/zones/{ZONE}/dns_records/r-{LABEL}" in deleted
    assert f"/zones/{ZONE}/dns_records/r-{LABEL}-s3" in deleted
    assert f"/accounts/{ACCT}/cfd_tunnel/t-9" in deleted


def _deploy_down(sb: Sandbox, **extra: str) -> subprocess.CompletedProcess[str]:
    return subprocess.run(  # noqa: S603 — the repo's own script
        [BASH, "scripts/deploy.sh", "preview", "down"],
        env=sb.env(BRANCH=BRANCH, IMAGE_TAG="t", **extra),
        cwd=REPO,
        text=True,
        capture_output=True,
        timeout=30,
        check=False,
    )


def test_down_carries_on_when_cloudflare_fails(sb: Sandbox) -> None:
    """A Cloudflare error is logged; the namespace and the state still go (finding 3)."""
    directory = _named_state(sb, "t-9")
    sb.api.route(
        "GET", f"{CNAMES}\\?", {"success": False, "errors": [{"code": 10000, "message": "boom"}]}
    )

    done = _deploy_down(sb)

    assert done.returncode == 0, done.stderr
    assert "boom" in done.stderr
    assert not directory.exists()


def test_down_needs_only_the_token_and_ids_not_the_domain(sb: Sandbox) -> None:
    """PREVIEW_DOMAIN names new hostnames; deleting a tunnel needs only the token and ids (finding 5)."""
    _named_state(sb, "t-9")
    sb.api.route("GET", f"{CNAMES}\\?", ok([]))
    sb.api.route("DELETE", f"{TUNNELS}/t-9/connections$", ok(None))
    sb.api.route("DELETE", f"{TUNNELS}/t-9$", ok({"id": "t-9"}))

    done = _deploy_down(sb, PREVIEW_DOMAIN="")

    assert done.returncode == 0, done.stderr
    assert f"/accounts/{ACCT}/cfd_tunnel/t-9" in sb.api.calls("DELETE")


# --- the public demo's tunnel: scripts/demo-tunnel.sh (ch10 design 06) ---------------
#
# The demo VM holds only a run token. The Mac makes a new tunnel per build and moves the two
# CNAMEs to it, and `down` deletes every demo tunnel. Only tunnels named collabhub-demo-* and
# CNAMEs of the two names given, pointing at one of them, are ever changed or deleted.

APP, S3 = "demo.example.test", "demo-s3.example.test"
DEMO_TUNNELS_LIST = f"{TUNNELS}\\?"


def _demo(sb: Sandbox, *args: str, **extra: str) -> subprocess.CompletedProcess[str]:
    done = subprocess.run(  # noqa: S603 — the script and literals
        [BASH, "scripts/demo-tunnel.sh", *args],
        env=sb.env(**extra),
        cwd=REPO,
        text=True,
        capture_output=True,
        timeout=30,
        check=False,
    )
    assert done.returncode != 127, f"missing: {done.stderr.strip()}"
    return done


def _route_up(sb: Sandbox) -> None:
    sb.api.route("POST", f"{TUNNELS}$", ok({"id": "d-new"}))
    sb.api.route("PUT", f"{TUNNELS}/d-new/configurations$", ok({}))
    sb.api.route("GET", f"{CNAMES}\\?", ok([]))
    sb.api.route("POST", f"{CNAMES}$", ok({"id": "r-new"}))
    sb.api.route("GET", f"{TUNNELS}/d-new/token$", ok(TUNNEL_TOKEN))


def test_demo_up_makes_a_demo_tunnel_serving_both_names_from_traefik(sb: Sandbox) -> None:
    _route_up(sb)

    done = _demo(sb, "up", APP, S3, str(sb.root / "token"))

    assert done.returncode == 0, done.stderr
    created = next(r for r in sb.api.requests() if r["method"] == "POST" and "dns" not in r["path"])
    assert created["body"]["name"].startswith("collabhub-demo-")
    assert created["body"]["config_src"] == "cloudflare"
    (configured,) = [r for r in sb.api.requests() if r["method"] == "PUT"]
    assert configured["body"]["config"]["ingress"] == [
        {"hostname": APP, "service": "http://localhost:8080"},
        {"hostname": S3, "service": "http://localhost:8080"},
        {"service": "http_status:404"},
    ]


def test_demo_up_points_both_names_at_the_new_tunnel(sb: Sandbox) -> None:
    _route_up(sb)

    done = _demo(sb, "up", APP, S3, str(sb.root / "token"))

    assert done.returncode == 0, done.stderr
    made = [r["body"] for r in sb.api.requests() if r["method"] == "POST" and "dns" in r["path"]]
    assert sorted(b["name"] for b in made) == [S3, APP]
    assert all(b["content"] == "d-new.cfargotunnel.com" and b["proxied"] for b in made)


def test_demo_up_writes_the_run_token_only_to_a_private_file(sb: Sandbox) -> None:
    _route_up(sb)
    token_file = sb.root / "token"

    done = _demo(sb, "up", APP, S3, str(token_file))

    assert done.returncode == 0, done.stderr
    assert token_file.read_text().strip() == TUNNEL_TOKEN
    assert token_file.stat().st_mode & 0o777 == 0o600
    assert TUNNEL_TOKEN not in done.stdout + done.stderr
    assert done.stdout.strip() == "d-new"
    _no_token_in_argv(sb)


def test_demo_down_deletes_every_demo_tunnel_and_no_other(sb: Sandbox) -> None:
    sb.api.route(
        "GET",
        DEMO_TUNNELS_LIST,
        ok(
            [
                {"id": "d-1", "name": "collabhub-demo-261210090000"},
                {"id": "d-2", "name": "collabhub-demo-261210100000"},
                {"id": "p-1", "name": "collabhub-preview-x-1"},
                {"id": "o-1", "name": "someone-elses"},
            ]
        ),
    )
    sb.api.route("GET", f"{CNAMES}\\?", ok([]))
    for tunnel in ("d-1", "d-2"):
        sb.api.route("DELETE", f"{TUNNELS}/{tunnel}/connections$", ok({}))
        sb.api.route("DELETE", f"{TUNNELS}/{tunnel}$", ok({}))

    done = _demo(sb, "down", APP, S3)

    assert done.returncode == 0, done.stderr
    deleted = sb.api.calls("DELETE")
    assert f"/accounts/{ACCT}/cfd_tunnel/d-1" in deleted
    assert f"/accounts/{ACCT}/cfd_tunnel/d-2" in deleted
    assert not [p for p in deleted if "p-1" in p or "o-1" in p]


def test_demo_down_deletes_a_name_only_while_it_points_at_a_demo_tunnel(sb: Sandbox) -> None:
    sb.api.route("GET", DEMO_TUNNELS_LIST, ok([{"id": "d-1", "name": "collabhub-demo-1"}]))
    sb.api.route(
        "GET",
        f"{CNAMES}\\?.*name=demo\\.example",
        ok([{"id": "r-app", "name": APP, "content": "d-1.cfargotunnel.com"}]),
    )
    sb.api.route(
        "GET",
        f"{CNAMES}\\?.*name=demo-s3",
        ok([{"id": "r-s3", "name": S3, "content": "elsewhere.example.test"}]),
    )
    sb.api.route("DELETE", f"{CNAMES}/r-app$", ok({}))
    sb.api.route("DELETE", f"{TUNNELS}/d-1/connections$", ok({}))
    sb.api.route("DELETE", f"{TUNNELS}/d-1$", ok({}))

    done = _demo(sb, "down", APP, S3)

    assert done.returncode == 0, done.stderr
    deleted = sb.api.calls("DELETE")
    assert f"/zones/{ZONE}/dns_records/r-app" in deleted
    assert f"/zones/{ZONE}/dns_records/r-s3" not in deleted


@pytest.mark.parametrize(
    "missing", ["CLOUDFLARE_API_TOKEN", "CLOUDFLARE_ACCOUNT_ID", "CLOUDFLARE_ZONE_ID"]
)
def test_demo_tunnel_without_its_settings_calls_nothing(sb: Sandbox, missing: str) -> None:
    done = _demo(sb, "up", APP, S3, str(sb.root / "token"), **{missing: ""})

    assert done.returncode != 0
    assert missing in done.stderr
    assert sb.api.requests() == []


@pytest.mark.parametrize("bad", ["https://demo.example.test", "demo.example.test/x", ""])
def test_demo_tunnel_refuses_a_name_that_is_not_a_hostname(sb: Sandbox, bad: str) -> None:
    done = _demo(sb, "up", bad, S3, str(sb.root / "token"))

    assert done.returncode != 0
    assert sb.api.requests() == []
