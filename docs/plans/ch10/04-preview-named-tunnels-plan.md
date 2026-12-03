# Previews on named tunnels — implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans. Steps use checkboxes.

**Goal:** previews survive Cloudflare's quick-tunnel rate limit: quick tunnels back off on a 429,
and with a Cloudflare account set up, previews use per-run named tunnels on stable hostnames.

**Architecture:** bash in `scripts/lib/` (a new `cloudflare.sh` beside `preview.sh`), wired into
`deploy.sh preview up|url|down`; the delivery runner passes the token to the deploy and strips it
from agents; `delivery prereqs` and `docs/delivery/prerequisites.md` describe it as optional.

**Tech stack:** bash 3.2, `curl`, `jq` (named mode only), `cloudflared`; pytest driving bash with
fakes on `PATH` (`src/services/testkit/tests/unit/test_preview_script.py`); Python in `tools/delivery`.

**Spec:** `docs/plans/ch10/03-preview-named-tunnels-design.md`

**Worktree:** `../caw-preview-tunnels`, branch `feature/preview-named-tunnels`. Nothing is committed.

## Global constraints

- bash 3.2-compatible (macOS); sourced libraries never call `exit` except through `die`.
- Named mode iff all four of `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_ZONE_ID`,
  `PREVIEW_DOMAIN` are non-empty; some but not all → `die`, naming the missing ones; none → quick.
- The token never appears in argv (`curl` reads it from a header file or `-H @-`; `cloudflared`
  from `TUNNEL_TOKEN`), in a log, or in the state directory.
- Only `collabhub-preview-*` tunnels and `*-collabhub*` CNAMEs are ever changed or deleted.
- Unit tests touch no network: `curl` and `cloudflared` are fakes.
- **Interactive: stop at red.** Tasks 1–6 write their failing tests first; all of them are run and
  shown to the user before any production code (Task 7 onward is green).

## Review focus

1. A `down` after a newer `up` for the same branch must not delete the newer CNAMEs.
2. The sweep must never delete a tunnel created under 30 minutes ago (one mid-`up`) or a tunnel
   whose name doesn't start `collabhub-preview-`.
3. The token in `ps`, in `set -x` output, in `deploy.sh`'s logs, or in an agent's environment.
4. `preview url` and liveness with no token in the environment (the acceptance agent's case).
5. A 429 on one tunnel while the other got its URL: only the missing one restarts, as today.

---

### Task 1: quick tunnels back off on a 429 — RED

**Files:** test `src/services/testkit/tests/unit/test_preview_script.py`

The fake `cloudflared` learns a mode (an env var the sandbox sets) where it prints Cloudflare's 429
line — `failed to request quick Tunnel: … status 429 …` — and no URL.

- [ ] `test_a_429_waits_longer_each_attempt`: with `PREVIEW_TUNNEL_429_WAIT=1` and the fake
  always 429, `preview_start_tunnels dir 1` fails after 4 attempts; stderr's warnings say it waited
  1, 2 and 4 seconds (the wait is printed in each warning).
- [ ] `test_a_miss_without_a_429_keeps_the_short_wait`: no URL and no 429 → three attempts,
  `PREVIEW_TUNNEL_RETRY_WAIT` each time (today's behaviour, now asserted).
- [ ] `test_a_429_on_one_tunnel_restarts_only_that_one`: app gets a URL, s3 gets 429 then a URL;
  the app's pid is unchanged at the end.
- [ ] Run: `uv run pytest src/services/testkit/tests/unit/test_preview_script.py -k 429` → FAIL.

### Task 2: hostnames and the mode — RED

**Files:** same test file.

- [ ] `test_the_hostname_label_is_the_slug_and_collabhub`: `preview_host_label feature/gh-34` →
  `feature-gh-34-collabhub`.
- [ ] `test_a_long_label_is_cut_so_the_s3_label_fits_63`: a 70-character branch → label ≤ 60, ends
  `-<6 hex of the branch>-collabhub`, and `<label>-s3` ≤ 63; no `--`.
- [ ] `test_named_mode_needs_all_four_settings`: none set → `quick`; all four → `named`; each
  single one missing → exit 1 naming exactly that variable.

### Task 3: the Cloudflare API calls — RED

**Files:** test `src/services/testkit/tests/unit/test_cloudflare_script.py` (new), sourcing
`scripts/lib/common.sh` and `scripts/lib/cloudflare.sh` through `/bin/bash`.

A fake `curl` on `PATH` records each request (method, URL, body, and whether an
`Authorization` header came by file/stdin rather than argv) to a log, and answers from a
directory of canned responses keyed by method and path. The sandbox gives it the responses each
test needs, in Cloudflare's `{success, result, errors}` envelope.

- [ ] `test_create_makes_a_remotely_managed_tunnel`: `cf_tunnel_create collabhub-preview-x-1`
  POSTs `/accounts/<acct>/cfd_tunnel` with `config_src: "cloudflare"` and prints the id.
- [ ] `test_configure_routes_both_hosts_then_404s`: `cf_tunnel_configure <id> app.d s3.d
  http://localhost:8080` PUTs ingress `[{app.d → svc}, {s3.d → svc}, {http_status:404}]`.
- [ ] `test_dns_upsert_creates_then_updates_a_proxied_cname`: no record → POST; an existing
  record → PUT to its id; content `<id>.cfargotunnel.com`, `proxied: true`.
- [ ] `test_dns_delete_only_when_it_still_points_at_this_tunnel`: a record pointing at another
  tunnel is left; one pointing at ours is deleted.
- [ ] `test_the_sweep_deletes_only_old_idle_preview_tunnels`: from a list of five — old idle
  `collabhub-preview-a`, young idle `collabhub-preview-b`, old connected `collabhub-preview-c`,
  old idle `other-tunnel`, old idle `collabhub-preview-d` with a CNAME — only `a` and `d` are
  deleted, and `d`'s CNAME with it.
- [ ] `test_the_token_is_never_in_argv`: across every call above, the fake saw no token in argv.
- [ ] `test_an_api_error_dies_with_cloudflares_message`: `success: false` → exit 1, stderr has the
  first error's `message`, not the token.

### Task 4: `deploy.sh preview` in named mode — RED

**Files:** `test_preview_script.py`.

The fake `cloudflared` accepts `tunnel --no-autoupdate run` and records whether `TUNNEL_TOKEN` was
in its environment and absent from its argv.

- [ ] `test_named_start_runs_one_cloudflared_with_the_token_in_env`: `preview_start_named` with
  the fake API → one cloudflared; state has `mode=named`, `tunnel.id`, `app.url`
  `https://<label>.<domain>`, `s3.url` `https://<label>-s3.<domain>`; no token in any state file.
- [ ] `test_named_liveness_needs_no_token`: with the token unset, `preview_tunnels_live` is true
  for a running fake and answering URLs, false on 530.
- [ ] `test_named_stop_deletes_its_tunnel_and_its_own_cnames`: after a second start (a newer
  tunnel) the first's `preview_stop_named` deletes only the first tunnel and no CNAME.

### Task 5: the runner keeps the token from agents — RED

**Files:** `tools/delivery/tests/unit/test_run_environment.py` (where `agent_env` is tested), and
the test file that covers `run/preview.py`'s deploy call.

- [ ] `test_agents_get_no_cloudflare_token`: `agent_env` drops `CLOUDFLARE_API_TOKEN` and Slack's
  pair; keeps `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_ZONE_ID`, `PREVIEW_DOMAIN` (not secret; `preview
  url` and docs need the domain).
- [ ] `test_the_deploy_gets_the_cloudflare_token_but_not_slack`: the env given to
  `deploy.sh preview up` has the token and not `SLACK_BOT_TOKEN`.

### Task 6: prereqs — RED

**Files:** `tools/delivery/tests/unit/test_prereqs.py`.

- [ ] Secrets `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_ZONE_ID` and variable
  `PREVIEW_DOMAIN`: none → ○ with anchor `previews-on-your-own-domain-optional`; all → ✔; some → ✗
  naming the missing ones. Never reads a value.
- [ ] **Stop. Run every test from Tasks 1–6, show the user what each fails with, and wait.**

### Task 7: backoff — GREEN

`scripts/lib/preview.sh`: `preview_start_tunnels` reads `PREVIEW_TUNNEL_ATTEMPTS` (default **4**),
`PREVIEW_TUNNEL_RETRY_WAIT` (10) and `PREVIEW_TUNNEL_429_WAIT` (30). A missing role whose log has
`status 429` since its last start waits `429_WAIT × 2^(n-1)` for its n-th 429; otherwise
`RETRY_WAIT`. One wait per round: the longest any missing role asks for. Warnings name the wait.

### Task 8: hostnames, mode, Cloudflare client — GREEN

- `preview.sh`: `preview_host_label <branch>` (cut to 53 + `-` + hash6 when over 60, reusing
  `_preview_hash6`), `preview_tunnel_mode`.
- New `scripts/lib/cloudflare.sh`, sourced by `deploy.sh` after `preview.sh`: `cf_api METHOD PATH
  [JSON]` (base `https://api.cloudflare.com/client/v4`, `Authorization` from a `0600` temp file
  passed with `-H @file`, removed on return; `jq` checks `success`), `cf_tunnel_create`,
  `cf_tunnel_configure`, `cf_tunnel_token`, `cf_tunnel_delete` (cleans connections first),
  `cf_dns_upsert`, `cf_dns_delete_if_ours`, `cf_sweep`.
- First step: check each endpoint and body against Cloudflare's API docs (cfd_tunnel create,
  configurations, token, connections, delete; dns_records list/create/update/delete) and fix the
  Task 3 fixtures if a shape differs — a fixture change, recorded in the ledger, not a new test.

### Task 9: `deploy.sh` wiring — GREEN

- `preview_start_named` / `preview_stop_named` in `preview.sh`; `cmd_preview_up` picks by
  `preview_tunnel_mode`, runs `cf_sweep` first in named mode, `require_cmd jq` there only.
  `preview_tunnels_live` covers both modes from `mode` in the state dir. `cmd_preview_down` calls
  `preview_stop_named` when `mode=named` and the token is set, else stops the process and logs the
  tunnel id it left for the sweep.
- `deploy.sh`'s header comment: both modes.

### Task 10: runner, prereqs, workflows — GREEN

- `tools/delivery/delivery/run/invoke.py`: `RUNNER_ONLY` stays Slack's pair; a new `DEPLOY_ONLY =
  {"CLOUDFLARE_API_TOKEN"}`; `agent_env` strips both; a `deploy_env` strips `RUNNER_ONLY` only;
  `run/preview.py` uses `deploy_env`. Docstrings in `run/__init__.py` (the environment list).
- `prereqs.py`: the check and its anchor in the ordered list.
- `.github/workflows/preview.yml`: the three secrets and `vars.PREVIEW_DOMAIN` on **Deploy** and
  **Take it down** only. `deliver.yml`: on **Deliver** only, beside Slack's, with the same comment.
- Run `.claude/delivery/loop-test.sh` (the runner changed).

### Task 11: records

- `docs/delivery/prerequisites.md`: a section **Previews on your own domain (optional)** — when to
  bother (previews failing on `429 … Tunnelstore`), a domain on Cloudflare, the token's two
  permissions (*Account → Cloudflare Tunnel → Edit*, *Zone → DNS → Edit*, that zone only, with an
  expiry), the `gh secret set` / `gh variable set` lines, the risk (zone- and account-wide token),
  and that a laptop run exports the same four.
- A new ADR (adr-writer): previews on named tunnels when an account is set, quick tunnels
  otherwise; amends `261015-preview-environments-on-quick-tunnels` (its "named tunnel" alternative
  is now taken, optionally).
- Register D45: the two modes, the hostnames, the sweep.
- `README.md`'s preview paragraph; `.claude/agents/acceptance-reviewer.md` only if it says quick
  tunnels (it may not need to).

### Task 12: verify

- `scripts/test.sh unit` and `scripts/test.sh lint` (or `scripts/test.sh` without integration if
  long); `.claude/delivery/loop-test.sh`; `uv run delivery --url <repo> prereqs` shows ○.
- **Live check, the user's call:** with the four values exported, `BRANCH=feature/preview-named-tunnels
  scripts/deploy.sh preview up` against k3d; open the URL, sign in, `preview down`, and confirm in
  the Cloudflare dashboard that no tunnel or CNAME is left.
