# The public demo environment — design

**Status:** approved, 2026-12-10 · **Builds on:** register D58–D60 (demo mode, reset, replay) and
`03-preview-named-tunnels-design.md` (named tunnels) · **Built in:** `ops/demo/`,
`scripts/demo-tunnel.sh`

This doc names no machine, cluster, address or domain. A real lab's are the inventory's
(`ops/demo/inventory.yml`, gitignored, copied from `inventory.example.yml`); here they are *the
demo host*, *its cluster*, *the LAN* and *the demo's hostname*.

## Intent

Readers of the book should be able to open a link and watch CollabHub at work: the seed team
talking, designing and shipping, replayed live in demo mode. That link stays up for months, open to
anyone on the internet, served from a machine in a home lab.

The risk is not the demo going down; it is the demo being the way in. Demo mode is read-only and
has no sign-in, but it is still five services, three Redis instances, Postgres, Elasticsearch and
Garage behind one public hostname. If any of it is ever compromised, the attacker must find
themselves in a box that can reach nothing: not the LAN, not the host's cluster, not the host
itself, and — once it is built — not even the internet.

So the demo runs in a **disposable VM that is sealed after it is built**. Nobody logs in to it. If
anything looks wrong, it is destroyed and rebuilt from a tag, not investigated in place.

## Goals

- The demo's hostname serves CollabHub with `DEMO_MODE=1`, replaying a 6-hour cycle for ever.
- One command from the controller (the author's laptop) builds it from scratch, and the same
  command rebuilds it.
- One command kills it: the VM is gone and the hostname answers nothing from the lab.
- The VM can never open a connection to a private address, and nothing can open one to it.
- After the build, the VM can reach only Cloudflare's tunnel edge, DNS and time.
- The 100-viewer load test runs against it before the link is published.

## Non-goals

- High availability. One VM, one host. Downtime during a rebuild (about half an hour) is fine.
- Shell access to the running VM, for anyone, for any reason.
- Updating the demo in place. A new version is a rebuild from a new tag.
- Watching the VM from inside. What it does is judged from the host: its console, and what the
  guard drops.

## Decided with the author (2026-12-10)

1. **The demo host may also be a node of a Kubernetes cluster.** If so it is cordoned and drained
   and stays a member; taking it out is a later step. (Done for the lab on 2026-12-11: its host is
   no longer a node, and the cluster settings are empty.) Its context and node name are inventory
   settings, and with none set the cluster steps are skipped.
2. **Isolation is the host's nftables**, loaded before the VM's network exists, with routing rules
   under it as a second layer (amended 2026-12-11, *Hardening* below). The router can add its own:
   the lab's host now sits on a network of its own that the router lets reach the internet only,
   with nothing in from the LAN but SSH to the host.
3. **The VM runs a release's images** (amended 2026-12-11): a `vX.Y.Z` tag's images are built
   once by the repo's release workflow and pulled from ghcr.io (`demo_image_registry`), so the
   demo runs exactly what was released and names it in the sidebar. With no registry set, the VM
   builds the images itself from the public repo at `demo_ref`, as first built.
4. **The VM holds only a tunnel's run token**, never a Cloudflare API token. Cloudflare caches the
   hashed SPA bundle (by default, no rule needed) and rate-limits `/auth/viewer`.
5. **The firewall has two phases**: *build* (no LAN, internet open) then *sealed* (Cloudflare's
   tunnel edge, DNS and NTP only). That is how a locked-down VM gets its code: the lock is on the
   LAN from the start, and on the internet once the build is done.
6. **Nothing private in the repo.** Every name, address and domain of a real lab is an inventory
   variable; the defaults in `ops/demo/group_vars/all.yml` hold only public facts.

## How it fits together

```
 controller (ansible-playbook; Cloudflare settings in its environment)
   │ ssh to the host only — never the VM
   ▼                                                      Cloudflare
 demo host (Ubuntu, KVM; maybe a cordoned k8s node)       ┌───────────────────────────┐
 ├─ nftables table inet demo_guard ◄── the gatekeeper,    │ <demo hostname>           │
 │    owned by the host, loaded before libvirt            │ <demo s3 hostname>        │
 ├─ libvirt network demo-isolated (NAT, no IPv6, no DNS)  │ cache: /assets/*          │
 └─ VM collabhub-demo                                     │ rate limit: /auth/viewer  │
      ├─ Docker + k3d cluster collabhub (127.0.0.1:8080)  └─────────────▲─────────────┘
      ├─ namespace collabhub-demo, DEMO_MODE=1                          │ outbound only,
      └─ cloudflared (systemd) ─────────────────────────────────────────┘ 7844 tcp/udp
```

Ansible talks only to the **host**. It has no route, key or reason to reach the VM. Everything
inside the VM is done by its own first boot (cloud-init); the host sees it only through the serial
console, and the controller from outside, through the public URL.

## The host — `ops/demo/host.yml`, once

**If it is a cluster node** (`demo_k8s_context` set), from the controller:
1. With `demo_k8s_longhorn`: Longhorn scheduling off and eviction requested on the node, then a
   wait until no replica lives there — a plain drain would leave volumes degraded.
2. Cordon, then drain with `--ignore-daemonsets --delete-emptydir-data`.
3. Remove `demo_k8s_labels_to_remove`. Cordoning does not move DaemonSets; a DaemonSet selected
   by a node label leaves only when the label does. Before removing an ingress label, check the
   cluster has another ingress node and nothing on the LAN (a port-forward, a DNS record) points
   at this host for ingress.

Then on the host: `qemu-system-x86 libvirt-daemon-system virtinst cloud-image-utils nftables
conntrack`, with `ufw` and `firewalld` purged (either flushes the ruleset when it starts); nested
KVM off (`/etc/modprobe.d`, from the next boot); networkd told to leave routing rules it didn't
make alone; the guard (below) installed and loaded sealed, and its watch; libvirt's `default`
network stopped; and the VM's network `demo-isolated` — NAT, one /24 nothing on the LAN uses
(`demo_subnet_prefix`), **no IPv6**, **no DHCP** (cloud-init fixes the VM's address), and
libvirt's DNS off, so the VM uses public resolvers and never the LAN's router.

### The guard: `table inet demo_guard`

A table of the host's own, loaded by `demo-guard.service` before libvirt starts and required by
it: if the guard can't load, the VM can't start. It never edits k3s's or libvirt's tables: a
`drop` in any nftables table is final, so this one can only take away, and nothing another table
adds can let the VM out. Its chains hook at priority `-10`. Each phase is a whole file, checked by
`nft -c` when rendered and swapped in one transaction (`demo-guard sealed|build|status|check`).

Both phases:

| Chain | Rule |
|---|---|
| forward | any IPv6 to or from the VM's bridge: **drop** |
| forward | into the VM, anything but a reply: **drop** |
| forward | VM → `demo_private_v4` (RFC 1918, link-local, CGNAT, multicast, reserved) and `demo_blocked_extra_v4` (any other address the lab wants out of reach): **drop** |
| input | VM → host: **drop**, all of it |
| output | host → VM: **drop**, all of it |

Both phases let the VM out to `demo_tunnel_edge` on 7844 tcp and udp and DNS to `demo_dns`.
**Build** adds any public address on 80 and 443, and NTP. **Sealed** adds only NTP to `demo_ntp`
(Cloudflare's time servers; tokens expire, so the clock matters). The tunnel is open during the
build because the build checks the demo through it: `deploy.sh app` waits for the public origin
to answer.

`demo-guard build` sets a systemd timer **before** it opens the internet, which seals the VM after
`demo_build_window_minutes` (60) whatever happens. If the play dies or the laptop sleeps, the
internet does not stay open. Every boot of the host loads *sealed*. Sealing also deletes the VM's
conntrack entries, so a connection opened in the build doesn't outlive it as "established".

The egress chain ends by dropping the probe's own try at the internet (`demo_probe_internet`)
under a counter of its own, then logging anything else it drops (rate-limited, `demo-guard: drop`
in the kernel log) before counting it. `demo-guard status` prints both counts and `status.yml`
the last logged drops: once the VM's own timers that need the internet are masked, a drop is
the VM trying something it shouldn't. **Open (2026-12-14):** the first hardened build, sealed,
still logs a steady retry to a GitHub address on 443 (488 drops in its first hours). Blocked as it
should be, but unexplained: until it is found and stopped, it is noise that hides a real drop.

### Hardening (2026-12-11)

From a security review of the running demo, on the assumption the VM is taken over:

- **A second layer.** Both phases also add routing rules (`ip rule … iif <bridge> to <range>
  unreachable`, priority 100) for every blocked range, so a flushed ruleset still leaves the LAN
  unroutable from the VM. They sit after the kernel's `local` table, so the host's own addresses
  are the guard's input chain's to protect, not theirs.
- **A watch.** `demo-guard-watch.timer` runs `demo-guard check` every 15 seconds: if the table,
  its private-address drop or any routing rule is gone, it logs and destroys the VM. It doesn't
  repair either: a VM that outlived its guard is rebuilt.
- **Less to attack in QEMU.** The VM's CPU hides `vmx`/`svm`, and it has no USB controller and no
  memory balloon. The seed's CD drive is removed from its definition, not just emptied, and the
  build powers the VM off and on (not a reboot, which keeps the QEMU process) so it is gone.
- **Nothing on the host to talk to.** No DHCP server on the VM's network: the input chain drops
  everything from the bridge.

Accepted as they are: DNS and the tunnel itself as a channel out (the VM must have both); the
tunnel's run token inside the VM (a new tunnel per build kills it); the console log, which
only the host's root reads; and **the lab's own WAN address in the build phase** (decided
2026-12-14). Sealed, the VM can't reach it: it isn't on the allow-list. During a build, "any
public address on 80 and 443" includes it, and so whatever the router forwards on those ports.
That window is minutes long, runs only the VM's own cloud-init pulling a pinned release, and comes
before the demo is public; and the address is dynamic, so a fixed `demo_blocked_extra_v4` entry
would go stale. The setting stays for addresses that don't move.

## The VM — first boot

4 vCPU, 10 GB, a 60 GB disk made from the Ubuntu 26.04 cloud image (checksum checked), an address
fixed by cloud-init, no IPv6, the serial console logged by the host; no nested virtualisation, no
USB and no memory balloon. cloud-init creates **no
users** and no keys. `/usr/local/sbin/demo-build` then:

1. Installs Docker (Ubuntu's packages), and k3d, kubectl, Helm and cloudflared at the versions and
   **sha256s pinned** in `demo_tools`.
2. Moves the run token into a root-only env file for `demo-tunnel.service` (cloudflared, as a
   dynamic user, metrics on 127.0.0.1:20241), shreds every other copy — cloud-init's included —
   and starts it. The tunnel comes before the deploy because `deploy.sh app` checks the app
   answers on its public origin.
3. Clones `demo_repo_url` at `demo_ref` — public, so no credential.
4. Makes random credentials for every secret in the deps chart; the k3d values' ones are in a
   public repo. They exist only in this process and the cluster's Secrets.
5. With `KUBE_CONTEXT=k3d-collabhub`, `NAMESPACE=collabhub-demo`, `DEMO_MODE=1` and both origins
   on the demo's hostnames: `deploy.sh cluster`; then either the release's images, with
   `IMAGE_REGISTRY=<demo_image_registry>` and `IMAGE_TAG=<demo_ref>`, or `build.sh --push` (the
   `demo` image carries the seed package); then `deploy.sh infra -- <credentials>`, `deploy.sh app`. Steps, not `up`: `up`
   does not build, and arguments after `--` would reach both charts.
6. Waits for `/api/v1/auth/config` to say `demoMode: true` with a cycle id.
7. Locks itself: `openssh-server` purged, every password locked, cloud-init disabled.
8. Runs the probe, then prints `DEMO-BUILD-DONE <ref>` to the console.

Only step names reach the console; the detail stays in `/var/log/demo-build.log` inside the VM.
cloud-init also masks `apt-daily`, `apt-daily-upgrade` and `motd-news`: sealed, they could only
fail, and each try would be a drop on the host. After that the VM's only telemetry is the console: `DEMO-STATUS` every 5 minutes (pods running,
cycle id, disk, memory) and `DEMO-PROBE` at every boot and hourly — whether each target in
`demo_probe_targets` (the host, its gateway, the bridge's host side, plus any
`demo_probe_extra_targets`), the internet and the tunnel answer.

## Cloudflare — `scripts/demo-tunnel.sh`

Run on the controller, with `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID` and
`CLOUDFLARE_ZONE_ID` in the environment, over the preview code's `scripts/lib/cloudflare.sh`:

- `up APP_HOST S3_HOST TOKEN_FILE` makes a remotely-managed tunnel `collabhub-demo-<timestamp>`
  serving both names from `http://localhost:8080` (Traefik routes by Host, as in a preview) and a
  404 for anything else, points both proxied CNAMEs at it, writes its run token to `TOKEN_FILE`
  (mode 600) and prints the tunnel id. The token never reaches stdout, a log or argv.
- `down APP_HOST S3_HOST` deletes each name only while it points at a demo tunnel, then every
  `collabhub-demo-*` tunnel. Nothing else is touched; the preview code's own guard
  (`collabhub-preview-*`, `*-collabhub*`) is separate.

A new tunnel per build means a token taken from a compromised VM dies with it.

**Once, by hand in the dashboard** (a zone setting the preview token can't write): a rate-limiting
rule on `POST /auth/viewer` — 10 requests per 10 seconds per IP, then blocked for 10 seconds. Made
and tested (the 11th request answers 429). No cache rule: the SPA serves `/assets/*` as `public,
max-age=31536000, immutable`, which Cloudflare caches by default (`07-demo-load-test.md`).

## The playbooks — `ops/demo/`

| | |
|---|---|
| `host.yml` | The host, above. Safe to rerun; a rerun also seals. |
| `build.yml [-e demo_ref=<tag>]` | Kill what is there; a new tunnel; the seed image; the build phase; the VM; wait for `DEMO-BUILD-DONE`; seal; eject, remove and shred the seed; power off and on under seal; check. Any failure: seal, print the console's tail, fail. |
| `kill.yml` | Seal, destroy the VM and its disks, `demo-tunnel.sh down`. |
| `status.yml` | The guard's phase and drop counts, the VM's state, the console's last lines, the guard's last logged drops, the public URL. |

A rebuild is `build.yml` again. There is no other way to change the VM.

## Checks

`build.yml` passes only if:

1. **The build-phase probe** shows every private target blocked and the tunnel up.
2. **After a power cycle under seal**, the VM has no CD drive, and the probe shows every target blocked, the internet blocked and
   the tunnel up — so the stack comes back with nothing but the edge, pulling no image.
3. `https://<demo hostname>/api/v1/auth/config` answers through Cloudflare with `demoMode: true`
   and a cycle id.

By hand, before the link is published: `scripts/smoke.sh --origin https://<demo hostname>` (its
demo checks skip sign-in); the rate limit answering 429; the 100-viewer load test (with the limit
raised for the test's address, or it measures the limit); 24 hours sealed with a reset seen in
`DEMO-STATUS`; and `kill.yml` leaving the hostname dead.

Done: the load test (2026-12-10, `07-demo-load-test.md`: no errors, p95 under 170 ms) and the
429. Still to record: a full smoke run on the hardened build (its new overscroll check fails
until a release carries the fix), 24 hours sealed with a reset, and `kill.yml`.

## What this assumed — what the builds found

- libvirt's NAT works on a host also running a k3s agent, and `demo_guard` sits beside k3s's and
  libvirt's tables without either flushing it (the host's own `nftables.service` stays disabled:
  its config starts with `flush ruleset`). **Held** on the first build, while the host was still a
  node; moot for the lab since it left its cluster.
- A running cloudflared needs only the edge on 7844 (no `api.cloudflare.com` on 443). **Held:**
  every sealed probe shows the tunnel up, and the demo answers through it.
- k3d's containers come back after a reboot, and nothing pulls an image after the build. **Held
  once the release was pinned** (#65): before that, an image pull after the reboot under seal failed.
- 10 GB is enough for a cycle's peak with 100 viewers (about 2.7 GB idle on k3d). **Held:** 44 %
  under the load test.

## Later

Both earlier items are done for the lab (2026-12-11): the host left its cluster, and sits on a
network of its own on the router. In the repo they stay inventory choices.
