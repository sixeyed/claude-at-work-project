# Plan review — gh-50, round 1: changes_requested

This is a strong plan. Every requirement has a task and a named test. The library claims it
leans on are true of the installed FastAPI. Its departures are recorded as corrections or
decision rows, not hidden. Three major findings remain, each small to fix:
- a race between the viewer's renewal and a workspace switch has no answer;
- one RED test gives the wrong expected failure;
- the verification task sends the code-writer to commands its stage cannot run.

## Expectations

Written before the plan was opened, from the issue, Conventions §2/§5/§6, register
D5/D22/D31/D40/D44/D49/D51/D53/D54, the human answer in `needs-human.md`, and the code the
issue names (`shared/security.py`, `auth/identities.py`, `routers/workspaces.py`,
`routers/auth.py`, `federation.py`, `messaging/realtime_writes.py`, `canvas/realtime.py`,
`lib/auth/session.ts`, `App.tsx`, `charts/collabhub/templates/ingress.yaml`,
`scripts/deploy.sh`, `scripts/seed.sh`, `tools/seed/seed/load.py`, `tests/smoke/`).

### Decisions
- E1. Req 6 "every user write route": which routes does the walk count — non-GET routes
  with `require_user`/`require_user_sensitive`? How are `/auth/refresh`, `/auth/logout`,
  `/auth/token`, `/auth/viewer`, `/auth/service-token` and the internal routes excluded, and
  how does the rule compose with `require_user_sensitive` on the workspace-member writes?
- E2. Req 6: 403 decided before body validation or after? A viewer's malformed body — 403
  or 400?
- E3. Req 7 "the same error the socket gives today for a refused write": `typing` is not
  `@_acked` and `awareness_update` returns no ack — what does "refused" mean for each?
  Which status and detail does the socket error ack carry (403 / `This demo is read-only.`)?
  Is the role check before or after payload parsing (`_parse` runs first in `send_message`)?
- E4. Req 8 vs Req 7: the viewer must be in `presence:{id}` to receive cursors, but
  `disconnect`/`leave_document` emit `peer_left` for anyone in that room — how is the
  viewer kept in the room yet silent on all three paths?
- E5. Req 4: no `workspaceId`, and no workspace named `CollabHub` — "earliest-created"
  workspace or earliest membership? No viewer row at all (non-`--demo` seed) — what does
  `/auth/viewer` answer, and what does the SPA show?
- E6. Req 5: is `VIEWER` added to `ROLES` (so `_valid_role` lets an admin grant it to a real
  user through `PATCH /workspaces/{id}/members`) or kept out of the grantable set? Where
  does the fixed id live so Auth and `tools/seed` agree without a copy drifting?
- E7. Req 10: renewal while in Northwind — does `/auth/viewer` get the current
  `workspaceId`, or fall back to CollabHub? "A failed renewal retries" — how often, until
  when, and what does the screen show once the token has lapsed?
- E8. Req 10 "a first load of `/` opens `#general` in CollabHub" — `/` renders
  `NoChannelSelected` today; how is `#general` found (by name?), and what does `/` do after
  a switch to Northwind, or if there is no `#general`?
- E9. Req 11: `/settings` and `/mentions` deep links in demo mode — not-found, redirect, or
  render? "Message actions (edit, delete)" — does Copy link stay? Drag-and-drop or paste
  upload outside the composer?
- E10. Req 12: does the SPA zero a badge or move the divider locally on open (optimistic
  read) when no `mark_read` is sent? "From the server's counts" pins: it must not.
- E11. Canvas `join_document` acks `role_for(...)` → `editor` for the viewer: does the SPA
  read that role to enable editing, and is it changed or overridden?
- E12. Req 13: "newest loaded message" — top-level only, or replies too? A public channel
  with no messages — marker or none? Does the viewer's `channel_members` row make it appear
  in the members panel and the mention picker, and is that accepted?
- E13. Req 14: a second `preview up` against a seeded preview — the loader refuses a stack
  with users unless `--force`: skip, `--force` (wiping), or fail? Which seed version?
- E14. Req 15: how does the smoke pack find a channel id for the viewer's 403 POST, and does
  every sign-in/write check skip with exactly `demo mode: no sign-in`?

### Conflicts
- C1. Req 1 "with `DEMO_MODE` off … exactly as on `main`" against Req 3 (`/auth/config` in
  every mode) and Req 6 (rule in every mode).
- C2. Tests: "one `tests/bdd` scenario" against the e2e test stack, which runs with
  `DEMO_MODE` off and signs in for every other scenario.
- C3. Req 7 "the same error the socket gives today" against Req 6's 403 detail — which wins
  on the socket?
- C4. Req 11 hides Settings/Mentions against Req 10 "a deep link opens what it names".
- C5. Decided already: the 403 is a recorded exception to 404-not-403 — the conventions doc
  and D58 must both carry it (Record).

### Tests
- T1. `shared` unit: viewer refused / non-viewer passes, same test; detail exact.
- T2. Route walks per service (Auth, Messaging, Canvas, Asset) that fail for an unguarded
  non-GET user route — with a positive control proving the walk finds routes at all.
- T3. Integration per service: a viewer's write is 403 with the detail, including against a
  private channel id (403 not 404); a viewer's read of a private channel is still 404.
- T4. Auth: six sign-in routes 404 in demo mode and not 404 off; `/auth/config` both modes;
  `/auth/viewer` 404 off, token `roles == ["viewer"]`, no `Set-Cookie`, default workspace,
  non-member 404, both default branches (CollabHub present / absent).
- T5. Sockets: each refused event in Messaging and Canvas; positive allowed events; no
  `peer_joined`/`peer_left` on join, leave **and** disconnect, while a real user's still go
  out (positive in the same test); the viewer still receives others' updates/cursors.
- T6. Vitest: demo session (config first, viewer token, renewal at expiry−60 s in fake
  time with the 59/61 pair, renewal keeps the workspace, failed renewal retries and no
  sign-in), `/sign-in` → `/`, `/` → `#general`, every hidden control, and no
  `mark_read`/`thread/seen`/`typing`/`awareness_update` sent — each with its non-demo
  positive.
- T7. Seed loader integration: `--demo` rows (public only, no private/DM, marker at
  newest), and none without `--demo`.
- T8. Smoke: mode-aware skips and the viewer checks.

### Risks
- R1. Presence silence vs D51's "a repeat join prompts the others to send their state":
  others never learn a viewer joined, so idle cursors may never reach it.
- R2. The viewer listed in `GET /workspaces/{id}/members` and channel member lists — shows
  in pickers/panels across both workspaces.
- R3. Renewal timer + retry loop hitting `/auth/viewer` from every open tab; error paths
  that replace a whole view (session `signedOut`) amplified.
- R4. A refused socket write surfacing in the SPA as an error banner if any path still
  sends one (Canvas local Yjs updates).
- R5. Write scopes: `tools/seed/` and `tests/smoke/` now writable per PR #53 — on `main`
  (`f338a78`), not on this branch's base.

## Coverage

| Issue item or expectation | Plan | Outcome |
|---|---|---|
| Req 1 the switch, four services, chart, `deploy.sh` for `app`/`up`/`preview up` | D1, D13, D28; Tasks 1, 4, 7, 10 — `cmd_app` is reached by all three (`deploy.sh:243-247, 315-317`) | covered |
| Req 2 six routes 404, no provisioning | D11; Task 2 parametrized pair | covered |
| Req 3 `/auth/config` every mode | Task 2 `test_config_says_demo_mode_in_both_modes` | covered |
| Req 4 viewer token: body, default workspace, 404s, no cookie, `roles` | D12; `viewer_membership` unit tests + Task 2 integration | covered |
| Req 5 viewer user, `VIEWER`, `_must_manage`, no Dex identity | D9, D10, Correction 3; Tasks 2, 4 | covered (no-identity assertion: minor 7) |
| Req 6 one rule, every write route, walk | D4, D7, D8; Tasks 1–3 walks with named sets and `test_routes.py` | covered |
| Req 7 socket writes refused; viewer receives updates and cursors | D14, Correction 1; Task 3 | covered (receives-updates: minor 4) |
| Req 8 no trace on join/leave/disconnect | Task 3 three presence tests + two tabs | covered |
| Req 9 only the viewer's token | no internal route; Exact mask on `/service-token` (`ingress.yaml:101-107`, checked) | covered |
| Req 10 config first, no `/sign-in`, renewal, switch, `/`→`#general`, deep links | D15–D19; `session.test.ts`, `App.demo.test.tsx` | covered (race between renewal and switch: finding 1; `/auth/callback`: minor 6) |
| Req 11 hidden controls, Mentions hidden, read-only thread, silent writes | D20–D25, D29; Task 5 table | covered |
| Req 12 unread stays | `useMarkRead.readonly` (cache unchanged) | covered |
| Req 13 loader `--demo` rows | D26; Task 4 four tests | covered |
| Req 14 demo preview seeded | D27; `preview_seed_demo` tests | covered |
| Req 15 smoke knows the mode | Task 6 | covered |
| Decided: D58 in register | Task 12 | covered |
| Decided: 403 exception in conventions and D58 | Task 12, beside D46 in §5.4 (the only place the 404 rule is written, checked) | covered |
| Decided: no real users; one shared viewer | D3 | covered |
| Tests: unit, integration, walk, seed | Test approach table | covered |
| Tests: one `tests/bdd` scenario | D30, Correction 2 — departure recorded with its cost | settled |
| Record: register, conventions, docs 01/06, `.env.example`, README | Tasks 10, 12 (+ doc 03, D51 amendment, ADR) | covered |
| Not in this issue (B, C, D, per-visitor) | *Not in this plan* | covered |
| E1 which routes the walk counts; logout; sensitive | `user_writes` = non-GET with a `RequireUser`; D8; `require_writer_sensitive` | settled |
| E2 403 vs malformed body | D7 (sub-dependencies first — `fastapi/dependencies/utils.py:619-708`, checked), D12 | settled |
| E3 typing/awareness no ack; socket detail; order | Correction 1; Task 3 ack shape; D14 | settled |
| E4 viewer in presence room yet silent | Task 9: kept in the rooms, emits gated on all three paths | settled |
| E5 no CollabHub / no viewer row | `viewer_membership` (created_at, id); D12 | settled |
| E6 `VIEWER` grantable; where the id lives | D9, D10 (seed already imports `auth.identities`, `load.py:104`) | settled |
| E7 renewal workspace; retry policy | D17; renewal test pins the active `workspaceId` | settled |
| E8 `/` → `#general`; after a switch | D19 | settled |
| E9 `/settings`, `/mentions`; Copy link; drop upload | D21, D23; drop/paste live only in `MessageComposer` (checked) | settled |
| E10 no local badge/divider move | `useMarkRead.readonly` | settled |
| E11 join ack `editor` role | D15 — the UI reads the token, not the ack | settled |
| E12 marker top-level; empty channel; viewer in member lists | D26; member lists unaddressed | settled (lists: left for later) |
| E13 second `preview up` | D27 `--force` | settled |
| E14 smoke channel id; skip reason | Task 6 | settled |
| C1 Req 1 against Req 3/6 | the issue settles it itself (*Where the rules meet*, last bullet) | settled |
| C2 BDD against the stack | Correction 2 | settled |
| C3 socket error against Req 6 detail | Task 3 asserts 403 + the detail in the ack | settled |
| C4 hidden pages against deep links | D23 | settled |
| C5 403 exception recorded twice | Task 12 | settled |
| R1 silent join hides idle peers | not mentioned | minor 5 |
| R2 viewer in member lists | not mentioned | left for later |
| R3 renewal/retry load and races | D17; race unanswered | finding 1 |
| R4 a refused socket write in the SPA | D29 | settled |
| R5 write scopes | *Write scopes* section | settled |

## Findings

### 1. The viewer's renewal and a demo workspace switch race, with no answer — major
**Where:** D17, D18, Task 5 `session.test.ts`, Task 11 · **Checked:** `session.ts:142-169, 244-257`
Today one guard, `spending`, puts renewal and switching in a single queue, because both
spend the refresh cookie. A viewer call spends nothing, so the plan's demo branch has no
stated reason to keep that guard, and it doesn't say whether it does. Two orders go wrong:
- A renewal for CollabHub is in flight when the visitor switches to Northwind. If the
  renewal's answer lands last, `adopt` puts the visitor back in CollabHub.
- A failed renewal's 5000 ms retry is still pending when a switch succeeds. It then fires
  against whatever workspace it captured.

The fix needs an answer, and a test for each order. Either keep demo calls in the
`spending` queue, or drop a response that isn't for the latest requested workspace. Either
way, say which timer the retry shares with `scheduleRenewal`, so that a successful switch
cancels a pending retry. Use a deferred response, as `holdHistoryFetch()` does.

### 2. `test_viewer_is_not_a_grantable_role` passes at red — major
**Where:** Task 2 table, last row · **Checked:** `auth/routers/workspaces.py:68-74`, `identities.py:22-27`
The plan gives the expected red as "200 ≠ 400". That can't happen: `_valid_role` already
refuses any role outside `ROLES` with a 400, and `"viewer"` isn't in `ROLES` today. So the
test is green at the gate. Like `test_a_viewer_may_log_out`, it pins a rule rather than
driving one. Say so ("passes at red — pins D9"), so the test-reviewer doesn't reject a
correct test or accept a wrong reason.

### 3. Task 13's first real run is outside the code-writer's run scope — major
**Where:** Task 13, third bullet · **Checked:** `tools/delivery/delivery/run/rules.py:187-204` on `main`; shared context *Where you work*
The code-writer can't run any part of this bullet:
- its tools include neither `scripts/deploy.sh` nor `scripts/seed.sh`;
- a `DEMO_MODE=1 …` prefix is refused by rule;
- a headless agent has no "two browsers".

The shared context tells an agent whose bare command is refused to stop for a human, so
this bullet could end the run. The live check already exists elsewhere: the workflow deploys
this issue's `preview:demo` preview through Task 10's seeding, and the acceptance-reviewer
runs Task 6's smoke pack against it. Give the first real run to that pass, saying what it
should watch for (two browsers on one design, a token past 14 minutes, a workspace switch).
Leave the code-writer the layers it can run. The same applies to `$(git diff …)` in the
conventions-check bullet: name the files instead.

### 4. No test shows the viewer still receives others' canvas updates — minor
**Where:** Task 3, canvas table · **Checked:** plan text
Req 7 says the viewer "receives every update". `test_a_viewer_joins_and_syncs…` already
waits for Grace's update to reach Ada. Assert in the same test that the viewer receives it
too, so a build that keeps the viewer out of `doc:{id}` fails.

### 5. A silent join leaves idle peers' cursors unseen until their next heartbeat — minor
**Where:** D5, D24 · **Checked:** `features/presence/awarenessClient.ts:4-10`
Peers send their state when they hear `peer_joined`. A viewer that sends none sees an idle
peer only at that peer's next heartbeat. This follows from Req 8 and is acceptable, but
record it in D58 so that issue C, and the acceptance pass, expect it.

### 6. `/auth/callback` in demo mode shows the sign-in page — minor
**Where:** D15, App.demo tests · **Checked:** `App.tsx:83-95`, `session.ts:216-229`
`Callback` → `completeSignIn` with no code calls `signedOut()`, which replaces the viewer
session. `Protected` then sends the visitor to `/sign-in`. Because the plan reads demo
from the token, `SignIn` no longer knows it is in demo mode and renders the button. That
breaks Req 10's "never shows `/sign-in`". Send `/auth/callback` to `/` in demo mode as
well, or record the gap.

### 7. Smaller points — minor
- The baseline's 5 failures are 4 in `test_cloudflare_script.py` and 1 in
  `test_preview_script.py` (`docs/test-report.md:16-43`), not 5 sweep tests.
- In `test_the_viewer_route_sets_no_cookie`, the "`/auth/refresh` after it is 404" half is
  404 in demo mode with or without a cookie. Only the header half proves anything.
- Req 5's "no Dex identity": no test asserts that the loader writes no
  `external_identities` row for the viewer.

## Left for later stages
- **Acceptance-reviewer:** Acceptance 3 checks the sidebar. After a switch, the main pane
  stays on the old workspace's channel id, which is the not-found view, as on `main`
  today (D19; `WorkspaceSwitcher.tsx:62-65`).
- **Acceptance-reviewer:** the viewer's `channel_members` rows, required by Req 13, list
  "Demo viewer" in every public channel's member panel and in the workspace members. This
  is expected, not a bug.
- **Acceptance-reviewer:** D20 hides the team's typing indicator along with the composer,
  which issue C may want back.
- **Human:** the dropped BDD scenario (D30) is the plan's most visible departure, and the
  smoke pack is its only browser proof. The cost given in Correction 2 checks out:
  `VITE_*` URLs are baked in `docker-compose.test.yml:82-88`. A shared key would be
  possible through `AUTH_SIGNING_KEY` (`.env.example:182-185`).
- **Human:** the runner reads its scopes from `main` (`f338a78`), and this branch's base
  predates it. The *Write scopes* section says so.

## Checked and sound
- Header base `c5a191d` is the branch point; HEAD `0348cb5` is the plan's commit. 568 lines.
- RED tasks 1–6 all come before GREEN tasks 7–13, with the test-reviewer as the gate.
  *Found while building* is empty. No task commits.
- Every file-map path exists where it's modified (SPA features, test helpers, chart
  ConfigMaps, `scripts/lib/preview.sh`, `test_security.py:125 _internal_app`,
  `test_canvas_chart.py`, `test_preview_script.py`). Each RED file is in the test-writer's
  scope and each GREEN file in the code-writer's (`rules.py:243-289`).
- FastAPI behaviour, read in the installed source: sub-dependencies are solved before path
  and body params (`dependencies/utils.py:619` before `:681-708`), and route-level
  dependencies are inserted first (`routing.py:854-858`).
- `Settings` has no `env_prefix`, so `demo_mode` reads `DEMO_MODE`, and `extra="ignore"`
  gives the stated `AttributeError`. Compose carries the variable through `env_file`
  (`docker-compose.yml:16`).
- The ack shape `{"ok": false, "problem": …}` comes from `shared/realtime.py:32-35`.
  `typing` and `awareness_update` have no ack (Correction 1 is true).
- `auth.py`: of the non-GET routes, only `/logout` has `require_user`, so the walk's one
  exemption is right. No `dependency_overrides` anywhere means swapping the dependency has
  no ripple into tests. Every `Session` in the tests goes through `aSession`.
- The loader already imports `auth.identities` (`load.py:104`) and marks top-level
  messages (`:303-319`), so D10 and D26 fit. It refuses a stack with data without
  `--force` (`:385-389`), which is why D27 needs that flag.
- No 🔴 is built on: D38 and D37 are left untouched by name, and D51 (🟢) is amended through
  D58 as the issue decides.
- No new ingress prefix, OpenAPI change, migration or table. The SPA's Auth types are
  hand-written (D23).
