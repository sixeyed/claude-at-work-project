# Demo mode and the read-only viewer — implementation plan

> **For agentic workers:** this plan is executed by `scripts/deliver.sh`: the test-writer does every
> RED task, the code-writer every GREEN one. Three project rules override the superpowers skills.
> **Never commit** — every task ends with the worktree dirty. **Red first** — no production code
> until the test-reviewer has approved the failing tests. **Plans live in `docs/plans/`.**

**Goal:** One switch, `DEMO_MODE`, turns a deploy into a public read-only showcase: no sign-in, one
shared `viewer` identity that sees both workspaces' public channels and designs and can change
nothing — and a `viewer` role that is refused every write in every mode.

**Architecture:** The rule is one dependency in `shared` — `RequireUser(writes=True)`, exported as
`require_writer` / `require_writer_sensitive` — that every user write route takes in place of
`require_user`, plus `refuse_read_only(principal)` for the socket handlers. Auth gains `GET /auth/config`
and `POST /auth/viewer` and answers 404 on its six sign-in routes when `DEMO_MODE` is on. Canvas sends
no presence for a viewer. The seed loader writes the viewer with `--demo`; the chart and
`scripts/deploy.sh` carry the switch; the SPA reads `/auth/config` first and, holding a viewer token,
offers nothing it can't do through one `ReadOnlyContext`.

**Tech Stack:** Python 3.12, FastAPI, SQLAlchemy 2 async, python-socketio, pydantic-settings, pytest +
testcontainers · React 19, TanStack Query, Vitest + MSW · Helm, bash 3.2 · pytest + Playwright (smoke).

**Issue:** `docs/plans/gh-50/00-issue.md` — read it first. This plan argues from it and does not
repeat it.

**Worktree:** `/home/runner/work/claude-at-work-project/caw-gh-50`, branch `feature/gh-50`, from
`main` at `c5a191d`.

## Decisions

Decided by the issue:

| # | Question | Answer |
|---|---|---|
| 1 | The switch | `DEMO_MODE` (bool, default false) on Auth, Messaging, Canvas, Asset; chart `demo.enabled`; `deploy.sh` maps `DEMO_MODE=1` for `app`, `up`, `preview up` |
| 2 | Sign-in in demo mode | The six routes of Req 2 answer 404; nothing provisions a user |
| 3 | The viewer | One user, a `viewer` membership per workspace, token `roles: ["viewer"]`, no cookie, 15 minutes |
| 4 | The read-only rule | 403 `This demo is read-only.`, in `shared`, every mode, decided before visibility |
| 5 | Presence | A viewer's join, leave and disconnect send nothing; it receives everything |
| 6 | The record | D58; the 403 as a recorded exception to 404-not-403 |

Taken in this plan — each needs the plan-reviewer's yes or no:

| # | Question | Answer | Why, and the alternative |
|---|---|---|---|
| 7 | The rule's shape | `RequireUser(*, sensitive=False, writes=False)`; `require_writer = RequireUser(writes=True)`, `require_writer_sensitive = RequireUser(sensitive=True, writes=True)`. A write route swaps its dependency; sockets call `refuse_read_only` | One verification path, so the 403 follows the 401/503 checks and runs before the handler — which is "before visibility" for free. FastAPI solves sub-dependencies before path and body params (`fastapi/dependencies/utils.py:619` before `:681–708`), so a viewer's malformed body is a 403, not a 422. A method-based middleware would also catch `/auth/token`, `/refresh` and `/logout` and would verify every token twice |
| 8 | `POST /auth/logout` — **assumed** | Not a write route: a viewer token is not refused there (demo off it revokes its own `jti`; demo on it is 404 anyway) | It changes no content. The route walk names it as its one exemption. Changing it is one dependency and one line of the walk |
| 9 | Is `viewer` grantable — **assumed** | No. `identities.VIEWER` sits beside the others but stays out of `ROLES`, so `PATCH …/members/{id}` with `role: "viewer"` is a 400 | Only the seed loader writes it. Granting it would make a real person read-only through an API nobody asked to extend. Changing it: add it to the tuple |
| 10 | The viewer's fixed identity — **assumed** | id `00000000-0000-7000-8000-00000000d3e0`, display name `Demo viewer`, email `viewer@demo.invalid`, constants in `auth.identities` | `.invalid` is a reserved TLD, so no IdP can verify that address and link it by email (`identities.link_identity` case 2). Changing either needs a reseed |
| 11 | How six routes go dark | A route-level `dependencies=[Depends(not_in_demo)]` raising a bare `ProblemException.not_found()` | Route-level dependencies are inserted ahead of the rest (`fastapi/routing.py:854-858`) and solved before any param, so a login with no `codeChallenge` is a 404 too, and `/logout` with no token is a 404, not a 401. Not mounting routers would also drop `/userinfo` and `/service-token`, which share them |
| 12 | `/auth/viewer`'s refusals — **assumed** | Demo off: bare 404. Not a member, or no viewer row: 404 `No such workspace.` A body that is not JSON-valid: the usual 400 | Same shape as every other not-yours answer. One string to change |
| 13 | Messaging, Canvas and Asset's `demo_mode` — **assumed** | Read and validated, acted on by nothing yet | Req 1 says each reads it; issues B–D act on it. A field nobody reads is the cost; dropping it later is three lines |
| 14 | Socket refusal order — **assumed** | After payload parse and `principal_of`, before the denylist and visibility | Keeps today's 400 for a malformed payload; the role still beats visibility, which is what *Where the rules meet* pins |
| 15 | How the SPA knows — **assumed** | `Session.readOnly` = the token's `roles` claim contains `viewer`; offered by `ReadOnlyContext` from `ChatLayout` | Ties the UI to the server's rule, not to a mode. Changing to the config flag is one line in `adopt` |
| 16 | `/auth/config` unreachable at start — **assumed** | Fall back to today's `restore()` | Keeps a normal deploy's start exactly as on `main`; D38 (🔴) is not touched. Cost: a demo deploy whose Auth is down shows sign-in — where nothing works anyway |
| 17 | A failed viewer token — **assumed** | Keep the current session (or stay `loading`), retry every **5000 ms**, never sign out. The retry is set on **`renewalTimer`** — the timer `scheduleRenewal` clears — so any successful `adopt` (a renewal or a switch) cancels a pending retry. The retry and the renewal read the workspace **when they fire** (the active session's `wsp`), never one captured when scheduled | Req 10's "retries and never shows a sign-in page". A viewer renewal spends no cookie, so nothing argues for stopping. One constant |
| 18 | A failed workspace switch in demo — **assumed** | Stay in the current workspace; the renewal timer already set stays as it is | Signing out is impossible in demo mode. One branch |
| 18a | Renewal and switch racing in demo | Demo calls **stay in the `spending` queue** (`session.ts:142-169, 244-257`): a demo `renew()` joins whatever is in flight (`spending ?? spend(…)`), and a demo `changeWorkspace` waits its turn (`while (spending) await spending`) exactly as today. So a switch requested during a renewal is sent after it and adopted last; a renewal firing during a switch joins the switch | A viewer call spends no cookie, so the guard is no longer needed for replay — it is kept for ordering, the one thing it already gives. The alternative, a request counter that drops any answer but the latest, is more code and a second mechanism beside the first |
| 19 | `/` as the viewer — **assumed** | Navigate to the channel named `general` in the first page of `GET /channels`; none → *Pick a channel* | Req 10 names `#general`; CollabHub is the default workspace by Req 4. After a switch the route is unchanged, as today |
| 20 | The typing indicator — **assumed** | Goes with the composer | It is rendered by `MessageComposer` (`useTyping`, line 103). Moving it out is a component change |
| 21 | What stays in a read-only row's menu — **assumed** | Reply in thread (opens it to read) and Copy link; a design keeps Copy link, loses Share | Neither writes. `offeredActions` returns `['reply', 'link']` for a live top-level message, `['link']` for a tombstone |
| 22 | Reactions — **assumed** | Counts stay, as text; no chip is a button | Req 11: no picker, no toggle; Req 12's spirit — what was there stays visible |
| 23 | `/settings`, `/mentions` typed as the viewer — **assumed** | Send to `/` | Their entries are hidden; a deep link to a hidden page should not render it |
| 23a | `/auth/callback` in demo mode — **assumed** | `start()` keeps its promise and records the mode (`inDemoMode(): boolean`, exported). `completeSignIn` awaits `start`'s promise first; in demo mode it returns `false` and **touches no state** (no `signedOut`). `Callback` then navigates to `/`, not `/sign-in` | Today a code-less callback calls `signedOut()` (`session.ts:226-228`), which would replace the viewer session and send `Protected` to `/sign-in` — against Req 10. The alternative, a route-level redirect, still needs the mode before the token arrives. One branch each |
| 24 | The viewer in its own *People here* — **assumed** | Not listed | Req 8: "never in a design's who's here"; with two tabs both show the same empty bar, which is Acceptance 6 |
| 24a | Idle peers after a silent join — **assumed**, follows from Req 8 | A viewer sees an idle peer's cursor only at that peer's next awareness heartbeat: peers send their state on hearing `peer_joined` (`awarenessClient.ts:4-10`), which a viewer never causes. Accepted; recorded in D58 so issue C and the acceptance pass expect it | The alternative — a server-side reply of the room's last awareness states to a silent joiner — is a Canvas feature D51 doesn't have. Adding it later is one handler |
| 25 | The user panel as the viewer — **assumed** | Name as text; no email, no Settings, no Sign out | Req 11 hides Settings and profile |
| 26 | The viewer's read markers — **assumed** | At each public channel's newest **top-level** loaded message; a public channel with no messages gets none | The loader's own `_read_markers` marks top-level ids (`load.py:303-319`); replies are outside unread (D8a). A reply id would count the same top-level messages |
| 27 | Reseeding a demo preview — **assumed** | `preview up` runs `seed.sh --target k3d --demo --force` every time | Req 14's "always has the viewer"; a demo deploy holds nothing anyone wrote. One flag |
| 28 | `DEMO_MODE` in the scripts — **assumed** | `1`/`true` on; unset, empty, `0`, `false` off; anything else dies | pydantic reads the same values as true |
| 29 | `CanvasSync` as the viewer | Never emits `sync_update`, not even the handshake's delete-set diff | `canvasSync.ts:19-23`: a doc holding a delete sends a diff on every handshake; the server would refuse it, but sending nothing is cleaner than a 403 nobody reads |
| 30 | No `tests/bdd` scenario — **a departure from the issue's *Tests***, see *Corrections* | The journey is proven by Vitest at `App` level and by the demo smoke pack against the seeded demo preview | |
| 31 | The register | D58, 🟢 once built, in *Platform / Auth*; ADR with `adr-writer` | |
| 32 | Who writes the seed tool and the smoke pack | **Human answer** (`needs-human.md` Q1): test-writer `tools/seed/tests/` and `tests/smoke/`; code-writer `tools/seed/` | See *Write scopes* below |

Nothing here builds on a 🔴 entry. The nearest is **D38** (whether a failed renewal signs the user out):
a viewer renewal retries, but it spends no refresh cookie, so it decides nothing about a real session,
whose `renew()` is untouched. **D37** (reacting to a 401) is not touched either. **D51** is amended — a
viewer sends no presence — and **D31** is not: the viewer's markers simply never move.

## Corrections to the issue

1. **`typing` and `awareness_update` have no ack** (`realtime_writes.py:463-505`,
   `canvas/realtime.py:249-272`), so "refused with the same error" cannot apply. A viewer's are dropped
   silently, as a typing event for a channel the sender can't see is today.
2. **No `tests/bdd` scenario.** The e2e stack has one Auth with a key generated per process
   (`auth/keys.py:99-110`, `.env.example:185`), and Messaging verifies only that Auth's JWKS. A demo
   journey needs a second Auth in demo mode **sharing a signing key**, plus a second SPA build (the
   `VITE_*` URLs are baked, `docker-compose.test.yml:80-90`), new ports, CORS on three services and a
   viewer seeded into the test database — while every other scenario needs sign-in on. The journey is
   proven instead by `App.demo.test.tsx` (Task 5) and by the demo smoke pack (Task 6), which the
   acceptance-reviewer runs against the seeded `preview:demo` preview. Adding the pair later is that
   compose work plus one page-object method and one step file.
3. **Req 5's `_must_manage` needs no change**: `MANAGING_ROLES = (OWNER, ADMIN)`
   (`identities.py:30`), and the 403 now comes first anyway.

## Test approach — recommendation to the test pair

**TDD.** This is a big capability a user sees, which would argue for BDD outside-in, but the e2e stack
cannot host demo mode (*Corrections* 2). Everything goes to the lowest layer that proves it; the
browser journey is the smoke pack's, at acceptance.

| Behaviour | Layer | File |
|---|---|---|
| `refuse_read_only`, `require_writer`, and the four `demo_mode` settings | unit | `shared/tests/unit/test_read_only.py`; `{auth,messaging,canvas,asset}/tests/unit/test_demo_setting.py` |
| Which workspace a bare `/auth/viewer` picks | unit | `auth/tests/unit/test_viewer_workspace.py` |
| `/auth/config`, `/auth/viewer`, the six dark routes, `viewer` not grantable | integration | `auth/tests/integration/test_demo_mode.py` |
| Every user write route refuses a viewer — the walk, one per service, demo mode **off** | integration | `{auth,messaging,canvas,asset}/tests/integration/test_read_only.py` |
| Role before visibility; socket writes refused; typing dropped | integration | `messaging/tests/integration/test_read_only.py` |
| `sync_update` refused; no `peer_joined`/`peer_left`/awareness from a viewer; it still hears | integration | `canvas/tests/integration/test_read_only.py` |
| `seed load --demo` rows | integration | `tools/seed/tests/integration/test_load.py` |
| The chart's `DEMO_MODE`; `deploy.sh`'s flag and the preview's seeding | unit | `testkit/tests/unit/test_demo_chart.py`, `test_demo_scripts.py` |
| The demo session, start to renewal to switch | Vitest | `lib/auth/session.test.ts` |
| First load, `/sign-in`, deep links, banner, hidden pages | Vitest | `App.demo.test.tsx` |
| Each hidden control and each silent write | Vitest | the `*.readonly.test.tsx` files in Task 5, `actionRules.test.ts`, `ReactionBar.test.tsx`, `canvasSync.test.ts` |
| The demo opens as the viewer; a viewer's post is a 403 | smoke | `tests/smoke/test_platform.py` |

**What no test covers:** `seed.sh --demo` passing the flag on (one `case` arm, read in review); Konva
honouring `readOnly` (no drag, no transformer) — Vitest replaces Konva (D21), so the first real run and
the acceptance smoke see it; and, until the e2e pair exists, no CI layer runs the demo journey in a
browser — the smoke pack does, on every acceptance pass.

**Baseline**, from `docs/test-report.md` at `de45fc0` (HEAD is `c5a191d`): unit 1732 passed, 5 failed —
4 in `testkit/tests/unit/test_cloudflare_script.py` and 1 in `test_preview_script.py`
(`docs/test-report.md:16-43`), there before this branch;
by service: auth 116, messaging 230, canvas 72, asset 39, shared 107, other 971. Integration: not run at
that revision, so no baseline. End-to-end: 35 passed. Expected counts are "N or more".

## Global constraints

- The 403 is decided by role alone and answers every write alike, so it is a recorded exception to
  404-not-403 (D58), not a CH004 finding: it follows no lookup.
- The workspace stays the `wsp` claim's. `/auth/viewer`'s `workspaceId` is a *target*, trusted only after
  `identities.membership(VIEWER_USER_ID, workspaceId)` — exactly as `/switch-workspace` treats its body.
- `/auth/viewer` sets **no** cookie (D22 untouched). No new public prefix: `/api/v1/auth` is already
  routed (`charts/collabhub/templates/ingress.yaml:50`, checked). No internal route is added (Req 9).
- One new env var, `DEMO_MODE`: `.env.example`, four `settings.py`, four ConfigMaps through
  `demo.enabled`. Compose passes it through `env_file: .env` (`docker-compose.yml:16`), so no compose change.
- The issue's assumptions, checked: a refused socket write acks `{"ok": false, "problem": {…}}`
  (`shared/realtime.py:32-35`, `@acked`) and the SPA only ever acts on a 413 (`canvasSync.ts:166`);
  `seed.sh --target k3d` port-forwards from `$NAMESPACE` (`seed.sh:89-99`, `common.sh:46`) and downloads
  with `gh` when present; Messaging and Canvas authorize on their own tables, never `workspace_members`.
- No OpenAPI change: the dependency takes only a `Request`. Regenerate Messaging's, Canvas's and Asset's
  documents and confirm the diff is empty. Auth's SPA types are hand-written (D23): `lib/auth/api.ts`.

## File map

Paths shortened from `src/services/` and `src/frontend/src/`.

| File | Change | Responsibility | Task |
|---|---|---|---|
| `shared/tests/unit/test_read_only.py` | create | the rule | 1 |
| `{auth,messaging,canvas,asset}/tests/unit/test_demo_setting.py` | create | the switch | 1 |
| `auth/tests/unit/test_viewer_workspace.py` | create | default workspace | 2 |
| `auth/tests/integration/test_demo_mode.py` · `test_read_only.py` | create | Auth's routes; Auth's walk | 2 |
| `testkit/testkit/routes.py` · `testkit/tests/unit/test_routes.py` | create | the walk's route finder, a test helper | 3 |
| `{messaging,canvas,asset}/tests/integration/test_read_only.py` | create | walks, sockets, presence | 3 |
| `canvas/tests/integration/conftest.py` · `asset/…/conftest.py` | modify | an `app_settings` fixture, as Messaging's | 3 |
| `tools/seed/tests/integration/test_load.py` | modify | `--demo` | 4 |
| `testkit/tests/unit/test_demo_chart.py` · `test_demo_scripts.py` | create | chart, scripts | 4 |
| `test/api.ts` · `test/factories.ts` | modify | `auth.config`/`auth.viewer` stubs, a default config handler; `aSession({readOnly: false})` | 5 |
| `lib/auth/session.test.ts` · `App.demo.test.tsx` | modify · create | the session; the routes | 5 |
| `features/channels/{ChatLayout,ChannelView,ChannelHeader,MemberPanel,DirectMessageList}.readonly.test.tsx` | create | hidden controls | 5 |
| `features/channels/useMarkRead.readonly.test.ts` · `features/mentions/useMarkThreadSeen.readonly.test.tsx` | create | silent writes | 5 |
| `features/canvas/{DesignsPage,DesignView,DesignEditor}.readonly.test.tsx` · `features/presence/{useAwareness,PresenceBar}.readonly.test.tsx` | create | canvas | 5 |
| `features/channels/actionRules.test.ts` · `ReactionBar.test.tsx` · `features/canvas/canvasSync.test.ts` | modify | the options that need no new import | 5 |
| `tests/smoke/fixtures.py` · `test_platform.py` · `tests/bdd/pages/chat_page.py` | modify | the mode-aware pack | 6 |
| `shared/shared/security.py` · `__init__.py` | modify | the rule | 7 |
| `{auth,messaging,canvas,asset}/*/settings.py` | modify | `demo_mode` | 7 |
| `auth/auth/identities.py` · `schemas.py` · `routers/demo.py` · `main.py` | modify · modify · create · modify | viewer, config, routes | 8 |
| `auth/auth/routers/{federation,auth,users,preferences,workspaces}.py` | modify | `not_in_demo`; `require_writer` | 8 |
| `messaging/messaging/routers/{channels,messages,reactions,read_state,mentions}.py` · `realtime_writes.py` | modify | writes | 9 |
| `canvas/canvas/routers/documents.py` · `realtime.py` | modify | writes, presence | 9 |
| `asset/asset/routers/assets.py` | modify | writes | 9 |
| `tools/seed/seed/load.py` · `scripts/seed.sh` | modify | `--demo` | 10 |
| `charts/collabhub/values.yaml` · `templates/{auth,messaging,canvas,asset}/configmap.yaml` | modify | `demo.enabled` | 10 |
| `scripts/lib/common.sh` · `scripts/lib/preview.sh` · `scripts/deploy.sh` · `.env.example` | modify | the flag, the seeding | 10 |
| `lib/auth/{api,session,readOnly}.ts` · `App.tsx` | modify · modify · create · modify | session, routes | 11 |
| `features/channels/{ChatLayout,ChannelView,ChannelHeader,MemberPanel,DirectMessageList,SidebarNav,UserPanel,MessageItem,ReactionBar,actionRules,useMarkRead}.ts(x)` | modify | hide, silence | 11 |
| `features/threads/ThreadPanel.tsx` · `features/mentions/useMentions.ts` | modify | no reply box, no `thread/seen` | 11 |
| `features/canvas/{DesignsPage,DesignTitle,DesignShareActions,DesignEditor,DesignView,canvasSync,useCanvasDoc,stageProps,CanvasStage}.ts(x)` · `features/presence/{useAwareness,awarenessClient,PresenceBar}.ts(x)` | modify | canvas | 11 |
| `docs/design/{00,01,03,06,07}-*.md` · `docs/adr/…-demo-mode-and-the-read-only-viewer.md` · `README.md` | modify · create · modify | the record | 12 |

Deliberately unchanged: `docker-compose*.yml` (env_file carries `DEMO_MODE`); `tests/bdd/conftest.py`
(no table added); the OpenAPI documents (see constraints); `charts/collabhub/templates/ingress.yaml`.

## How this plan runs

| Phase | Tasks | Who | Ends with |
|---|---|---|---|
| **RED** | 1–6 | test-writer | failing unit, integration and Vitest tests, each for the reason given; the smoke pack written — **test-reviewer gate** |
| GREEN — backend | 7–9 | code-writer | Tasks 1–3 pass |
| GREEN — seed, chart, scripts | 10 | code-writer | Task 4 passes |
| GREEN — SPA | 11 | code-writer | Task 5 passes; `tsc` clean |
| Finish | 12–13 | code-writer | the record, then verification |

The SPA's red is written before Auth's routes exist: Auth is hand-typed, so the stubs in Task 5 are
typed from Task 11's `AuthConfig`, and `tsc` is red until Task 11 for the same reason the tests are.

---

## Task 1: The rule and the switch (RED)

**Interfaces** — `shared.security`, exported from `shared`:
- `VIEWER_ROLE = "viewer"` · `READ_ONLY_DETAIL = "This demo is read-only."`
- `is_read_only(principal: UserPrincipal) -> bool` — `VIEWER_ROLE in principal.roles`
- `refuse_read_only(principal: UserPrincipal) -> None` — raises `ProblemException.forbidden(READ_ONLY_DETAIL)`
- `RequireUser(*, sensitive: bool = False, writes: bool = False)`; when `writes`, `refuse_read_only`
  runs after verification. `require_writer`, `require_writer_sensitive`.
- Each service's `Settings.demo_mode: bool = False`, from `DEMO_MODE`.

`test_read_only.py` imports `refuse_read_only, require_writer` from `shared.security`: every test needs
them, so the expected red for the file is **`ImportError: cannot import name 'refuse_read_only'`**.

| Test | Proves |
|---|---|
| `test_a_viewer_is_refused_with_the_read_only_detail` | 403, `detail` exactly `This demo is read-only.` |
| `test_a_viewer_among_other_roles_is_still_refused` | `("member", "viewer")` is refused — a set test, not `roles[0]` |
| `test_every_other_role_may_write` | `owner`, `admin`, `member`, `guest`, `()`: `is_read_only` false and `refuse_read_only` passes; in the same test `("viewer",)` is true and refused |
| `test_require_writer_refuses_a_viewer_over_http_and_lets_a_member_through` | a two-route app as `_internal_app` builds it (`test_security.py:125`): viewer → 403 + detail, member → 200 |
| `test_require_user_still_lets_a_viewer_read` | the same app's GET route answers a viewer 200 |
| `test_an_invalid_token_is_a_401_before_the_role_is_read` | a viewer-roled token with a bad signature on a `require_writer` route is 401 |

`test_demo_setting.py`, one per service, two tests each — `test_demo_mode_defaults_to_false`,
`test_demo_mode_reads_DEMO_MODE` (`monkeypatch.setenv("DEMO_MODE", "1")` → True; `"0"` → False). Build
`Settings` with its required fields as kwargs. Red: **`AttributeError: 'Settings' object has no
attribute 'demo_mode'`** (every `Settings` has `extra="ignore"`).

- [ ] Write, run, record each red. Leave uncommitted.

## Task 2: Auth (RED)

**Interfaces** — in `auth.identities`: `VIEWER = VIEWER_ROLE` (not in `ROLES`), `VIEWER_USER_ID`,
`VIEWER_DISPLAY_NAME`, `VIEWER_EMAIL`, `VIEWER_DEFAULT_WORKSPACE = "CollabHub"` (decision 10), and
`viewer_membership(found: list[Membership]) -> Membership | None`: the membership whose workspace is
named `CollabHub`, else the one whose workspace has the least `(created_at, id)`. Wire:

```
GET  /api/v1/auth/config  (none)          → 200 {"demoMode": bool, "cycleId": null}      every mode
POST /api/v1/auth/viewer  {"workspaceId"?} → 200 TokenResponse {accessToken, tokenType, expiresIn}
                                             no Set-Cookie; demo off → 404; not a member → 404 "No such workspace."
token: sub = VIEWER_USER_ID, wsp = the workspace, roles = ["viewer"], name "Demo viewer", 15 min
demo on → 404: GET /auth/login/{p}, GET /auth/callback/{p}, POST /auth/token, /auth/refresh,
               /auth/switch-workspace, /auth/logout
```

`test_viewer_workspace.py` (unit; red **`ImportError: viewer_membership`**, all tests need it). Build
`Membership(Workspace(...), "viewer")` objects in memory, never a session:

| Test | Proves |
|---|---|
| `test_collabhub_wins_over_an_older_workspace` | `Alpha` created first, `CollabHub` second → CollabHub |
| `test_without_collabhub_the_earliest_created_wins` | three workspaces passed in an order unlike their `created_at` order → the oldest, not `found[0]` |
| `test_equal_created_at_breaks_on_id` | both sides of the tie |
| `test_no_membership_is_none` | `[]` → None |

`test_demo_mode.py` (integration). The app is built with `build_settings(…, demo_mode=True)` or not.
A fixture `viewer_rows` inserts the viewer, workspaces `Alpha` (older) and `CollabHub`, and two
`viewer` memberships through `sessions`, **importing `VIEWER_USER_ID` inside the fixture** — so tests that
use it error at setup with `ImportError`, and the rest run and fail on their own assertions.

| Test | Proves | Expected red |
|---|---|---|
| `test_config_says_demo_mode_in_both_modes` | `{"demoMode": true, "cycleId": null}` and `false` | 404 ≠ 200 |
| `test_each_sign_in_route_is_404_in_demo_mode_and_answers_with_it_off` | parametrized over the six, each sent as the existing tests send it (login with a valid 43-character `codeChallenge`); one test per route builds both apps: demo off answers anything but 404, demo on answers 404 with no `Location` | the demo-on half: 302/400/401 ≠ 404 |
| `test_the_viewer_route_is_404_with_demo_off_and_200_with_it_on` | the pair in one test, same rows | setup `ImportError` |
| `test_a_bare_viewer_request_lands_in_collabhub` | `wsp` = CollabHub, `roles == ["viewer"]`, `sub` = the viewer, `exp - iat == 900` | setup `ImportError` |
| `test_a_named_workspace_is_honoured` | `{"workspaceId": Alpha}` → `wsp` Alpha | setup `ImportError` |
| `test_a_workspace_the_viewer_is_not_in_is_404` | detail `No such workspace.`; a member-only workspace exists | setup `ImportError` |
| `test_the_viewer_route_sets_no_cookie` | the 200 carries no `set-cookie` header (the positive: the same client's Dex sign-in on the demo-off app does carry one) | setup `ImportError` |
| `test_a_viewer_token_verifies_on_userinfo` | the issued token works on a read: `GET /auth/userinfo` 200, roles `["viewer"]` | setup `ImportError` |
| `test_viewer_is_not_a_grantable_role` | Ada (owner, signed in through Dex as `test_members.py` does) sets Grace's role to `viewer` → 400 on `role`; to `admin` → 200 | **passes at red — pins decision 9**: `_valid_role` already refuses anything outside `ROLES` (`routers/workspaces.py:68-74`) and `"viewer"` is not in it. It fails a build that adds `VIEWER` to `ROLES` |

`auth/tests/integration/test_read_only.py` — **the walk**, demo mode off. The test builds its own
`app = create_app(app_settings)` and `asgi_client(app)`, so it holds the routes and the issuer. A viewer
token is `app.state.token_issuer.access_token(roles=["viewer"], …)` scoped to a Dex-signed-in user's
workspace; a member's comes from a real sign-in. Uses `testkit.routes` (Task 3).

| Test | Proves | Expected red |
|---|---|---|
| `test_every_user_write_route_refuses_a_viewer` | (a) the walked set contains `PATCH /api/v1/users/me`, `PATCH /api/v1/users/me/preferences`, `POST`/`PATCH`/`DELETE` on `/api/v1/workspaces/{workspace_id}/members…`; (b) each walked route answers the viewer 403 with the literal detail; (c) each answers the member with any other detail; (d) the only route skipped is `POST /api/v1/auth/logout` | `PATCH /users/me` → 404 ≠ 403 |
| `test_a_viewer_may_log_out` | decision 8: 204 | passes at red — pins the exemption |

- [ ] Write, run, record each red. Leave uncommitted.

## Task 3: Messaging, Canvas, Asset (RED)

**`testkit.routes`** (a test helper; the test-writer writes it here, with its own unit test):
- `user_writes(app: FastAPI) -> list[tuple[str, str]]` — `(METHOD, path)` for every `APIRoute`, every
  method but `GET`/`HEAD`, whose dependant tree holds a `shared.security.RequireUser` instance.
- `concrete(path: str) -> str` — each `{emoji}` → `thumbsup`, every other `{name}` → a fresh `uuid7()`.
- `test_routes.py`: on a small app, finds a `POST` with `require_user`, skips its `GET`, skips a route
  without one and a `require_service` route. Passes at red by design — it is the walk's own check.

Each service's walk is the Auth one: build the app as the conftest's `client` does (Canvas and Asset get an
`app_settings` fixture to make that possible), walk, and assert (a)–(c) with demo mode off. Viewer:
`tokens.header(user_id=UUID("00000000-0000-7000-8000-00000000d3e0"), roles=("viewer",))`. Body `{}`.

Messaging's named set: `POST /api/v1/channels`, `POST /api/v1/channels/dm`, `PATCH`/`DELETE
/api/v1/channels/{channel_id}`, `POST /api/v1/channels/{channel_id}/members`, `DELETE
/api/v1/channels/{channel_id}/members/{user_id}`, `POST /api/v1/channels/{channel_id}/messages`,
`PATCH`/`DELETE /api/v1/messages/{message_id}`, `POST /api/v1/messages/{message_id}/reactions`, `DELETE
/api/v1/messages/{message_id}/reactions/{emoji}`, `POST /api/v1/channels/{channel_id}/read`, `POST
/api/v1/messages/{message_id}/thread/seen`, `POST /api/v1/mentions/{message_id}/seen`. Canvas's: `POST
/api/v1/documents`, `PATCH /api/v1/documents/{document_id}`. Asset's: `POST /api/v1/assets/upload-url`,
`POST /api/v1/assets/{asset_id}/confirm`. Red for each walk: the first route answers 422 or 404 ≠ 403.

`messaging/tests/integration/test_read_only.py` also — on `realtime_url`, with its own `connected()`
helper (no import from another test module, TID251):

| Test | Proves | Expected red |
|---|---|---|
| `test_a_viewer_write_to_a_private_channel_is_403_and_a_read_is_404` | Grace's private channel: viewer `POST …/messages` 403 + detail; viewer `GET …/messages` 404 `No such channel.` | 404 ≠ 403 |
| `test_a_viewer_send_is_refused_and_nothing_is_stored` | viewer `join_channel` acks ok (precondition); `send_message` acks `{"ok": false, "problem": {"status": 403, "detail": …}}`; `messages` table count unchanged | ok ack |
| `test_a_viewer_cannot_edit_or_delete` | on Ada's message: `edit_message` and `delete_message` ack 403 **with the read-only detail** — today's 403 says `Only the author…`, which the detail tells apart | detail differs / ok tombstone |
| `test_a_viewer_mark_read_is_refused_and_moves_no_marker` | ack 403; `channel_reads` has no viewer row | ok ack |
| `test_a_viewers_typing_is_dropped_while_a_members_reaches_the_room` | Ada listens; the viewer types, then Grace types; Ada receives Grace's `user_typing` only (wait on Grace's, then assert none from the viewer) | the viewer's arrives |

`canvas/tests/integration/test_read_only.py`, with `canvas_url` and `yclient` as `test_presence.py` uses them:

| Test | Proves | Expected red |
|---|---|---|
| `test_a_viewer_joins_and_syncs_but_its_update_is_refused` | join acks ok and `sync_step1` arrives; its `sync_step1` gets `sync_step2`; its `sync_update` acks 403 + detail; `document_updates` count unchanged; Ada in the room receives no `update` (anchored on Ada receiving Grace's next update); **the viewer receives Grace's update too** (Req 7 — fails a build that keeps the viewer out of `doc:{id}`) | ok ack |
| `test_a_viewer_join_tells_no_one_and_a_members_does` | Ada joined; the viewer joins, then Grace joins: Ada hears `peer_joined` for Grace only | the viewer's `peer_joined` |
| `test_a_viewer_leaving_or_disconnecting_tells_no_one` | Ada joined; viewer A leaves, viewer B disconnects, then Grace leaves: Ada hears `peer_left` for Grace only | the viewer's `peer_left` |
| `test_a_viewer_hears_awareness_but_sends_none` | Ada's `awareness_update` reaches the viewer; the viewer's never reaches Ada (anchored on a later one from Grace) | the viewer's is relayed |
| `test_two_viewer_tabs_never_see_each_other` | viewer A joined; viewer B joins and moves: A hears neither `peer_joined` nor `awareness_update`, then hears Grace's (anchor) | B's events arrive |

- [ ] Write, run, record each red. Leave uncommitted.

## Task 4: Seed, chart and scripts (RED)

**Interfaces:** `seed.load.load(pkg, dsns, streams_url, *, force, origin=None, demo=False)`; `seed load
--demo`; `scripts/seed.sh --demo`. In `scripts/lib/common.sh`: `demo_enabled` (status 0/1; dies on a bad
value) and `demo_helm_args` (prints `--set` and `demo.enabled=true` on two lines when on, nothing when off).
In `scripts/lib/preview.sh`: `preview_seed_demo` — when on, runs `"${SEED_SH:-$REPO_ROOT/scripts/seed.sh}"
--target k3d --demo --force` with `NAMESPACE` and `APP_ORIGIN` exported; when off, nothing.

`test_load.py` additions — the existing `pkg` fixture (a reply is `architecture`'s newest message, its root
the newest top-level one). Assertions use the literal viewer id. Red for all: **`TypeError: load() got an
unexpected keyword argument 'demo'`**.

| Test | Proves |
|---|---|
| `test_without_demo_no_viewer_then_with_demo_the_viewer` | one test: load without `demo` → no `users` row with the id, no `viewer` membership; reload `force=True, demo=True` → one row, `Demo viewer`, and **no `external_identities` row for its id** while the testers still have theirs (Req 5's "no Dex identity", with its positive) |
| `test_the_viewer_is_a_viewer_in_every_workspace` | two `workspace_members` rows, role `viewer`, one per bible workspace |
| `test_the_viewer_is_a_member_of_every_public_channel_and_nothing_else` | its `channel_members` rows = the bible's public channels exactly (role `member`); `leads`, `client-orion` and every DM absent |
| `test_the_viewers_marker_is_each_public_channels_newest_top_level_message` | `architecture` → the root's id, **not** the newer reply's; `general` → `hi all`'s; a public channel with no messages has none; no marker in the DM that has messages |

`test_demo_chart.py` (helm template, as `test_canvas_chart.py`): `test_demo_mode_is_off_in_every_service_by_default`
(the four ConfigMaps carry `DEMO_MODE: "false"`) and `test_demo_enabled_turns_it_on_in_all_four` (`--set
demo.enabled=true` → `"true"` in each; the worker's has no `DEMO_MODE`). Red: `KeyError: 'DEMO_MODE'`.

`test_demo_scripts.py` (bash on `common.sh`/`preview.sh`, as `test_preview_script.py` drives them):
`test_DEMO_MODE_1_adds_the_helm_flag` and `…_true…`; `test_unset_empty_0_and_false_add_nothing`;
`test_any_other_value_is_refused`; `test_a_demo_preview_seeds_with_demo_and_force` (a fake `SEED_SH`
records its argv and `NAMESPACE`); `test_an_ordinary_preview_does_not_seed`. Red: `command not found`, 127.

- [ ] Write, run, record each red. Leave uncommitted.

## Task 5: The SPA (RED)

**Interfaces** (Task 11 builds them):
- `lib/auth/api.ts`: `interface AuthConfig { demoMode: boolean; cycleId: string | null }`,
  `config(): Promise<AuthConfig>` (GET `/api/v1/auth/config`), `viewer(workspaceId?: string): Promise<TokenPair>`
  (POST `/api/v1/auth/viewer`, body `{workspaceId}` or `{}`).
- `lib/auth/session.ts`: `Session.readOnly: boolean`; `start(): Promise<void>` — `config()`, then a viewer
  token in demo mode, else `restore()`; in demo mode renewal and `changeWorkspace` call `viewer()`, both
  through the existing `spending` queue (decision 18a), the retry on `renewalTimer` (decision 17).
  `inDemoMode(): boolean` — what `start()`'s config said; `completeSignIn` awaits `start` and, in demo mode,
  returns `false` untouched (decision 23a).
- `lib/auth/readOnly.ts`: `ReadOnlyContext = createContext(false)`, `useReadOnly(): boolean`.
- `actionRules.Viewer.readOnly?: boolean`; `ReactionBar` prop `readOnly?: boolean`;
  `CanvasSync(socket, id, doc, events, { readOnly })`; `AwarenessClient(socket, id, store, { readOnly })`;
  `CanvasStageProps.readOnly: boolean`.

Helpers: `test/api.ts` gains a **default** `GET /api/v1/auth/config` → `{demoMode: false, cycleId: null}`
(in `defaults`, so ~40 App suites keep passing once `App` calls it) and `auth.config(cfg)`,
`auth.viewer(reply)` beside `auth.refresh`. `aSession` gains `readOnly: false`.

`session.test.ts` (existing file; `start` is reached as `session.start`, so the red is **`TypeError:
session.start is not a function`**, per test, and the file still loads). Fake only `setTimeout` as the file does.

| Test | Proves |
|---|---|
| `start_in_demo_mode_takes_a_viewer_token_and_never_refreshes` | one `POST /auth/viewer`, no `/auth/refresh` recorded, `readOnly` true |
| `start_with_demo_off_restores_as_today` | `/auth/refresh` once, no viewer call, `readOnly` false |
| `start_falls_back_to_restore_when_config_fails` | config 500 → refresh called (decision 16) |
| `a_viewer_token_renews_60s_before_expiry_for_the_same_workspace` | `expiresIn: 900`: nothing at 839 999 ms, a viewer call with the active `workspaceId` at 840 001 |
| `a_failed_viewer_renewal_keeps_the_session_and_retries_after_5000ms` | still signed in; no call at 4999 ms, one at 5001; never `signedOut` |
| `a_failed_first_viewer_token_stays_loading_and_retries` | `loading`, then signed in after the retry |
| `switching_workspace_in_demo_asks_for_a_viewer_token_there` | body `{workspaceId}`; `/switch-workspace` never called; a failed switch keeps the old session |
| `a_switch_requested_during_a_viewer_renewal_lands_in_the_new_workspace` | decision 18a, order 1. The viewer handler answers with `pair(body.workspaceId ?? HOME)` and **holds only its first request** on a deferred (as `holdHistoryFetch()` does); every later one is answered at once. Advance to the renewal (840 001 ms) — held; call `changeWorkspace(AWAY)`; release the renewal; await the switch → `activeWorkspaceId` is `AWAY`. A build that sends the switch past the in-flight renewal adopts `AWAY` and then `HOME` when the renewal lands |
| `a_renewal_firing_during_a_viewer_switch_joins_it` | order 2: hold the switch's request; advance past 840 001 ms → no second viewer request is recorded; release → `AWAY`, and exactly two viewer requests in all (start, switch) |
| `a_successful_switch_cancels_a_pending_retry` | the renewal fails (500); before 5000 ms the switch to `AWAY` succeeds; advance to 5001 ms after the failure → no viewer request carrying `HOME`; the next request is `AWAY`'s renewal at 840 001 ms after the switch. A retry on its own timer, or one that captured `HOME`, fails it |

`App.demo.test.tsx` (new; fresh `App` per test as `App.test.tsx` does). Every demo test also stubs
`/auth/refresh` → 401, so the red is an **assertion** (the app lands on `/sign-in`), not MSW's unhandled
request; each asserts at the end that no refresh was recorded.

| Test | Proves |
|---|---|
| `a_first_load_of_root_lands_in_general` | channels `[random, general]` → `/c/{general}`; the `Sign in` button never appeared (checked after landing) |
| `sign_in_typed_in_demo_mode_sends_to_root` | `/sign-in` → `/c/{general}` |
| `a_channel_deep_link_opens_that_channel` | `/c/{random}` stays there |
| `a_private_channel_deep_link_is_the_not_found_view` | the channel GET 404 → ChannelView's existing not-found text |
| `a_design_deep_link_opens_the_design` | `/d/{id}` renders the design's title |
| `the_banner_is_on_every_screen` | `A read-only demo of CollabHub.` on `/c/…`, `/d`, `/search` |
| `settings_and_mentions_send_to_root` | decision 23 |
| `callback_in_demo_mode_sends_to_root` | decision 23a: `/auth/callback` with no query → `/c/{general}`; the `Sign in` button never appeared; the session is still the viewer's (the composer is absent, the banner present) |
| `demo_off_root_is_pick_a_channel_and_no_banner` | the positive: as today |

The `*.readonly.test.tsx` files import `ReadOnlyContext`, which doesn't exist: red **`Failed to resolve
import "…/lib/auth/readOnly"`** — right, because every test in each renders under the provider: first
`value={false}` and asserts the control present, then `rerender` with `true` and asserts it absent.

| File | Controls (present at false, absent at true) |
|---|---|
| `ChatLayout.readonly` | banner (absent at false, present at true); `New channel`, `New direct message`, `Settings`, `Sign out`, the `Mentions` link; the email; no `GET /mentions/count` recorded at true |
| `ChannelView.readonly` | the `Message #general` textbox and `Attach files`; the thread panel's `Reply` box; no `typing` emitted on the fake socket |
| `ChannelHeader.readonly` · `MemberPanel.readonly` | rename and archive; `Add someone to this channel` and remove |
| `DirectMessageList.readonly` | `New direct message` |
| `useMarkRead.readonly` | `request()` emits no `mark_read` and the cached `lastReadId` and unread count are unchanged (the false half emits and writes) |
| `useMarkThreadSeen.readonly` | no `POST …/thread/seen` recorded (the false half records one) |
| `DesignsPage.readonly` · `DesignView.readonly` | `New design`; the title as a button; Share; Copy link stays at both |
| `DesignEditor.readonly` | `Tools` toolbar and `Fill`; `stageProps().readOnly`; calling `stageProps().onMove` changes no shape and the fake canvas socket sends no `sync_update`; Delete does nothing |
| `useAwareness.readonly` · `PresenceBar.readonly` | no `awareness_update` after join, while a peer's is still stored; self not listed |

Existing files, no new import: `actionRules.test.ts` — `a_read_only_viewer_is_offered_reply_and_link_only`
(own message, `myRole: 'admin'` → `['reply','link']`; tombstone → `['link']`); red: the full list.
`ReactionBar.test.tsx` — `read_only_shows_counts_without_buttons`; red: buttons present.
`canvasSync.test.ts` — `read_only_sends_no_update_even_for_a_delete_set` (the handshake with a doc
holding a delete; a local edit after the join) beside the same case with `readOnly: false`, which sends;
red: `sync_update` emitted.

- [ ] Write, run Vitest, record each red; `tsc` red on `readOnly`/`AuthConfig`. Leave uncommitted.

## Task 6: The smoke pack (RED — written, not run)

`tests/smoke` is not a layer (CLAUDE.md); the acceptance-reviewer runs it. Interfaces:
- `fixtures.py`: session fixture `demo_mode(api) -> bool` from `GET /api/v1/auth/config`; `ada_context`
  calls `pytest.skip("demo mode: no sign-in")` when it is on.
- `test_the_app_loads_without_errors` skips in demo mode with that reason; the JWKS and internal-route
  checks run in both.
- `test_the_demo_opens_as_the_viewer` (skips when off): no `pageerror`; the banner visible; the channel
  header names `general`; no `sign-in` control. `test_a_viewer_cannot_post` (skips when off): `POST
  /api/v1/auth/viewer` → token; find `general` in `GET /api/v1/channels`; its `POST …/messages` → 403,
  `detail` `This demo is read-only.`
- `ChatPage.demo_banner_visible()` and `ChatPage.channel_header_name()` in `tests/bdd/pages/chat_page.py`;
  the SPA's `data-testid="demo-banner"` (Task 11) is what the first reads. Check `uv run pytest tests/smoke
  --collect-only -p smoke.fixtures` collects.

## Task 7: The rule and the switch (GREEN)

- [ ] `shared.security` to Task 1's interface; export the five names from `shared/__init__.py`.
- [ ] `demo_mode: bool = False` in each `settings.py`, with a comment saying who acts on it (decision 13).
- [ ] Task 1 passes. Leave uncommitted.

## Task 8: Auth (GREEN)

- [ ] `identities.py`: the constants and `viewer_membership`. `routers/demo.py`: `not_in_demo`, `GET
  /auth/config` (`AuthConfigResponse{demo_mode, cycle_id=None}`), `POST /auth/viewer`
  (`ViewerTokenRequest{workspace_id: UUID | None}`, body optional) — `find_user(VIEWER_USER_ID)`, then
  `membership(...)` for a named workspace or `viewer_membership(memberships(...))`, then
  `TokenIssuer.access_token(roles=[VIEWER])`; no `sessions.issue`, so no refresh token and no cookie.
- [ ] `dependencies=[Depends(not_in_demo)]` on the six routes; `require_writer` on `PATCH /users/me`,
  `PATCH /users/me/preferences`; `require_writer_sensitive` on the three member writes. Register the router.
- [ ] Task 2 passes. Leave uncommitted.

## Task 9: Messaging, Canvas, Asset (GREEN)

- [ ] Messaging: `require_writer` on Task 3's fourteen routes. `realtime_writes.py`: `refuse_read_only`
  right after `principal_of` in `send_message`, `edit_message`, `delete_message`, `mark_read`; `typing`
  returns when `is_read_only`.
- [ ] Canvas: `require_writer` on `POST`/`PATCH /documents`. `realtime.py`: `sync_update` calls
  `refuse_read_only` first; `join_document` emits `peer_joined` only when not read-only; `leave_document`
  and `disconnect` emit `peer_left` only when not; `awareness_update` returns for a read-only principal.
  Update the module docstring (presence rule) and doc 03 §3.2's join order line in Task 12.
- [ ] Asset: `require_writer` on `upload-url` and `confirm`.
- [ ] Regenerate the three OpenAPI documents: no diff expected. Task 3 passes. Leave uncommitted.

## Task 10: Seed, chart, scripts (GREEN)

- [ ] `load.py`: `demo` flag; when set, after `_load_messaging`, insert the viewer user (`name_key` of its
  name), a `viewer` membership in every bible workspace, a `member` `channel_members` row in every public
  channel, and decision 26's markers. `--demo` in `_configure`; `run` passes it. `seed.sh`: `--demo)
  demo=(--demo)`, passed to `seed load`, and in the usage block.
- [ ] Chart: `demo: {enabled: false}` in `values.yaml`, commented; each of the four ConfigMaps renders
  `DEMO_MODE: {{ ternary "true" "false" $.Values.demo.enabled | quote }}` after its `env` range.
- [ ] `common.sh`: `demo_enabled`, `demo_helm_args`; `deploy.sh` `cmd_app` appends `demo_helm_args`'s
  lines to its helm call (so `app`, `up` and `preview up` all carry it); `preview.sh`:
  `preview_seed_demo`, called by `cmd_preview_up` after `cmd_app`. Usage text names `DEMO_MODE`.
- [ ] `.env.example`: `DEMO_MODE=false` with a comment.
- [ ] Task 4 passes. Leave uncommitted.

## Task 11: The SPA (GREEN)

- [ ] `api.ts`, `session.ts` (`readOnly` from the `roles` claim; `start` and `inDemoMode`; viewer renewal
  and retry, both in the `spending` queue and the retry on `renewalTimer`; demo `changeWorkspace` waiting
  its turn; `completeSignIn`'s demo branch), `readOnly.ts`. `App.tsx` calls `start()`; `/` renders a `Home`
  that, read-only, navigates to `general` (decision 19); `/settings` and `/mentions` navigate to `/` when
  read-only; `Callback` navigates to `/` when `completeSignIn` is false and `inDemoMode()`.
- [ ] `ChatLayout` provides `ReadOnlyContext` from `current.readOnly` and renders `<p role="status"
  data-testid="demo-banner">A read-only demo of CollabHub.</p>` at the top of `<main>` when true; hides
  `CreateChannelDialog`. Each component in the file map reads `useReadOnly()` and hides or silences what
  Task 5 lists; `MessageItem` passes `readOnly` to `offeredActions` and `ReactionBar`.
- [ ] Canvas: `useCanvasDoc` and `useAwareness` pass `{ readOnly }`; `DesignEditor` forces `tool='select'`,
  makes the edit handlers no-ops and ignores Delete; `CanvasStage` sets `draggable` false and no
  `Transformer` when `readOnly`.
- [ ] Task 5 passes; `npm --prefix src/frontend run typecheck` clean. Leave uncommitted.

## Task 12: The record

- [ ] Register: **D58** 🟢 in *Platform / Auth* — the switch, the viewer, the rule, the decisions marked
  assumed above (by number), built-against files. Amend D51's row: a viewer sends no presence, so it
  sees an idle peer's cursor only at that peer's next heartbeat (decision 24a).
- [ ] Conventions §5.4: the 403 as a deliberate exception beside D46's; §5.3: the `viewer` role and
  demo mode. Doc 01 §3: both routes, the six dark in demo mode, the `viewer` role (§4) and `DEMO_MODE`
  (§6). Doc 03 §3.2: a viewer's join and leave send nothing. Doc 06 §4: demo start, renewal, switch; §3:
  the read-only shell.
- [ ] ADR with `adr-writer`: one rule in every mode over a demo-only flag; the viewer as a role.
- [ ] `README.md`: `DEMO_MODE=1 scripts/deploy.sh up`, then `scripts/seed.sh --target k3d --demo`.
- [ ] Sweep: `grep -rn "owner, admin, member, guest\|'owner', 'admin'" docs src/services` for role lists
  that now miss `viewer`.

## Task 13: Verification

- [ ] `scripts/test.sh lint unit integration`, then `scripts/test.sh e2e`: each once. Integration because
  four services and the loader change; e2e, the whole layer, because every journey now starts through
  `start()` and `/auth/config`. Counts at or above the baseline.
- [ ] `python3 .claude/hooks/checks/conventions.py` with the changed Python files named one by one
  (`shared/shared/security.py`, the Auth, Messaging, Canvas and Asset routers and socket modules in the
  file map, `auth/auth/identities.py`, `tools/seed/seed/load.py`) — no `$(…)`.
- [ ] **No deploy in this stage.** `scripts/deploy.sh` and `scripts/seed.sh` are not the code-writer's to
  run. The first real run is the acceptance pass: the workflow deploys this issue's `preview:demo`
  preview, whose `preview up` seeds through Task 10's `preview_seed_demo`, and the acceptance-reviewer runs
  Task 6's smoke pack against it.
- [ ] Fill in *Found while building*. Leave the worktree dirty and report.

**For the acceptance-reviewer — what the first real run should watch:** the demo opens in `#general`
with the banner and no composer, and never shows `/sign-in` (nor through `/auth/callback`); a switch to
Northwind lists only its public channels; two browsers on one design both show an empty *People here*,
and each still sees a member's edits; a viewer token held past 14 minutes renews without a sign-in page;
an idle peer's cursor appears only at its next heartbeat (decision 24a — expected). Konva's `readOnly`
(no drag, no transformer) is seen only here.

## Found while building

Code-writer, round 1. No plan interface changed.

1. **`App` starts the session in a `useLayoutEffect`, not `useEffect`.** `Callback` is a child whose
   passive effect would run before `App`'s and call `completeSignIn` before `start()` had recorded the mode
   (decision 23a). Every layout effect precedes every passive one. Pinned by `App.demo.test.tsx › callback in
   demo mode sends to root`.
2. **`Home` reads the channel list through `useChannels`** (the sidebar's own query key, so no extra request),
   for everyone; only a viewer navigates. Pinned by `a first load of root lands in general` and `demo off: root
   is Pick a channel`.
3. **`/auth/viewer` gate is `only_in_demo`** (a route dependency, same shape as `not_in_demo`), so the demo-off
   answer is a bare 404 before the body is read. Pinned by `test_the_viewer_route_is_404_with_demo_off…`.
4. **`leave_document` now reads the principal on every call** (was: only when the connection was present), to
   test the role. No test needed a change; `test_a_viewer_leaving_or_disconnecting_tells_no_one` pins it.
5. **Lint layer fails on a file no stage may write:** `tools/delivery/delivery/labels.py` (from #49, on `main`)
   is not `ruff format`-clean. Not caused by this work; for a person.
6. **OpenAPI documents:** regenerating Messaging's and Canvas's differs from the committed files, but only in
   `\u` escapes and parameters that predate this branch; nothing from this work (the dependency takes only a
   `Request`). Left alone.

## Not in this plan

- Wiping and reloading, `cycleId` (issue B); the replay and the team's tokens (C); the deployment (D).
- A tests/bdd demo journey (*Corrections* 2).
- Rate limits on `/auth/viewer` (issue D).

## Write scopes — settled by the human

`needs-human.md` Q1, landed on `main` as PR #53 (`f338a78`): the **test-writer** writes `tools/seed/tests/`
and `tests/smoke/` (Tasks 4, 6); the **code-writer** writes `tools/seed/` but not its tests (Task 10);
`tools/delivery/` is in no scope and no task touches it. This branch predates `f338a78`; if the runner
reads scopes from the branch, bringing it in is a person's step.

## Self-review

- **Requirements:** 1 → Tasks 1, 4, 7, 10; 2 → 2, 8; 3 → 2, 8; 4 → 2, 8; 5 → 2, 4, 8, 10; 6 → 1–3, 7–9;
  7 → 3, 9; 8 → 3, 5, 9, 11; 9 → 2 (no Set-Cookie, no internal route), 8; 10 → 5, 11; 11 → 5, 11;
  12 → 4 (markers), 5 (`useMarkRead`), 11; 13 → 4, 10; 14 → 4, 10; 15 → 6.
- **Where the rules meet:** visibility → `test_a_viewer_write_to_a_private_channel_is_403_and_a_read_is_404`;
  unread → `…newest_top_level_message` and `useMarkRead.readonly`; presence → Task 3's canvas tests and
  `PresenceBar.readonly`; every mode → the walks run with demo mode off.
- **Paths:** first load → `a_first_load_of_root_lands_in_general`; deep links → three `App.demo` tests;
  `/sign-in` → `sign_in_typed_in_demo_mode_sends_to_root`, `/auth/callback` → `callback_in_demo_mode_sends_to_root`;
  renewal against a switch, both orders → `a_switch_requested_during…`, `a_renewal_firing_during…`,
  `a_successful_switch_cancels_a_pending_retry`; switch → `switching_workspace_in_demo…` (the
  sidebar's public-only list is the server's existing visibility rule plus the loader's rows); expiry →
  the two renewal tests; reconnect → `CanvasSync`/`useAwareness` re-bind on `connect` and the server
  suppression tests; two tabs → `test_two_viewer_tabs_never_see_each_other`, `PresenceBar.readonly`;
  off → `test_config…`, `test_the_viewer_route_is_404_with_demo_off…`, the e2e layer.
- **Names:** `demo-banner`, `readOnly`, `require_writer`, `VIEWER_ROLE = "viewer"` throughout.
- **Known ripple:** `App` now calls `/auth/config` first, so `test/api.ts` gets a default handler in
  Task 5 (RED, a test helper) — no existing App test is edited.

## Review responses

Round 1 — `reviews/plan-reviewer-1.md`:

1. **Fixed.** Decision 18a: demo calls stay in the `spending` queue, so a switch waits for an in-flight
   renewal and a renewal joins an in-flight switch. Decision 17 now puts the retry on `renewalTimer`, so
   a successful `adopt` cancels it, and the workspace is read when the timer fires. Three new
   `session.test.ts` tests: both orders, held on a deferred, and the cancelled retry.
2. **Fixed.** The test now reads "passes at red — pins decision 9", with the build it fails.
3. **Fixed.** Task 13 neither deploys nor seeds; the first real run is the acceptance pass on the
   `preview:demo` preview, with what to watch. The conventions check names its files, no `$(…)`.
4. **Fixed.** `test_a_viewer_joins_and_syncs…` asserts the viewer receives Grace's update.
5. **Fixed.** Decision 24a, carried into D58 and the D51 amendment (Task 12).
6. **Fixed.** Decision 23a and `callback_in_demo_mode_sends_to_root`.
7. **Fixed, all three:** baseline 4 + 1; the no-cookie test keeps only the header half, with a sign-in's
   `Set-Cookie` as its positive; the loader test asserts no viewer `external_identities` row.
