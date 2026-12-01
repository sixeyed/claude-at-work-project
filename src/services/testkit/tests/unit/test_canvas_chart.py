"""What the app chart renders for Canvas: its route and how it migrates.

`helm template` as a subprocess against the real chart and `values-k3d.yaml` (which
enables the Ingress); no cluster, no network. Like `test_preview_charts.py`, a test
fails — never skips — when `helm` is missing. The render helper is this file's own:
`tests` is a namespace package spanning every service, so nothing is imported from
another test module (ruff TID251).
"""

from __future__ import annotations

import shutil
import subprocess
from pathlib import Path
from typing import Any

import pytest
import yaml

REPO = Path(__file__).resolve().parents[5]
APP_CHART = REPO / "charts" / "collabhub"
INGRESS = "templates/ingress.yaml"
MIGRATE_JOB = "templates/canvas/migrate-job.yaml"
CONFIGMAP = "templates/canvas/configmap.yaml"
DEPLOYMENT = "templates/canvas/deployment.yaml"


@pytest.fixture(scope="module")
def helm() -> str:
    found = shutil.which("helm")
    if found is None:
        pytest.fail("helm is required for the chart tests — scripts/test.sh lint needs it too")
    return found


def _render(helm: str, home: Path, template: str) -> subprocess.CompletedProcess[str]:
    argv = [
        helm,
        "template",
        "collabhub",
        str(APP_CHART),
        "--values",
        str(APP_CHART / "values-k3d.yaml"),
        "--api-versions",
        "keda.sh/v1alpha1",
        "--show-only",
        template,
        # Messaging's ConfigMap requires `origin` for any render of the chart.
        "--set-string",
        "ingress.host=a.localhost",
        "--set-string",
        "origin=http://a.localhost",
    ]
    env = {"PATH": f"{Path(helm).parent}:/usr/bin:/bin", "HOME": str(home), "IMAGE_TAG": "t"}
    return subprocess.run(  # noqa: S603 — argv is the test's own: helm and literals
        argv, env=env, cwd=REPO, text=True, capture_output=True, timeout=60, check=False
    )


def _documents(rendered: subprocess.CompletedProcess[str]) -> list[dict[str, Any]]:
    assert rendered.returncode == 0, rendered.stderr
    return [doc for doc in yaml.safe_load_all(rendered.stdout) if doc]


def _paths(ingress: dict[str, Any]) -> list[dict[str, Any]]:
    return [p for rule in ingress["spec"]["rules"] for p in rule["http"]["paths"]]


def test_the_ingress_routes_documents_to_canvas(helm: str, tmp_path: Path) -> None:
    (ingress,) = _documents(_render(helm, tmp_path, INGRESS))
    paths = _paths(ingress)

    documents = [p for p in paths if p["path"] == "/api/v1/documents"]
    assert len(documents) == 1
    assert documents[0]["pathType"] == "Prefix"
    assert documents[0]["backend"]["service"] == {
        "name": "collabhub-canvas",
        "port": {"name": "http"},
    }
    # An internal route is never public.
    assert not [p["path"] for p in paths if p["path"].startswith("/api/v1/internal")]


def test_the_ingress_routes_the_canvas_socket(helm: str, tmp_path: Path) -> None:
    """Issue Req 15: `/socket.io` is Messaging's on the one origin, so Canvas's own path."""
    (ingress,) = _documents(_render(helm, tmp_path, INGRESS))
    paths = _paths(ingress)

    socket = [p for p in paths if p["path"] == "/canvas/socket.io"]
    assert len(socket) == 1
    assert socket[0]["pathType"] == "Prefix"
    assert socket[0]["backend"]["service"]["name"] == "collabhub-canvas"
    # The default path is still Messaging's, and nothing else of Canvas's is public.
    (default,) = [p for p in paths if p["path"] == "/socket.io"]
    assert default["backend"]["service"]["name"] == "collabhub-messaging"
    assert [p["path"] for p in paths if p["path"].startswith("/canvas")] == ["/canvas/socket.io"]


def test_k3d_runs_two_canvas_pods(helm: str, tmp_path: Path) -> None:
    """So real-time delivery crosses pods, as Messaging's does."""
    (deployment,) = _documents(_render(helm, tmp_path, DEPLOYMENT))

    assert deployment["spec"]["replicas"] == 2


def test_the_canvas_ping_is_configured(helm: str, tmp_path: Path) -> None:
    (configmap,) = _documents(_render(helm, tmp_path, CONFIGMAP))

    assert configmap["data"]["CANVAS_SOCKET_PING_INTERVAL_SECONDS"] == "25"
    assert configmap["data"]["CANVAS_SOCKET_PING_TIMEOUT_SECONDS"] == "20"
    assert "CANVAS_SNAPSHOT_INTERVAL_SECONDS" not in configmap["data"]


def test_the_canvas_socket_checks_the_configured_origin(helm: str, tmp_path: Path) -> None:
    """Traefik reports `X-Forwarded-Proto: http`/`ws` behind https (Conventions §6), so an
    empty list makes engine.io refuse the browser's `https://` origin — as Messaging's does."""
    (configmap,) = _documents(_render(helm, tmp_path, CONFIGMAP))

    assert configmap["data"]["CORS_ALLOWED_ORIGINS"] == '["http://a.localhost"]'


def test_canvas_migrates_in_a_pre_install_hook(helm: str, tmp_path: Path) -> None:
    (job,) = _documents(_render(helm, tmp_path, MIGRATE_JOB))

    assert job["kind"] == "Job"
    assert job["metadata"]["annotations"]["helm.sh/hook"] == "pre-install,pre-upgrade"
    (container,) = job["spec"]["template"]["spec"]["containers"]
    assert container["args"] == ["python", "-m", "canvas.migrate"]
    secrets = [ref["secretRef"]["name"] for ref in container["envFrom"]]
    assert "collabhub-canvas" in secrets


def test_canvas_pods_do_not_migrate_themselves(helm: str, tmp_path: Path) -> None:
    (configmap,) = _documents(_render(helm, tmp_path, CONFIGMAP))

    assert configmap["data"]["RUN_MIGRATIONS"] == "false"
