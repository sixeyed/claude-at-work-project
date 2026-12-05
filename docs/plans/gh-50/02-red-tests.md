# Red tests — gh-50, round 1

TDD, as the plan recommends. Every RED task (1–6) is written: unit, integration, Vitest and the
smoke pack's mode-aware changes. Each new test that needs the demo feature fails today for the
reason the plan gives. A few are green by design (positive halves, decision 9's pin, the
`testkit.routes` self-check, `demo off` App test) and are marked so. **One layer could not be run:
`tools/seed`'s integration tests** (see *Seed*).

## Baseline

| File changed | Before | After |
|---|---|---|
| `lib/auth/session.test.ts` | 31 passed | 30 passed, 12 failed (11 new + `resumes a session…`, which now expects `readOnly: false`) |
| `channels/actionRules.test.ts` | 7 passed | 7 passed, 1 new failing |
| `channels/ReactionBar.test.tsx` | 5 passed | 5 passed, 1 new failing |
| `canvas/canvasSync.test.ts` | 29 passed | 29 passed, 5 new: 3 pass (readOnly false halves, relay), 2 fail |
| `canvas/…/integration/conftest.py`, `asset/…/conftest.py` (an `app_settings` fixture; `client` now uses it) | — | `canvas test_documents.py` + `asset test_uploads.py`: 32 passed, as before |
| `tests/smoke/*`, `tests/bdd/pages/chat_page.py` | — | collect: 8 smoke tests; BDD 36 collected, every step binds |
| `test/api.ts`, `test/factories.ts` | — | helpers only; no existing test changed by them (session test above is the one exception) |

Frontend run: `session.test.ts` + `actionRules` + `ReactionBar` + `canvasSync` → 16 failed | 74 passed.

## Tests

Observed red is the first line of the failure as printed. `LOAD` = the file fails to load because
every test in it needs `lib/auth/readOnly` (valid: each renders under `ReadOnlyContext`).

| File · test | Layer | Task | Proves | Expected red | Observed red | Match |
|---|---|---|---|---|---|---|
| `shared/unit/test_read_only.py` (7 tests, all) | unit | 1 | 403 + literal detail, set test, other roles, `require_writer` over HTTP, GET still allowed, 401 before role | `ImportError: refuse_read_only` | `ImportError: cannot import name 'is_read_only' from 'shared.security'` (the first of the three names) | yes |
| `{auth,messaging,canvas,asset}/unit/test_demo_setting.py` ×2 each | unit | 1 | default false; `DEMO_MODE=1/0` | `AttributeError … 'demo_mode'` | `AttributeError: 'Settings' object has no attribute 'demo_mode'` (8 tests) | yes |
| `auth/unit/test_viewer_workspace.py` (4) | unit | 2 | CollabHub by name; oldest else; id tie-break; `[]` → None | `ImportError: viewer_membership` | `ImportError: cannot import name 'viewer_membership' from 'auth.identities'` | yes |
| `auth/integration/test_demo_mode.py::test_config_says_demo_mode_in_both_modes` | integ | 2 | `/auth/config` in both modes | 404 ≠ 200 | `assert 404 == 200` (`{"type":…/not-found…,"instance":"/api/v1/auth/config"}`) | yes |
| …`::test_each_sign_in_route_is_404_in_demo_mode…[login, callback, token, refresh, switch-workspace, logout]` | integ | 2 | each dark with demo on; answers with it off (positive half) | demo-on half ≠ 404 | `AssertionError: (302, '')` ×2 (login, callback); `(401, '{"type":…/unauthorized…')` ×4 | yes |
| …`::test_a_malformed_request_to_a_dark_route_is_still_404` | integ | 2 | decision 11: gate before params | 400 ≠ 404 | `assert 400 == 404` | yes |
| …`::test_the_viewer_route_is_404…`, `test_a_bare_viewer_request…`, `test_a_named_workspace…`, `test_a_workspace_the_viewer_is_not_in…`, `test_the_viewer_route_sets_no_cookie`, `test_a_viewer_token_verifies_on_userinfo` (6) | integ | 2 | the viewer route, its claims, 404 detail, no cookie (with a Dex sign-in's cookie as positive), userinfo | setup `ImportError` | `ImportError: cannot import name 'VIEWER' from 'auth.identities'` (ERROR at setup) | yes |
| …`::test_viewer_is_not_a_grantable_role` | integ | 2 | decision 9 | **green at red, by design** | passed | yes |
| `auth/integration/test_read_only.py::test_every_user_write_route_refuses_a_viewer` | integ | 2 | the walk | `PATCH /users/me` 404/200 ≠ 403 | `AssertionError: assert ['PATCH /api/…r_id} -> 403'] == []` (routes answer 403 with another detail, or 200/422) | yes (see Departures 3) |
| …`::test_a_viewer_may_log_out` | integ | 2 | decision 8 | **green at red, by design** | passed | yes |
| `testkit/unit/test_routes.py` (4) | unit | 3 | the walk's finder | **green by design** | 4 passed | yes |
| `messaging/integration/test_read_only.py::test_every_user_write_route_refuses_a_viewer` | integ | 3 | walk; the 14 named routes are found | first route 400/404 ≠ 403 | `AssertionError: assert ['POST /api/v… -> 404', …] == []` — all 14 `POST /api/v1/channels -> 400`, `DELETE … -> 404`, … | yes |
| …`::test_a_viewer_write_to_a_private_channel_is_403_and_a_read_is_404` | integ | 3 | role before visibility | 404 ≠ 403 | `assert 404 == 403` (`detail: "No such channel."`) | yes |
| …`::test_a_viewer_send_is_refused_and_nothing_is_stored` | integ | 3 | send refused, 0 rows, a member's send lands | ok ack | `assert True is False` (`{'ok': True, 'data': {…'authorId': '00000000-0000-7000-8000-00000000d3e0'…}}`) | yes |
| …`::test_a_viewer_cannot_edit_or_delete` | integ | 3 | read-only detail on edit and delete | detail differs | `assert 'Only the aut…it a message.' == 'This demo is read-only.'` | yes |
| …`::test_a_viewer_mark_read_is_refused_and_moves_no_marker` | integ | 3 | ack 403; no viewer row; a member's lands | ok ack | `assert True is False` (`{'ok': True}`) | yes |
| …`::test_a_viewers_typing_is_dropped…` | integ | 3 | viewer's `user_typing` never reaches Ada | the viewer's arrives | `assert '00000000-0000-7000-8000-00000000d3e0' not in ['00000000-…d3e0', '11587149-…']` | yes |
| `canvas/integration/test_read_only.py::test_every_user_write_route_refuses_a_viewer` | integ | 3 | walk | 201/400 ≠ 403 | `AssertionError: assert ['POST /api/v…t_id} -> 400'] == []` (`POST /documents -> 201`) | yes |
| …`::test_a_viewer_joins_and_syncs_but_its_update_is_refused` | integ | 3 | join + sync ok; `sync_update` 403; rows unchanged; Ada gets only Grace's; viewer gets Grace's | ok ack | `AssertionError: {'ok': True}` | yes |
| …`::test_a_viewer_join_tells_no_one_and_a_members_does` | integ | 3 | no `peer_joined` | the viewer's `peer_joined` | `assert ('peer_joined', …d3e0 viewer…) == ('peer_joined', …Grace…)` | yes |
| …`::test_a_viewer_leaving_or_disconnecting_tells_no_one` | integ | 3 | no `peer_left` | the viewer's `peer_left` | `assert ('peer_left', …viewer…) == ('peer_left', …Grace…)` | yes |
| …`::test_a_viewer_hears_awareness_but_sends_none` | integ | 3 | cursor heard, none sent | relayed | `assert ('awareness_update', …'viewer'…) == (… 'b' …)` | yes |
| …`::test_two_viewer_tabs_never_see_each_other` | integ | 3 | tab B invisible | B's events arrive | `assert ('peer_joined', …viewer…) == ('peer_joined', …Grace…)` | yes |
| `asset/integration/test_read_only.py::test_every_user_write_route_refuses_a_viewer` | integ | 3 | walk (both routes found, no internal route) | 400/404 ≠ 403 | `AssertionError: assert ['POST /api/v…', '… confirm -> 404'] == []` (`upload-url -> 400`) | yes |
| `tools/seed/…/test_load.py` 4 new | integ | 4 | loader's `--demo` rows | `TypeError: load() got an unexpected keyword argument 'demo'` | **not run** (see Seed) | unverified |
| `testkit/unit/test_demo_chart.py` ×2 | unit | 4 | ConfigMap `DEMO_MODE`, off and on; worker none | `KeyError: 'DEMO_MODE'` | `KeyError: 'DEMO_MODE'` | yes |
| `testkit/unit/test_demo_scripts.py` 14 cases | unit | 4 | helm flag, off values, bad value, seeding | `command not found` (127) | `AssertionError: missing: /bin/bash: line 1: demo_helm_args: command not found` / `…preview_seed_demo…` | yes |
| `session.test.ts`: 11 new `demo mode` tests | Vitest | 5 | the demo session | `TypeError: session.start is not a function` | `TypeError: session.start is not a function` (all 11) | yes |
| `session.test.ts::resumes a session from the refresh cookie` (existing, now `readOnly: false`) | Vitest | 5 | the token's `roles` claim | — | `AssertionError: expected { …(4) } to deeply equal { …(5) }` (`readOnly` missing) | departure 1 |
| `App.demo.test.tsx` 12 cases (11 fail) | Vitest | 5 | the journey | lands on `/sign-in` | `AssertionError: expected '/sign-in' to be '/c/channel-general'` (route-based ones); for the deep-link ones the first `findBy…` times out the same way | yes |
| …`demo off: root is Pick a channel…` | Vitest | 5 | positive | **green by design** | passed | yes |
| `ChatLayout.readonly` 3 | Vitest | 5 | banner; hidden controls; kept ones; no `mentions/count` | controls present | `expect(element).not.toBeInTheDocument()` (the first control still there); the third: a count request recorded for the viewer | yes |
| `ReactionBar` read-only | Vitest | 5 | counts as text | buttons present | `expected [ <button …>, … ] to have a length of +0 but got 2` | yes |
| `actionRules` read-only | Vitest | 5 | `['reply','link']` | the full list | `expected [ 'react', 'reply', 'link', …(2) ] to deeply equal [ 'reply', 'link' ]` | yes |
| `canvasSync` read-only: `readOnly true` handshake + edit | Vitest | 5 | no `sync_update` | emitted | `expected [ …(1) ] to have a length of +0 but got 1` (2 tests) | yes |
| `canvasSync` read-only: `readOnly false` ×2, relay test | Vitest | 5 | positives | **green by design** | passed | yes |
| `ChannelHeader`, `MemberPanel`, `DirectMessageList`, `ChannelView`, `useMarkRead`, `useMarkThreadSeen`, `DesignsPage`, `DesignView`, `DesignEditor`, `useAwareness`, `PresenceBar` `.readonly.test.tsx` | Vitest | 5 | each hidden control / silent write | LOAD | `Failed to resolve import "../../lib/auth/readOnly" from "src/features/…"` (11 files) | yes |
| `tests/smoke` (`demo_mode` fixture; 2 new tests; skips) | smoke | 6 | the mode-aware pack | written, not run | `uv run pytest tests/smoke --collect-only -p smoke.fixtures` → 8 collected | n/a |

## Types

`npm --prefix src/frontend run typecheck` — 47 errors, all the missing pieces the tests import or
assert on, nothing else: `TS2307 Cannot find module '../../lib/auth/readOnly'` (11 files);
`TS2305 … no exported member 'AuthConfig'` (`test/api.ts`); `TS2353 'readOnly' does not exist in
type 'Session'` (`test/factories.ts`, `ChatLayout.readonly`); `TS2339 Property 'start' / 'inDemoMode'
does not exist on typeof session`, `Property 'readOnly' does not exist on type 'Session'`
(`session.test.ts`); `TS2339 … 'readOnly' … 'CanvasStageProps'` (`DesignEditor.readonly`);
`TS2554 Expected 4 arguments, but got 5` (`canvasSync.test.ts`, the `{ readOnly }` option);
`TS2322 … 'readOnly' not assignable` (`ReactionBar.test.tsx`); `TS2353 … 'readOnly' … 'Viewer'`
(`actionRules.test.ts`).

## BDD

No scenario is added (plan decision 30). `uv run pytest tests/bdd --collect-only -q` → 36 collected;
`--generate-missing` prints no stub, so every step still binds. `tests/bdd/pages/chat_page.py` gains
`channel_header_name()` and `demo_banner_visible()` (reads `data-testid="demo-banner"`); nothing else
there changed.

## Seed — what could not be run

`tools/seed/tests` import the `seed` package, which `uv run pytest` does not install in this worktree
(`ModuleNotFoundError: No module named 'seed'`, for the existing unit tests as well); `uv run
--all-packages pytest` (what `scripts/seed.sh` uses) and `--package seed` are not permitted commands
here. So the four new tests in `test_load.py` are **unrun**: ruff passes, and by reading
`seed/load.py` each fails at red — `load()` has no `demo` parameter, so the first `load(…, demo=True)`
raises `TypeError: load() got an unexpected keyword argument 'demo'`. The test-reviewer needs the
seed package synced to confirm. Queries were checked against the loader's inserts and the bible
fixture (12 public channels; `random` has no messages; `dm-cody-cora` has one).

## Departures from the plan

1. **An existing test changed.** `session.test.ts › resumes a session from the refresh cookie` now
   expects `readOnly: false` in the session (`toEqual` would fail at green otherwise). Red-side work
   by the plan's own rule; the plan didn't name it.
2. **Seed: no "testers still have an identity".** Task 4 asks the viewer test to show "no
   `external_identities` row for its id **while the testers still have theirs**". The loader writes
   *no* `external_identities` row for anyone (testers link on first Dex sign-in), so that positive
   half cannot exist. The test asserts no row for the viewer, and as its positive pins decision 10's
   other half instead: the viewer's email is `viewer@demo.invalid` and it is the only `.invalid`
   address in `users`. It fails a build that gives the viewer an identity row or a real address.
3. **Auth's walk, and the plan's first-route red.** The plan expects `PATCH /users/me → 404 ≠ 403`;
   it is a 200 for the signed-in user (the walk sends `{}`). The walk collects every route's status
   instead of stopping at the first, so the observed red is a list, not one line. Same for the other
   walks.
4. **`testkit.routes` flattens included routers with `fastapi.routing.iter_route_contexts`.** This
   FastAPI keeps an included router as one lazy `_IncludedRouter` in `app.routes`; walking `app.routes`
   found nothing. (A probe test found this; it is deleted.) The helper also exports `VIEWER_USER_ID`,
   the plan's literal, so the three walks and Messaging's sockets share one copy.
5. **`useMarkRead.readonly.test.tsx`, not `.ts`** — it renders a probe component. Likewise
   `useMarkThreadSeen` and `useAwareness` are read through probes under `ReadOnlyContext`, since
   `renderHookWithProviders` has no hook for an extra provider.
6. **`ChatLayout.readonly` flips `current.readOnly`, not a provider**: `ChatLayout` *offers* the
   context (Task 11), so it cannot be wrapped in one.
7. **`ChannelView.readonly`'s "no typing" is the composer's absence**: with no composer there is no
   keystroke; the test pins the false half (typing is emitted) and that the viewer's socket sends
   none. It also pins no `Reply` box in the thread.
8. **Added**: `canvasSync` relay-and-answer-step1 test (the read-only provider still joins, answers
   `sync_step1`, applies relays); `ChatLayout.readonly` "keeps what a viewer can use" (switcher,
   Search, Designs, the name as text without a link — decisions 24, 25); `PresenceBar.readonly`
   "empty strip"; `DesignEditor.readonly` draw/place-text and a Delete contrast; `session` "a refused
   switch keeps the old session" (decision 18) and `a malformed request to a dark route` (decision 11).
9. **Dropped**: none. **Plan's `…sets_no_cookie` positive**: kept — a real Dex sign-in on the demo-off
   app returns a refresh cookie.
10. **`test_a_viewer_leaving…`** sleeps 0.5 s after the disconnect before Grace's leave, and the
    `typing`/awareness tests sleep 0.5 s between the viewer's event and Grace's, because events from
    two connections have no order the test can rely on; each negative is anchored on Grace's event
    arriving first.

## Picked up from earlier reviews

`plan-reviewer-2` finding 1 (the held request in `a_switch_requested_during_a_viewer_renewal…`): the
holding handler is installed **after `start()` resolves** and holds its *first* request, which is the
renewal's (`asked === 1`); `start()`'s own request is answered by `answerViewers()` before. Both
orders of 18a assert the exact request bodies in order, so a held first request cannot be mistaken.
Round 1's items for tests (4: the viewer receives Grace's update — asserted; 5/24a: the acceptance
pass expects idle peers' cursors only at a heartbeat — nothing for the tests to pin; 6: callback test;
7: baseline, no-cookie, no identity) are in place.

## For the code-writer

- **Names the tests import**: `lib/auth/readOnly.ts` → `ReadOnlyContext` (default `false`),
  `useReadOnly()`; `lib/auth/api.ts` → `AuthConfig`; `session.ts` → `start`, `inDemoMode`,
  `Session.readOnly`; Python `auth.identities.{VIEWER, VIEWER_USER_ID, VIEWER_DISPLAY_NAME,
  VIEWER_EMAIL, viewer_membership}`, `shared.security.{is_read_only, refuse_read_only, require_writer}`.
- **Viewer id** `00000000-0000-7000-8000-00000000d3e0`; display name `Demo viewer`; email
  `viewer@demo.invalid` (the seed test asserts it).
- **`/auth/viewer` takes `{}` or no body** (the SPA sends `{}`; the test posts bodiless once). Demo-off
  and a not-member are 404; the `detail` for a not-member is exactly `No such workspace.`.
- **Socket refusals ack `{"ok": false, "problem": {"status": 403, "detail": "This demo is read-only."}}`**.
  `send_message`, `edit_message`, `delete_message`, `mark_read` — the role beats Messaging's own
  non-author 403 (the edit test tells them apart by detail). Canvas's `sync_update` likewise.
- **A viewer's `sync_step1` is still sent by the SPA** (`CanvasSync` read-only): it is how it receives
  the design; only `sync_update` is suppressed — including the handshake's delete-set diff. The test
  also expects `join_document` unchanged.
- **Presence**: the viewer's `peer_joined`/`peer_left`/awareness reach nobody; it still receives every
  event. Joins to `presence:{id}` and `doc:{id}` stay (it must hear).
- **The SPA** — `App` reads `/auth/config` before anything; the default stub says demo off, so the ~40
  App suites keep passing. `data-testid="demo-banner"` is the smoke pack's; the Vitest tests find the
  banner by its text `A read-only demo of CollabHub.`.
- **Timing the session tests assume** (900 s token): renewal at 840 000 ms; retry 5 000 ms after the
  failure; a failed first token stays `loading`; the retry is set on `renewalTimer`; `start()` need not
  resolve while the first token is failing (the test does not await it).
- **Auth walk exemption**: only `POST /api/v1/auth/logout`; any other new `require_user` write route is
  walked.
- `ChatLayout` with `readOnly`: workspace menu, channels, Search, Designs stay; the user panel's name
  is plain text.

## Review responses

Round 2, answering `reviews/test-reviewer-1.md`.

1. **Fixed — the 5 000 ms retry test.** `session.test.ts › a failed viewer renewal keeps the session and
   retries after 5000ms` now advances exactly `RENEWAL_MS` (840 000), so the timer fires and the clock stops
   there; the failure lands at a known fake instant, and the retry's due time is 845 000. Then 4 999 → no
   request, then 1 → the retry. (It was `RENEWAL_MS + 1`, then 4 999 and 2, which a correct 5 000 ms retry
   fires early.) Checked the other boundary tests in the file: the first-token retry starts at fake time 0
   (the clock only moves in the test's own advances), so its 4 999/1 pair is already exact; the renewal
   test's `RENEWAL_MS - 1` then `+2` brackets 840 000. The test still fails at red with
   `TypeError: session.start is not a function` (12 failed, 30 passed in the file, as before). I could not
   sketch a correct `session.ts` against it in this pass; the reviewer's own sketch (retry on `renewalTimer`
   set when the failure is handled) is the reading it was written to.
2. **Fixed — `deploy.sh`'s use of the helpers.** `testkit/tests/unit/test_demo_scripts.py` gains four
   tests that run the real `scripts/deploy.sh` under `/bin/bash` with a `PATH` of fakes (`helm`, `kubectl`,
   `docker`, `curl`, `k3d`, a trimmed `cloudflared`) that log every call into one file, and `SEED_SH` as a
   fake that logs too:
   - `test_deploy_app_sets_demo_enabled_only_when_DEMO_MODE_is_on` — `deploy.sh app` twice; each run has
     exactly one `helm upgrade --install collabhub`; without the switch no `demo.enabled`, with `DEMO_MODE=1`
     `--set demo.enabled=true`. Wrong build it fails: helpers defined but not called from `cmd_app`.
     Red: `assert '--set demo.enabled=true' in 'helm … upgrade --install collabhub …'`.
   - `test_deploy_app_refuses_a_bad_DEMO_MODE_before_installing` — `DEMO_MODE=yes` exits non-zero naming
     `DEMO_MODE`, no `helm upgrade`. Red: `assert 0 != 0` (it installs today).
   - `test_preview_up_seeds_with_demo_after_the_app_is_installed` — the real `preview up` through the fake
     tunnel: the last app `helm upgrade` has the flag, then exactly one `seed.sh --target k3d --demo --force`,
     after it in the call log. Wrong builds: seeding never called, called before the app release, or the flag
     not passed in a preview. Red: the same missing `--set demo.enabled=true`.
   - `test_an_ordinary_preview_up_installs_the_app_and_does_not_seed` — **green at red, by design**: the
     positive (the app release installed, no flag) is in the test, and the demo test above is its
     contrast. It fails a build that seeds without `DEMO_MODE`.
   The preview half could be driven after all: it needs only fakes, `nohup` and `ps` from the real system
   (the tunnel-liveness check reads `ps`). Output goes to files, not pipes, and `preview down` is run in a
   `finally` to stop the fake tunnels.
3. **Left for the code-writer** (minor, unverified at red): the four `tools/seed` loader tests still could
   not be run here; the first real run is the code-writer's.
4. Not a finding — noted; no change.

Re-run: `test_demo_scripts.py` → 17 failed, 1 passed (the by-design one), each of the four new tests as
above. Existing `test_preview_script.py` is untouched.
