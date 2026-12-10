# Test review — gh-52, round 1: changes_requested

The red is real: every new test I ran fails for the reason the plan and the report give, and the tests are
careful, with positives beside nearly every guard. One major gap: the issue's own numbers for Req 12 (retries
2, 4, 8 s) and Req 13 (one minute) are never pinned on the path production uses (`Timings()` defaults), so a
build with other values passes every test. Fix that with one small test and this is an approval.

## Expectations
*(Written before the red report or any test file was opened.)*

**Auth `act-as` (unit + integration).** Today: `ImportError act_as_membership` for the unit file; every integration request is 404 `Not Found`. Vacuous: a refusal test that gets the bare 404 of a missing route (must assert detail `No such member.`); the demo-off 404 with no demo-on positive; "403 without scope" passing as 404. Clauses: 15 minutes (`exp-iat==900`), person's real role, workspace from body into `wsp`, viewer by id and by role, deleted user. Wrong builds: always 404; mint a `viewer`-role token; ignore workspace and use any membership; log the token; check demo mode after auth.

**R1 timeout.** Today: `ModuleNotFoundError shared.cache`; the per-service tests see ~5 s so `elapsed < 3` fails. Vacuous: a silent-socket helper that refuses connection (fails fast and passes today); a test that passes in 0 s because the stub never reads Redis. Must have the 200/503/null-cycleId positive. Wrong builds: timeout only on connect, or only socket; retries enabled (11 s).

**Replay rules (unit).** Today: ModuleNotFound `seed.replay`. Vacuous: cap tested with one gap; scale asserted against implementation formula; `>=` cutoff on one side; reactions bounds with real random; fake clocks where `NaN` advance. Wrong builds: cap after scaling; strict cutoff; shares replies not excluded; a link mapped to seed id not server id; `#general` instead of target's channel; unmapped reply not top-level; tokens renewed at expiry not -60 s; retries with wrong delays or 4 attempts counted wrong; unknown outcome retried for creates; drawings blocking posts; late message sleeping a negative or skipping; reset not first.

**Integration replay.** Vacuous: assertions on the fake writer or local state; no WARNING for skip; viewer socket not truly receiving. Needs a real Messaging/Canvas.

**Chart/bash.** Vacuous: renders pass because the whole component is absent (negative with no positive), `act_as_not_routed` pinned at red by design. Wrong builds: `components.demo` rendered with only one switch; client `demo` holding extra scopes; RollingUpdate; policy with otel egress.

---

## What ran
- `uv run pytest` on auth `test_act_as.py` (integration), `test_r1_unreachable.py`, messaging/canvas/asset
  `test_r1_silent.py`, seed `test_reset.py`: 12 new tests failed, 25 existing passed. Reds: `assert 404 == 200`
  / `404 == 401` / detail `None != 'No such member.'` (act-as ×5); `5.01…–5.06 < 3` (6 R1 tests, positive status
  asserted first and holding, so it is the timeout that fails); `AttributeError: … no attribute 'cycle_id'`.
- Unit: `auth/tests/unit/test_act_as.py` 3 × `ImportError act_as_membership`; `shared/test_cache_client.py`
  `ModuleNotFoundError shared.cache`; seed unit files `test_replay_{plan,runner,status,text,tokens,writer}`
  collection `ModuleNotFoundError seed.replay`, others (`designs`, `command`, `reset_environ`, `load_members`)
  fail as the report says; testkit chart ×8, build ×3, demo_scripts ×3, dockerfiles `[demo]` fail as reported;
  `test_act_as_is_not_routed` (chart) passes by design; 19 other tests in those files pass.
- `uv run pytest tests/smoke --collect-only -q -p smoke.fixtures`: 10 collected.
- No TypeScript touched; typecheck not rerun. No BDD change.
- **No sketch run.** `sketch.sh` copies only the SPA and `src/services/<name>`; `tools/seed` can't be copied, and
  the replay is not a service. I walked each runner/plan/text test against a correct build and against the wrong
  builds in *Expectations* by hand instead — those walk-throughs are **unverified by running**. Nothing in the
  findings below depends on a sketch.

## Coverage
| Plan test or expectation | Test as written | Outcome |
|---|---|---|
| Task 1 unit (3) and integration (5) | all present; bare-404 asserts no `detail` (plan said `Not Found` — Auth's stock 404 has none) | present; departure sound, recorded |
| Task 2 `cache_client` + 6 silent-R1 tests | present; helper `testkit.silent` added as planned | present |
| Task 3 plan/text/tokens/runner/writer/status/designs/command/environ | every named test present, plus `loaded_members`, `plan_cycle`, join-skip, status-nulls | present (+ added, recorded) |
| Task 4 five cycle tests + `cycle_id` | present | present |
| Task 5 chart ×9, build ×3, scripts, dockerfile, smoke | present | present |
| Req 12 "2, 4, 8 s" as used by the runner | only `with_retries`'s own default is pinned | **gap — finding 1** |
| Req 13 "one minute" | `end_pause` pinned only at FAST values | **gap — finding 1** |

## Findings

### 1. The production values of Req 12 and Req 13 are pinned nowhere — major
**Where:** `test_replay_runner.py`, `test_replay_plan.py` · **Checked:** read; grep for `Timings()` / `end_pause` / `retry_delays`.
`run_cycle` and `draw` retry with `timings.retry_delays`, and wait `timings.end_pause`; in production both come
from `Timings()`. Every runner test passes its own scaled `Timings` (FAST) or relies on `with_retries`'s separate
`delays=` default. `draw`'s tests check attempts, never sleep durations. So a build whose `Timings` had
`retry_delays=(1.0, 1.0, 1.0)` or `end_pause=6.0` or `600.0` passes every test, yet Req 12 says 2, 4, 8 s and
Req 13 says one minute. (Reaction 5–90, shape 2–3 and reset 30 are pinned via default `Timings`/`Bounds`.)
**Settle with:** one unit test (e.g. in `test_replay_plan.py`) that `Timings()` equals the literals
`reaction_delay=(5.0, 90.0)`, `shape_gap=(2.0, 3.0)`, `retry_delays=(2.0, 4.0, 8.0)`, `end_pause=60.0`,
`reset_retry=30.0`; or, better for the retry path, have a `draw`/`run_cycle` test that skips a write using
default `Timings()` and a recording `sleep`, asserting `[2.0, 4.0, 8.0]`.

### 2. Unit tests leave the order of a cursor and its gap open, but the integration test needs it — minor
**Where:** `test_a_drawing_sends_a_cursor_before_each_shape…` vs `test_a_viewer_watching…` · **Checked:** read.
Plan decision 26 says wait the gap, *then* cursor, *then* the update. The unit test pins only gap-before-shape.
A build sending `cursor, sleep(gap), shape` passes it, but the first cursor then goes out before the viewer has
joined (first gap is 2 s) and the integration test's `moving == [3 cursors]` fails. Pin the plan's order in the
unit test (`waited < index of cursor i`) so the failure is at the lowest layer.

### 3. The viewer test's margin is about 1.5 s — minor
**Where:** `test_a_viewer_watching_sees_messages_and_shapes_arrive_live` · **Unverified** (the file can't load).
The viewer must sign in, connect two sockets, join and poll before the first shape, ~2.3 s after the cycle
starts. Sound for a correct build on an idle machine; a loaded runner could flake. Consider a 3–4 s first gap
(the cycle's 3 s window and end pause allow it if `CYCLE` grows to match).

## Left for later stages
- Findings 2 and 3 (minor), for the code pair to know that a flake in the viewer test is timing, not a bug.
- Reaction timing: the reaction test's first message is at cycle start, so "delay after its post" and "after
  cycle start" coincide there. No plausible build is caught out; noted only.
- Plan reviewer's note taken up: the uncertain-create case reaches the map only via the skip test; no timing test
  of a real read timeout. Fine as agreed.
- Code-writer: close an earlier `AsyncClient` before a `join` retry (plan-reviewer-2).
- Code-writer: `WriteFailed` keyword-only fields, `on_401` sync zero-arg, `ApiWriter(settings, pkg)` and
  `aclose()` — the report's *For the code-writer* list is accurate and the tests need it.

## Checked and sound
- Red for the right reason throughout: missing modules/exports, `404 != 200`, `5 s < 3`, `unknown component`;
  no typo or fixture error found. The one bare-404 departure is correct (Auth's 404 has no `detail`).
- Positives beside guards: viewer/non-member/unknown 404 (200 for a member in the same test); demo-off 404
  (demo-on 200); R1 tests assert the 200/503 first (it held at red); chart off/on halves; checksum good/bad;
  skip tests draw/post the next thing; unknown-outcome create vs idempotent.
- Clauses pinned both sides: cutoff (−1 s / exact), 2 h cap (1h59, 2h, 2h1m, 10h), token margin (839.9/840.0),
  4 attempts not 5, late vs future message, "the last" reaction/skip status times, designs at (i+½)/7 × 20 %.
- Existing tests: the removed `test_demo_scripts.py` tests are those the plan deletes with `preview_seed_demo`;
  `test_an_ordinary_preview_up…` was strengthened, not weakened; 19 other tests in changed files still pass.
- Report matches the tree: 28 files, all in the plan's map (plus `test_load_members.py`, recorded);
  *Observed red* matches what I saw; no production, config or docs file written.
- Fixture facts checked: `opening()` drops designs, so the integration design count is the replay's; `package()`
  adds `design.shares` as `design-share:*` messages, so the share assertion is real; table/column names in
  `shapes_held` and the message queries exist; Canvas relays `awareness_update` and `update` to a viewer and
  cleans `{x,y}`/null cursors; `egressToPeer` emits `to` + `ports` as the policy test expects.
