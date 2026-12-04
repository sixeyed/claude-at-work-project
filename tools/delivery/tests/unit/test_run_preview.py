"""The acceptance-reviewer's preview: what the deploy script is run with."""

from __future__ import annotations

import stat
from pathlib import Path

from delivery.run.preview import deploy_preview


def a_deploy_script(tmp_path: Path) -> Path:
    """A stand-in for scripts/deploy.sh that records the DEMO_MODE it saw and prints an origin."""
    script = tmp_path / "deploy"
    script.write_text(
        "#!/bin/sh\n"
        'printf "%s" "${DEMO_MODE-unset}" >"$(dirname "$0")/demo-mode"\n'
        "echo APP_ORIGIN=https://preview.example\n"
    )
    script.chmod(script.stat().st_mode | stat.S_IXUSR)
    return script


def deploy(tmp_path: Path, monkeypatch, **kw) -> str:
    monkeypatch.delenv("DEMO_MODE", raising=False)
    worktree = tmp_path / "worktree"
    worktree.mkdir()
    return deploy_preview(
        worktree,
        evidence="build/acceptance",
        branch="feature/gh-50",
        deploy_sh=str(a_deploy_script(tmp_path)),
        retry_wait=0,
        sleep=lambda _: None,
        log=lambda _: None,
        **kw,
    )


def test_a_demo_preview_is_deployed_with_demo_mode_on(tmp_path, monkeypatch):
    line = deploy(tmp_path, monkeypatch, demo=True)

    assert line.startswith("up at https://preview.example")
    assert (tmp_path / "demo-mode").read_text() == "1"


def test_an_ordinary_preview_is_deployed_with_no_demo_mode_at_all(tmp_path, monkeypatch):
    deploy(tmp_path, monkeypatch)

    assert (tmp_path / "demo-mode").read_text() == "unset"


def test_demo_mode_in_the_runners_own_environment_never_reaches_an_ordinary_preview(
    tmp_path, monkeypatch
):
    # A runner started from a shell that had DEMO_MODE set must not turn every preview it
    # deploys into a demo: only the issue's label decides.
    worktree = tmp_path / "worktree"
    worktree.mkdir()
    monkeypatch.setenv("DEMO_MODE", "1")
    deploy_preview(
        worktree,
        evidence="build/acceptance",
        branch="feature/gh-50",
        deploy_sh=str(a_deploy_script(tmp_path)),
        retry_wait=0,
        sleep=lambda _: None,
        log=lambda _: None,
    )

    assert (tmp_path / "demo-mode").read_text() == "unset"
