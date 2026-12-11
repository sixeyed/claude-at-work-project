"""`.github/workflows/release.yml`: a `vX.Y.Z` tag builds every image once and pushes it to
ghcr.io at that tag, through the same `scripts/build.sh` a developer runs.

The workflow is read as data — its trigger, permissions and the build step's command and
environment — because what it does on a runner is `build.sh`, which has tests of its own.
"""

from __future__ import annotations

from pathlib import Path
from typing import Any

import pytest
import yaml

REPO = Path(__file__).resolve().parents[5]
WORKFLOW = REPO / ".github" / "workflows" / "release.yml"


@pytest.fixture
def workflow() -> dict[Any, Any]:
    """The workflow, or nothing when it is missing — so each test fails on what it checks."""
    return yaml.safe_load(WORKFLOW.read_text()) if WORKFLOW.exists() else {}


def _steps(workflow: dict[Any, Any]) -> list[dict[str, Any]]:
    return [step for job in workflow.get("jobs", {}).values() for step in job.get("steps", [])]


def _build_step(workflow: dict[Any, Any]) -> dict[str, Any]:
    steps = [s for s in _steps(workflow) if "scripts/build.sh" in s.get("run", "")]
    assert len(steps) == 1, f"{len(steps)} steps run scripts/build.sh in {WORKFLOW.name}"
    return steps[0]


def test_it_runs_on_a_version_tag_and_nothing_else(workflow: dict[Any, Any]) -> None:
    # PyYAML reads the bare key `on` as True.
    trigger = workflow.get("on", workflow.get(True))
    assert trigger == {"push": {"tags": ["v*.*.*"]}}


def test_it_may_write_packages_and_only_read_the_repo(workflow: dict[Any, Any]) -> None:
    assert workflow.get("permissions") == {"contents": "read", "packages": "write"}


def test_it_signs_in_to_ghcr_with_the_workflow_token(workflow: dict[Any, Any]) -> None:
    logins = [s for s in _steps(workflow) if "docker login ghcr.io" in s.get("run", "")]
    assert len(logins) == 1
    assert "--password-stdin" in logins[0]["run"]
    assert "github.token" in str(logins[0].get("env", {}))


def test_it_builds_and_pushes_with_build_sh_at_the_tag(workflow: dict[Any, Any]) -> None:
    step = _build_step(workflow)
    env = step["env"]

    assert "scripts/build.sh --push" in step["run"]
    assert env["IMAGE_REGISTRY"] == "ghcr.io/${{ github.repository_owner }}"
    assert env["IMAGE_TAG"] == "${{ github.ref_name }}"


def test_it_builds_the_demo_image_too(workflow: dict[Any, Any]) -> None:
    """The public demo pins a release, and runs its replay from the `demo` image."""
    assert str(_build_step(workflow)["env"]["DEMO_MODE"]) == "1"


def test_the_seed_download_has_a_token(workflow: dict[Any, Any]) -> None:
    """A demo build downloads the seed package with `gh`, which needs a token on a runner."""
    assert "github.token" in str(_build_step(workflow)["env"].get("GH_TOKEN", ""))
