# Test review — gh-50, round 1: changes_requested

The red is real almost everywhere: 22 integration, 24 Python unit, 27 Vitest and 3 `ChatLayout` tests fail for the planned reason, and the 11 load-failing files run their bodies against a one-line sketch. Two things stop approval: one session timing test no correct build can pass (critical, sketched), and `deploy.sh`'s wiring of the demo flag and the preview seeding has no test (major).

## Expectations

Written before the red report or any test was opened. From the issue, the plan, plan reviews 1–2
and `shared/security.py` as it stands (no `refuse_read_only`, no `require_writer`, no `writes` option).

**Shared rule (Task 1).** Today: `ImportError: cannot import name 'refuse_read_only'`. Vacuous: a
test asserting only 403 (not the literal detail); `roles[0] == "viewer"` build passing a `("member","viewer")`
test only if the fixture is viewer-first; a 401 test where the token is simply garbage (then role never read).
Wrong build: refusing after the handler, or only for `viewer`-only role lists. Must pin: "contains viewer".
Settings: `AttributeError: … 'demo_mode'`; vacuous = only default test, no `"1"`→True and `"0"`→False pair.

**Auth (Task 2).** Today 404 on `/auth/config` and `/auth/viewer`. Vacuous: six sign-in routes
"404 in demo mode" passing because the route is missing/params invalid (a login without `codeChallenge`
is a 400 today, so it must send a valid one and also prove the demo-off half is not 404); the
no-cookie test without a positive; `viewer_membership` unit tests where CollabHub is also oldest, or
`found[0]` is the oldest (two readings coincide); a tie test on one side only. The walk: wrong build
= a walk that lists no routes (empty set passes (b)); so it must assert the named routes are in the
walked set, assert a member is *not* refused (else a blanket 403 passes), and 403 detail literal.
Wrong build: viewer allowed on workspace-member writes; `viewer` added to `ROLES` (decision 9, green by
design). Role-before-visibility: viewer POST into a private channel = 403 and viewer GET = 404.

**Messaging/Canvas/Asset (Task 3).** Wrong builds: refusal applied on REST only, not sockets;
edit/delete refused with today's "Only the author…" 403 (so detail must be the read-only text);
`send_message` refused but still stored (count check); `mark_read` refused but marker moved; typing
relayed (needs anchor on a later member event); canvas viewer kept out of `doc:` room (viewer must
hear Grace's update); `peer_joined` suppressed for everyone (positive: Grace's still heard); leave vs
disconnect separately; awareness relayed. A walk helper that finds routes by a `RequireUser` instance
in the dependant tree (must also catch `Depends(require_user)` as the shared singleton).

**Seed, chart, scripts (Task 4).** Today: `TypeError … 'demo'`; `KeyError: 'DEMO_MODE'`; bash 127.
Vacuous: viewer rows asserted as "exist" without "only public / not private / not DM"; marker equal
to the newest message including a reply (reading coincides unless the fixture has a newer reply);
no-`--demo` half missing; chart tests asserting only the "on" half; scripts with `demo` asserted on
a fake that always records.

**SPA (Task 5).** Today `session.start is not a function`; missing import for `readOnly`.
Vacuous: renewal tests with `vi.waitFor` under fake timers; retry at 5000 with no 4999 side; a switch/renewal race
in only one order; `readonly` tests asserting absence only (the false half must show presence);
`Failed to resolve import` hides tests that only need existing things (bad if the file also holds
cases that don't need the module). Hidden controls selected by a selector that can never match
(absent trivially). App-level: demo tests must stub `/auth/refresh` so red is an assertion.

**Smoke (Task 6).** Written, not run; must collect, skip reasons literal, positive checks present.

**Departures to expect:** none planned; the dropped BDD scenario is recorded in the plan.

## What ran

Docker was reachable. Every command from the worktree root.

- `uv run pytest` on the shared, four `demo_setting`, `viewer_workspace`, `test_routes`, `test_demo_chart`, `test_demo_scripts` files: `test_read_only.py` and `test_viewer_workspace.py` fail at load (`ImportError: is_read_only` / `viewer_membership`, right — every test in each needs it); the rest: 24 failed, 4 passed (the 4 are `testkit.routes`' own, green by design). Reds match the report: `AttributeError … 'demo_mode'`, `KeyError: 'DEMO_MODE'`, `demo_helm_args: command not found`.
- Integration (auth `test_demo_mode` + `test_read_only`, messaging, canvas, asset `test_read_only`): **22 failed, 2 passed, 6 errors**. Passes are the two by-design pins (decision 9, logout). The 6 errors are `ImportError: cannot import name 'VIEWER'` in the `viewer_rows` fixture, as planned. Every failure line matches *Observed red*. Existing `canvas test_documents` + `asset test_uploads` still pass (32).
- Vitest, the five existing/new files: 27 failed, 75 passed — as reported. Eleven `*.readonly.test.tsx` files fail at load (`Failed to resolve import …/lib/auth/readOnly`); valid, every test in each renders under that context. Plus `ChatLayout.readonly` 3 failed on assertions.
- Typecheck: 42 `error TS` lines (the report says 47); all are the missing pieces the tests import or assert on. Not a defect.
- `tests/smoke` collects 8; `tests/bdd --generate-missing` prints no stub (36 collected); `testkit` unit files `test_smoke_script`, `test_journeys`, `test_plugin`, `test_routes`: 36 passed.
- `tools/seed` tests: **could not run** — `ModuleNotFoundError: No module named 'seed'`, and `uv run --all-packages` is refused here. Unverified by running (see finding 3).

**Sketches** (frontend only, `build/sketch/`, cleaned):
1. `readOnly.ts` alone → the 11 load-failing files run their bodies: 17 fail on the feature's missing behaviour, 3 "present for a writer" halves pass (`useMarkRead`, `useAwareness`, `DesignEditor` Delete-contrast). `MemberPanel`'s `Found multiple elements … "Remove"` is thrown by the `queryByRole` in the *absent* half, so it is a red, not a broken fixture.
2. Correct `session.ts`/`api.ts` (viewer start, renewal and retry on `renewalTimer`, spending queue) → `session.test.ts`: 41 passed, **1 failed: `a failed viewer renewal keeps the session and retries after 5000ms`** (`expected … length of 2 but got 3` at line 502). The same test with the advances changed to 4 998 / 3 ms went green. See finding 1.
3. Wrong builds, `session.test.ts -t "demo mode"`: switch not waiting for the in-flight renewal → only `a switch requested during a viewer renewal…` red; renewal that doesn't join an in-flight switch → only `a renewal firing during a viewer switch…` red; retry on its own timer → only `a successful switch cancels a pending retry` red. Each is caught by exactly the test written for it.
4. Correct-ish `App.tsx` (start, `/` → general, banner, sign-in/callback/settings/mentions redirects) → `App.demo.test.tsx`: first load, `/sign-in`, three deep links and the three banner cases green; `/settings`, `/mentions` and `callback` stayed red only because my sketch left the Mentions link and composer in place.

Integration tests were **reasoned, not sketched** (a sketch means building Auth, Messaging and Canvas handlers). Their reds are the unbuilt behaviour (observed above), and each negative is anchored on a member's event or a row count.

## Coverage

| Plan test or expectation | Test as written | Outcome |
|---|---|---|
| Task 1 rule: detail literal, set test, other roles, HTTP, GET, 401 first | `shared test_read_only.py` (7) | present — sound |
| `demo_mode` default and `1`/`0` ×4 | `test_demo_setting.py` ×4 | present |
| `viewer_membership` ×4 | `test_viewer_workspace.py` | present; Alpha older than CollabHub, mixed order, id tie both ways |
| `/auth/config`, six dark routes (+positive), malformed → 404, `/auth/viewer` ×8 | `test_demo_mode.py` | present. Not tested: viewer user row missing → 404 (decision 12) |
| Walks: auth, messaging (14 named), canvas, asset | four `test_read_only.py` | present; walk lists named routes, member control, literal detail |
| Role before visibility; send/edit/delete/mark_read/typing | messaging `test_read_only.py` | present |
| Canvas sync, join, leave, disconnect, awareness, two tabs | canvas `test_read_only.py` | present |
| `testkit.routes` + its own test | present |
| Loader `--demo` ×4 | `test_load.py` | present; departure 2 (no tester identity) accepted |
| Chart ×2 | `test_demo_chart.py` | present |
| Scripts: helpers | `test_demo_scripts.py` | present — **but `deploy.sh`'s use of them is untested (finding 2)** |
| Session ×11 | `session.test.ts` | present; one cannot pass (finding 1) |
| App journey ×9 | `App.demo.test.tsx` | present |
| readonly files, actionRules, ReactionBar, canvasSync | present |
| Smoke pack | `tests/smoke/*`, `chat_page.py` | present, collects; not run (by design) |

## Findings

### 1. The 5 000 ms retry test cannot pass against a correct build — critical
**Where:** `lib/auth/session.test.ts › demo mode › a failed viewer renewal keeps the session and retries after 5000ms` (lines ~485–510) · **Checked:** sketched a correct `session.ts` (retry `setTimeout(5000)` on `renewalTimer`, set when the failure is handled); ran the file twice — 41 passed, this test failed at `expect(viewerCalls()).toHaveLength(2)` after `advanceTimersByTimeAsync(4_999)` (got 3). With the advances changed to 4 998 then 3 it passed.
The test advances `RENEWAL_MS + 1` to fire the renewal, then waits on the *real* clock for the 500. The fake clock is at 840 000 or 840 001 when the failure lands, which the test cannot control; with a retry due 5 000 ms after the failure, the "instant before" step of 4 999 lands on 845 000, the due time, and the retry fires early. So a correct 5 000 ms retry fails here, and the code-writer would be pushed into a longer delay or a flaky test. **Fix:** make the failure's fake time known — advance exactly `RENEWAL_MS` (the timer fires at 840 000 and the clock stops there), wait on the real clock for the second request, then advance 4 999 (nothing) and 1 (one request). Do the same check wherever a boundary is measured from a point the test doesn't hold fixed.

### 2. `deploy.sh`'s use of `demo_helm_args` and `preview_seed_demo` has no test — major
**Where:** `testkit/tests/unit/test_demo_scripts.py` · **Checked:** read it and `scripts/deploy.sh` (`cmd_app`, `cmd_preview_up`); existing `test_preview_script.py` never reaches either.
Req 1 says `deploy.sh` sets `demo.enabled=true` for `app`, `up` and `preview up`; Req 14 says `preview up` seeds with `--demo`. Every test here calls the helper functions directly. A build that defines `demo_helm_args` and `preview_seed_demo` and never calls them from `cmd_app` / `cmd_preview_up` passes all 14 cases, and a demo deploy would run with `DEMO_MODE` off. The plan's *What no test covers* names only `seed.sh --demo`, not this. **Fix:** a test that runs `scripts/deploy.sh app` with fakes for `helm`, `kubectl`, `docker`, `curl` on `PATH` (the `FAKE_*` pattern of `test_preview_script.py`) and asserts the recorded `helm upgrade` argv holds `--set demo.enabled=true` with `DEMO_MODE=1` and not without; and for `preview up`, a way to see that `preview_seed_demo` runs after `cmd_app` (a sourced-function override recording order, or the fake `SEED_SH` reached through the real command). If the preview half cannot be driven without a cluster, say so in the report and cover `cmd_app` fully.

### 3. The loader's `--demo` tests were never run — minor, unverified
**Where:** `tools/seed/tests/integration/test_load.py` (4 new) · **Checked:** read against `pkg` and `load.py`'s inserts; `seed` isn't importable here and `--all-packages` is refused to me too. By reading they fail with `TypeError … 'demo'`, assert the planned rows, and each has its positive half. The marker test is sound (`messages[1]`'s channel is `architecture`, newest message a reply, expected `root.id`; `random` has no messages; the DM's marker absent; count 2). Departure 2 is accepted: the loader writes no `external_identities` for anyone, so the `.invalid` check is the positive. The code-writer's first real run of `tools/seed` tests is where these are confirmed.

### 4. Not a finding, noted — an existing test changed
`session.test.ts › resumes a session from the refresh cookie` now expects `readOnly: false`. It adds a field the plan's `Session.readOnly` requires; nothing is loosened. It is red until Task 11, as it must be.

## Left for later stages

- **Code-writer:** finding 3 — run `tools/seed`'s four tests when the loader is built; they are unverified at red.
- **Code-writer:** the walks will also demand `require_writer` on any non-GET `require_user` route not named in the issue (e.g. an Asset delete): that is the intent (Req 6 "every user write route"), but expect it.
- **Minor:** `/auth/viewer` with no viewer row, or a malformed body (decision 12) has no test; `leave_channel` as a viewer is not exercised; the report says 47 type errors, I count 42 lines — all from missing pieces.
- **Code-writer:** the three socket negatives sleep 0.5 s so that events from two connections are ordered; anchored on a positive event, so sound, but do not shorten them.

## Checked and sound

- Every red I ran is the behaviour missing, by the first line of the failure; no typo, wrong path, or selector that cannot match (the readonly files' present-halves pass in the sketch).
- Shared rule tests: viewer-first and viewer-last role lists, forged-signature viewer token is 401 not 403, GET with the same token is 200 with the write refused on the same app.
- Auth: the dark routes are tested with demo off as the positive, a valid 43-char challenge, and the malformed login (decision 11); no-cookie test has a real sign-in's cookie as positive; `viewer_rows` puts the oldest workspace (Beta) outside the viewer's memberships and CollabHub newer than Alpha.
- Walks: each asserts the named routes are in the walked set (an empty walk fails), the member is not given the read-only detail (a blanket 403 fails), and the exemption is exactly logout.
- Messaging/Canvas sockets: the edit/delete test tells the role's refusal from today's `Only the author…` by detail; send checks row count and a member's positive; presence tests join the viewers first and anchor on Grace's later event; the viewer is shown to receive Grace's update.
- Session ordering tests: the held-request deferred sits on the renewal (`asked === 1`), and each wrong build (switch past renewal, renewal not joining, separate retry timer) is red in exactly its own test.
- No file outside the plan's map changed; `tools/delivery/` and `.claude/` untouched; no production code written.
