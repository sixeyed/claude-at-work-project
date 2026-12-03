# Previews on named tunnels, when an account is set up

Numbered after `01`/`02` (the seed data), which live on their own branch.

## Why

A preview is public on two cloudflared **quick tunnels** (ADR `261015-preview-environments-on-quick-tunnels`,
register D45). Quick tunnels are anonymous, and `api.trycloudflare.com` rate-limits them per IP.
GitHub's hosted runners share IPs, so a preview often gets `429 … Tunnelstore request failed`
three times running and the delivery stops at acceptance with `needs_human` — gh-34 is the
latest of several. The retries today are 10 s apart, inside the same rate-limit window.

## What changes

1. **Quick tunnels back off on a 429.** When a tunnel's log shows a 429, the next attempt waits
   30 s, then 60 s, then 120 s (four attempts in all), instead of 10 s each time. Any other
   miss keeps today's 10 s. No account needed; this is the default.
2. **Named tunnels when an account is set up.** With all four of `CLOUDFLARE_API_TOKEN`,
   `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_ZONE_ID` and `PREVIEW_DOMAIN` set, `preview up` uses
   the Cloudflare API instead of quick tunnels. Some but not all set is an error, as Slack's
   pair is. None set is quick tunnels.
3. **Optional, and advisory.** `docs/delivery/prerequisites.md` gets a section saying so: set it
   up if previews often fail on 429s. `delivery prereqs` reports it as ○ when absent and ✗ when
   only some of it is set.

## Named tunnels

- **Hostnames, stable per branch:** `<label>.<PREVIEW_DOMAIN>` for the app and
  `<label>-s3.<PREVIEW_DOMAIN>` for object storage, where `<label>` is
  `<preview_slug(branch)>-collabhub`, cut and hash-suffixed so the `-s3` one is within a DNS
  label's 63 characters. One level under the zone, so Cloudflare's free Universal SSL covers
  them. For the book: `feature-gh-34-collabhub.claude-at-work.com`.
- **One tunnel per `up`, not per branch.** `up` creates a remotely-managed tunnel named
  `collabhub-<namespace>-<run>` (`<run>` is `GITHUB_RUN_ID` or a timestamp), configures its
  ingress — both hostnames to the k3d load balancer, then `http_status:404` — and upserts two
  proxied CNAMEs to `<tunnel-id>.cfargotunnel.com`. The last `up` owns the hostnames: when a
  delivery run's preview hands over to `preview.yml`'s, two runners never serve one tunnel,
  which Cloudflare would load-balance between two different clusters.
- **One `cloudflared` process**, `cloudflared tunnel --no-autoupdate run`, with the tunnel
  token in `TUNNEL_TOKEN` — never in argv, where `ps` shows it.
- **`preview url` needs no token.** The state directory records the mode, the tunnel id and
  both URLs; liveness is today's: the process running and each URL answering anything but
  nothing or 530.
- **`preview down`** stops the process, deletes this `up`'s tunnel, and deletes each CNAME only
  if it still points at that tunnel, so it never removes a newer preview's. Without the token
  it stops the process and says what it left.
- **A sweep in every `up`:** deletes `collabhub-preview-*` tunnels that have no connections and
  were created over 30 minutes ago, and any `*-collabhub*` CNAME pointing at one of them. A
  hosted runner that ends without `down` — every delivery run's preview does — leaves its
  tunnel to the next sweep.
- **The token reaches the deploy, never an agent.** The runner strips it from every agent's
  environment and passes it to `scripts/deploy.sh preview up`; Slack's pair stays stripped from
  both. In the workflows it is on the deploy, take-down and deliver steps only.

## Risk accepted (the user, 2026-12-03)

The token can only be scoped to a whole zone and a whole account. The zone,
`claude-at-work.com`, also holds the book's homepage; the account holds no tunnels. A leaked
token could change those DNS records. The token is scoped to that one zone and expires; the
code only touches `*-collabhub*` records and `collabhub-preview-*` tunnels.

## Approaches

- **Named tunnels per run, through the API** — chosen: stable URLs, no rate limit, safe
  hand-over.
- **One named tunnel per branch:** two runners on one tunnel split traffic across clusters.
- **A fallback to another free tunnel service:** every no-account service found fails one need
  (HTTPS, WebSockets, no interstitial, six hours, two hostnames); the ones that pass need an
  account anyway.
- **A hand-made pool of slots, token with no DNS rights:** slot claiming across runners is
  fiddly and a crashed run holds a slot.

## Left to the build

The Cloudflare API's exact request and response shapes (checked against its docs first); the
sweep's page size; log wording.
