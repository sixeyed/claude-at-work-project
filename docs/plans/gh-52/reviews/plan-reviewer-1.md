# Plan review — gh-52, round 1: changes_requested

A careful plan that settles almost every open question in a decision row, and whose library
and code claims mostly hold. But one premise is false: Messaging lets any workspace member
post in a public channel, so the integration test that has `factory-bot` fail in `#general`
pins behaviour no correct build can produce (critical). Three majors: retried non-idempotent
writes, guard tests that are green at red, and three readings taken silently.

## Expectations

Written from the issue, the register (D10, D11, D25, D40, D51, D54, D58, D59), the seed tool
(`reset.py`, `demo.py`, `load.py`, `designs.py`, `mentions.py`, `links.py`), Auth's
`main.py`/`cycle.py`/`routers/demo.py`, `shared/{denylist,jobs,health}.py`, Canvas's
`realtime.py`, both charts and `scripts/{deploy,seed}.sh`, `scripts/lib/{common,preview}.sh` —
before the plan was opened.

### Decisions
- E1. Req 6 "every package message after the opening's cutoff": the opening is `created_at <
  cutoff` (strict, D59 (19)). Is a message exactly at the cutoff replayed (`>=`), or lost?
- E2. A post-cutoff **reply whose root is in the opening** maps the root to itself (Req 8);
  a **pre-cutoff reply the opening dropped** (its root not kept, `demo.opening`) — replayed or
  lost? And a post-cutoff reply whose root is a share message — dropped as Req 6's "their
  replies", or something else?
- E3. Req 7 pace: what is "the seed gap" for the **first** replayed message (gap from the
  cycle start? from the opening's last message? zero?), and how does that interact with "the
  last message is posted `DEMO_CYCLE_HOURS` after the cycle began" — is the cycle's start the
  component's start, the reset's start, or the reset's end (~30 s later)?
- E4. Req 7 "the component fell behind — posted at once": is the schedule absolute (due
  times from cycle start) or relative (sleep the gap after each post)? Only the absolute
  reading makes "fell behind" meaningful; which does the plan pick?
- E5. Req 8 link target: `{APP_ORIGIN}/c/{channelId}?message=…` — whose channel id, the
  target message's (as `with_origin` does) or the linking message's? "Not yet mapped" — does
  that include a target that will never be mapped (a share message, a skipped one)?
- E6. `{{origin}}` design links inside **replayed non-share** messages: the design id in them
  is the seed's `design_id`, but replayed designs get server ids (Req 11). Rewrite, leave
  broken, or plain text? (*Not in this issue*: "links to designs in messages".)
- E7. Req 10 reactions: "random moment between 5 and 90 s" — inclusive bounds, seeded RNG for
  tests? A reaction scheduled after the last message + 1 minute — run before the reset, or
  dropped? A reaction on a message that was skipped (Req 12)?
- E8. Req 11: "evenly spaced across the first 20%" — design *k* of 7 at `k/7`, `(k+0.5)/7`
  (the issue's Timing says 0.5/7), or `k/6`? Which reading does the plan take and record?
- E9. Req 11 "Yjs updates built the way `seed/designs.py` builds them": one `Doc`, one
  transaction per shape, `get_update(state_before)` — and the fixed `_CLIENT_ID = 1`, `z`
  order and shape ids reused? The design's name — `PATCH` before or after join?
- E10. Req 3 token renewal: renew at what margin before the 15-minute expiry; per person, on
  demand, or a timer? What is done with an open Canvas socket whose handshake token expires
  mid-drawing? The service token (minutes-long, §5.5) is renewed too?
- E11. Req 1: is `act-as` a new router in Auth with `only_in_demo` *and* `require_service`
  — which runs first, so that outside demo mode "every request" is 404 even with no/wrong
  token (the issue's Tests: "every request outside demo mode")? Does `act-as` for a
  deleted/soft-deleted user or a viewer-role membership 404? Does it record a session /
  refresh token (it must not)? Which role list goes in the token?
- E12. Req 2 "only when `demo.enabled` is set": `demo.enabled` is a value of the **app**
  chart; `AUTH_SERVICE_CLIENTS` is rendered by the **deps** chart, which has no such value
  and gets no `demo_helm_args` from `deploy.sh infra`. How does the deps chart learn it?
- E13. Where the component's credentials come from: four Postgres DSNs, R1, R3, ES, Garage
  keys (for the reset) and the `demo` client secret — which Secret(s) in the deps chart?
- E14. Req 4 image: the package is a GitHub release asset (`scripts/seed.sh` downloads it
  and checks a sha256). How does `scripts/build.sh demo` get it into `docker/demo/`'s
  context, and checked? Adding `demo` to `COMPONENTS` makes `deploy.sh app` demand its image
  in every deploy, demo or not — intended?
- E15. Req 14: which port; `/healthz` "200 while its loop is alive" — how is "alive"
  measured (a heartbeat timestamp?) and is it the liveness probe?

### Conflicts
- C1. Req 5 "every time the component starts it runs the reset" vs `preview up`, which
  already runs `seed.sh --reset` after the app release (D59, `preview_seed_demo`). Two
  resets at once: the second gets `SeedInProgress` (exit 3). Which wins, and does the other
  fail the preview or crash-loop the pod?
- C2. Req 4 NetworkPolicy "those accept it" vs Postgres/Redis/ES/Garage living in the deps
  chart — whose NetworkPolicies must change?
- C3. Req 13 "one minute after the last message, reset" vs Req 10's reactions up to 90 s
  after the last message, and Req 11's designs if a cycle is short (`DEMO_CYCLE_HOURS` small).
- C4. Req 7's scale vs Req 11's 20%: with a small `DEMO_CYCLE_HOURS`, do designs still draw
  at 2–3 s a shape and overrun the window?

### Tests
- T1. Schedule unit tests: a gap over 2 h capped (and one at exactly 2 h, one just under);
  the scale makes the last message land at `DEMO_CYCLE_HOURS`; order by seed `created_at`
  with two messages out of id order; behind-schedule posts at once (fake clock).
- T2. Replay selection: share messages and their replies excluded; the cutoff boundary.
- T3. Id map: reply to an opening root, to a replayed root, to a skipped root (top-level);
  link mapped vs not yet mapped (plain `#channel`); `{{origin}}`.
- T4. Mentions via the seed's own `tokenise` (not a copy).
- T5. Reactions delay bounds, both ends; independent of pace.
- T6. Designs: seven start times in the first 20%; shapes 2–3 s apart; awareness before each
  shape and a final null cursor.
- T7. Retry: 3 retries at 2/4/8 s, then skip logged with the seed id; the replay carries on.
- T8. `act-as` unit: viewer, non-member, missing scope, outside demo mode; integration
  against Auth's DB; token's role and 15-minute expiry; no token in logs (a positive
  log line proves the guard).
- T9. Integration: the component replays a small package against Messaging and Canvas
  in-process and resets at the end.
- T10. Chart render: no component, client or NetworkPolicy rule without `demo.enabled`
  — and the positive with it; the ingress test names `act-as`.
- T11. Req 15 per service (four): a Redis that accepts and never replies — authenticated
  read within 3 s; Auth `/auth/config` demo → `cycleId` null within 3 s; a sensitive op 503.

### Risks
- R1. Req 15: with `socket_timeout`, redis-py raises `redis.exceptions.TimeoutError`; every
  R1 caller must catch it as it catches `ConnectionError` (the denylist catches
  `RedisError` — fine; check the others). `shared.health.redis_check` builds its own client
  with no timeout — does readiness still hang?
- R2. Restart while a reset is held by another process (C1); a crash mid-cycle; Auth down at
  start — does the reset/first token failure crash-loop?
- R3. Socket.IO via the component: Messaging/Canvas sockets authenticated with a token that
  expires; reconnect behaviour of the client library used.
- R4. The pace (one message a second across the app) + the reactions' extra writes + index
  jobs: load on Worker/ES that D-entries already worry about?
- R5. Factory-bot and authors' channel membership (issue's assumption) — checked against the
  package?

## Coverage

| Issue item or expectation | Plan | Outcome |
|---|---|---|
| Req 1 `act-as` (route, scope, demo-only, 15 min, role, 404s, log) | D1, 12–15; Task 1/7 | covered |
| Req 2 `demo` client, `demo:act` only, only with `demo.enabled` | D17, 18; Task 5/9 | covered (E12 settled by D18) |
| Req 3 tokens in-cluster, never logged, renewed before expiry | D31, 33; Tasks 3, 4, 5 | covered |
| Req 4 component, templates, image, NetworkPolicy, "those accept it" | D20–24; Task 5/9 | covered (C2: deps chart has no store policies — checked) |
| Req 5 starts with a reset, never resumes | D19, 21, 30; `run_forever` test | covered |
| Req 6 what is replayed | `replayed`, `shares…` tests | covered (E1 settled: `>=` cutoff) |
| Req 7 order, cap, scale, late at once | D25; plan/runner tests | covered (E3, E4 settled) |
| Req 8 map, threads, links, `{{origin}}` | D5; text tests, Task 4 | covered; whose channel `#name` is — silent (finding 4) |
| Req 9 mentions via `tokenise` | text test calls the real `tokenise` | covered |
| Req 10 reactions "each person … reacts once" | D27; `one_reaction_per_person_and_emoji` | misread-risk: per (person, emoji) taken silently (finding 4) |
| Req 11 designs in first 20 %, shapes, cursors | D26; plan/designs tests, Task 4 viewer | covered (E8, E9 settled) |
| Req 12 retries 2/4/8, log, skip, fallback | D28; runner tests; Task 4 skip test | **misread**: Task 4's skipped message can't fail (finding 1); a retry after a committed write duplicates it (finding 2); what a failed drawing write skips — silent (finding 4) |
| Req 13 end of cycle | D29 | covered (C3 settled by D29) |
| Req 14 `/status`, `/healthz` | D22, 32; status tests | covered |
| Req 15 R1 timeouts, four services | D16; Task 2 | covered; correction 1 verified |
| Decided: D60 + record the exception | D36, Task 10 | covered |
| Decided: through the APIs, not the DB | D11, global constraints | covered |
| Decided: no typing/attachments/shares; not the Worker | Not in this plan; D25 note | covered |
| Tests section | Tasks 1–5 | covered; the issue's "fake clock" is real ms sleeps (left for later) |
| Record section | Task 10 | covered (ADR added) |
| Not in this issue | Not in this plan | covered |
| Assumption: authors are members | correction 3, D35 | **misread** — finding 1 |
| Assumption: `sync_update` without `sync_step1` | correction 4 | covered (checked `realtime.py:291-321`) |
| Assumption: pace ≈ 1 msg/s | correction 2 (logged at runtime) | settled |
| E6 `{{origin}}` design links in non-share messages | — | moot: `{{origin}}` appears only in share messages (`designs.design_link`, `package.py:106-113`) |
| E7 reaction after the cycle end / on a skipped message | D27, D29 | settled |
| E10, E11, E13, E14, E15 | D31, D13, Task 5, D24, D22/32 | settled |
| C1 two resets at once | D19 | settled |
| C4 short cycle vs 2–3 s shapes | D29 cancels | settled |
| R1 timeout exceptions caught; health client | D16, *Not in this plan* | settled (denylist, `cycle.py`, `loginflow.py` catch `RedisError`) |
| R2 a held lock or a store still starting | D30 | settled |
| R4 extra load (index jobs ~1/s) | — | not addressed — left for later |

## Findings

### 1. Factory-bot can post in a public channel: Task 4's skipped message never fails — critical
**Where:** Correction 3; D35; Task 3 `test_unpostable_names_an_author_not_loaded_into_the_channel`;
Task 4 fixture ("a message by `factory-bot` in `general` (unpostable)"),
`test_a_skipped_message_is_logged_and_its_reply_goes_top_level`, and `Status.posted == total − 1`
in `test_a_cycle_replays…`. · **Checked:** `messaging/routers/messages.py:7-12` ("Visibility is the
guard … Membership gates administering a channel, not talking in one"); `channels._visible_query`
(`channels.py:344-367`: `or_(Channel.kind == PUBLIC, ChannelMember…)`); `seed/load.py:111-160`
(every bible person gets a workspace membership — factory-bot is in `collabhub`, test bible
lines 61-67); `identities.membership` (act-as would mint factory-bot a token).

Posting needs only that the channel is visible, and a public channel is visible to every member
of its workspace. Factory-bot's post in `#general` is a 201, so a correct build fails Task 4's
skip test and its `posted == total − 1`, and the code pair can only send it back. Correction 3
("only such a message … can fail") is false, and `unpostable`'s rule (not in the loaded channel
members) mislabels every public-channel case — the cycle-start log the acceptance pass is told to
record would report failures that don't happen. What settles it: a failing author whose post
Messaging really refuses — a non-member in a private channel or DM (the bible's `leads` with
Ada), or a person outside the channel's workspace — and `unpostable` (with its unit test and
correction 3) restated as Messaging's rule: not in the workspace, or not a member of a
non-public channel.

### 2. A retry after a write that committed duplicates it — major
**Where:** D28 (every failure retried), Task 8 `writer.py`, `with_retries`. · **Checked:** plan
text; `POST /channels/{id}/messages` and `POST /documents` mint a new id per call
(issue, *What exists already*; `canvas/routers/documents.py:90`).

A timeout or dropped connection after the server committed is retried as a new write: a second
copy of the message (visitors see it twice, and the map takes the second id) or a second
untitled design. The plan sets no client timeout and never says which failures can have
committed. Each pair needs an answer — "harmless because …", no retry on a read timeout for
non-idempotent writes, or a longer client timeout — recorded as a decision. Reactions
(idempotent per person and emoji) and `sync_update` (Yjs updates apply once) are safe; say so.

### 3. Three guard tests are green at the red gate — major
**Where:** Task 5. · **Checked:** plan text against `scripts/build.sh:26-34` (an unknown component
dies before `docker` runs) and the charts as they are.
- `test_a_package_with_a_bad_checksum_is_refused_before_docker_runs` — at red `build.sh demo` dies
  with `unknown component 'demo'` before docker, so "non-zero and no docker" passes. It must
  assert what names the checksum, or show the matching package building in the same test.
- `test_components_demo_disabled_renders_nothing_even_in_demo_mode` — nothing renders today, so
  it passes; it needs `components.demo.enabled=true` → three documents in the same test.
- `test_no_other_client_holds_demo_act` — `worker` and `messaging` lack it today; it needs the
  `demo` client holding it in the same test, or to merge with `…client_and_secret…`.
(`test_the_viewer_is_refused_by_id_and_by_role` leans on "the test above" for its positive; it
is red by import, so only minor.)

### 4. Three readings taken in tests, not in decision rows — major
**Where:** Task 3 tests; D27, D28. · **Checked:** issue Req 8, 10, 12.
- Req 10 "each person … reacts once": the plan makes it once per *(person, emoji)*
  (`{"thumbsup": [rui, petra], "heart": [rui]}` → three). Sensible, but only a test says so.
- Req 8 "the plain text `#<channel name>`": the *target's* channel (test: `#architecture`), and
  for a DM target, which name — the bible's id-like name or nothing?
- Req 12 for a drawing: when `create`, `rename`, `join` or one shape's update is skipped after
  four tries, is the rest of that design abandoned or carried on?
Each wants a decision row (assumed), not a different answer.

## Left for later stages
- The issue's Tests ask for the schedule "with a fake clock"; the runner tests use real
  millisecond sleeps. The pure `post_times`/`design_times` are clock-free, which meets the
  intent; the test pair should keep the timed runner tests to "at or after" bounds and drop the
  unassertable "no gap waited after it was late" wording or anchor it to a recorded sleep.
- A person's `scripts/seed.sh --reset` (or `seed load --force`) while the component runs wipes the
  cycle under it: replies to wiped roots fail and are skipped, `/status` shows the old `cycleId`
  until the next cycle. Worth a line in the README/D60 text.
- `components.demo.enabled=false` with demo on now leaves a demo preview with nothing seeded
  (D19 removed the preview's reset) — say so in `values.yaml`'s comment.
- The issue's "ingress allow-list test" is met by a new chart test rather than
  `test_routes.py`; fine, name it in D60's built-against list.
- `Status` across cycles: say that `posted`/`total`/`lastPostedAt` reset with each cycle.
- Load: ~1 message/s plus reactions enqueues `jobs:index` continuously; nothing new is needed,
  but the acceptance pass could note the Worker's lag.
- `test_build_script.py` needs `test_seed_script.py`'s `FAKE_SHASUM` trick on Linux runners.
- If `test_act_as.py` (integration) imports `DEMO_ACT_SCOPE` at the top, the whole file is a load
  failure, not the per-test 404s the plan describes — use the literal.

## Checked and sound
- Base commit `958e2c1` = main (`git log`, `git worktree list`); no sibling branches unmerged.
- Correction 1: redis-py 8.0.1 `DEFAULT_SOCKET_TIMEOUT = 5` (`redis/_defaults.py:7`); `from_url`
  builds the pool without `Redis.__init__`'s 10-retry default, so the connection's `Retry` is
  `NoBackoff, 0` (`asyncio/connection.py:239-248`, `asyncio/client.py:194`).
- Correction 4: `sync_update` needs only a join (`canvas/realtime.py:312-321`).
- REST publishes after commit (`messages.py:22-25, 380-392`); Asset's CH001 waiver precedent
  (`asset/routers/internal.py:6-10`); `ServiceTokenSource` margin 60 s (`service_tokens.py:38`).
- `TokenIssuer.access_token(roles=…)`, `find_user` filters `deleted_at`, `identities.membership`,
  sign-in uses `roles=[membership.role]` (`sessions.py:56`).
- `write_cycle` returns the id (`stores.py:167-175`); `LoadReport` is a plain dataclass, so the
  `AttributeError` red is right.
- Presence payload `{cursor: {x, y} | null, selection: []}` passes `clean_awareness`.
- Chart helpers `ingressFromComponents`/`egressToPeer`/`egressToComponent` and the peers exist;
  the Worker's `ingress: []` is the probe precedent; the deps chart has no store NetworkPolicies.
- The deps chart's client secrets are required, not generated (`_helpers.tpl:28-34`): D17 records it.
- `preview up` runs `build.sh --push` under its own `DEMO_MODE` (`deploy.sh:295`), so D24 works;
  `.dockerignore` does not exclude `build/`.
- Write scopes: `testkit/silent.py` and all test files are the test-writer's; every GREEN path
  is in the code-writer's scope; nothing under `.github/workflows/` or `.claude/`.
- No 🔴 built on; RED before GREEN with the test-reviewer gate; *Found while building* empty; no
  task commits; record and verification tasks present; 600 lines.
