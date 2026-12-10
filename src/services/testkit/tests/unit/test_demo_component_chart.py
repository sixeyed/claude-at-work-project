"""The `demo` component and its credentials, as the two charts render them (gh-52, Req 2 and 4;
plan Task 5, decisions 3, 17, 18, 20 to 23).

`helm template` as a subprocess against the real charts and `values-k3d.yaml`; no cluster, no
network. Whole renders, selected by `app.kubernetes.io/component`, so a template that is
missing shows as a missing document, not a render error. Like `test_demo_chart.py` — whose
render helper this file keeps its own copy of, because nothing is imported from another test
module (ruff TID251) — a test fails, never skips, when `helm` is missing.

Until the chart has the component, every positive here fails on a missing document.
"""

from __future__ import annotations

import json
import shutil
import subprocess
from pathlib import Path
from typing import Any

import pytest
import yaml

REPO = Path(__file__).resolve().parents[5]
APP_CHART = REPO / "charts" / "collabhub"
DEPS_CHART = REPO / "charts" / "collabhub-deps"
ORIGIN = "http://a.localhost"
COMPONENT = "app.kubernetes.io/component"
ACT_AS = "/api/v1/internal/demo/act-as"
DEMO_ON = ("--set", "demo.enabled=true")


@pytest.fixture(scope="module")
def helm() -> str:
    found = shutil.which("helm")
    if found is None:
        pytest.fail("helm is required for the chart tests — scripts/test.sh lint needs it too")
    return found


def _run(helm: str, home: Path, argv: list[str]) -> subprocess.CompletedProcess[str]:
    env = {"PATH": f"{Path(helm).parent}:/usr/bin:/bin", "HOME": str(home), "IMAGE_TAG": "t"}
    return subprocess.run(  # noqa: S603 — argv is the test's own: helm, /bin/bash and literals
        argv, env=env, cwd=REPO, text=True, capture_output=True, timeout=90, check=False
    )


def _app(helm: str, home: Path, *extra: str) -> list[dict[str, Any]]:
    done = _run(
        helm,
        home,
        [
            helm, "template", "collabhub", str(APP_CHART),
            "--values", str(APP_CHART / "values-k3d.yaml"),
            "--api-versions", "keda.sh/v1alpha1",
            "--set-string", "ingress.host=a.localhost",
            "--set-string", f"origin={ORIGIN}",
            "--set-string", "image.tag=t",
            *extra,
        ],
    )  # fmt: skip
    assert done.returncode == 0, done.stderr
    return [doc for doc in yaml.safe_load_all(done.stdout) if doc]


@pytest.fixture
def deps_files(helm: str, tmp_path: Path) -> list[str]:
    """The real `--set-file` list from common.sh, never a copy."""
    done = _run(
        helm,
        tmp_path,
        ["/bin/bash", "-c", '. scripts/lib/common.sh; printf "%s\\n" "${DEPS_CHART_FILES[@]}"'],
    )
    assert done.returncode == 0, done.stderr
    return done.stdout.splitlines()


def _deps_run(
    helm: str, home: Path, files: list[str], *extra: str
) -> subprocess.CompletedProcess[str]:
    return _run(
        helm,
        home,
        [
            helm, "template", "collabhub-deps", str(DEPS_CHART),
            "--values", str(DEPS_CHART / "values-k3d.yaml"),
            *files,
            "--api-versions", "keda.sh/v1alpha1",
            "--set-string", f"origin={ORIGIN}",
            *extra,
        ],
    )  # fmt: skip


def _deps(helm: str, home: Path, files: list[str], *extra: str) -> list[dict[str, Any]]:
    done = _deps_run(helm, home, files, *extra)
    assert done.returncode == 0, done.stderr
    return [doc for doc in yaml.safe_load_all(done.stdout) if doc]


def of(docs: list[dict[str, Any]], component: str, kind: str | None = None) -> list[dict]:
    return [
        d
        for d in docs
        if d["metadata"].get("labels", {}).get(COMPONENT) == component
        and (kind is None or d["kind"] == kind)
    ]


def one(docs: list[dict[str, Any]], component: str, kind: str) -> dict[str, Any]:
    (found,) = of(docs, component, kind)
    return found


def merged_values() -> dict[str, Any]:
    """`values.yaml` with `values-k3d.yaml` on top, as `helm --values` layers them."""

    def merge(base: dict, over: dict) -> dict:
        out = dict(base)
        for key, value in over.items():
            out[key] = merge(out[key], value) if isinstance(value, dict) and key in out else value
        return out

    load = lambda name: yaml.safe_load((APP_CHART / name).read_text())  # noqa: E731
    return merge(load("values.yaml"), load("values-k3d.yaml"))


# --- when it exists --------------------------------------------------------------


def test_no_demo_component_without_demo_enabled(helm: str, tmp_path: Path) -> None:
    off = _app(helm, tmp_path)
    on = _app(helm, tmp_path, *DEMO_ON)

    assert of(off, "demo") == []
    assert sorted(d["kind"] for d in of(on, "demo")) == ["ConfigMap", "Deployment", "NetworkPolicy"]
    # The rest of the release is there in both, so an empty `off` is the chart's choice.
    assert of(off, "auth", "Deployment")
    assert of(on, "auth", "Deployment")


def test_components_demo_disabled_renders_nothing_even_in_demo_mode(
    helm: str, tmp_path: Path
) -> None:
    switched_off = _app(helm, tmp_path, *DEMO_ON, "--set", "components.demo.enabled=false")
    switched_on = _app(helm, tmp_path, *DEMO_ON, "--set", "components.demo.enabled=true")

    assert of(switched_off, "demo") == []
    assert len(of(switched_on, "demo")) == 3  # the positive: the same render, enabled


# --- what it is ------------------------------------------------------------------


def test_one_replica_recreated_never_rolled(helm: str, tmp_path: Path) -> None:
    deployment = one(_app(helm, tmp_path, *DEMO_ON), "demo", "Deployment")

    spec = deployment["spec"]
    assert spec["replicas"] == 1
    assert spec["strategy"]["type"] == "Recreate"  # a rolling update would run two replays
    container = spec["template"]["spec"]["containers"][0]
    assert container["image"] == "collabhub/demo:t"
    assert container["livenessProbe"]["httpGet"]["path"] == "/healthz"
    sources = container["envFrom"]
    assert {"configMapRef": {"name": "collabhub-demo"}} in sources
    assert {"secretRef": {"name": "collabhub-demo"}} in sources


def test_the_configmap_names_in_cluster_addresses_and_the_origin(helm: str, tmp_path: Path) -> None:
    data = one(_app(helm, tmp_path, *DEMO_ON), "demo", "ConfigMap")["data"]

    literals = {
        "DEMO_CYCLE_HOURS": "6",
        "DEMO_OPENING_DAYS": "14",
        "AUTH_INTERNAL_URL": "http://collabhub-auth:8000",
        "MESSAGING_INTERNAL_URL": "http://collabhub-messaging:8000",
        "CANVAS_INTERNAL_URL": "http://collabhub-canvas:8000",
        "DEMO_SERVICE_CLIENT_ID": "demo",
        "DEMO_PORT": "8000",
        "OBJECT_STORE_BUCKET": "collabhub-assets",
        "DEMO_MODE": "true",
        "APP_ORIGIN": ORIGIN,
    }
    assert {k: data[k] for k in literals} == literals
    assert set(data) == {*literals, "APP_ENV", "LOG_LEVEL"}
    # The team's calls stay in the cluster: no address the component calls is the public origin.
    urls = [v for k, v in data.items() if k.endswith("_INTERNAL_URL")]
    assert len(urls) == 3
    assert not [u for u in urls if "a.localhost" in u]


def test_the_policy_allows_exactly_what_the_replay_and_reset_reach(
    helm: str, tmp_path: Path
) -> None:
    policy = one(_app(helm, tmp_path, *DEMO_ON), "demo", "NetworkPolicy")["spec"]
    peers = merged_values()["networkPolicy"]["peers"]

    def component(name: str) -> dict:
        labels = {
            "app.kubernetes.io/name": "collabhub",
            "app.kubernetes.io/instance": "collabhub",
            COMPONENT: name,
        }
        return {
            "to": [{"podSelector": {"matchLabels": labels}}],
            "ports": [{"port": 8000, "protocol": "TCP"}],
        }

    wanted = [
        {"to": peers[p]["to"], "ports": peers[p]["ports"]}
        for p in ("dns", "postgres", "redisCache", "redisStreams", "elasticsearch", "objectStore")
    ] + [component(c) for c in ("auth", "messaging", "canvas")]
    canonical = lambda rules: sorted(json.dumps(r, sort_keys=True) for r in rules)  # noqa: E731

    assert policy["ingress"] == []  # nothing reaches it: the kubelet's probes are the node's
    assert sorted(policy["policyTypes"]) == ["Egress", "Ingress"]
    # Exactly these: no collector, no Asset, no Worker, no frontend, nothing the replay never calls.
    assert canonical(policy["egress"]) == canonical(wanted)


def test_auth_messaging_and_canvas_accept_it_only_in_demo_mode(helm: str, tmp_path: Path) -> None:
    off = _app(helm, tmp_path)
    on = _app(helm, tmp_path, *DEMO_ON)

    def callers(docs: list[dict], service: str) -> set[str]:
        policy = one(docs, service, "NetworkPolicy")["spec"]
        return {
            peer["podSelector"]["matchLabels"][COMPONENT]
            for rule in policy["ingress"]
            for peer in rule.get("from", [])
            if COMPONENT in peer.get("podSelector", {}).get("matchLabels", {})
        }

    for service in ("auth", "messaging", "canvas"):
        assert "demo" in callers(on, service), service
        assert "demo" not in callers(off, service), service
        # The rule is still read: another component that always calls it is in both.
        assert callers(off, service)
        assert callers(off, service) <= callers(on, service)
    assert "demo" not in callers(on, "asset")  # nothing the replay needs from Asset
    assert callers(on, "asset")  # and the asset policy was read


def test_act_as_is_not_routed(helm: str, tmp_path: Path) -> None:
    """Passes at red — pins Req 1's "not routed". It fails a build that routes
    `/api/v1/internal` (or any prefix of the route) to a service: the Ingress's allow-list sends
    only `/`, the SPA, down that path."""
    docs = _app(helm, tmp_path, *DEMO_ON)
    (ingress,) = [d for d in docs if d["kind"] == "Ingress"]

    paths = [
        (p["path"], p["backend"]["service"]["name"])
        for rule in ingress["spec"]["rules"]
        for p in rule["http"]["paths"]
    ]
    reaches = [
        (path, backend)
        for path, backend in paths
        if path == "/" or path == ACT_AS or ACT_AS.startswith(path.rstrip("/") + "/")
    ]

    assert reaches == [("/", "collabhub-frontend")]
    assert ("/api/v1/auth", "collabhub-auth") in paths  # the positive: other prefixes are read


# --- the client and its credential -----------------------------------------------


def secrets_of(docs: list[dict[str, Any]]) -> dict[str, dict[str, Any]]:
    return {d["metadata"]["name"]: d["stringData"] for d in docs if d["kind"] == "Secret"}


def test_the_demo_client_and_secret_exist_only_in_demo_mode(
    helm: str, tmp_path: Path, deps_files: list[str]
) -> None:
    off = secrets_of(_deps(helm, tmp_path, deps_files))
    on = secrets_of(_deps(helm, tmp_path, deps_files, *DEMO_ON))

    off_clients = json.loads(off["collabhub-auth"]["AUTH_SERVICE_CLIENTS"])
    clients = json.loads(on["collabhub-auth"]["AUTH_SERVICE_CLIENTS"])
    assert [c["client_id"] for c in off_clients] == ["worker", "messaging"]
    assert "collabhub-demo" not in off
    assert not [c for c in off_clients if "demo:act" in c["scopes"]]

    demo = [c for c in clients if c["client_id"] == "demo"]
    assert len(demo) == 1  # the positive: the client is there in demo mode
    assert demo[0]["scopes"] == ["demo:act"]  # exactly that scope
    assert [c["client_id"] for c in clients if "demo:act" in c["scopes"]] == ["demo"]  # nobody else
    assert {"worker", "messaging"} <= {c["client_id"] for c in clients}

    secret = on["collabhub-demo"]
    assert set(secret) == {
        "AUTH_POSTGRES_DSN", "MESSAGING_POSTGRES_DSN", "CANVAS_POSTGRES_DSN", "ASSET_POSTGRES_DSN",
        "REDIS_CACHE_URL", "REDIS_STREAMS_URL", "ELASTICSEARCH_URL", "OBJECT_STORE_ENDPOINT",
        "OBJECT_STORE_ACCESS_KEY", "OBJECT_STORE_SECRET_KEY", "DEMO_SERVICE_CLIENT_SECRET",
    }  # fmt: skip
    assert secret["DEMO_SERVICE_CLIENT_SECRET"] == demo[0]["secret"]  # the one Auth checks
    assert secret["DEMO_SERVICE_CLIENT_SECRET"]
    # Each store address is the one that store's own service is given, not a copy of a guess.
    assert secret["AUTH_POSTGRES_DSN"] == on["collabhub-auth"]["POSTGRES_DSN"]
    assert secret["MESSAGING_POSTGRES_DSN"] == on["collabhub-messaging"]["POSTGRES_DSN"]
    assert secret["CANVAS_POSTGRES_DSN"] == on["collabhub-canvas"]["POSTGRES_DSN"]
    assert secret["ASSET_POSTGRES_DSN"] == on["collabhub-asset"]["POSTGRES_DSN"]
    assert secret["REDIS_CACHE_URL"] == on["collabhub-messaging"]["REDIS_CACHE_URL"]
    assert secret["REDIS_STREAMS_URL"] == on["collabhub-messaging"]["REDIS_STREAMS_URL"]
    assert secret["ELASTICSEARCH_URL"] == on["collabhub-messaging"]["ELASTICSEARCH_URL"]
    for key in ("OBJECT_STORE_ENDPOINT", "OBJECT_STORE_ACCESS_KEY", "OBJECT_STORE_SECRET_KEY"):
        assert secret[key] == on["collabhub-asset"][key], key


def test_demo_mode_needs_a_client_secret_and_ordinary_mode_does_not(
    helm: str, tmp_path: Path, deps_files: list[str]
) -> None:
    demo_without = _deps_run(
        helm, tmp_path, deps_files, *DEMO_ON, "--set-string", "demoClientSecret="
    )
    ordinary_without = _deps_run(helm, tmp_path, deps_files, "--set-string", "demoClientSecret=")
    demo_with = _deps_run(helm, tmp_path, deps_files, *DEMO_ON)

    assert demo_without.returncode != 0
    assert "demoClientSecret" in demo_without.stderr  # no default: the render names the path
    assert ordinary_without.returncode == 0, ordinary_without.stderr  # not needed when off
    assert demo_with.returncode == 0, demo_with.stderr  # and k3d's values carry one
