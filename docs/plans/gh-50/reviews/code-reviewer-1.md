# Code review — gh-50, round 1: approved

Approved. The code builds every GREEN and finishing task as the plan gives them. Every check I
could run is green: Vitest 1551, tsc, eslint, the build, 610 Python unit tests, ruff, the
convention checks, `bash -n` and `helm lint`. The committed report shows unit, integration
and e2e passed. The lint layer is red only on `tools/delivery/delivery/labels.py`, which came
from `main` and which no stage may write. The record is written and matches the code. There
is one minor finding (a record claim). Of 11 mutants, 9 were caught. The 2 survivors are
behaviour the tests don't hold: a probe shows the real code right for one, and Konva hides the
other.

## Expectations

Written before I opened the green report or the writer's diff. I read the issue, the plan,
the red report, the four earlier reviews, and the pre-writer code at `bd859f5`: `session.ts`,
`App.tsx`, `awarenessClient.ts`, `useMarkRead.ts`, `shared/security.py`, `canvas/realtime.py`,
`seed.sh` and the handler list in `realtime_writes.py`. (A note on that: reading the plan whole
also showed me its *Found while building*, which the code-writer had already filled in. I read
it, but I formed nothing below from it.)

**Task 7 — the rule.**
- *Not pinned:* the five names exported from `shared/__init__.py`. Settings comment saying
  who acts on `demo_mode` (D13).
- *Takes for granted:* `verify_user_token` runs before the role check, so a 401/503 still
  comes first. `sensitive=True` keeps its 503 for a viewer on the member writes. Order in
  `RequireUser.__call__`: verify, then refuse.
- *Wrong build:* the refusal checks `roles[0]` (caught by the set test). It refuses on GET (caught
  by `test_require_user_still_lets_a_viewer_read`).

**Task 8 — Auth.**
- *Not pinned:* `/auth/viewer` with no viewer row is a 404 `No such workspace.` (D12; no test,
  per test-reviewer-2). A malformed body is a 400. `VIEWER` stays out of `ROLES`. No `sessions.issue`
  call, so no refresh row. The `name`/`email` claims carry the viewer constants.
- *Takes for granted:* `identities.membership` / `memberships` filter soft-deleted workspaces and
  members. `find_user` filters a deleted user. `TokenIssuer.access_token` takes `roles` as given.
- *Could go wrong:* the viewer route mounted under a router that already has `not_in_demo`.
  A `workspaceId` taken as tenancy without the membership check (CH001). With demo off, the body
  is parsed before the 404, which leaks a 422.
- *Wrong build:* `/auth/viewer` issues through `sessions.issue`, so a cookie and a refresh row
  appear. The no-cookie test catches the cookie, but not a row with no cookie.

**Task 9 — services.**
- *Not pinned:* `leave_channel`/`join_channel` still work for a viewer (no test for leave).
  Canvas module docstring updated. The `typing` drop happens before any emit. On Canvas
  `disconnect`, the read-only check runs on the principal read inside `if rooms:`.
- *Takes for granted:* every Messaging socket write handler is in the plan's list. I count
  `send_message`, `edit_message`, `delete_message`, `mark_read` and `typing`; check that none
  is added. On Canvas, `join_document` still folds the log on a viewer's join. That is a
  write-side effect, but not content, and it is acceptable.
- *Could go wrong:* the refusal is placed after `authorized_channel`, so a private channel
  gives 404 (caught by the private-channel test over REST, but not over the socket). A viewer
  never enters `presence:{id}`, so it hears no cursors (caught by the awareness test). Too much:
  the viewer is kept out of `doc:{id}` (caught).
- *Wrong build:* `refuse_read_only` sits after `check_revoked` (harmless) or after visibility
  (only REST pins it).

**Task 10 — seed, chart, scripts.**
- *Not pinned:* `seed.sh --demo` arm and usage. The `values.yaml` comment. The usage text names
  `DEMO_MODE`. `.env.example`.
- *Takes for granted:* `seed.sh` runs the loader from the repo (`uv run --all-packages seed
  load`), not from the release, so `--demo` exists. **Checked:** true; the release is only the
  data package. `preview_seed_demo` runs after `cmd_app` has waited for the pods.
  `APP_ORIGIN` and `NAMESPACE` are the preview's.
- *Could go wrong:* the viewer's `channel_members` rows include private channels or DMs. Its
  markers point at a reply. `--force` without `--demo` leaves a viewer behind from an
  earlier demo load (does `--force` truncate users?). Viewer rows written before the messages.

**Task 11 — the SPA.** This is the riskiest part.
- *Not pinned:* `CanvasStage` sets `draggable=false` and has no `Transformer` (Konva is
  mocked). `Callback` → `/` only in demo. `data-testid="demo-banner"`. The UserPanel has no
  email. `useMentions`' thread/seen silence covers every caller, not only the hook the test
  renders. `awarenessClient` sends nothing on *every* path: `setJoined`, heartbeat,
  `moveCursor`, `select`, and the answer to `peer_joined`.
- *Takes for granted:*
  - `adopt()` works with a viewer token: `GET /users/me` and `GET /workspaces` are
    `require_user` reads, so they work.
  - `claim()` returns a string, but `roles` is an array, so `readOnly` needs its own parse.
    A string compare would make `readOnly` false for every viewer, and the UI would offer
    every control. `session.test.ts` should catch this.
  - Renewal: `scheduleRenewal` → `renew()`. In demo, `renew()` must branch to `viewer()`. A
    branch only in `start` would make the first renewal at 14 min spend `/auth/refresh`
    (404), then `signedOut` → the sign-in page.
  - StrictMode double effect: `start()` called twice. It must be idempotent: one promise, or
    two harmless viewer calls.
  - `completeSignIn` awaits `start`'s promise. It needs to handle `start` never having been
    called, e.g. by awaiting an undefined promise.
- *Could go wrong:*
  - The retry is put on its own timer (pinned by `a_successful_switch_cancels…`).
  - The retry captures `HOME` (pinned).
  - The demo `renew` drops out of `spending` (pinned in both orders).
  - `signOut()` still reachable in demo through some other control.
  - `/` for a viewer navigates to `general` again on every visit to `/`, which is fine. After
    a workspace switch on `/`, it may stay put: does `Home` re-run when the channel list for
    the new workspace arrives?
  - Settings/mentions typed in demo mode → `/`.
  - Mentions count query still fetched (pinned in ChatLayout).
  - The `mark_read` path through `flush()` on unmount, and any other caller of `mark_read`
    besides `request`.
  - The thread panel sending `thread/seen` from a second hook.
  - `useCanvasDoc` passes `readOnly` captured at mount. A switch can't change roles, so it
    stays stable.
- *Wrong builds a writer might make:*
  - hiding the composer but leaving the Attach/drop zone. Drag-and-drop upload in
    `ChannelView` (drop files on the list) is not pinned.
  - keyboard shortcuts in `DesignEditor` (Delete, tool letters, paste, undo) still mutate the
    doc. Undo/redo through a Y.UndoManager or paste would write locally, and with no
    `sync_update` the local doc silently diverges. Readers see edits that never land.
  - the drop target or paste in the composer area.
  - double-click to edit text on the canvas.

**Task 12 — the record.**
- D58 🟢 in the register, with assumed decisions and built-against files.
- D51 amended (24a).
- Conventions: the 403 exception beside 404-not-403, the viewer role and demo mode.
- Doc 01: config, viewer, the dark routes, the role, `DEMO_MODE`.
- Doc 03: presence silence.
- Doc 06: demo session and the read-only shell.
- An ADR, the README (`DEMO_MODE=1 scripts/deploy.sh up`, `seed.sh --target k3d --demo`) and
  `.env.example`.
- Sweep of role lists.

**Task 13.** `docs/test-report.md` shows lint, unit, integration and e2e at this tree's revision.
e2e passes (every journey now starts through `/auth/config`). Conventions check is clean.

## What ran

**Commands, from the worktree:**

| Check | Result |
|---|---|
| `npm --prefix src/frontend test` | 145 files, **1551 passed** |
| `run typecheck`, `run lint` | clean |
| `run build` | built (the usual chunk-size warning) |
| `uv run pytest` over shared, auth, messaging, canvas and asset `tests/unit`, plus testkit's `test_demo_chart.py`, `test_demo_scripts.py` and `test_routes.py` | **610 passed** |
| `uv run ruff check` over the five services and `tools/seed` | clean |
| `uv run ruff format --check src/services tools/seed tools/delivery` | one file only: `tools/delivery/delivery/labels.py`, last touched by `c5a191d` (#49, on `main`), not this branch |
| `python3 .claude/hooks/checks/conventions.py`, the 18 changed Python files named one by one | clean |
| `bash -n` on `deploy.sh`, `seed.sh`, `lib/common.sh`, `lib/preview.sh` | clean |
| `helm lint charts/collabhub` | 0 failed |

**`scripts/test.sh` layers.** `docs/test-report.md` is at `bd859f5…-dirty`, the tree the runner
committed as `c015271`. It shows:
- Lint ❌ (labels.py, above);
- Unit ✅ 3523 / 0 failed;
- Integration ✅ 857, which matches the report's *What ran*;
- End-to-end ✅ 36.

The plan names no journey, and the whole e2e layer passed.

**Mutants** (SPA sketch; each reverted before the next):

| # | File: change | Tests run | Result |
|---|---|---|---|
| 1 | `session.ts`: drop `if (demoMode) return renewViewer()` in `renew` | `session.test.ts` | caught (4) |
| 2 | `session.ts`: a failed demo switch calls `signedOut` | `session.test.ts` | caught (`a refused switch in demo keeps the old session`) |
| 3 | `App.tsx`: `start()` in `useEffect`, not `useLayoutEffect` | `App.demo.test.tsx` | **survived**, then probed (below) |
| 4 | `session.ts`: drop `completeSignIn`'s `if (demoMode) return false` | `App.demo.test.tsx` | caught (`callback in demo mode…`) |
| 5 | `session.ts`: `renewViewer` without `spending ??` | `session.test.ts` | caught (`a renewal firing during a viewer switch joins it`) |
| 6 | `awarenessClient.ts`: drop the `readOnly` return in `send` | `features/presence` | caught |
| 7 | `DesignEditor.tsx`: `onTransformEnd` resizes for a viewer | `DesignEditor.readonly` | caught |
| 8 | `PresenceBar.tsx`: the viewer is not filtered out | `PresenceBar.readonly`, `DesignView.readonly` | caught (2) |
| 9 | `App.tsx`: `Home` goes to `general` for everyone | `App.demo`, `App.test` | caught (`demo off: root is Pick a channel`) |
| 10 | `useMarkRead.ts`: drop the `readOnly` return | `useMarkRead.readonly` | caught |
| 11 | `CanvasStage.tsx`: `draggable` ignores `readOnly` | `features/canvas` (241) | **survived**: Konva is mocked (D21), as the plan says |

**Probe for mutant 3** (`App.probe.test.tsx` in the sketch):
- *Setup.* A demo deploy with `/auth/callback` opened first. `Callback`'s `.then` records
  `[signedIn, inDemoMode(), status]`. The assertion is Req 10 / decision 23a: Callback never
  decides `/sign-in` in demo mode, and the viewer stays signed in.
- *Against the mutant: failed.* Callback saw `[false, false, 'signedOut']`, so it navigated
  to `/sign-in` and signed the viewer out. `start()`'s viewer token then signed it back in and
  `SignIn` sent it to `/`. The approved test still passed.
- *Against the real code: passed.* Callback saw `[false, true, 'signedIn']`.

Sketch cleaned (`sketch.sh clean`).

## Conformance

| Plan task or decision | Code | Outcome |
|---|---|---|
| T7 rule: `VIEWER_ROLE`, `READ_ONLY_DETAIL`, `is_read_only`, `refuse_read_only`, `RequireUser(writes=)`, `require_writer(_sensitive)`, exported | `shared/security.py:35-37, 217-255, 289-290`; `__init__.py` | as planned |
| T7 `demo_mode` ×4, commented (D13) | four `settings.py` | as planned |
| T8 viewer constants, `viewer_membership`, `VIEWER` outside `ROLES` | `identities.py:29-40, 234-243` | as planned |
| T8 `/auth/config`, `/auth/viewer` (no `sessions.issue`, no cookie), `not_in_demo` on the six | `routers/demo.py`; `auth.py`; `federation.py` | as planned |
| T8 `/auth/viewer` gated by `only_in_demo` | `demo.py:38-41, 50` | departed (recorded, FwB 3): demo off is a 404 before the body, which is better than planned |
| T8 `require_writer` on `/users/me` and preferences; `_sensitive` on the 3 member writes | `users.py`, `preferences.py`, `workspaces.py` | as planned |
| T9 Messaging: 14 routes; `refuse_read_only` after `principal_of`, before `check_revoked`; `typing` dropped | the routers and `realtime_writes.py` | as planned (D14 order) |
| T9 Canvas: 2 routes; `sync_update` refuses first; join, leave, disconnect and awareness silent; docstring | `documents.py`, `realtime.py` | as planned; `leave_document` reads the principal always (FwB 4) |
| T9 Asset: 2 routes | `assets.py` | as planned |
| T10 loader `--demo`: user, memberships, public `channel_members`, top-level markers (D26) | `load.py:372-456, 492-529` | as planned; mirrors `_read_markers` |
| T10 chart `demo.enabled`, 4 ConfigMaps; `common.sh` helpers; `cmd_app`; `preview_seed_demo`; usage; `.env.example`; `seed.sh --demo` | as listed | as planned |
| T11 `api.ts`, `session.ts` (D15–18a, 23a), `readOnly.ts`, `App.tsx` (`Home`, redirects, Callback) | as listed | as planned; `useLayoutEffect` (FwB 1) |
| T11 the hidden controls and silent writes | 20 feature files | as planned |
| T11 Konva: no drag, no `Transformer` | `CanvasStage.tsx:100, 248-250` | as planned (unpinned) |
| T12 D58, D51 amendment, conventions §5.3/§5.4, docs 01/03/06, ADR, README | as listed | as planned; claims read against the code and true |
| T13 layers, conventions check, *Found while building* | test report; plan | done; lint red outside the work |

## Findings

### 1. *Found while building* 1 says a test pins the layout effect; none does — minor
**Where:** `01-implementation-plan.md` *Found while building* 1 · **Checked:** mutant 3 and its probe

The item says `useLayoutEffect` is "pinned by `App.demo.test.tsx › callback in demo mode sends to
root`". With `useEffect`, that test still passes. Yet Callback really does decide `/sign-in`
and signs the viewer out for a moment before the viewer token restores it. The code is right,
and the probe passes against it. Only the record overstates the proof. A later refactor that
"simplifies" this back to `useEffect` would pass every test. The fix is the wording: "no test
pins the order; the callback test passes either way".

## Unpinned

- **`App` starts the session in a layout effect** (mutant 3). The probe shows the real code
  keeps the viewer signed in on `/auth/callback`. With a passive effect, `completeSignIn` runs
  before `start()` has set `starting`, and the visitor passes through `/sign-in` and
  `signedOut`. Only reading protects this.
- **Konva `draggable` and `Transformer` for a viewer** (mutant 11). `DesignEditor`'s `onMove` and
  `onTransformEnd` are gated, so the doc never changes. But a draggable node would still move
  on screen until the next render. The acceptance pass should look.
- **Socket refusal before visibility** on `/messaging`. REST pins role-before-visibility; the
  socket path has no private-channel test. By reading, `refuse_read_only` sits straight after
  `principal_of` in all four handlers (`realtime_writes.py:208, 307, 375, 441`), before any lookup.
- **`/auth/viewer` with no viewer row, and with a malformed body.** Read: the `user is None`
  branch gives the same 404 `No such workspace.` (`demo.py:73-74`). `ViewerTokenRequest` is a
  `CamelRequest`, so the usual 400 applies.
- **`seed.sh --demo`** is one `case` arm and is passed to `seed load` (`seed.sh:39, 120`). Read.

## Left for the human

- **Lint layer.** Run `ruff format tools/delivery/delivery/labels.py` on `main`. It is the
  only file that fails, it came from #49, and no delivery stage may write it.
- **Question (Req 9):** `POST /api/v1/auth/service-token` stays routable in demo mode. It
  returns a `collabhub-internal` service token, but only to a caller holding a client secret.
  The code, and the plan's decision 11, read Req 9 ("the only token any public route returns
  is the viewer's") as being about browsers. The stricter reading would take `not_in_demo` on
  that route too. Today the Worker fetches its tokens there, so first check that it calls Auth
  in-cluster rather than through the ingress.
- **Finding 1** above: a wording fix in the plan's *Found while building*.
- **First real run** (acceptance, `preview:demo`): what the plan lists, plus Konva no-drag.
  After a workspace switch, the main pane keeps the old channel id and shows the not-found
  view, as on `main` (plan-reviewer-1).
- **Normal deploys:** `completeSignIn` now waits for `start()`'s `restore()` (a 401 on a
  first sign-in) before it exchanges the code. That adds one round trip, which e2e's 36
  journeys tolerate, and nothing else changes.

## Checked and sound

- `RequireUser(writes=True)` verifies first, so a bad token is still a 401 and the sensitive
  path still gives its 503. The 403 comes before the handler, so before visibility.
- Every write route in Req 6 takes `require_writer`; the walks pass. Logout is the one
  exemption, as D8 says.
- `/auth/viewer` checks the workspace against the viewer's own membership (no CH001). It never
  calls `sessions.issue`, so there is no refresh row and no cookie.
- Canvas: the viewer joins both rooms and hears everything. Its `peer_joined`, `peer_left` (on
  leave and on disconnect) and `awareness_update` are suppressed. `sync_update` is refused
  first.
- `session.ts`:
  - `readOnly` parses `roles` as an array, not through the string `claim`;
  - the demo `renew` goes through `renewViewer`;
  - the retry sits on `renewalTimer` and reads `activeWorkspaceId` when it fires;
  - a demo switch waits in the `spending` queue, and failing, keeps the session;
  - `completeSignIn` touches nothing in demo mode.
- `AwarenessClient` gates `send()`, so the join, heartbeat, `moveCursor`, `select` and the
  `peer_joined` answer all send nothing.
- `CanvasSync` drops local updates and `send` for a viewer.
- The paste and drop uploads live only in `MessageComposer`, which is hidden. No other
  `mark_read`, `thread/seen` or `mentions/seen` path is reachable by a viewer (grep of every
  emit and caller).
- The loader's viewer rows mirror `_read_markers` (top-level, sorted by id). `--force`
  truncates `users` and `channel_reads`, so a reload without `--demo` leaves no viewer behind.
- Chart, scripts and docs:
  - The chart's `ternary` renders a string in each of the four ConfigMaps.
  - `demo_helm_args` dies before anything is installed.
  - `preview_seed_demo` runs after `cmd_app`'s `--wait`, with the preview's `NAMESPACE` and
    `APP_ORIGIN`.
  - `seed.sh` runs the loader from the repo (`uv run --all-packages`), so `--demo` exists.
  - Docs 00, 01, 03, 06, the register, the ADR, the README and `.env.example` say what the
    code does.
- No test, helper or fixture was changed by the writer (`git diff --stat bd859f5 c015271`).
  Every changed file is in the file map, or is the runner's or Task 13's.
- Mutants 1, 2, 4–10 caught.
