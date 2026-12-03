# Previews on named tunnels when a Cloudflare account is set up, quick tunnels otherwise

- **Status:** Accepted
- **Date:** 2026-12-03
- **Amends:** [ADR 261015](261015-preview-environments-on-quick-tunnels.md), preview environments on quick tunnels

## Context

A preview makes a branch's whole app public so the acceptance-reviewer can prove it, and a
person can review it. ADR 261015 made it public on two cloudflared **quick tunnels**, one for
the app and one for object storage. Quick tunnels need no account. That ADR rejected named
tunnels for the same reason: they need an account and a credential, and neither was wanted for
a throwaway preview.

Since then the factory has run on GitHub's hosted runners, and quick tunnels have become its
least reliable part. `api.trycloudflare.com` rate-limits tunnel requests per IP address, and
hosted runners share their IP addresses with everyone else's jobs. On busy days a preview is
refused with `quick tunnel provisioning failed with status 429: [10000] Tunnelstore request
failed`. The retry added in PR #26 restarted the missing tunnel 10 seconds later, inside the
same rate-limit window, so all three attempts were refused. Several deliveries stopped at
acceptance for a human with nothing wrong in the branch; gh-34 was the latest.

A Cloudflare API token can't be scoped to some DNS records or some tunnels: DNS edit rights
cover a whole zone, and tunnel edit rights cover a whole account. For the book, the zone is
`claude-at-work.com`, which also holds the book's homepage, in an account with no other
tunnels. The owner accepted that risk.

## Decision

`scripts/deploy.sh preview` has two modes, chosen by its environment.

**Named tunnels** when `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_ZONE_ID`
and `PREVIEW_DOMAIN` are all set:

- **Stable hostnames for each branch.** The app is at `https://<slug>-collabhub.<domain>`, and
  object storage at `<slug>-collabhub-s3`. Both sit one level under the zone, so Cloudflare's
  free certificate covers them. A long slug is cut and given a hash suffix, so the `-s3` label
  fits a DNS label's 63 characters.
- **A new tunnel for each `up`, named `collabhub-<namespace>-<run>`.** It is managed remotely
  through the API, and its proxied CNAMEs are created or moved to it. The newest `up` owns a
  branch's hostnames. A delivery run's preview hands over to the PR's preview on another
  runner, and two runners never serve one tunnel. Cloudflare would load-balance traffic between
  them, which here means between two different clusters.
- **`down` deletes only its own records.** It deletes its tunnel, and each CNAME only while it
  still points at that tunnel. Every `up` first sweeps `collabhub-preview-*` tunnels that have
  no connection and were created over 30 minutes ago, along with their `-collabhub` records. A
  hosted runner ends without a `down`.
- **The token never reaches an agent, or an argv.** The runner gives `CLOUDFLARE_API_TOKEN` to
  the deploy and strips it from every agent. `preview url`, the only part an agent runs, works
  from the state directory with no token. `curl` reads the token from stdin, and `cloudflared`
  reads its run token from `TUNNEL_TOKEN`, so neither shows in `ps`.

**Quick tunnels** when none of the four is set, as ADR 261015 describes, but a tunnel whose log
shows a 429 now waits 30, then 60, then 120 seconds before its next try, over four attempts.
Any other miss keeps the 10-second wait. Some but not all of the four is an error, the same
rule as Slack's pair of secrets.

The setup is optional, and documented in `docs/delivery/prerequisites.md` as worth doing when
previews keep failing on a 429. `delivery prereqs` reports it as ○ when it's absent and ✗ when
only part of it is set.

## Consequences

- **No more rate limit.** With an account, previews no longer depend on the quick-tunnel rate
  limit, so a delivery stops at acceptance only for something about the branch or the cluster.
- **Stable URLs.** A branch's preview keeps its URL across reruns. A person's bookmark still
  works, and Dex's issuer doesn't change. Data in the namespace is kept as before.
- **New dependencies.** Named mode needs the Cloudflare API and `jq`. The API's request shapes
  are pinned by the fake in `test_cloudflare_script.py`, and proven once by hand against the
  real account on 2026-12-03: up, a sign-in, down, and nothing left behind.
- **A powerful credential.** The token can change every record in the zone and every tunnel in
  the account. The code limits itself to `*-collabhub*` records and `collabhub-preview-*`
  tunnels, but a leaked token isn't limited. The prerequisites doc says to use a zone and an
  account that hold nothing you'd miss, and to give the token an expiry.
- **Leftovers until the next `up`.** A finished delivery run leaves its tunnel, and the
  branch's records stay pointed at it, until the next `up` sweeps it. Until then the old URL
  shows Cloudflare's "tunnel not connected" error page, which is what a quick tunnel's dead URL
  did too.
- **Previews on a real domain.** Anyone with a preview's URL can sign in as a demo user,
  exactly as with quick tunnels, but the page now sits under the owner's domain.
- **Without an account, nothing changes but the backoff.** The backoff makes a run up to about
  three and a half minutes slower when Cloudflare is refusing.

## Alternatives Considered

### Quick tunnels with a longer backoff only

This is cheaper and needs no account, and it is the default for repos without one. On its own
it only spreads the retries out: on a runner whose shared IP is being refused all afternoon,
every attempt still fails.

### One named tunnel for each branch, reused by every `up`

This is simpler, with no DNS moves and no sweep. But the delivery run's preview and the PR's
preview overlap on two runners, and two connectors on one tunnel are load-balanced, so
reviewers would land on either cluster at random.

### A fallback to another free tunnel service

Every service that needs no account fails at least one of the things a preview needs: HTTPS,
WebSockets, no interstitial page, about six hours with one hostname, and two hostnames. Pinggy
ends free tunnels after an hour, localtunnel shows a password page, localhost.run's free
hostnames change, and bore has no TLS. The ones that pass, such as ngrok and Tailscale Funnel,
need an account anyway.

### A pool of hand-made slots, so the token needs no DNS rights

Tunnels and records made once by hand, with each preview claiming a free slot. The token would
only need tunnel rights. But claiming a slot across separate runners needs a lock nobody owns,
a crashed run holds its slot, and the token still covers every tunnel in the account.
