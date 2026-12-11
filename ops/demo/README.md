# The public demo environment

CollabHub in demo mode, on the internet, from a VM that can reach nothing on the LAN and — once
built — nothing on the internet but Cloudflare's tunnel edge. Why and how:
`docs/plans/ch10/06-demo-environment-design.md`.

Run from this directory, on a controller with Ansible and SSH (and sudo) to the demo host.

## Once

1. `cp inventory.example.yml inventory.yml` and fill it in. `inventory.yml` is gitignored:
   everything about a real lab — hosts, addresses, domain, cluster — goes there and nowhere else.
2. In the Cloudflare dashboard, for the demo's zone: a cache rule for `<demo hostname>/assets/*`
   and a rate-limiting rule on `POST /auth/viewer`.
3. `ansible-playbook host.yml` — cordons and drains the host if it is a cluster node, installs
   KVM, removes any other firewall manager, turns nested KVM off, and loads the guard, sealed,
   with its watch: every 15 seconds the VM is destroyed if the guard is gone. Better still, put
   the host on a network of its own on the router, allowed out to the internet and nothing else.

## Build, rebuild, kill

With `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_ZONE_ID` in the
environment (the same token as named-tunnel previews):

```bash
ansible-playbook build.yml -e demo_ref=<tag>   # build, or rebuild: whatever was there goes first
ansible-playbook status.yml                    # guard phase and drops, VM, console, public URL
ansible-playbook kill.yml                      # VM, disks, tunnel and DNS names gone
```

A release is a `vX.Y.Z` tag on `main`: `.github/workflows/release.yml` builds every image once
and pushes it to ghcr.io at the tag. With `demo_image_registry` set, the VM pulls that release
rather than building it, and the demo runs exactly the released images — its sidebar names the
tag. After a release's first push, make each new package public in its GitHub settings: the VM
holds no credential to pull a private one. Without `demo_image_registry`, the VM clones
`demo_ref` and builds it, which takes about ten minutes longer.

Nobody logs in to the VM. If anything about it looks wrong, kill it or build it again.

`demo-guard status` on the host prints `dropped=` and `probe_dropped=`: the probe's hourly try
at the internet is expected, anything else is the VM trying something it shouldn't, and is in the
kernel log as `demo-guard: drop` (`status.yml` shows the last ones).
