# Test review — gh-51, round 1: changes_requested

The red is real and matches the report almost everywhere, but one test can never go green against a correct build. `a_new_cycle_drops_the_cache…` ends on `screen.getByRole('status')`, and gh-50's demo banner is also `role="status"`. The sketched correct SPA passed 8 of the 9 `App.cycle` tests and failed that one only at that line. Everything else I could run or sketch behaved as intended.

## Expectations (written before the tests were opened)

- **`seed.demo` rules (unit).** Red today: `ModuleNotFoundError: seed.demo`. Vacuous: cutoff non-strict (F+14d exactly kept); "first" taken from list head not least time; shift computed from last-in-list; reply-with-dropped-root kept; `days` ignored. Needs out-of-order input, exact boundary, both sides.
- **`seed reset` (integration).** Red: `ModuleNotFoundError: seed.reset`. Wrong builds: FLUSHALL instead of FLUSHDB; hard-coded table lists; queue before search rebuilt; cycle written before last job (clock-based proof is vacuous); cycle written even on failure; lock not held / `load` not locked; refusal after emptying; markers at newest incl. replies; shifting channels; ids re-derived. Each guard needs its positive.
- **Auth `cycleId`.** Red: `None != X`. Vacuous: cycleId read in non-demo mode; fail-open test passes at red by design (needs a positive elsewhere).
- **Scripts (bash).** Red: `unknown argument: --reset`. Wrong: `--reset` accepted with `--force`; ES URL missing for plain load. Existing preview tests must change (RED work).
- **SPA.** `nextCycle` (import fail), `restartViewer` (not a function), `App.cycle` (no poll). Wrong builds: poll in every mode; reset on every poll; notice on first cycle or null; `clear()`/navigate-only; fake timers with `vi.waitFor`; awaiting `resetQueries`; `/` landing in Northwind.
- **Could-never-pass hazards:** MONITOR parsing, fake `setInterval` vs TanStack, the held-deferred sidebar refetch, a notice query ambiguous with existing `role="status"` elements.

## What ran

- `npm --prefix src/frontend test -- src/App.cycle.test.tsx src/features/demo/cycle.test.ts src/lib/auth/session.test.ts`: 13 failed, 43 passed. `cycle.test.ts` fails at load (`Failed to resolve import "./cycle"`). 5 `restartViewer` tests fail with `session.restartViewer is not a function`. 8 `App.cycle` tests fail on a `never happened: <anchor>`. `demo_off_never_polls` passes by design. This matches the report.
- `npm --prefix src/frontend run typecheck`: 6 errors, all `./cycle` or `restartViewer` missing, as reported.
- `uv run pytest tools/seed/tests/unit/test_demo.py src/services/testkit/tests/unit/test_seed_script.py src/services/testkit/tests/unit/test_demo_scripts.py`: 12 failed, 13 passed, 22 errors. The 22 are `seed.demo` missing in the `demo` fixture. The 12 failures are the `--reset` argv, the preview argv `--demo --force != --reset`, and the unset `ELASTICSEARCH_URL`. This matches the report. The 13 that pass are existing tests.
- `uv run pytest tools/seed/tests/integration/test_load.py src/services/auth/tests/integration/test_demo_mode.py`: 5 failed, 46 passed. Failures are `TypeError … elasticsearch_url` ×2, `assert 0 == 2`, `No module named 'seed.stores'`, and `{'cycleId': None} != {…uuid7}`. The fail-open and flush tests pass, as designed. Existing tests still pass.
- `test_reset.py`: collection error `No module named 'seed.reset'`, a legitimate load failure (every test needs it). **Unverified past import:** `sketch.sh` has no `tools/seed` mode, so I read the 20 cases against the plan and the installed redis-py rather than sketching them. The writer's probe, per the report, only showed that `planted` fills every table.
- **Sketches (frontend).** A correct SPA sketch (`nextCycle`, `restartViewer`, `useDemoCycle` with `refetchInterval`, a fixed notice `role="status"`):
  - Correct: `cycle.test.ts` 5/5 and `session.test.ts` all green. `App.cycle` 8/9: only `a_new_cycle…` fails, at `getByRole('status')` (finding 1). With that one line changed in the copy to `getByText(NOTICE)`, 9/9 passed.
  - `invalidateQueries` instead of `resetQueries`: `a_new_cycle…` fails (`old-room` never dropped).
  - `await resetQueries()` before `navigate`: `a_new_cycle…` fails; `from_a_design…` stays green (finding 3).
  - Reset (not auth) queries on every unchanged poll: `an_unchanged_cycle_keeps_the_cache` fails alone.
  - No `restartViewer`: `a_new_cycle…` and `from_northwind…` fail.
  - `nextCycle` with `held: read` (null overwrites): only `cycle.test.ts null_keeps_the_held_cycle` fails; the App test stays green (finding 2).
  - Poll enabled for any signed-in session: `demo_off_never_polls` fails alone.
  - First cycle counts as a restart: the unit test and 6 App tests fail.
  - `restartViewer` that skips the `spending` queue: `a_restart_waits_for_a_renewal_in_flight` and `a_renewal_firing_during_a_restart_joins_it` fail.
  - `sketch.sh clean` run; `git status` shows only this review.

## Coverage

| Plan test or expectation | Test as written | Outcome |
|---|---|---|
| Task 1, 9 rules (cutoff, days, replies, designs, shift, env) | `test_demo.py`, 22 cases with out-of-order input, F+14d exact | present (+1 added, + `1.5`) |
| Task 2 reset: guard, tables, R1, streams, bucket, search ×3, load, moved, ids, markers, order, cycle, failure, lock, races, command | `test_reset.py`, 20 cases | present; two-resets not parametrised (departure 4, sound) |
| Task 2 `test_load.py` ×4 | present as planned | present |
| Task 3 `cycleId` ×3 | present | present |
| Task 4 bash ×3 + the existing preview tests | present, plus `DEMO_MODE` pass-through | present |
| Task 5 `cycle.test.ts`, `session.test.ts` ×5 | present | present |
| Task 5 `App.cycle` ×9 | present | present; cache pair departs (departure 1, sound); one test can't pass (finding 1) |
| Task 5 smoke | `test_a_demo_deploy_has_a_cycle` | present, not run, as planned |

## Findings

### 1. `a_new_cycle_drops_the_cache…` can't pass on a correct build — critical
**Where:** `src/frontend/src/App.cycle.test.tsx:238`, `expect(screen.getByRole('status')).toHaveTextContent(NOTICE)`. **Checked:** sketch run.
In a demo session `ChatLayout` renders gh-50's banner (`data-testid="demo-banner" role="status"`, "A read-only demo of CollabHub."). The notice is `role="status"` by the plan (decision 30). A correct build has two `status` elements, and `getByRole` throws `Found multiple elements with the role "status"`. The code-writer cannot fix this from the plan, because the test file is not theirs. The report's note that the notice must be a `role="status"` makes the clash certain. **Fix:** find the notice by its text (`screen.getByText(NOTICE)`) or `getByRole('status', { name: … })` is not enough, since a plain `div` has no accessible name. Use `getByText(NOTICE)` and assert that its container is the one with the `Dismiss` button. Check that no other `App.cycle` test queries `role="status"`: none does today.

### 2. A null read overwriting the held cycle passes at the App level — minor
**Where:** `a_null_cycle_changes_nothing`. **Checked:** sketch (`held: read`): only the unit test fails.
After the null read, the test sends `c1` again and only then `c2`. A build whose hook sets the held cycle to null on a null read records `c1` as a "first" cycle, and `c2` still raises the notice. The two readings coincide. The unit test `null_keeps_the_held_cycle` catches the wrong rule only if the hook goes through `nextCycle`, as the plan says. **Suggested:** after the null read, send `c2` directly and expect the notice, as the issue words it ("keeps the one it holds").

### 3. The report says the design test pins "not awaiting `resetQueries`", and it doesn't — minor
**Where:** `02-red-tests.md` *For the code-writer*. **Checked:** sketch (`await client.resetQueries()` before `navigate`): `from_a_design…` stays green. `a_new_cycle…` fails it, because the held list keeps the location on the old route, so not-awaiting is pinned there. Correct the report's sentence. No test change is needed.

### 4. Stray file `tools/seed/tests/integration/test_zz_probe.py` — minor
The plan's file map doesn't name it. It holds only a docstring and collects nothing, so it is inert. The writer says `rm` was denied. Remove it in round 2 with `rm tools/seed/tests/integration/test_zz_probe.py`. If that is refused again, the runner or the human deletes it, and say so in the report.

## Left for later stages

- Code-writer (from `plan-reviewer-2`, still open): commit after `pg_try_advisory_lock` in `seed_lock`; delete concrete index names, never wildcards; Auth's R1 client has no socket timeout.
- Code-writer: gh-50's `role="status"` banner stays beside the new notice. Don't change the banner to make a test pass.
- Code-reviewer: nothing in `test_reset.py` has run past import. The first green run is where `planted`, the `query_to_xml` count and the MONITOR sequence are first exercised against a real build. Look at those three first if something fails.
- Known limit, accepted (departure 1): a build that *invalidates* on every unchanged poll passes `an_unchanged_cycle_keeps_the_cache`. The sidebar's own 30 s poll can't be told from it. A reset on every poll *is* caught.

## Checked and sound

- Red for the right reason, every layer: module-not-found only where every test in the file needs the module; `restartViewer is not a function` per test with the file loading; assertions or anchors elsewhere.
- Existing tests: `test_load.py` (30), `test_demo_mode.py` and `session.test.ts` existing cases all still pass. The three preview tests in `test_demo_scripts.py` are edited as the plan says, with the old argv as the red.
- Unit boundary pairs: F+13d23:59:59 kept, F+14d exact left out, F+15d left out; first-by-list ≠ first-by-time; the latest-by-time is not the last listed.
- The poll's 59 999 ms / +1 ms pair under `setInterval`-only fake timers works in a sketch. `until` is real-time, no `vi.waitFor` anywhere.
- The `cycle` positives hold: first-cycle, null and demo-off tests each have a positive half, and each failed its wrong build in the sketch.
- `restartViewer` ordering tests fail a build that skips the `spending` queue, as both ways round.
- Reset: the `jobs:keep` stream, the ≥1-before check, index-before-queue by failure, one-server MONITOR order on the first token only, the held-lock tests with a positive after unlock, and both load/reset start orders. Judged by reading and the installed redis-py; unverified by running.
- The Auth fail-open test passes at red on purpose, and its positive is the neighbouring test.
- The bash tests drive the real `seed.sh` and `deploy.sh` under fakes, and `uv` never ran for refused flag pairs, in both orders.
- Typecheck errors are only the missing code. No production code, config or docs written; the report lists every changed file apart from the stray probe.
