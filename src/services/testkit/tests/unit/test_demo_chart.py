"""What the app chart renders for `DEMO_MODE` (gh-50, Req 1; plan Task 4).

`helm template` as a subprocess against the real chart and `values-k3d.yaml`; no cluster,
no network. Like `test_canvas_chart.py` — whose render helper this file keeps its own copy
of, because `tests` is a namespace package spanning every service and nothing is imported
from another test module (ruff TID251) — a test fails, never skips, when `helm` is missing.

`demo.enabled` (default false) sets `DEMO_MODE` in the ConfigMaps of the four services that
read it. The Worker reads nothing of the sort, so it carries none, in either mode.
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
SERVICES = ("auth", "messaging", "canvas", "asset")


@pytest.fixture(scope="module")
def helm() -> str:
    found = shutil.which("helm")
    if found is None:
        pytest.fail("helm is required for the chart tests — scripts/test.sh lint needs it too")
    return found


def _configmap(helm: str, home: Path, component: str, *extra: str) -> dict[str, Any]:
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
        f"templates/{component}/configmap.yaml",
        # Messaging's ConfigMap requires `origin` for any render of the chart.
        "--set-string",
        "ingress.host=a.localhost",
        "--set-string",
        "origin=http://a.localhost",
        *extra,
    ]
    env = {"PATH": f"{Path(helm).parent}:/usr/bin:/bin", "HOME": str(home), "IMAGE_TAG": "t"}
    done = subprocess.run(  # noqa: S603 — argv is the test's own: helm and literals
        argv, env=env, cwd=REPO, text=True, capture_output=True, timeout=60, check=False
    )
    assert done.returncode == 0, done.stderr
    (document,) = [doc for doc in yaml.safe_load_all(done.stdout) if doc]
    return document["data"]


def test_demo_mode_is_off_in_every_service_by_default(helm: str, tmp_path: Path) -> None:
    for component in SERVICES:
        data = _configmap(helm, tmp_path, component)
        assert data["DEMO_MODE"] == "false", component

    # The Worker reads no `DEMO_MODE`, so it is never given one.
    assert "DEMO_MODE" not in _configmap(helm, tmp_path, "worker")


def test_demo_enabled_turns_it_on_in_all_four(helm: str, tmp_path: Path) -> None:
    for component in SERVICES:
        data = _configmap(helm, tmp_path, component, "--set", "demo.enabled=true")
        assert data["DEMO_MODE"] == "true", component

    assert "DEMO_MODE" not in _configmap(helm, tmp_path, "worker", "--set", "demo.enabled=true")
