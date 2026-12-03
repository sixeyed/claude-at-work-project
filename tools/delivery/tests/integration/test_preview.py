"""The preview deploy the workflow runs before each acceptance pass: retried once, and a
failure — even of the deploy script itself — handed to the agent, never a crash."""

from __future__ import annotations

import inspect
import os
import time

from delivery.run.preview import deploy_preview


def deploy(tmp_path, script, **kw):
    return deploy_preview(
        tmp_path,
        evidence="build/acceptance",
        branch="feature/gh-3",
        deploy_sh=script,
        retry_wait=0,
        sleep=lambda _: None,
        log=lambda _: None,
        **kw,
    )


def test_a_deploy_that_prints_its_origin_is_up(tmp_path):
    script = tmp_path / "deploy"
    script.write_text("#!/bin/sh\necho APP_ORIGIN=https://x.example\n")
    script.chmod(0o755)

    assert (
        deploy(tmp_path, str(script))
        == "up at https://x.example — log: build/acceptance/preview-up.log"
    )


def test_a_missing_deploy_script_fails_twice_without_crashing(tmp_path):
    said = deploy(tmp_path, "scripts/no-such-deploy.sh")

    assert said == "failed twice — log: build/acceptance/preview-up.log"
    assert "no-such-deploy.sh" in (tmp_path / "build/acceptance/preview-up.log").read_text()


def _gone(pid: int) -> bool:
    try:
        os.kill(pid, 0)
    except ProcessLookupError:
        return True
    return False


def test_a_deploy_that_hangs_is_stopped_and_fails_twice(tmp_path):
    """gh-22's preview deploy hung for five hours, until the job limit killed the run with
    nothing reported. A deploy past its timeout is a failed try, said in its log."""
    script = tmp_path / "deploy"
    script.write_text("#!/bin/sh\necho building\nsleep 300\n")
    script.chmod(0o755)

    said = deploy(tmp_path, str(script), timeout=1)

    assert said == "failed twice — log: build/acceptance/preview-up.log"
    log = (tmp_path / "build/acceptance/preview-up.log").read_text()
    assert "building" in log
    assert "timed out after 1s" in log


def test_a_timed_out_deploy_leaves_no_child_running(tmp_path):
    """Helm or kubectl still waiting under a killed deploy would hold the cluster mid-operation
    while the retry starts another: the whole process group goes."""
    pids = tmp_path / "pids"
    script = tmp_path / "deploy"
    script.write_text(f'#!/bin/sh\nsleep 300 &\necho $! >>"{pids}"\nwait\n')
    script.chmod(0o755)

    deploy(tmp_path, str(script), timeout=1)

    children = [int(p) for p in pids.read_text().split()]
    assert len(children) == 2
    deadline = time.monotonic() + 5
    while time.monotonic() < deadline and not all(_gone(p) for p in children):
        time.sleep(0.05)
    assert all(_gone(p) for p in children)


def test_the_default_timeout_is_thirty_minutes():
    assert inspect.signature(deploy_preview).parameters["timeout"].default == 30 * 60


def test_the_deploy_is_given_the_cloudflare_token_and_not_slacks(tmp_path, monkeypatch):
    """Named tunnels need the token in `preview up`; the runner keeps Slack to itself."""
    seen = tmp_path / "seen"
    script = tmp_path / "deploy"
    script.write_text(
        "#!/bin/sh\n"
        f'printf "%s|%s\\n" "${{CLOUDFLARE_API_TOKEN:-}}" "${{SLACK_BOT_TOKEN:-}}" > {seen}\n'
        "echo APP_ORIGIN=https://x.example\n"
    )
    script.chmod(0o755)
    monkeypatch.setenv("CLOUDFLARE_API_TOKEN", "cf-1")
    monkeypatch.setenv("SLACK_BOT_TOKEN", "xoxb-1")

    deploy(tmp_path, str(script))

    assert seen.read_text() == "cf-1|\n"
