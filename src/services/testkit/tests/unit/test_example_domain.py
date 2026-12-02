"""Every address CollabHub names for itself is on `collabhub.example` (gh-22).

Three things carry the domain as behaviour rather than text: the three Dex configs'
static accounts (kept identical by hand), Auth's acceptance of those addresses, and
the Worker pool label key the chart's Deployments select their pods by. The chart is
rendered with `helm template` as a subprocess; a missing `helm` fails, never skips.
The render helpers are this file's own: `tests` is a namespace package spanning every
service, so nothing is imported from another test module (ruff TID251).
"""

from __future__ import annotations

import shutil
import subprocess
from pathlib import Path
from typing import Any

import pytest
import yaml
from pydantic import ValidationError

from auth.schemas import AddMemberRequest
from testkit import dex

REPO = Path(__file__).resolve().parents[5]
APP_CHART = REPO / "charts" / "collabhub"
DEPS_CHART = REPO / "charts" / "collabhub-deps"

# What Dex must serve — literals, never imported from `testkit.dex`, which is under test.
ACCOUNTS = [
    ("ada@collabhub.example", "ada", "6f9619ff-8b86-d011-b42d-00c04fc964ff"),
    ("grace@collabhub.example", "grace", "7a9619ff-8b86-d011-b42d-00c04fc964ff"),
    ("alan@collabhub.example", "alan", "8b9619ff-8b86-d011-b42d-00c04fc964ff"),
]


@pytest.fixture(scope="module")
def helm() -> str:
    found = shutil.which("helm")
    if found is None:
        pytest.fail("helm is required for the chart tests — scripts/test.sh lint needs it too")
    return found


def _run(argv: list[str], helm: str, home: Path) -> subprocess.CompletedProcess[str]:
    env = {"PATH": f"{Path(helm).parent}:/usr/bin:/bin", "HOME": str(home), "IMAGE_TAG": "t"}
    return subprocess.run(  # noqa: S603 — argv is the test's own: helm, /bin/bash and literals
        argv, env=env, cwd=REPO, text=True, capture_output=True, timeout=60, check=False
    )


def _documents(rendered: subprocess.CompletedProcess[str]) -> list[dict[str, Any]]:
    assert rendered.returncode == 0, rendered.stderr
    return [doc for doc in yaml.safe_load_all(rendered.stdout) if doc]


def _deps_chart_files(helm: str, home: Path) -> list[str]:
    """The real `--set-file` list from common.sh, never a copy."""
    done = _run(
        ["/bin/bash", "-c", '. scripts/lib/common.sh; printf "%s\\n" "${DEPS_CHART_FILES[@]}"'],
        helm,
        home,
    )
    assert done.returncode == 0, done.stderr
    return done.stdout.splitlines()


def _accounts(config: dict[str, Any]) -> list[dict[str, Any]]:
    return config["staticPasswords"]


def _compose_config(helm: str, home: Path) -> dict[str, Any]:
    return yaml.safe_load((REPO / "docker" / "dex" / "config.yaml").read_text())


def _test_stack_config(helm: str, home: Path) -> dict[str, Any]:
    return yaml.safe_load((REPO / "docker" / "dex" / "config.test.yaml").read_text())


def _deps_chart_config(helm: str, home: Path) -> dict[str, Any]:
    argv = [
        helm,
        "template",
        "collabhub-deps",
        str(DEPS_CHART),
        "--values",
        str(DEPS_CHART / "values-k3d.yaml"),
        *_deps_chart_files(helm, home),
        "--api-versions",
        "keda.sh/v1alpha1",
        "--show-only",
        "templates/dex.yaml",
        "--set-string",
        "origin=http://a.localhost",
    ]
    secrets = [d for d in _documents(_run(argv, helm, home)) if d["kind"] == "Secret"]
    (secret,) = [s for s in secrets if s["metadata"]["name"] == "dex"]
    return yaml.safe_load(secret["stringData"]["config.yaml"])


CONFIGS = {
    "compose": _compose_config,
    "test-stack": _test_stack_config,
    "deps-chart": _deps_chart_config,
}


@pytest.mark.parametrize("name", list(CONFIGS))
def test_each_dex_config_serves_the_example_accounts(name: str, helm: str, tmp_path: Path) -> None:
    """A config left on `.dev`, a kept alias or a touched userID signs the wrong person in."""
    config = CONFIGS[name](helm, tmp_path)

    entries = _accounts(config)
    assert [(a["email"], a["username"], a["userID"]) for a in entries] == ACCOUNTS
    assert {a["hashFromEnv"] for a in entries} == {"DEX_PASSWORD_HASH"}


def test_the_three_dex_configs_list_the_same_accounts(helm: str, tmp_path: Path) -> None:
    """Green by design: a guard — two configs moved and the third not would differ.

    Its positive half is the parametrized test above, which pins each list to ACCOUNTS.
    """
    lists = [_accounts(build(helm, tmp_path)) for build in CONFIGS.values()]

    assert lists[0] == lists[1] == lists[2]
    assert len(lists[0]) == len(ACCOUNTS)


def test_testkit_dex_serves_the_accounts_the_test_stack_serves(helm: str, tmp_path: Path) -> None:
    """Testkit moved and the Compose test Dex not: unit passes, e2e signs nobody in."""
    generated = yaml.safe_load(
        dex.DEX_CONFIG.format(
            port=15556,
            issuer="http://localhost:8011",
            client_id="collabhub-auth",
            client_secret="s",
            ada=dex.ADA,
            grace=dex.GRACE,
            alan=dex.ALAN,
        )
    )

    assert _accounts(generated) == _accounts(_test_stack_config(helm, tmp_path))


def test_auth_accepts_every_dex_address_and_refuses_a_special_use_one(
    helm: str, tmp_path: Path
) -> None:
    """Green by design: a guard against moving to `.test`, which `EmailStr` refuses.

    Its positive half is the refusal of `.test` in the same test, so the validator is live.
    """
    for build in CONFIGS.values():
        for account in _accounts(build(helm, tmp_path)):
            assert AddMemberRequest.model_validate({"email": account["email"]}).email

    with pytest.raises(ValidationError):
        AddMemberRequest.model_validate({"email": "ada@collabhub.test"})


def test_each_worker_pool_selects_its_own_pods_by_the_example_pool_label(
    helm: str, tmp_path: Path
) -> None:
    """The key renamed in the selector but not the pod labels leaves a Deployment with no pods."""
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
        "templates/worker/deployment.yaml",
        "--set",
        "components.worker.pools.notify.enabled=true",
        "--set-string",
        "ingress.host=a.localhost",
        "--set-string",
        "origin=http://a.localhost",
    ]
    deployments = _documents(_run(argv, helm, tmp_path))
    assert len(deployments) == 2

    key = "collabhub.example/pool"
    seen = {}
    for deployment in deployments:
        pool = deployment["metadata"]["name"].rsplit("-", 1)[-1]
        selector = deployment["spec"]["selector"]["matchLabels"]
        pod_labels = deployment["spec"]["template"]["metadata"]["labels"]
        assert selector[key] == pool
        assert pod_labels[key] == pool
        assert not [k for k in (*selector, *pod_labels) if k.startswith("collabhub.io/")]
        seen[pool] = selector[key]

    assert sorted(seen) == ["batch", "notify"]
    assert len(set(seen.values())) == 2
