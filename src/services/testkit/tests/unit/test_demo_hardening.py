"""`ops/demo`: the demo VM's containment, after the security review of 2026-12-11.

The VM is public and sealed; if it is ever taken over, what stands between it and the host and
the LAN is this: a VM that can't nest or reach a host process, a guard that cuts what was open
before the seal, a second block in routing that isn't nftables, and a watch that destroys the
VM when either goes. It is read where it lives: the playbooks as data, the templates rendered as
Ansible would render them (group_vars as the variables), and `demo-guard` run under bash with
a `PATH` of fakes — `nft`, `ip`, `virsh`, `conntrack` and systemd's tools record their
arguments and answer from the environment — so nothing touches a firewall, a VM or the network.
"""

from __future__ import annotations

import json
import subprocess
from pathlib import Path
from typing import Any

import jinja2
import pytest
import yaml

REPO = Path(__file__).resolve().parents[5]
OPS = REPO / "ops" / "demo"
BASH = "/bin/bash"
BRIDGE = "virbr-demo"
VM = "collabhub-demo"
PROBE_COMMENT = '"probe"'


# --- rendering, as Ansible would -----------------------------------------------------------


def _defaults() -> dict[str, Any]:
    values: dict[str, Any] = yaml.safe_load((OPS / "group_vars" / "all.yml").read_text())
    # One pass for defaults that name other defaults (`demo_console_log`).
    for key, value in values.items():
        if isinstance(value, str) and "{{" in value:
            values[key] = jinja2.Template(value).render(**values)
    return values


def render(template: str, **overrides: Any) -> str:
    # Shell scripts, nftables and YAML, not HTML: escaping would change what Ansible writes.
    env = jinja2.Environment(  # noqa: S701
        loader=jinja2.FileSystemLoader(OPS / "templates"),
        undefined=jinja2.StrictUndefined,
        keep_trailing_newline=True,
    )
    env.filters["to_json"] = json.dumps
    env.filters["bool"] = lambda v: str(v).lower() in {"1", "true", "yes", "on"}
    env.globals["lookup"] = lambda _kind, _name: ""
    return env.get_template(template).render(**{**_defaults(), **overrides})


def _playbook(name: str) -> list[dict[str, Any]]:
    return yaml.safe_load((OPS / name).read_text())


def _tasks(play_file: str) -> list[dict[str, Any]]:
    found: list[dict[str, Any]] = []

    def walk(tasks: list[dict[str, Any]]) -> None:
        for task in tasks:
            found.append(task)
            for key in ("block", "rescue", "always"):
                walk(task.get(key, []))

    for play in _playbook(play_file):
        walk(play.get("tasks", []))
    return found


def _task(play_file: str, name: str) -> dict[str, Any]:
    matches = [t for t in _tasks(play_file) if t.get("name") == name]
    assert len(matches) == 1, f"{len(matches)} tasks named {name!r} in {play_file}"
    return matches[0]


def _chain(ruleset: str, chain: str) -> list[str]:
    """The rule lines of one chain in a rendered ruleset, comments and blanks dropped."""
    lines, inside = [], False
    for raw in ruleset.splitlines():
        line = raw.strip()
        if line.startswith(f"chain {chain} "):
            inside = True
            continue
        if inside and line == "}":
            break
        if inside and line and not line.startswith("#"):
            lines.append(line)
    return lines


# --- the VM: what QEMU gives it ------------------------------------------------------------


def _virt_install() -> list[str]:
    return [str(a) for a in _task("build.yml", "Start the VM")["ansible.builtin.command"]["argv"]]


def test_the_vm_cannot_run_vms_of_its_own() -> None:
    """Nested KVM is where escape bugs cluster, and k3d needs none of it."""
    cpu = [a for a in _virt_install() if a.startswith("--cpu=")]
    assert len(cpu) == 1, cpu
    assert cpu[0].startswith("--cpu=host-passthrough,disable="), cpu[0]


def test_nesting_is_off_on_the_host_as_well() -> None:
    written = " ".join(str(t) for t in _tasks("host.yml"))
    assert "options kvm_intel nested=0" in written
    assert "options kvm_amd nested=0" in written


def test_the_vm_has_no_usb_and_no_memory_balloon() -> None:
    argv = _virt_install()
    assert "--controller=usb,model=none" in argv
    assert "--memballoon=none" in argv


def test_the_seed_drive_is_taken_away_not_just_emptied() -> None:
    shell = _task("build.yml", "The seed and its token go")["ansible.builtin.shell"]
    assert "detach-disk" in shell
    assert "--config" in shell


# --- the VM's network: nothing on the host to talk to ----------------------------------------


def test_the_vms_network_hands_out_no_addresses() -> None:
    """The VM's address is static, so a DHCP server is only a host process it could reach."""
    assert "<dhcp" not in render("network.xml.j2")


@pytest.mark.parametrize("phase", ["sealed", "build"])
def test_nothing_from_the_vm_reaches_a_host_process(phase: str) -> None:
    ruleset = render("demo-guard.nft.j2", phase=phase)
    into_host = [r for r in _chain(ruleset, "input") if BRIDGE in r]
    out_of_host = [r for r in _chain(ruleset, "output") if BRIDGE in r]
    assert into_host, "the input chain names no bridge rule"
    assert all(r.endswith("drop") for r in into_host), into_host
    assert all(r.endswith("drop") for r in out_of_host), out_of_host


def test_more_addresses_can_be_blocked_from_the_inventory() -> None:
    """The lab's own WAN address, say, which 80/443 'to anywhere' would include in the build."""
    assert _defaults()["demo_blocked_extra_v4"] == []
    ruleset = render("demo-guard.nft.j2", phase="build", demo_blocked_extra_v4=["203.0.113.7/32"])
    private = ruleset.split("set private4", 1)[1].split("}", 1)[0]
    assert "203.0.113.7/32" in private
    assert "10.0.0.0/8" in private


# --- seeing what the guard drops -------------------------------------------------------------


@pytest.mark.parametrize("phase", ["sealed", "build"])
def test_the_probes_own_drop_is_counted_apart(phase: str) -> None:
    """The hourly probe tries the internet on purpose; its drop must not read as an attack."""
    ruleset = render("demo-guard.nft.j2", phase=phase, demo_probe_internet="198.51.100.9:443")
    egress = _chain(ruleset, "egress")
    probe = [r for r in egress if "198.51.100.9" in r]
    assert len(probe) == 1, egress
    assert "tcp dport 443" in probe[0]
    assert "counter" in probe[0]
    assert f"comment {PROBE_COMMENT}" in probe[0]
    assert egress.index(probe[0]) == len(egress) - 3, "the probe's rule sits just above the log"


@pytest.mark.parametrize("phase", ["sealed", "build"])
def test_anything_else_dropped_is_logged_then_counted(phase: str) -> None:
    egress = _chain(render("demo-guard.nft.j2", phase=phase), "egress")
    assert egress[-2].startswith("limit rate"), egress[-2]
    assert 'log prefix "demo-guard: drop "' in egress[-2]
    assert egress[-1] == "counter drop"


def test_the_probe_tries_the_address_the_guard_counts_apart() -> None:
    probe = render(
        "vm/demo-probe.sh.j2", demo_probe_internet="198.51.100.9:443", demo_probe_targets=[]
    )
    assert "198.51.100.9" in probe
    assert "github.com" not in probe


# --- demo-guard, run --------------------------------------------------------------------------

FAKE_RECORDER = '#!/bin/bash\nprintf "%s\\n" "$*" >>"$FAKE_LOG/{name}"\n'
# `nft list table|chain <family> <table> [<chain>]` answers from the environment; all is recorded.
FAKE_NFT = """#!/bin/bash
printf "%s\\n" "$*" >>"$FAKE_LOG/nft"
if [ "$1" = list ]; then
  [ "$FAKE_NFT_TABLE" = present ] || exit 1
  [ "$2" = chain ] && [ "$5" = egress ] && printf "%s\\n" "$FAKE_NFT_EGRESS"
  [ "$2" = chain ] && [ "$5" = forward ] && echo 'iifname "virbr-demo" ip daddr @private4 drop'
fi
exit 0
"""
# `ip rule show|list` prints $FAKE_IP_RULES; `ip rule add|del` is recorded.
FAKE_IP = """#!/bin/bash
printf "%s\\n" "$*" >>"$FAKE_LOG/ip"
case "$2" in show|list|"") printf "%s" "$FAKE_IP_RULES" ;; esac
exit 0
"""


def _blocked_ranges() -> list[str]:
    defaults = _defaults()
    return list(defaults["demo_private_v4"]) + list(defaults.get("demo_blocked_extra_v4", []))


def _rules_in_place() -> str:
    return "".join(f"100:\tfrom all to {r} iif {BRIDGE} unreachable\n" for r in _blocked_ranges())


class Guard:
    def __init__(self, tmp: Path) -> None:
        self.tmp = tmp
        self.state = tmp / "state"
        (self.state / "guard").mkdir(parents=True)
        for phase in ("sealed", "build"):
            (self.state / "guard" / f"{phase}.nft").write_text("# rendered elsewhere\n")
        self.bin = tmp / "bin"
        self.bin.mkdir()
        self.logs = tmp / "logs"
        self.logs.mkdir()
        fakes = {"nft": FAKE_NFT, "ip": FAKE_IP}
        for name in ("virsh", "conntrack", "systemctl", "systemd-run", "logger"):
            fakes[name] = FAKE_RECORDER.format(name=name)
        for name, body in fakes.items():
            path = self.bin / name
            path.write_text(body)
            path.chmod(0o755)
        script = tmp / "demo-guard"
        script.write_text(render("demo-guard.sh.j2", demo_state_dir=str(self.state)))
        script.chmod(0o755)
        self.script = script

    def run(self, *args: str, **env: str) -> subprocess.CompletedProcess[str]:
        environment = {
            "PATH": f"{self.bin}:/usr/bin:/bin",
            "FAKE_LOG": str(self.logs),
            "FAKE_NFT_TABLE": "present",
            "FAKE_NFT_EGRESS": "",
            "FAKE_IP_RULES": _rules_in_place(),
            **env,
        }
        return subprocess.run(  # noqa: S603 — argv is the test's own: /bin/bash and its script
            [BASH, str(self.script), *args],
            env=environment,
            capture_output=True,
            text=True,
            timeout=30,
            check=False,
        )

    def calls(self, tool: str) -> list[str]:
        path = self.logs / tool
        return path.read_text().splitlines() if path.exists() else []


@pytest.fixture
def guard(tmp_path: Path) -> Guard:
    return Guard(tmp_path)


def test_sealing_cuts_the_connections_the_vm_already_has(guard: Guard) -> None:
    """Swapping the table leaves conntrack alone: a connection from the build would outlive it."""
    done = guard.run("sealed")
    assert done.returncode == 0, done.stderr
    vm = f"{_defaults()['demo_subnet_prefix']}.10"
    cut = [c for c in guard.calls("conntrack") if c.startswith("-D")]
    assert any(f"-s {vm}" in c for c in cut), guard.calls("conntrack")


@pytest.mark.parametrize("phase", ["sealed", "build"])
def test_every_phase_also_blocks_private_ranges_in_routing(guard: Guard, phase: str) -> None:
    """A second layer that isn't nftables: a flushed ruleset still leaves the LAN unroutable."""
    done = guard.run(phase, FAKE_IP_RULES="")
    assert done.returncode == 0, done.stderr
    added = [c for c in guard.calls("ip") if c.startswith("rule add")]
    for blocked in _blocked_ranges():
        assert any(
            f"iif {BRIDGE}" in c and f"to {blocked}" in c and "unreachable" in c for c in added
        ), (
            blocked,
            added,
        )


def test_the_routing_block_is_not_added_twice(guard: Guard) -> None:
    done = guard.run("sealed")
    assert done.returncode == 0, done.stderr
    assert [c for c in guard.calls("ip") if c.startswith("rule add")] == []


def test_check_destroys_the_vm_when_the_guard_table_is_gone(guard: Guard) -> None:
    done = guard.run("check", FAKE_NFT_TABLE="missing")
    assert done.returncode != 0
    assert f"destroy {VM}" in guard.calls("virsh")


def test_check_destroys_the_vm_when_the_routing_block_is_gone(guard: Guard) -> None:
    done = guard.run("check", FAKE_IP_RULES="")
    assert done.returncode != 0
    assert f"destroy {VM}" in guard.calls("virsh")


def test_check_leaves_a_guarded_vm_alone(guard: Guard) -> None:
    done = guard.run("check")
    assert done.returncode == 0, done.stderr
    assert not any(c.startswith("destroy") for c in guard.calls("virsh"))


def test_status_reports_what_the_guard_dropped(guard: Guard) -> None:
    egress = "\n".join(
        [
            f"ip daddr 1.1.1.1 tcp dport 443 counter packets 3 bytes 180 drop comment {PROBE_COMMENT}",
            'limit rate 6/minute burst 5 packets log prefix "demo-guard: drop "',
            "counter packets 12 bytes 720 drop",
        ]
    )
    done = guard.run("status", FAKE_NFT_EGRESS=egress)
    assert done.returncode == 0, done.stderr
    assert "dropped=12" in done.stdout.split()
    assert "probe_dropped=3" in done.stdout.split()


# --- the host ----------------------------------------------------------------------------------


def _apt(state: str | None) -> list[str]:
    names: list[str] = []
    for task in _tasks("host.yml"):
        apt = task.get("ansible.builtin.apt")
        if apt and apt.get("state") == state:
            names += apt["name"] if isinstance(apt["name"], list) else [apt["name"]]
    return names


def test_conntrack_is_installed() -> None:
    assert "conntrack" in _apt(None)


def test_no_other_firewall_manager_is_installed() -> None:
    """ufw or firewalld flushes the ruleset when it starts, and the guard's table with it."""
    assert {"ufw", "firewalld"} <= set(_apt("absent"))


def test_networkd_leaves_the_routing_block_alone() -> None:
    """networkd drops routing rules it didn't make whenever it reconfigures, unless told not to."""
    written = " ".join(str(t) for t in _tasks("host.yml"))
    assert "ManageForeignRoutingPolicyRules=no" in written


def test_the_watch_runs_every_few_seconds() -> None:
    timer = render("demo-guard-watch.timer.j2")
    service = render("demo-guard-watch.service.j2")
    assert "OnUnitActiveSec=15s" in timer
    assert "ExecStart=/usr/local/sbin/demo-guard check" in service
    enabled = [
        t
        for t in _tasks("host.yml")
        if (t.get("ansible.builtin.systemd_service") or {}).get("name") == "demo-guard-watch.timer"
    ]
    assert len(enabled) == 1
    assert enabled[0]["ansible.builtin.systemd_service"]["enabled"] is True


def test_status_shows_the_guards_recent_drops() -> None:
    written = " ".join(str(t) for t in _tasks("status.yml"))
    assert "demo-guard: drop" in written


# --- the VM's own background work ------------------------------------------------------------

INTERNET_TIMERS = ["apt-daily.timer", "apt-daily-upgrade.timer", "motd-news.timer"]


def test_the_vm_runs_no_timer_that_needs_the_internet() -> None:
    """Sealed, they can only fail — and each failure is a drop that would hide a real one."""
    user_data = yaml.safe_load(render("vm/user-data.yml.j2", demo_tunnel_token="t"))
    commands = [" ".join(str(part) for part in c) for c in user_data["runcmd"]]
    masked = [c for c in commands if c.startswith("systemctl mask --now")]
    assert len(masked) == 1, commands
    for timer in INTERNET_TIMERS:
        assert timer in masked[0]
    assert commands.index(masked[0]) < commands.index("/usr/local/sbin/demo-build")
