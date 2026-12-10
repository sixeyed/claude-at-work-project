# Demo replay — implementation plan

> **For agentic workers:** this plan is executed by `scripts/deliver.sh`: the test-writer does every
> RED task, the code-writer every GREEN one. Three project rules override the superpowers skills.
> **Never commit** — every task ends with the worktree dirty. **Red first** — no production code
> until the test-reviewer has approved the failing tests. **Plans live in `docs/plans/`.**

**Goal:** A demo-mode deploy comes alive: a one-replica `demo` component resets the demo, then
replays the rest of the seed corpus through the services' own APIs as the people who wrote it —
messages, replies, reactions, mentions, and designs drawn shape by shape with a moving cursor —
and resets again a minute after the last message.

**Architecture:** The replay is a package in the seed tool, `tools/seed/seed/replay/`, run as
`seed replay <package>` in a new `collabhub/demo` image. Pure rules (which messages, when, the
bodies, the id map) are separate from the runner (order, retries, the end of a cycle) and the
writer (HTTP to Messaging and Canvas, the `/canvas` socket). Each person's token comes from a new
Auth route, `POST /api/v1/internal/demo/act-as`, guarded by `require_service("demo:act")`,
demo-mode only. A cycle is gh-51's `seed.reset.reset`, then the replay. Separately, every service's
R1 client is built by one `shared.cache_client` with 1-second timeouts.

**Tech Stack:** Python 3.12, FastAPI, httpx, python-socketio 5.16 (asyncio client), pycrdt 0.12,
redis-py 8.0.1, pytest + testcontainers · Helm 3 · bash 3.2.

**Issue:** `docs/plans/gh-52/00-issue.md` — read it first. This plan argues from it and does not
repeat it.

**Worktree:** `/home/runner/work/claude-at-work-project/caw-gh-52`, branch `feature/gh-52`, from
`main` at `958e2c1`.

## Decisions

Decided by the issue:

| # | Question | Answer |
|---|---|---|
| 1 | `act-as` | `POST /api/v1/internal/demo/act-as` `{userId, workspaceId}`, `require_service("demo:act")`, demo mode only; a 15-minute token with the person's role; 404 for the viewer, a non-member, an unknown user; logged without the token |
| 2 | The client | `demo` in `AUTH_SERVICE_CLIENTS`, scope `demo:act` only, only with `demo.enabled`; nobody else holds `demo:act` |
| 3 | The component | `components.demo`, one replica, `templates/demo/` (Deployment, NetworkPolicy, ConfigMap), only with `demo.enabled` **and** `components.demo.enabled`; image by `scripts/build.sh demo` from `docker/demo/` |
| 4 | A cycle | Starts with gh-51's reset, every start; replays everything after the opening's cutoff but shares and their replies; capped (2 h), scaled gaps; late is posted at once |
| 5 | Threads, links, mentions | A seed-id → server-id map for the cycle (opening ids map to themselves); `{{message:id}}` → URL or `#channel`; `{{origin}}` → `APP_ORIGIN`; `seed.mentions.tokenise` |
| 6 | Reactions, designs | Reactions 5–90 s after their message; seven designs evenly over the first 20 %, shapes every 2–3 s, a cursor before each, a null cursor at the end |
| 7 | Failures, the end | 3 retries 2, 4, 8 s apart, then log and skip; reset one minute after the last message |
| 8 | Status | `GET /status` `{cycleId, cycleStartedAt, posted, total, lastPostedAt}`, `GET /healthz`; cluster-only |
| 9 | R1 | Auth, Messaging, Canvas and Asset's R1 clients time out after 1 s; record D60 and the `act-as` exception |

Taken in this plan — each needs the plan-reviewer's yes or no:

| # | Question | Answer | Why, and the alternative |
|---|---|---|---|
| 10 | Where the replay lives | `tools/seed/seed/replay/` (`plan.py`, `text.py`, `tokens.py`, `runner.py`, `writer.py`, `status.py`, `command.py`), command `seed replay` | The issue builds the image from `tools/seed`, and the replay must call gh-51's `reset` and the loader's id rules (`load._ids`). A new `src/services/demo` would import the seed tool anyway |
| 11 | Messages and reactions | Over REST (`POST /channels/{id}/messages`, `POST /messages/{id}/reactions`), not the socket's `send_message` | REST publishes to the room after commit like the socket does (`messaging/routers/messages.py:22-25, 387`), so visitors see it live; a per-call bearer needs no connection per person |
| 12 | `act-as`'s refusals — **assumed** | One pure rule `identities.act_as_membership(user, found)`; the viewer (by id or by role), no membership, and an unknown or deleted user all answer **404 `"No such member."`** | One detail for all three, so the answer tells nothing apart. Changing the text is one literal and one test |
| 13 | `act-as` outside demo mode | `only_in_demo` as a route-level dependency, so it is a bare 404 before the token or body is read | gh-50's pattern for `/auth/viewer` (`auth/routers/demo.py:9-10, 38-41`) |
| 14 | The workspace in the body | Read from the body, CH001 waived on that line | A service token has no `wsp`; trusted because the caller holds the scope — Asset's internal routes do the same (`asset/routers/internal.py:6-10`) |
| 15 | `act-as`'s log — **assumed** | One INFO `act-as token issued`, extra `userId`, `workspaceId`, `client` | Req 1 says "logged without the token"; the fields are user ids only (CLAUDE.md: no PII). Cost: one call |
| 16 | The R1 client | `shared.cache.cache_client(url)`: `decode_responses=True`, `socket_connect_timeout=1.0`, `socket_timeout=1.0`; called by all four `main.py`s | One function for a rule that applies to a family. No `retry` is passed, so redis-py's connection retries none (`redis/asyncio/connection.py:239-248`) and a silent R1 costs one second, not eleven |
| 17 | The `demo` client's secret — **assumed** | A required credential `demoClientSecret` in the deps chart, required only when `demo.enabled`; `values-k3d.yaml` gets `demo-local-secret` | "Like the others'": `workerClientSecret` and `messagingClientSecret` are required values with no default (D41). Alternative: generate it and keep it with `lookup`, as the signing key is — one template block |
| 18 | The deps chart's switch | `demo.enabled` in `charts/collabhub-deps` too; `deploy.sh infra` passes `demo_helm_args` as `app` does | The demo client and Secret live in the deps chart; `preview up` runs `infra` then `app` with one `DEMO_MODE` |
| 19 | `preview up`'s own reset — **assumed** | Removed: `preview_seed_demo` and its call go. The component resets when it starts | A host-side `seed.sh --reset` after the pod starts would race it for the seed lock (exit 3 fails `preview up`) or wipe a cycle already running. `scripts/seed.sh --reset` stays for a person. Cost: restore one call |
| 20 | `components.demo.enabled`'s default — **assumed** | `true`; `demo.enabled` (default false) is the switch | A `preview:demo` preview sets only `DEMO_MODE` and must have the component (Acceptance). Cost: one value |
| 21 | Never two replays | `replicas: 1` fixed, `strategy: Recreate` | A rolling update would run two pods, two resets and two replays at once |
| 22 | Reaching `/status` — **assumed** | No Service; ingress `[]`; probes come from the kubelet; a person uses `kubectl port-forward deploy/collabhub-demo 8000` | "Inside the cluster only", and nothing in the app reads it. Alternative: a ClusterIP Service with an ingress rule from nothing — a template |
| 23 | Egress — **assumed** | DNS, Postgres, R1, R3, Elasticsearch, the object store, and the pods of Auth, Messaging, Canvas. No OTel collector | The issue's list, plus DNS, which every name needs. The component exports no traces |
| 24 | Building the image — **assumed** | `common.sh` gains `seed_package <version>` (seed.sh's download and checksum, moved); `build.sh demo` uses it and passes `--build-arg SEED_PACKAGE=build/seed/seed-v<N>.tar.gz`. A bare `build.sh` builds `demo` only when `DEMO_MODE` is on; `deploy.sh app` checks its image only then | An ordinary build needs no release download. `preview up` runs `build.sh --push` under its own `DEMO_MODE`, so a demo preview builds it |
| 25 | The pace — **assumed** | The cycle starts when the reset returns. The first replayed message is at 0; gap *i* = min(seed gap, 2 h) × *k*, *k* = cycle ÷ Σ capped gaps; with 0 or 1 message, everything is at 0 | The issue's timeline starts posting right after the reset (t≈0:31). Cost: one offset |
| 26 | Designs — **assumed** | Design *i* of *n* starts at (*i* + ½)/*n* × 0.2 × cycle (the timeline's 0.5/7). Per shape: wait its gap, cursor `{x, y}` = the shape's `x`, `y`, then the update. Updates come from `seed.designs.shape_updates`, built on one `Doc` with the same client id and shape ids as `design_state` | "At that shape's position" read as its top-left. Cost: one expression |
| 27 | Reactions — **assumed** | One reaction per (person, emoji) pair in `reactions`: `{"thumbsup": [rui, petra], "heart": [rui]}` is three. Scheduled when the post succeeds, each 5–90 s (uniform) after; a skipped message gets none | Req 10's "each person … reacts once" read per emoji, since the loader writes one row per pair (`load.py:221-230`) and the opening shows them so. Alternative: one per person, first emoji only — drops reactions the seed has. Cost: one comprehension |
| 28 | Retrying — **assumed** | A failure that proves nothing was written is retried: no connection made, or a 4xx (a 401 also drops that person's token first); four attempts in all; then WARNING `replay write skipped` with `seedId`. Idempotent writes (`act-as`, a reaction, the rename, `join_document`, an awareness or `sync_update`) retry on every failure | The issue says "a failed write". A 4xx retried three times costs 14 s once. Cost: one condition |
| 37 | A create whose outcome is unknown — **assumed** | `POST …/messages` and `POST /documents` mint a new id per call. A read timeout, a dropped connection after sending, or a 5xx (`send_message` commits, then publishes and enqueues — `messages.py:378-395` — so a 5xx can follow a commit) is **not retried**: WARNING `replay write uncertain` with `seedId`, the event is left out of the map as a skip. httpx timeouts: connect 5 s, read/write/pool 30 s | A retry there can post a second copy, which visitors would see. Departs from Req 12's letter for that case only (correction 6). Alternative: after an unknown outcome, look for the row (`GET` the channel's latest page, match author and body) and map it — one read and one rule |
| 38 | The text for a link not yet mapped — **assumed** | `#` + the **target's** channel `name` from the bible; a DM target (kind `dm`, no name a person sees) becomes the text `a direct message` | The link names where its target lives, as the mapped URL does (`/c/{target's channel}`). Cost: one literal |
| 39 | A drawing write that fails — **assumed** | `create` skipped → the design is abandoned. `rename` skipped → drawn, untitled. `join` skipped → abandoned. A shape skipped → the rest of that design is abandoned, then a null cursor (one try) and leave | Every shape is one Yjs client (`designs.py:28`); a receiver holds an update whose clock follows a missing one as pending, so later shapes would never show. Alternative: fold a skipped shape into the next update (`get_update` from the last state sent) — one state vector kept |
| 29 | The end of a cycle — **assumed** | After the last post (posted or skipped), wait 60 s, cancel reactions and drawings still pending, return; the loop then resets | A reaction due at 90 s would otherwise land in the next cycle's stores. Cost: drop the cancel |
| 30 | A failed reset — **assumed** | Logged, retried every 30 s; no cycle runs until one succeeds; `/healthz` stays 200 | A held seed lock (gh-51's exit 3) or a store still starting clears by itself; a crash loop would only reset again |
| 31 | Tokens — **assumed** | `TokenBook` keyed by (user, workspace); renewed once less than 60 s is left (`ServiceTokenSource`'s margin, `shared/service_tokens.py:38`); one `act-as` in flight per key; a failure is not cached. The service token is a `shared.ServiceTokenSource` | Petra is in both workspaces and a token holds one `wsp` (Conv §5.4) |
| 32 | Status — **assumed** | `cycleId` from `LoadReport.cycle_id` (new; `reset` sets it from `write_cycle`); `cycleStartedAt` when the reset returned; `posted` counts successes; `total` the cycle's planned posts; `lastPostedAt` the last success; ISO-8601 UTC or null. `/healthz` 200 while the loop task is not done, else 503 | A second R1 read would duplicate what the reset already knows |
| 33 | Configuration — **assumed** | `DEMO_CYCLE_HOURS` (positive number, default 6), `AUTH_INTERNAL_URL`, `MESSAGING_INTERNAL_URL`, `CANVAS_INTERNAL_URL`, `DEMO_SERVICE_CLIENT_ID` (`demo`), `DEMO_SERVICE_CLIENT_SECRET`, `DEMO_PORT` (8000), and the reset's own variables. A bad or missing one: exit 2, naming it | As `seed reset` refuses (`reset.py:124-130`). A fractional hour lets a person run short cycles |
| 34 | One computation each | `seed.demo.cutoff(pkg, days)` is used by `opening` and `replayed`; `seed.load.loaded_members(bible, channel)` by `_load_messaging` and `unpostable` | The opening and the replay must split at one instant; who can post must match who was loaded |
| 35 | Authors who can't post — **assumed** | Not filtered: `unpostable` — Messaging's own rule: the author is not in the channel's workspace, or the channel is not public and the author is not in `loaded_members` — is logged as a count at each cycle start; such a message is refused (404) and skipped (decision 28) | Checks the issue's assumption on the real package, which is not in this worktree. Posting needs visibility only (`messages.py:7-12`, `channels.py:344-367`) |
| 36 | The record | **D60** 🟢 once built, beside D58, D59; ADR with `adr-writer`; D58 (27) and D59's `preview up` text change (decision 19) | — |

Nothing here builds on a 🔴 entry. The nearest is **D29** (a reindex path): the replay posts through
Messaging, so the Worker indexes live traffic as for any user — no reindex job, D29 stays open.
**D16** (tombstone retention) is untouched: nothing is deleted. **D38** is untouched: no browser
session code changes. **D25** holds: the component is not the Worker.

## Corrections to the issue

1. **Req 15 says a silent R1 "stalls every request".** redis-py 8.0.1 defaults a `from_url`
   connection to a 5-second socket timeout and no retries (`redis/_defaults.py:7`,
   `redis/asyncio/connection.py:239-248`), so each R1 read costs about 5 s today, not forever. The
   fix is the same; the red tests see about 5 s against a 3-second bound.
2. **The issue assumes the plan computes the pace from the package.** The package is a release
   asset, not in this worktree. The component logs it at each cycle start
   (`replaying N messages over H h: one every S s, gap scale K`); the acceptance pass records it.
3. **Authors' membership, checked in the code:** posting needs only that the channel is visible —
   any member of the workspace in a public channel, a channel member otherwise (`messages.py:7-12`,
   `channels.py:344-367`). The loader gives every bible person their workspaces (`load.py:143-159`)
   and every bible member of a channel its membership, but `factory-bot` only in `#delivery`
   (`load.py:193-207`). So a public channel takes any author of its workspace (factory-bot in
   `#general` posts); only an author outside the workspace, or outside a private channel or DM, is
   refused — decision 35 logs them.
4. **Checked, holding:** Canvas takes a `sync_update` from a connection that joined and never sent
   `sync_step1` (`canvas/realtime.py:108-121, 312-344`); engine.io accepts a client with no
   `Origin` header (`engineio/async_server.py:222-235`), and the python client sends none.
5. **`tools/seed` says "Dev only — no image installs it"** (`pyproject.toml:4`); the demo image
   does now. Task 10 corrects the description and the ch10 design.
6. **Req 12 retries "a failed write"**; a message or design create whose outcome is unknown is not
   retried, because a retry can duplicate it (decision 37). Everything else is retried as Req 12 says.

## Test approach — recommendation to the test pair

**TDD.** The visitor's view is real, but demo mode cannot run on the e2e stack (D58: a second Auth
and SPA build), and the SPA does not change. The rules are unit tests over an in-memory package;
the route and the replay are integration tests against served apps and real stores; the chart and
scripts are render and bash tests; the preview is the acceptance pass.

| Behaviour | Layer | File |
|---|---|---|
| `act_as_membership` | unit | `auth/tests/unit/test_act_as.py` |
| `act-as` route: token, role, refusals, scope, mode, log | integration | `auth/tests/integration/test_act_as.py` |
| `cache_client`'s settings | unit | `shared/tests/unit/test_cache_client.py` |
| A silent R1 costs about a second, per service | integration | `auth/tests/integration/test_r1_unreachable.py`; `{messaging,canvas,asset}/tests/integration/test_r1_silent.py` |
| Which messages, when, reactions, designs, `unpostable` | unit | `tools/seed/tests/unit/test_replay_plan.py` |
| Bodies, links, roots, the map | unit | `test_replay_text.py` |
| Token renewal | unit | `test_replay_tokens.py` |
| Retries, order, lateness, drawings, the end, the loop | unit | `test_replay_runner.py` |
| Which failures can have written | unit | `test_replay_writer.py` |
| `/status`, `/healthz` | unit | `test_replay_status.py` |
| Shape updates | unit | `test_replay_designs.py` |
| `seed replay` refusals; `stores_from_environ` | unit | `test_replay_command.py`, `test_reset_environ.py` |
| A cycle against Auth, Messaging, Canvas and every store; a viewer watching | integration | `tools/seed/tests/integration/test_replay.py` |
| The report carries the cycle | integration | `tools/seed/tests/integration/test_reset.py` |
| The chart, the deps chart, the Ingress | unit (helm) | `testkit/tests/unit/test_demo_component_chart.py` |
| `build.sh demo`, `deploy.sh` infra/app/preview | unit (bash) | `testkit/tests/unit/test_build_script.py`, `test_demo_scripts.py` |
| The image resolves the workspace | unit | `testkit/tests/unit/test_dockerfiles.py` |
| `act-as` is not routed on a deploy | smoke | `tests/smoke/test_platform.py` |

**What no test covers:** a real read timeout against a server (`as_write_failed` is proven on
httpx's own exception types); a pod killed mid-cycle (Kubernetes restarts it; the start path is `run_forever`'s reset-first test);
the real package's pace and membership (correction 2, decision 35 — the acceptance pass reads the
log); `shared/health.py:94`'s own R1 client, which keeps redis-py's defaults (a probe, not a
request); the NetworkPolicy's enforcement (render only; k3s enforces it on the preview).

**Baseline**, from `docs/test-report.md` at `5da0d372b46a` (HEAD is `958e2c1`): unit 3575 passed,
11 skipped; integration 883 passed; end-to-end 36 passed (at `fa2d28a73bf5-dirty`); lint failed at
`fa2d28a73bf5-dirty` (`labels.py`, since formatted by `7f9cd60`). Expected counts are "N or more".

## Global constraints

- **Internal route rules** (Conv §5.5, CH002/CH003): `act-as` carries `require_service` and never
  `require_user`; under `/api/v1/internal/`, which `ingress.yaml`'s allow-list never routes (checked:
  no prefix of `/api/v1/internal/demo/act-as` but `/`, the SPA).
- **The team's tokens never leave the process:** not in a log, not in `/status`, not in an
  exception message. httpx and socketio log no headers at INFO.
- **The replay never writes a database**; the reset does, as gh-51 built it (D25, D59).
- No public route, no OpenAPI or SPA change, no `docker-compose*.yml` change. The replay writes no
  file, so `readOnlyRootFilesystem: true` holds.

## File map

Paths shortened from `src/services/`, `tools/seed/` and `src/services/testkit/` where obvious.

| File | Change | Responsibility | Task |
|---|---|---|---|
| `auth/tests/unit/test_act_as.py` · `auth/tests/integration/test_act_as.py` | create | the rule; the route | 1 |
| `shared/tests/unit/test_cache_client.py` | create | R1 client settings | 2 |
| `testkit/testkit/silent.py` | create | `silent_redis()` helper | 2 |
| `auth/tests/integration/test_r1_unreachable.py` | modify | Auth under a silent R1 | 2 |
| `{messaging,canvas,asset}/tests/integration/test_r1_silent.py` | create | the other three | 2 |
| `tests/unit/test_replay_{plan,text,tokens,runner,writer,status,designs,command}.py` · `test_reset_environ.py` | create | the replay's rules | 3 |
| `tests/integration/test_replay.py` · `test_reset.py` | create · modify | a cycle end to end; `cycle_id` | 4 |
| `testkit/tests/unit/test_demo_component_chart.py` · `test_build_script.py` | create | charts; build | 5 |
| `testkit/tests/unit/test_demo_scripts.py` | modify | the preview no longer seeds — existing tests the change breaks | 5 |
| `testkit/tests/unit/test_dockerfiles.py` · `tests/smoke/test_platform.py` | modify | `demo` image; act-as unrouted | 5 |
| `shared/shared/cache.py` · `shared/__init__.py` · `{auth,messaging,canvas,asset}/*/main.py` | create · modify | `cache_client` | 6 |
| `auth/auth/routers/internal.py` · `identities.py` · `schemas.py` · `main.py` | create · modify ×3 | `act-as` | 7 |
| `seed/replay/*.py` · `seed/designs.py` · `seed/demo.py` · `seed/load.py` · `seed/reset.py` · `seed/stages.py` · `pyproject.toml` · `uv.lock` | create · modify | the replay | 8 |
| `charts/collabhub/{values.yaml, templates/demo/*, templates/{auth,messaging,canvas}/networkpolicy.yaml}` | modify · create | the component | 9 |
| `charts/collabhub-deps/{values.yaml, values-k3d.yaml, templates/app-secrets.yaml}` | modify | the client and Secret | 9 |
| `docker/demo/Dockerfile` · `scripts/{build,deploy,seed}.sh` · `scripts/lib/{common,preview}.sh` · `.env.example` | create · modify | image and scripts | 9 |
| `docs/design/{00,01,07}-*.md` · `docs/plans/ch10/01-seed-data-design.md` · `README.md` · `docs/adr/…-demo-replay.md` | modify · create | the record | 10 |

Deliberately unchanged: `charts/collabhub/templates/ingress.yaml` (already never routes
`/internal/`); `templates/asset/networkpolicy.yaml` and the Worker's (the component never calls
them); `shared/jobs.py` (its R3 client already sets 1 s and no `retry`); the SPA (gh-51's notice
already handles a reset); `tests/bdd/` (no journey).

## How this plan runs

| Phase | Tasks | Who | Ends with |
|---|---|---|---|
| **RED** | 1–5 | test-writer | failing unit, integration, helm and bash tests, each for the reason given; smoke test collected — **test-reviewer gate** |
| GREEN — shared and Auth | 6–7 | code-writer | Tasks 1–2 pass |
| GREEN — the replay | 8 | code-writer | Tasks 3–4 pass |
| GREEN — chart, image, scripts | 9 | code-writer | Task 5 passes |
| Finish | 10–11 | code-writer | the record, then verification |

---

## Task 1: `act-as` (RED)

**Interfaces** (Task 7):

```
POST /api/v1/internal/demo/act-as      require_service("demo:act"); route dependency only_in_demo
  body  {"userId": uuid, "workspaceId": uuid}           (ActAsRequest, CamelRequest)
  200   {"accessToken": str, "expiresIn": int}           (TokenResponse)
  404   {"detail": "No such member."}  viewer · not a member · unknown or deleted user
  404   bare, demo mode off (before token or body)
```

`auth.identities.act_as_membership(user: User | None, found: Membership | None) -> Membership |
None` — `found`, unless `user` is None, `found` is None, `user.id == VIEWER_USER_ID`, or
`found.role == VIEWER`. `auth.routers.internal.DEMO_ACT_SCOPE = "demo:act"`.

**Unit** `test_act_as.py` (models built in memory, no session) — red **`ImportError: cannot import
name 'act_as_membership'`**, right for the file:

| Test | Proves |
|---|---|
| `test_a_member_and_an_owner_pass_with_their_role` | `member` → same Membership; `owner` → same |
| `test_the_viewer_is_refused_by_id_and_by_role` | viewer id with role `member` → None; another id with role `viewer` → None; that other id with role `member` → its Membership (the positive, in the test) |
| `test_no_user_or_no_membership_is_refused` | each None alone, the other present |

**Integration** `test_act_as.py`. Apps from `testkit.auth.build_settings` with
`auth_service_clients` = `demo` (`["demo:act"]`) and `worker` (`["assets:write-variants"]`),
`auth_signing_key=A_SIGNING_KEY`, demo on unless said. Rows: Petra (owner of W1), Rui (member of
W1 only), W2 that Rui is not in, the viewer (member of W1 with role `viewer`), a soft-deleted
member. A service token comes from the app's own `POST /api/v1/auth/service-token`. The scope is
the literal `"demo:act"`, never an import from `auth.routers.internal` (that would fail the file's
load and hide the per-test reds below). Before the
route exists every request is 404 with Problem detail `Not Found`; each red below says how the test
tells that apart.

| Test | Proves | Expected red |
|---|---|---|
| `test_act_as_mints_a_15_minute_token_with_the_persons_role` | Rui in W1 → 200; claims `sub` Rui, `wsp` W1, `roles ["member"]`, `aud collabhub`, `exp − iat == 900`; Petra → `["owner"]`; Rui's token reads `GET /api/v1/auth/userinfo` | 404 ≠ 200 |
| `test_the_viewer_a_non_member_and_an_unknown_user_are_one_404` | each → 404 with detail `No such member.`; the deleted member too | detail `Not Found` |
| `test_a_token_without_demo_act_is_403_and_with_it_200` | worker token → 403; no token → 401; a user token → 401; demo token → 200 | 404 |
| `test_outside_demo_mode_it_is_a_bare_404_whatever_is_sent` | demo off: a demo token and a valid body → 404, detail `Not Found`; no token → 404; then demo on, same request → 200 (the positive) | the demo-on half is 404 |
| `test_it_is_logged_without_the_token` | one INFO record `act-as token issued` naming Rui's id; the token's text appears nowhere in `caplog.text` | no record |

- [ ] Write, run, record each red. Leave uncommitted.

## Task 2: R1 times out after one second (RED)

**Interfaces** (Task 6): `shared.cache.R1_TIMEOUT_SECONDS = 1.0`; `shared.cache_client(url: str) ->
redis.asyncio.Redis`. **Test helper** (this task, so it exists at red): `testkit.silent.silent_redis()`,
an async context manager yielding `redis://127.0.0.1:<port>/0` for an `asyncio.start_server` that
accepts every connection and never reads or writes; it closes them on exit.

`test_cache_client.py` — red **`ModuleNotFoundError: No module named 'shared.cache'`**:
`test_the_r1_client_times_out_after_a_second_and_never_retries` — `connection_pool.connection_kwargs`
has both timeouts `1.0` and `decode_responses` true; a `connection_class(**connection_kwargs)` (no
I/O) has `retry.get_retries() == 0`.

Integration, one per service. Each wraps the request in `asyncio.wait_for(…, 30)` and times it with
`time.monotonic()`; red: about 5 s (correction 1), so **`assert elapsed < 3` fails**.

| Test | File | Proves |
|---|---|---|
| `test_an_ordinary_read_answers_within_3_seconds_when_r1_is_silent` | `test_r1_unreachable.py` | `GET /api/v1/auth/userinfo` with a token from the app's `token_issuer` → 200 |
| `test_auth_config_in_demo_mode_answers_null_within_3_seconds_when_r1_is_silent` | same | demo on → 200 `{"demoMode": true, "cycleId": null}` |
| `test_a_member_change_is_503_within_3_seconds_when_r1_is_silent` | same | sign in through `reachable`, add a member through the silent app → 503 |
| `test_an_ordinary_read_answers_within_3_seconds_when_r1_is_silent` | `messaging/…/test_r1_silent.py` | `GET /api/v1/channels` → 200 |
| same name | `canvas/…/test_r1_silent.py` | `GET /api/v1/documents` → 200 |
| `test_an_ordinary_request_answers_within_3_seconds_when_r1_is_silent` | `asset/…/test_r1_silent.py` | `POST /api/v1/assets/upload-url` → 201 (Asset has no user read route) |

Each service's app is built by its own conftest's settings builder with `redis_cache_url` set to the
silent URL. A positive is inside each: the status asserted is the fail-open (or 503) answer, so a
build that times out *and then 500s* fails.

- [ ] Write, run (`uv run pytest` on the five files), record. Leave uncommitted.

## Task 3: The replay's rules (RED)

Every file imports its module at the top; every test in it needs it. Build packages in memory as
`test_load.py:16-23` does (`BIBLE` from `tests/fixtures/story/bible.yaml`, `uuid7_at` ids), lists
**out of time order**. F = 2026-09-14 10:00 UTC.

**Interfaces** (Task 8):

```python
# seed/demo.py
def cutoff(pkg: Package, *, days: int = OPENING_DAYS) -> datetime | None  # first + days; opening() uses it
# seed/load.py
def loaded_members(bible: Bible, channel_id: str) -> list[str]   # _load_messaging's rule (factory-bot only in delivery)
# seed/designs.py
def shape_updates(design: Design) -> list[bytes]                 # one Yjs update per shape, design_state's ids and client
# seed/reset.py
def stores_from_environ(environ: Mapping[str, str]) -> Stores    # reset's run() uses it; KeyError → ValueError naming the variable
# LoadReport (seed/load.py) gains: cycle_id: str | None = None

# seed/replay/plan.py
MAX_GAP = 7200.0; DESIGN_WINDOW = 0.2
@dataclass(frozen=True) class Timings:
    reaction_delay=(5.0, 90.0); shape_gap=(2.0, 3.0); retry_delays=(2.0, 4.0, 8.0)
    end_pause=60.0; reset_retry=30.0
@dataclass(frozen=True) class Post: at: float; message: SeedMessage          # seconds from cycle start
@dataclass(frozen=True) class Reaction: delay: float; person: str; emoji: str
@dataclass(frozen=True) class Drawing: at: float; design: Design; gaps: tuple[float, ...]
@dataclass(frozen=True) class CyclePlan: posts: list[Post]; drawings: list[Drawing]; opening_ids: frozenset[UUID]
def replayed(pkg, *, days) -> list[SeedMessage]        # created_at >= cutoff, no share root or reply
def post_times(messages, *, cycle: float) -> list[Post]  # sorted (created_at, id); decision 25
def design_times(designs, *, cycle: float, rng, timings=Timings()) -> list[Drawing]
def reactions_for(message, rng, timings=Timings()) -> list[Reaction]
def unpostable(pkg, messages) -> list[SeedMessage]     # decision 35: outside the workspace, or a
                                                       # non-public channel and not in loaded_members
def plan_cycle(pkg, *, days, cycle: float, rng, timings=Timings()) -> CyclePlan

# seed/replay/text.py
def initial_map(plan: CyclePlan) -> dict[UUID, UUID]   # opening id → itself
def body_for(message, *, origin: str, pkg: Package, mapped: Mapping[UUID, UUID]) -> str
def thread_root_for(message, mapped) -> UUID | None

# seed/replay/tokens.py
class TokenBook:
    def __init__(self, *, act_as: Callable[[UUID, UUID], Awaitable[tuple[str, float]]],
                 clock: Callable[[], float] = time.monotonic, margin: float = 60.0)
    async def token(self, user_id: UUID, workspace_id: UUID) -> str
    def invalidate(self, user_id: UUID, workspace_id: UUID) -> None

# seed/replay/runner.py
class WriteFailed(Exception):
    status: int | None; outcome_unknown: bool = False   # True: the request may have been applied
class Writer(Protocol):                                  # every method raises WriteFailed
    async def post(self, message: SeedMessage, body: str, thread_root: UUID | None) -> UUID
    async def react(self, message: SeedMessage, posted: UUID, person: str, emoji: str) -> None
    async def create_design(self, design: Design) -> UUID
    async def name_design(self, design: Design, document: UUID) -> None
    async def join(self, design: Design, document: UUID) -> None    # opens the owner's socket
    async def cursor(self, document: UUID, at: tuple[float, float] | None) -> None
    async def shape(self, document: UUID, update: bytes) -> None
    async def leave(self, document: UUID) -> None
async def with_retries(write: Callable[[], Awaitable[T]], *, seed_id: str, idempotent: bool,
                       delays=(2.0, 4.0, 8.0), sleep=asyncio.sleep, on_401=None) -> T | None
    # not idempotent + outcome_unknown → no retry, WARNING `replay write uncertain` (decision 37)
async def draw(drawing: Drawing, writer: Writer, *, sleep=asyncio.sleep, delays=(2.0, 4.0, 8.0)) -> None
    # decision 39; waits drawing.gaps[i] before shape i; cursor (shape x, y) then shape; null cursor; leave

# seed/replay/writer.py
def as_write_failed(error: httpx.HTTPError | httpx.Response) -> WriteFailed
    # ConnectError, ConnectTimeout, PoolTimeout, 4xx → outcome_unknown False; any other
    # TransportError (ReadTimeout, ReadError, WriteError, RemoteProtocolError) or 5xx → True
class ApiWriter: …Writer over httpx and socketio; Task 8
async def run_cycle(pkg, plan, writer, status, *, origin, rng, timings=Timings(),
                    clock=time.monotonic, sleep=asyncio.sleep) -> None
async def run_forever(*, reset: Callable[[], Awaitable[str]], cycle: Callable[[str], Awaitable[None]],
                      status, timings=Timings(), sleep=asyncio.sleep, cycles: int | None = None) -> None

# seed/replay/status.py
@dataclass class Status: cycle_id; cycle_started_at; posted=0; total=0; last_posted_at
    def as_json(self) -> dict      # {cycleId, cycleStartedAt, posted, total, lastPostedAt}
def status_app(status: Status, alive: Callable[[], bool]) -> FastAPI   # /status; /healthz 200 {"status":"ok"} | 503

# seed/replay/command.py — `seed replay <package>`
@dataclass(frozen=True) class ReplaySettings: …decision 33…
def replay_settings(environ) -> ReplaySettings          # ValueError naming the variable
```

`test_replay_plan.py`:

| Test | Proves |
|---|---|
| `test_replayed_and_the_opening_split_at_one_cutoff` | F+14 d − 1 s in `opening`, F+14 d exactly in `replayed`, F+20 d replayed; for a package without shares each message is in exactly one; `cutoff()` = F+14 d |
| `test_shares_and_their_replies_are_not_replayed` | a `design-share:x` root, its reply, and a reply of another scene whose root is a share — none replayed; a plain message beside them is |
| `test_messages_go_in_seed_order_whatever_the_list_order` | reversed input; a tie on `created_at` breaks by id |
| `test_a_gap_over_two_hours_is_capped_before_scaling` | gaps 1 h 59 m, 2 h, 2 h 1 m, 10 h, cycle 6 h: capped 7140, 7200, 7200, 7200; each `at` = cumulative × 21600/28740 |
| `test_the_first_is_at_zero_and_the_last_at_the_end_of_the_cycle` | `posts[0].at == 0`, `posts[-1].at == cycle` (pytest.approx) for cycle 6 h and 0.5 h |
| `test_one_message_or_none_is_at_zero` | 1 → `[0.0]`; 0 → `[]` |
| `test_designs_start_evenly_across_the_first_fifth_in_file_order` | 7 designs, 6 h: `at` = (i+½)/7 × 4320 (first ≈ 308.57, last ≈ 4011.43), in list order |
| `test_shape_gaps_are_between_2_and_3_seconds` | an rng whose `uniform` returns its bounds gives 2.0 and 3.0; a seeded rng stays in [2, 3]; one gap per shape |
| `test_one_reaction_per_person_and_emoji_5_to_90_seconds_after` | `{"thumbsup": ["rui","petra"], "heart": ["rui"]}` → three; bounds 5.0 and 90.0 reachable as above |
| `test_unpostable_follows_messagings_visibility_rule` | each input alone: Mira (northwind only) in `general` → named; factory-bot in `general` (public, not loaded as a member) → **not** named; Ada in `leads` (private, not a member) → named; Petra in `leads` → not; Ada in `dm-petra-rui` → named; Ada in `dm-ada-tess` → not |

`test_replay_text.py`:

| Test | Proves |
|---|---|
| `test_origin_is_this_deploys` | `{{origin}}/d/x` → `https://demo.example/d/x` |
| `test_a_link_to_a_mapped_message_is_its_url_with_the_mapped_id` | target in the opening → `…/c/<general's _ids id>?message=<same id>`; target replayed and mapped to N → `?message=N` (not the seed id) |
| `test_a_link_to_an_unmapped_message_names_the_targets_channel` | a message in `general` linking to an unmapped target in `architecture` → `#architecture` (not `#general`); a target in `dm-petra-rui` → `a direct message` (decision 38) |
| `test_mentions_are_tokenised_as_the_loader_does` | equals `tokenise(body, _ids(bible).users)`: `@ada` → `<@…>`; `` `@ada` `` in code stays |
| `test_a_reply_goes_under_its_mapped_root_or_top_level` | root in opening → its own id; replayed root mapped to N → N; root unmapped (skipped) → None |
| `test_the_map_starts_with_the_opening_mapped_to_itself` | `initial_map` keys = opening ids, each value = key; no replayed id |

`test_replay_tokens.py` (`clock` a mutable float, `act_as` a recorder returning `(f"t{n}", 900.0)`):
`test_a_token_is_reused_until_60_seconds_before_it_expires` (839.9 s → cached; 840.0 s → renewed);
`test_each_person_and_workspace_has_its_own_token` (Petra W1, Petra W2, Rui W1 → three calls);
`test_two_callers_at_once_make_one_call` (gather on a held `act_as`, both orders);
`test_a_failure_is_not_kept_and_the_next_call_tries_again`; `test_invalidate_forces_a_renewal`.

`test_replay_runner.py` — a fake `Writer` that records calls and returns new uuids; real
`asyncio.sleep` with timings scaled to milliseconds for the timed tests, a recording `sleep` for
`with_retries`:

| Test | Proves |
|---|---|
| `test_a_write_that_succeeds_at_once_sleeps_not_at_all` | no sleep; result returned |
| `test_a_failed_write_is_retried_after_2_4_and_8_seconds` | fails 3×, then succeeds → sleeps `[2.0, 4.0, 8.0]`, result returned, no WARNING |
| `test_a_write_failing_four_times_is_logged_with_its_seed_id_and_skipped` | → None; one WARNING `replay write skipped` carrying `seedId`; sleeps `[2, 4, 8]` |
| `test_a_401_drops_the_token_before_the_retry` | `WriteFailed(status=401)` calls `on_401` once, then the retry |
| `test_an_unknown_outcome_is_not_retried_for_a_create_and_is_for_an_idempotent_write` | `WriteFailed(outcome_unknown=True)` once then success: `idempotent=False` → one call, no sleep, None, one WARNING `replay write uncertain` with `seedId`; `idempotent=True` → two calls, sleeps `[2.0]`, the result |
| `test_a_4xx_is_retried_even_for_a_create` | `WriteFailed(status=404)` 3× then success, `idempotent=False` → four calls, the result |
| `test_a_drawing_sends_a_cursor_before_each_shape_and_a_null_cursor_last` | a 3-shape drawing: calls `create, name, join, cursor(s1), shape, cursor(s2), shape, cursor(s3), shape, cursor(None), leave`; each cursor the shape's `(x, y)`; sleeps include each gap |
| `test_a_drawing_whose_create_is_skipped_is_abandoned` | create fails 4× → no `name`/`join`/`shape`; a WARNING with the design's seed id; a second drawing in the same test is drawn whole (the positive) |
| `test_a_drawing_whose_name_is_skipped_is_still_drawn` | name fails 4× → all three shapes sent |
| `test_a_shape_skipped_ends_the_drawing_with_a_null_cursor` | shape 2 fails 4× → shape 1 sent, shape 3 never; then `cursor(None)` and `leave` |
| `test_posts_go_out_in_order_and_none_before_its_time` | each recorded post at or after its `at`, in plan order, each `thread_root` from the map at its time |
| `test_a_late_message_is_posted_at_once_and_none_is_skipped` | the writer takes longer than the gaps: every message posted, in order; a recording `sleep` shows no positive wait before a post whose `at` had passed |
| `test_a_skipped_messages_reply_goes_top_level_and_it_gets_no_reactions` | root fails 4× → its reply's `thread_root` None; no `react` for the root; the reply's reactions happen |
| `test_reactions_follow_their_post_by_their_delay_whatever_the_pace` | a reaction with delay d after a post at p lands at ≥ p + d, after later posts have gone |
| `test_a_drawing_never_holds_up_the_posts` | the fake's `create_design` blocks on an unset event: every post is made; then the event is set and the drawing finishes |
| `test_status_counts_successes_and_the_last_time` | 3 posted, 1 skipped → `posted 3`, `total 4`, `lastPostedAt` the third's |
| `test_a_cycle_ends_end_pause_after_the_last_post_with_pending_work_cancelled` | a reaction due after the pause and a blocked drawing are cancelled when `run_cycle` returns; it returns no sooner than the pause |
| `test_it_starts_with_a_reset_and_resets_after_each_cycle` | `run_forever(cycles=2)` → `reset, cycle(c1), reset, cycle(c2)`; the cycle gets the reset's id |
| `test_a_failed_reset_is_retried_every_30_seconds_and_no_cycle_runs_until_one_succeeds` | reset raises twice → sleeps `[30, 30]`, then `cycle` once |

`test_replay_writer.py` — imports `seed.replay.writer`, red **`ModuleNotFoundError`**; built on
httpx's own types, no I/O (`httpx.ReadTimeout("x")`, `httpx.Response(503)`):
`test_a_failure_before_anything_was_sent_is_known_not_applied` (`ConnectError`, `ConnectTimeout`,
`PoolTimeout`, `Response(404)`, `Response(401)` → `outcome_unknown` False, the status kept) and
`test_a_failure_after_the_request_was_sent_is_unknown` (`ReadTimeout`, `ReadError`,
`RemoteProtocolError`, `WriteError`, `Response(500)`, `Response(503)` → True) — the two halves
each other's positive.

`test_replay_status.py` (httpx `ASGITransport`, no socket): `test_status_reports_the_cycle` (camelCase
keys, ISO UTC, nulls before the first post; a new cycle sets `posted` 0, `total` and
`lastPostedAt` afresh); `test_healthz_is_200_while_the_loop_lives_and_503_after`.

`test_replay_designs.py` — red `ImportError: cannot import name 'shape_updates'`:
`test_applying_every_shape_update_gives_the_designs_state` (fresh `Doc` ← all updates, in order,
equals one ← `design_state`, shape for shape); `test_each_update_adds_exactly_one_shape`.

`test_replay_command.py` — `seed.cli.main(["replay", path])` with `monkeypatch`ed environment:
`test_without_DEMO_MODE_it_refuses_before_touching_anything` (returns 2, stderr names `DEMO_MODE`);
`test_a_bad_cycle_length_is_refused` (`DEMO_MODE=1`, `DEMO_CYCLE_HOURS` `0`, `-1`, `six` → 2 naming
it; `0.5` accepted by `replay_settings`); `test_a_missing_client_secret_is_refused` (names
`DEMO_SERVICE_CLIENT_SECRET`). Red: **argparse `SystemExit: 2`, "invalid choice: 'replay'"** — the
tests expect a *returned* 2 and the variable's name, so they fail.

`test_reset_environ.py` — red `ImportError: stores_from_environ`: every variable read into `Stores`;
`OBJECT_STORE_BUCKET` empty → `collabhub-assets`; a missing `ELASTICSEARCH_URL` → `ValueError` naming it.

- [ ] Write, run (`uv run pytest tools/seed/tests/unit`), record each file's red. Leave uncommitted.

## Task 4: A cycle against the real services (RED)

**`test_replay.py`** imports `seed.replay` at the top — red **`ModuleNotFoundError: No module named
'seed.replay'`**. Fixtures: the stores of `test_reset.py` (four DSNs, `cache_url`, `streams_url`,
`elasticsearch_url`, `garage_server`) as a `Stores`; Auth served (`testkit.apps.serve`) in demo mode
with the `demo` client and `A_SIGNING_KEY`; Messaging and Canvas served with `build_asgi_app(…,
key_source=StaticKeySource(<Auth app>.state.signing_keys.public_keys()))`, issuer
`testkit.auth.AUTH_ISSUER`. Timings scaled down: reactions 0.01–0.05 s, shape gaps 0.05 s (first 2 s
where a viewer must join), retries 0.01 s, end pause 0.2 s, cycle 3 s. Package: opening (F, F+1 d:
`architecture` root R0, `general` "hi"), then from F+15 d: root R1 in `architecture`, a reply to R0,
a reply to R1, `@ada can you look?` in `general` with `thumbsup: [rui]`, `see {{message:R1}}` and
`see {{message:LATER}}` (LATER, in `architecture`, posted after it), a message by `factory-bot`
in `general` (public: posts), a message by **Ada in `leads`** (private, she is not a member:
Messaging answers 404 every time) with a reply by Petra, a `design-share:d1` root and reply, and
one design of three shapes.

| Test | Proves |
|---|---|
| `test_a_cycle_replays_the_package_through_the_apis` | `messages` = opening ids + one row per replayed postable message, no share; each `author_id` its person, factory-bot's `general` message among them; the reply to R0 has `thread_root_id` R0; the reply to R1 has R1's **new** id; the `@ada` body holds `<@ada's id>` and a mention row exists; the link to R1 is `…/c/<architecture id>?message=<R1's new id>`; the link to LATER is `#architecture`; Rui's `thumbsup` on the `@ada` message's new id; the design named, owned by its owner, its log/state holding three shapes; `Status.posted == total − 1` |
| `test_a_skipped_message_is_logged_and_its_reply_goes_top_level` | Ada's `leads` message absent; one WARNING `replay write skipped` with its seed id; Petra's reply posted in `leads` with `thread_root_id` null |
| `test_a_viewer_watching_sees_messages_and_shapes_arrive_live` | a viewer token (`POST /auth/viewer`) on Messaging's socket gets `message_received` for a replayed message; a viewer on `/canvas` polls `GET /documents` until the design exists, joins, and receives `update` events and an `awareness_update` whose `userId` is the owner's and `cursor` a shape's `{x, y}`, then one with `cursor: null` |
| `test_the_cycle_ends_with_a_reset_and_a_new_cycle_starts` | `run_forever(cycles=2)`: `demo:cycle` differs between the two; after the second reset the replayed rows of the first are gone; the second cycle posts again |
| `test_no_token_reaches_the_log_or_the_status` | no `eyJ[\w-]+\.[\w-]+\.[\w-]+` in `caplog.text` or the status JSON, after a cycle that renewed at least one token (the positive: `act-as` was called) |

**`test_reset.py`** addition: `test_the_report_carries_the_cycle_it_wrote` — `report.cycle_id ==
R1's demo:cycle`. Red **`AttributeError: 'LoadReport' object has no attribute 'cycle_id'`**.

- [ ] Write, run, record. Leave uncommitted.

## Task 5: Charts, image and scripts (RED)

**Chart contract** (Task 9) — app chart, `components.demo`: `enabled: true`, `port: 8000`, image
`collabhub/demo`, probes `live: /healthz`, `env` = `APP_ENV`, `LOG_LEVEL`, `DEMO_CYCLE_HOURS "6"`,
`DEMO_OPENING_DAYS "14"`, `AUTH_INTERNAL_URL http://collabhub-auth:8000`, `MESSAGING_INTERNAL_URL
http://collabhub-messaging:8000`, `CANVAS_INTERNAL_URL http://collabhub-canvas:8000`,
`DEMO_SERVICE_CLIENT_ID demo`, `DEMO_PORT "8000"`, `OBJECT_STORE_BUCKET collabhub-assets`;
`envFromSecrets: [collabhub-demo]`. The ConfigMap adds `DEMO_MODE "true"` and `APP_ORIGIN` =
`origin`. Deps chart: `demo.enabled` (false), `demoClientSecret` (required when on); with it on,
`AUTH_SERVICE_CLIENTS` gains `{"client_id": "demo", "scopes": ["demo:act"]}` and Secret
`collabhub-demo` holds `AUTH_/MESSAGING_/CANVAS_/ASSET_POSTGRES_DSN`, `REDIS_CACHE_URL`,
`REDIS_STREAMS_URL`, `ELASTICSEARCH_URL`, `OBJECT_STORE_ENDPOINT`, `OBJECT_STORE_ACCESS_KEY`,
`OBJECT_STORE_SECRET_KEY`, `DEMO_SERVICE_CLIENT_SECRET`.

`test_demo_component_chart.py` renders the whole chart (`helm template`, `values-k3d.yaml`, as
`test_demo_chart.py:35-60` does — its own helper copy) and selects by
`app.kubernetes.io/component`. Red: with demo on, no `demo` documents exist, so each positive fails.

| Test | Proves |
|---|---|
| `test_no_demo_component_without_demo_enabled` | off → no document with component `demo`; on → three (the positive) |
| `test_components_demo_disabled_renders_nothing_even_in_demo_mode` | `demo.enabled=true, components.demo.enabled=false` → none; the same render with `components.demo.enabled=true` → three (the positive; red there) |
| `test_one_replica_recreated_never_rolled` | `replicas: 1`, `strategy.type: Recreate`, image `collabhub/demo:t`, liveness `/healthz`, envFrom the ConfigMap and `collabhub-demo` |
| `test_the_configmap_names_in_cluster_addresses_and_the_origin` | the env above; `DEMO_MODE "true"`; `APP_ORIGIN http://a.localhost`; no URL is the origin's host |
| `test_the_policy_allows_exactly_what_the_replay_and_reset_reach` | ingress `[]`; egress = DNS, postgres, redisCache, redisStreams, elasticsearch, objectStore peers and auth, messaging, canvas pods — nothing else (no otelCollector, asset, worker, frontend) |
| `test_auth_messaging_and_canvas_accept_it_only_in_demo_mode` | their ingress `from` includes component `demo` when on, not when off; Asset's never |
| `test_act_as_is_not_routed` | with demo on, every Ingress path that is a prefix of `/api/v1/internal/demo/act-as` is `/` to the frontend — **passes at red, pins**; fails a build that routes `/api/v1/internal` |
| `test_the_demo_client_and_secret_exist_only_in_demo_mode` | deps off → clients `worker`, `messaging`; no `collabhub-demo`; on → `demo` with exactly `["demo:act"]`, Secret keys above; and `demo` is the **only** client whose scopes hold `demo:act` (merged with the old `no_other_client` test, so its positive is the `demo` client in the same render) |
| `test_demo_mode_needs_a_client_secret_and_ordinary_mode_does_not` | on with `demoClientSecret=` → render fails naming `demoClientSecret`; off with it empty → renders |

`test_build_script.py` (runs `scripts/build.sh` under bash with a fake `docker` recorder and a fake
`gh` that writes `seed-v999.tar.gz` and a matching `.sha256` into its `--dir`; `SEED_VERSION=999`;
`shasum` faked with `test_seed_script.py`'s `FAKE_SHASUM` where the runner has none; the test
removes `build/seed/seed-v999.*` after):
`test_build_demo_fetches_the_package_and_passes_it_to_the_image` (`--file …/docker/demo/Dockerfile`,
`--build-arg SEED_PACKAGE=build/seed/seed-v999.tar.gz`, tag `collabhub/demo:t`) — red: exit ≠ 0,
`unknown component 'demo'`; `test_a_package_with_a_bad_checksum_is_refused_before_docker_runs` (a
`gh` writing a wrong `.sha256` → exit ≠ 0, stderr `checksum mismatch` (seed.sh's own words,
`seed.sh:79`), no `docker` call; then, in the same test, the matching one → one `collabhub/demo`
build — red on both halves: the stderr says `unknown component`);
`test_a_bare_build_adds_demo_only_in_demo_mode` (unset → six builds, no `gh`; `DEMO_MODE=1` → seven).

`test_demo_scripts.py` — **existing tests the change breaks**: `test_preview_up_seeds_with_demo_after
_the_app_is_installed` becomes `test_a_demo_preview_installs_both_charts_in_demo_mode_and_seeds
_nothing` (both the deps and app upgrades carry `--set demo.enabled=true`; no `seed.sh` call; a
`collabhub/demo` build); `test_an_ordinary_preview_up…` also asserts no demo build and no demo flag
on the deps upgrade; `test_a_demo_preview_resets` and `test_an_ordinary_preview_does_not_seed` are
deleted with `preview_seed_demo`. New: `test_deploy_infra_sets_demo_enabled_only_when_DEMO_MODE_is_on`,
`test_deploy_app_checks_the_demo_image_only_in_demo_mode` (`docker buildx imagetools inspect` of
`collabhub/demo` recorded only with `DEMO_MODE=1`). Reds: `seed.sh --target k3d --reset` still
called; no demo flag on infra; no demo inspect.

`test_dockerfiles.py`: `SERVICES` gains `demo` — red `FileNotFoundError: docker/demo/Dockerfile`.
`tests/smoke/test_platform.py`: `test_act_as_is_not_routed` — `GET /api/v1/internal/demo/act-as` is
`text/html`. Written, not run; `uv run pytest tests/smoke --collect-only -p smoke.fixtures` collects.

- [ ] Write, run, record. Leave uncommitted.

## Task 6: `cache_client` (GREEN)

- [ ] `shared/cache.py` to Task 2; export from `shared/__init__.py`. Each of the four `main.py`s
  builds R1 with it — nothing else changes there.
- [ ] Task 2 passes. Leave uncommitted.

## Task 7: `act-as` (GREEN)

- [ ] `identities.act_as_membership`; `schemas.ActAsRequest(CamelRequest)` `user_id`,
  `workspace_id`; `routers/internal.py` to Task 1; register it in `main.py`.
- [ ] The handler: `find_user` → `membership` → `act_as_membership` → 404 `No such member.` →
  `token_issuer.access_token(…, roles=[found.role])` → log (decision 15) → `TokenResponse`. The
  workspace line carries `# conventions: ok — …` naming the scope (decision 14).
- [ ] Task 1 passes. Leave uncommitted.

## Task 8: The replay (GREEN)

- [ ] `pyproject.toml`: `httpx`, `fastapi`, `uvicorn`, `pycrdt`, `python-socketio[asyncio-client]`
  as dependencies; description no longer "no image installs it"; `uv lock`.
- [ ] `seed/demo.cutoff` (and `opening` through it), `load.loaded_members` (and `_load_messaging`
  through it), `LoadReport.cycle_id`, `designs.shape_updates`, `reset.stores_from_environ`, `reset`
  setting `report.cycle_id` from `write_cycle`.
- [ ] `seed/replay/{plan,text,tokens,runner,status}.py` to Task 3. `writer.py`: `as_write_failed`;
  `ApiWriter` (httpx to the three internal URLs, `httpx.Timeout(30.0, connect=5.0)`, every error
  through `as_write_failed`; `act_as` through a `ServiceTokenSource` on
  `{AUTH_INTERNAL_URL}/api/v1/auth/service-token`; `join` opens a `socketio.AsyncClient` to
  `{CANVAS_INTERNAL_URL}` at `canvas/socket.io`, namespace `/canvas`, with the owner's token, and
  emits `join_document`; `cursor` emits `awareness_update(id, {"cursor": {x, y} | None,
  "selection": []})`; `shape` is `call("sync_update", (id, update), timeout=30)`; `leave`
  disconnects). `runner.draw` drives it, each write through `with_retries` with
  `idempotent=False` only for `post` and `create_design`.
- [ ] `command.py`: `seed replay <package>` — `replay_settings`, then `uvicorn.Server` on
  `0.0.0.0:DEMO_PORT` (S104 waived: a pod's own port) beside `run_forever`, whose `reset` is
  `seed.reset.reset(…, demo_mode=True, origin=APP_ORIGIN, days=…)` returning `report.cycle_id`, and
  whose `cycle` builds `plan_cycle`, logs the pace and `unpostable` count, and runs `run_cycle`.
  `stages.py` imports `replay.command`.
- [ ] Tasks 3–4 pass; `test_load.py`, `test_reset.py`, `test_demo.py`, `test_designs.py` still
  pass whole. Leave uncommitted.

## Task 9: Chart, image, scripts (GREEN)

- [ ] `charts/collabhub`: `components.demo` in `values.yaml`; `templates/demo/{configmap,deployment,
  networkpolicy}.yaml` guarded `{{- if and .Values.demo.enabled $component.enabled }}`; the three
  services' policies append `demo` to `ingressFromComponents` under the same condition.
- [ ] `charts/collabhub-deps`: decision 17's value and the Secret, the client appended when on.
- [ ] `docker/demo/Dockerfile` as `docker/worker/Dockerfile`, `uv sync … --package collabhub-seed`,
  `ARG SEED_PACKAGE`, `COPY ${SEED_PACKAGE} /app/seed.tar.gz`, `USER app`, `EXPOSE 8000`,
  `CMD ["seed", "replay", "/app/seed.tar.gz"]`.
- [ ] `common.sh`: `seed_package`, `is_component` accepts `demo`; `build.sh` (decision 24);
  `seed.sh` calls `seed_package`; `deploy.sh`: `infra` gets `demo_helm_args`, `app` checks the demo
  image in demo mode, `preview up` loses `preview_seed_demo`; `preview.sh` loses the function; the
  usage text at `deploy.sh:39-43`. `.env.example`: decision 33's variables, commented.
- [ ] Task 5 passes. Leave uncommitted.

## Task 10: The record

- [ ] Register **D60** 🟢 beside D59: the component, `act-as` (the exception), the `demo` client,
  the pace, the R1 timeout, decisions marked assumed by number, built-against files. D58 (27) and
  D59's "`preview up` … runs it" now say the component resets on start (decision 19).
- [ ] Conventions §5.5: `act-as` as a recorded exception beside internal endpoints; §5.2: R1
  clients time out after 1 s. Doc 01: the route in §3's table, the `demo` client in §3.1/§6.
- [ ] `docs/plans/ch10/01-seed-data-design.md`: *Replaying a demo*, and *Where it lives* no longer
  "dev-only". `README.md`: what a demo deploy does, the 6-hour cycle, `/status` by port-forward,
  and that a person's `seed.sh --reset` while it runs wipes the cycle under it (replies to wiped
  roots are skipped until the next cycle). `values.yaml`'s comment on `components.demo.enabled`:
  off in demo mode leaves nothing seeded (decision 19).
- [ ] ADR with `adr-writer`: a replay through the APIs with an internal `act-as`, over writing rows.
- [ ] Sweep: `grep -rn "preview_seed_demo\|no image installs\|dev-only\|stalls" docs scripts
  tools/seed README.md charts` for text that predates this.

## Task 11: Verification

- [ ] `scripts/test.sh lint unit integration`, then `scripts/test.sh e2e`, each once: integration
  because four services, the seed tool and their SQL paths change; e2e, the whole layer, because
  every journey runs on the services whose R1 client changed. Counts at or above the baseline.
- [ ] `python3 .claude/hooks/checks/conventions.py` naming `auth/auth/routers/internal.py`,
  `shared/shared/cache.py`, the four `main.py`s and `tools/seed/seed/replay/*.py`; then
  `.claude/hooks/security.sh`. A waiver names every checker that fires on its line.
- [ ] `helm lint charts/collabhub --values charts/collabhub/values-k3d.yaml --set demo.enabled=true
  --set-string origin=http://a.localhost --set-string ingress.host=a.localhost`.
- [ ] **No deploy in this stage.** The first real run is the acceptance pass on the `preview:demo`
  preview.
- [ ] Fill in *Found while building*. Leave the worktree dirty and report.

**For the acceptance-reviewer — what the first real run should watch:** the demo pod's log shows a
reset, then `replaying N messages over 6 h: one every S s` and the `unpostable` count (record both —
corrections 2, 3); `kubectl port-forward deploy/collabhub-demo 8000` then `/status` shows `posted`
rising; `#general` gains messages "just now"; a design appears within ten minutes and gains shapes
with its owner's cursor; `GET /api/v1/internal/demo/act-as` on the origin is the SPA.

## Found while building

Round 1 of the code-writer:

1. **Two tests no correct build passes — sent back, fixed by the test-writer, now green** (`reviews/code-writer-sendback-3.md`):
   `test_replay_text.py::test_a_link_to_a_mapped_message_is_its_url_with_the_mapped_id` expects
   the body without the word "and" that its input holds; `test_demo_scripts.py::test_a_demo_preview_…_seeds_nothing`
   counts `docker buildx imagetools inspect …/demo` as a build, so the plan's own `deploy.sh app`
   check makes it 2, not 1. Both tests are the only unit failures.
2. **A 401 is handled inside `ApiWriter`** (it drops that person's token and raises `WriteFailed(401)`),
   not through `with_retries`' `on_401`, which stays available and unused. Same behaviour; the runner needs no
   token knowledge. Pinned by no test (the runner's `on_401` test proves the hook).
3. **`APP_ORIGIN` is a required setting** of `replay_settings` (links are built from it); the plan's list
   omitted it. Pinned by `test_replay_command.py` (GOOD has it).
4. **`seed_package` / `verify_seed_package` in `common.sh`**; `seed.sh --package` only verifies. The
   package path is built relative to the repo root, so `build.sh` works from any directory.
5. **Socket.IO's own loggers are replaced** by a quiet one in `ApiWriter`: engineio logs each packet at INFO and
   the handshake packet carries a token. Pinned by `test_no_token_reaches_the_log_or_the_status` only for the
   default levels.
6. **`join` closes any earlier client for the design before reconnecting** (plan-reviewer-2's note).
7. **`demo` Deployment has a liveness probe only**; it has no Service and nothing waits on readiness.

## Not in this plan

- The public deployment (issue D); design shares and links, typing, attachments, edits, deletes.
- A `demo` service in `docker-compose.yml`: the component is a k8s workload; locally a person runs
  `seed replay` against compose with the variables in `.env.example`.
- `shared/health.py:94`'s readiness client keeps redis-py defaults — a probe, not a request path.

## Self-review

- **Requirements:** 1 → Tasks 1, 7; 2 → 5 (`…client_and_secret…`), 9; 3 → 3
  (`tokens`), 4 (`no_token…`), 5 (configmap URLs), 8; 4 → 5, 9; 5 → 3 (`starts_with_a_reset…`), 9
  (Recreate); 6 → 3 (`replayed…`, `shares…`), 4; 7 → 3 (`gap…capped`, `first…last`, `late…`); 8 → 3
  (`text`), 4; 9 → 3 (`mentions…`), 4; 10 → 3 (`reactions…`), 4; 11 → 3 (`designs…`, `shape_gaps`),
  3 (`shape_updates`), 4 (viewer); 12 → 3 (retries, `unknown_outcome…`, `4xx…`, the three
  drawing-skip tests, `test_replay_writer.py`), 4 (Ada's `leads` message); 13 → 3 (`ends_end_pause…`,
  `run_forever`), 4; 14 → 3 (`status`), 5 (no Service, ingress unchanged); 15 → 2, 6.
- **Where the rules meet:** viewer and replay → 4 (viewer socket); designs with channels → 3
  (`drawing_never_holds_up…`); reset mid-drawing → 3 (`…pending_work_cancelled`); links and order →
  3 (`unmapped…`), 4 (LATER stays `#…`); `act-as` and read-only → 1 (role, viewer 404).
- **Paths:** first deploy and restart → `run_forever` starts with a reset; Auth down → retries and
  `a_failure_is_not_kept`; channel open → viewer socket test; design open → viewer canvas test;
  `DEMO_MODE` off → chart tests and `outside_demo_mode…`; act-as from the origin → chart and smoke.
- **Known ripple:** `test_demo_scripts.py`'s preview tests and `test_dockerfiles.py` change in RED
  (Task 5); no GREEN task writes a test.

## Review responses

Round 1 (`reviews/plan-reviewer-1.md`):

1. **Fixed.** Correction 3 restated from Messaging's rule (visibility, `messages.py:7-12`,
   `channels.py:344-367`); `unpostable` and decision 35 follow it; its unit test flips each input
   (factory-bot in `#general` is now *not* named). Task 4's refused message is Ada's in private
   `leads` (404 on every try), with Petra's reply going top-level; factory-bot's `#general`
   message is now asserted *posted*.
2. **Fixed.** Decision 37 (and correction 6): `post` and `create_design` are not retried when the
   outcome is unknown — a read-side transport error or a 5xx, since `send_message` can 5xx after
   its commit — and are logged `replay write uncertain`; connection failures and 4xx are retried.
   Decision 28 names the idempotent writes, which retry on everything. httpx timeouts set (Task 8).
   Proven by `as_write_failed`'s two tests (`test_replay_writer.py`) and two `with_retries` tests.
3. **Fixed.** The checksum test asserts `checksum mismatch` and builds with the matching package
   in the same test; the `components.demo.enabled=false` test renders the positive beside it;
   `no_other_client_holds_demo_act` is merged into the client test. The viewer unit test carries
   its own positive.
4. **Fixed.** Decision 27 (one reaction per person and emoji), decision 38 (the target's channel;
   a DM is `a direct message`, with a test), decision 39 (what a skipped drawing write abandons,
   with three runner tests; `draw` moved into the runner so it is unit-tested).

From *Left for later stages*, taken now: the `act-as` integration test uses the literal scope;
`FAKE_SHASUM` in the build test; `Status` resets per cycle (status test); the README and
`values.yaml` notes (Task 10); the late-message test pinned to a recorded `sleep`. The plan is
about 670 lines — over 600 by the three decisions and ten tests this review asked for.
