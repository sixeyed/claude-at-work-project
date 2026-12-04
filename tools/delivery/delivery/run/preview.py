"""The acceptance-reviewer's preview, deployed by the workflow rather than the agent.

A cold build and three Helm waits can run past the longest command an agent's Bash tool
allows, and a deploy killed half-way leaves Helm mid-operation. Retried once, as a stage is.
The outcome reaches the agent as its `Preview:` line; it judges a failure — the branch's,
or the environment's. `scripts/deploy.sh preview up` does the work; this only calls it.

A try that runs past `timeout` is a failed try: the deploy runs in its own process group,
so the whole group — Helm, docker builds, a half-started tunnel — gets SIGTERM, then
SIGKILL after `_KILL_GRACE` seconds. A hung deploy costs half an hour, not a job's limit.
Only a timed-out try's group is stopped: a deploy that finishes leaves its tunnels running
in that group, and they are the preview.
"""

from __future__ import annotations

import contextlib
import os
import shutil
import signal
import subprocess
from collections.abc import Callable
from pathlib import Path

from delivery.run.invoke import deploy_env

_KILL_GRACE = 10.0


def _stop_group(proc: subprocess.Popen) -> None:
    """SIGTERM to the deploy's process group, SIGKILL to it if the leader outlives the grace."""
    try:
        os.killpg(proc.pid, signal.SIGTERM)
    except ProcessLookupError:
        return
    with contextlib.suppress(subprocess.TimeoutExpired):
        proc.wait(timeout=_KILL_GRACE)
    with contextlib.suppress(ProcessLookupError):
        os.killpg(proc.pid, signal.SIGKILL)
    proc.wait()


def deploy_preview(
    worktree: Path,
    *,
    evidence: str,
    branch: str,
    deploy_sh: str,
    retry_wait: float,
    sleep: Callable[[float], None],
    log: Callable[[str], None],
    password: str = "",
    demo: bool = False,
    timeout: float = 30 * 60,
) -> str:
    """Deploys the branch's preview and returns the `Preview:` line's text. A `password`
    is Dex's for this preview; without one it keeps the k3d values' own. `demo` deploys it
    in demo mode (`DEMO_MODE=1`), which only the issue's `preview:demo` label asks for — a
    DEMO_MODE in the runner's own environment never reaches the deploy. Each try gets
    `timeout` seconds."""
    rel = f"{evidence}/preview-up.log"
    path = worktree / rel
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text("")
    # As the bash ran it from the worktree: a path with a slash is relative to it, a bare
    # name is found on PATH.
    if "/" in deploy_sh:
        deploy = deploy_sh if Path(deploy_sh).is_absolute() else str(worktree / deploy_sh)
    else:
        deploy = shutil.which(deploy_sh) or deploy_sh
    for attempt in (1, 2):
        log(f"deploying the preview of {branch} (try {attempt}, log: {rel})")
        with path.open("a") as out:
            try:
                proc = subprocess.Popen(  # noqa: S603 — the repo's own script.
                    [deploy, "preview", "up"],
                    cwd=worktree,
                    env={
                        **{k: v for k, v in deploy_env(os.environ).items() if k != "DEMO_MODE"},
                        **({"PREVIEW_PASSWORD": password} if password else {}),
                        **({"DEMO_MODE": "1"} if demo else {}),
                    },
                    stdin=subprocess.DEVNULL,
                    stdout=out,
                    stderr=subprocess.STDOUT,
                    start_new_session=True,
                )
            except OSError as e:
                # A missing or unrunnable script fails the try, as the bash's did.
                out.write(f"{deploy}: {e.strerror}\n")
                code = 127
            else:
                try:
                    code = proc.wait(timeout=timeout)
                except subprocess.TimeoutExpired:
                    _stop_group(proc)
                    out.flush()
                    out.write(f"{deploy} preview up timed out after {timeout:g}s\n")
                    log(f"the preview deploy of {branch} timed out after {timeout:g}s")
                    code = 124
        if code == 0:
            origins = [
                line[len("APP_ORIGIN=") :]
                for line in path.read_text().splitlines()
                if line.startswith("APP_ORIGIN=")
            ]
            return f"up at {origins[-1] if origins else ''} — log: {rel}"
        if attempt == 1:
            sleep(retry_wait)
    log(f"the preview of {branch} failed twice — the acceptance-reviewer will judge why")
    return f"failed twice — log: {rel}"
