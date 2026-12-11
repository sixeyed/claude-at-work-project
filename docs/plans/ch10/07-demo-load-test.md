# The public demo under 100 viewers — load test

**Run:** 2026-12-10 · **Against:** the public demo (design `06-demo-environment-design.md`), built from
`main` at 6406e26b, sealed, through Cloudflare from one controller on a home connection · **Zone
rules:** neither the cache rule nor the `/auth/viewer` rate limit existed yet

## What a viewer did

Each simulated viewer followed the SPA's demo-mode behaviour (mapped from `src/frontend`):

- loaded `/` and its assets, read `/auth/config`, took a viewer token, then read `users/me`,
  `workspaces`, preferences, the channel list and the workspace members;
- held the Messaging socket in `#general`, joining and refetching history as the SPA does;
- polled the channel list and mention count every 30 s and `/auth/config` every 60 s;
- renewed its token at `expiresIn − 60` s (14 min), reopening its socket and refetching, as the SPA
  does on every new token;
- every 15–60 s, at random: switched channel (40 %), opened a thread (25 %), paged back (15 %),
  searched (10 %), or opened a design over the Canvas socket for 20–60 s (10 %).

100 viewers arrived over 5 minutes and stayed 20 more, so every viewer renewed at least once.
Measured: latency and status per endpoint at the client; the VM's CPU and network from the host
(`virsh domstats`, every 15 s); memory and pods from the VM's own `DEMO-STATUS` console lines.

## Results

| | Idle (no viewers) | 100 viewers, steady |
|---|---|---|
| Requests | — | 13–16 /s |
| Latency, all requests | — | p50 80–95 ms, p95 140–170 ms |
| VM CPU | 1.18 cores | 1.50–1.57 cores |
| VM upload | 3 kbit/s | 560–770 kbit/s |
| VM memory | 42 % of 10 GB | 44 % |

- **No failed request:** 19,340 HTTP requests, every one a 200. Slowest: `mentions/count` 1.3 s once,
  search 0.9 s; every endpoint's p95 is under 210 ms.
- **Sockets:** 200 Messaging connects (100 first, 100 on renewal) and 323 Canvas join-and-syncs,
  all successful; 1,255 channel joins; 11,542 live events received.
- **7 Messaging sockets dropped once**, all in the same minute (minute 10, well before any
  renewal), none after. No pod restarted and the cycle didn't change, so the likeliest cause is
  one of cloudflared's edge connections recycling. The client reconnects automatically, as the
  SPA does, but the script didn't count reconnects, so that they came back is not measured.
- **The bundle** came from Cloudflare's cache (`cf-cache-status: HIT`, 292 kB gzipped): the SPA
  serves `/assets/*` as `public, max-age=31536000, immutable`, which Cloudflare caches by default.

## What it means

- **100 concurrent viewers is comfortable.** The load added about 0.35 of a core and 2 % memory;
  the VM's 4 vCPU and 10 GB have several times that headroom. The always-on cost is the idle
  1.2 cores — the replay, indexing and the k3d control plane — not the viewers.
- **Upload is the number to watch,** at about 7 kbit/s per viewer once the bundle is cached at the
  edge: 100 viewers is under 1 Mbit/s. A rush of new arrivals costs mostly `index.html` and API
  calls, since the bundle is served by Cloudflare.
- **The cache rule is not needed** for the bundle; Cloudflare already caches it. `index.html` is
  `no-cache` and should stay that way, so a rebuild's new bundle is picked up.
- **The `/auth/viewer` rate limit is still wanted,** for abuse rather than load: a viewer takes a
  token every 14 minutes, so a per-IP limit of a few per 10 s will not touch a real reader.

## Not covered

- A demo reset under load (a cycle is 6 hours); the 24-hour soak will see several.
- Many distinct client IPs: all 100 viewers came from one address through one Cloudflare edge.
- Browsers: no rendering, and HTTP/1.1 from the client rather than a browser's HTTP/2 or 3.

The script was a scratch tool for this run (Python, `httpx` and `python-socketio` from the seed
tool's dependencies); it can be added to the repo if the test is to be repeated.
