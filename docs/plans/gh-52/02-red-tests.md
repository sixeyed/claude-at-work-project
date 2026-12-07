# Red tests — gh-52, round 1

TDD, as the plan recommends. RED tasks 1 to 5 are written: Python unit (auth, shared, seed, testkit), Python
integration (auth, messaging, canvas, asset, seed), helm and bash render tests, and one smoke test. Every new test
fails today; no test that passed at the baseline fails now except the ones the plan changes. Nothing was run green
and no production file was touched. Numbers below are from `uv run pytest` on the files named.

## Baseline

Taken before any change, from the worktree after `uv sync --all-packages` (plain `uv run` does not install the seed
package; the stage that runs tests must) and `npm ci`.

| File | Before | After |
|---|---|---|
| `auth/tests/integration/test_r1_unreachable.py` | 5 passed | 5 passed, 3 new fail |
| `seed/tests/integration/test_reset.py` | 20 passed | 20 passed, 1 new fails |
| `testkit/tests/unit/test_demo_scripts.py` | 18 passed | 13 passed, 3 fail (16 tests: 4 deleted, 2 new, 1 renamed) |
| `testkit/tests/unit/test_dockerfiles.py` | 5 passed | 5 passed, 1 new fails |
| `tests/smoke/test_platform.py` | collects 9 | collects 10 (not run, as the plan says) |

Existing seed unit and testkit unit files not named here: `tools/seed/tests/unit` + `testkit/tests/unit` — 412 passed,
11 skipped, and every failure is one of the new tests below.

## Tests

Reds copied from the first `E` line of each run. "As planned" means the plan's expected red.

| File · tests | Layer | Task | Proves | Observed red (verbatim) | Match |
|---|---|---|---|---|---|
| `auth/unit/test_act_as.py` · 3 | unit | 1 | `act_as_membership`: member/owner pass; viewer by id and by role; None either way | `ImportError: cannot import name 'act_as_membership' from 'auth.identities'` (fixture setup, so ERROR) | yes |
| `auth/integration/test_act_as.py` · 5 | integration | 1 | 15-min token with role; one 404 `No such member.`; 401/403/200 by token; bare 404 off; log without token | `assert 404 == 200` (mint, scope, demo-on half, log) · `assert None == 'No such member.'` (the 404 test) · `assert 404 == 401` | yes; the plan's "detail `Not Found`" is wrong: a bare 404 has **no** `detail` (see Departures) |
| `shared/unit/test_cache_client.py` · 1 | unit | 2 | 1 s timeouts, decode_responses, no retries | `ModuleNotFoundError: No module named 'shared.cache'` | yes |
| `auth/integration/test_r1_unreachable.py` · 3 new | integration | 2 | userinfo 200 / `/auth/config` null / member add 503, each < 3 s on a silent R1 | `AssertionError: 5.016582614000072` `assert 5.01… < 3` (5.0, 5.0, 5.0) | yes (≈ 5 s, correction 1) |
| `messaging`, `canvas`, `asset` `integration/test_r1_silent.py` · 1 each | integration | 2 | an ordinary request answers within 3 s | `assert 5.05523554399997 < 3` · `5.04253…` · `5.04080…` | yes |
| `seed/unit/test_replay_plan.py` · 12 (incl. `test_default_timings_are_the_issues_numbers`: `Timings()` = 5–90, 2–3, 2/4/8, 60, 30) | unit | 3 | cutoff split; shares out; order; gap cap; ends; designs in first fifth; shape gaps; reactions; `unpostable`; `plan_cycle` | `ModuleNotFoundError: No module named 'seed.replay'` (file) | yes |
| `seed/unit/test_replay_text.py` · 6 | unit | 3 | origin; mapped link; unmapped link names target's channel/DM; mentions; thread root; initial map | same | yes |
| `seed/unit/test_replay_tokens.py` · 5 | unit | 3 | reuse to 839.9 s, renew at 840.0; per (user, workspace); one call in flight; failure not kept; invalidate | same | yes |
| `seed/unit/test_replay_runner.py` · 20 | unit | 3 | `with_retries` ×7, `draw` ×5, `run_cycle` ×6 (2 parametrised), `run_forever` ×2 | same | yes |
| `seed/unit/test_replay_writer.py` · 2 (12 cases) | unit | 3 | `as_write_failed` known / unknown, each the other's positive | same | yes |
| `seed/unit/test_replay_status.py` · 3 | unit | 3 | `/status` camelCase live; all-null start; `/healthz` 200 → 503 | same | yes |
| `seed/unit/test_replay_designs.py` · 2 | unit | 3 | all `shape_updates` = `design_state`; one shape per update | `ImportError: cannot import name 'shape_updates' from 'seed.designs'` | yes |
| `seed/unit/test_replay_command.py` · 4 | unit | 3 | `seed replay` refuses without `DEMO_MODE`, bad `DEMO_CYCLE_HOURS`, no secret; `0.5` accepted | `SystemExit: 2` (invalid choice 'replay') · `ModuleNotFoundError: No module named 'seed.replay'` | yes |
| `seed/unit/test_reset_environ.py` · 3 (13 cases) | unit | 3 | every variable → field; empty bucket → `collabhub-assets`; each missing → `ValueError` naming it | `ImportError: cannot import name 'stores_from_environ' from 'seed.reset'` | yes |
| `seed/unit/test_load_members.py` · 2 | unit | 3 | `loaded_members` leaves factory-bot out of all but `delivery` | `ImportError: cannot import name 'loaded_members' from 'seed.load'` | added |
| `seed/integration/test_replay.py` · 5 | integration | 4 | a cycle through the APIs; skip + top-level reply; viewer sees messages and shapes live; reset between cycles; no token in log/status | `ModuleNotFoundError: No module named 'seed.replay'` (file) | yes |
| `seed/integration/test_reset.py::test_the_report_carries_the_cycle_it_wrote` | integration | 4 | `report.cycle_id` is R1's `demo:cycle` | `AttributeError: 'LoadReport' object has no attribute 'cycle_id'` | yes |
| `testkit/unit/test_demo_component_chart.py` · 9 | unit (helm) | 5 | component on/off; Recreate; ConfigMap; policy exactly; peers accept it; act-as unrouted; client + Secret; secret required | `assert [] == ['ConfigMap', 'Deployment', 'NetworkPolicy']` · `ValueError: not enough values to unpack (expected 1, got 0)` ×3 · `AssertionError: auth` · `assert 0 == 1` · `assert 0 != 0` · `assert 0 == 3`. **`test_act_as_is_not_routed` passes at red by design** (pin) | yes |
| `testkit/unit/test_build_script.py` · 3 | unit (bash) | 5 | `build.sh demo` + package; bad checksum refused, good built; bare build adds demo only in demo mode | `error: unknown component 'demo'` · `assert 'checksum mismatch' in "error: unknown component 'demo'…"` · `assert 6 == 7` | yes |
| `testkit/unit/test_demo_scripts.py` · 3 fail | unit (bash) | 5 | demo preview carries the flag on both charts, seeds nothing, builds `demo`; infra flag; app inspects `demo` image | `assert '--set demo.enabled=true' in 'helm … upgrade --install collabhub-deps …'` ×2 · `assert 6 == 7` | yes |
| `testkit/unit/test_dockerfiles.py[demo]` | unit | 5 | the `demo` image copies every workspace member | `FileNotFoundError: … docker/demo/Dockerfile` | yes |
| `tests/smoke/test_platform.py::test_act_as_is_not_routed` | smoke | 5 | GET on `act-as` is `text/html` | not run; `uv run pytest tests/smoke --collect-only -p smoke.fixtures` collects 10 | as planned |

**Wrong builds each guard fails** (the ones with a "positive" half): the 404 test fails a build that answers 404 for the
member too; `test_outside_demo_mode…` fails a build whose route is always dark; every `…within_3_seconds` test fails
redis-py's 5 s default and a build that times out then 500s; the chart's `off` halves each sit beside an `on` render;
the checksum test builds with the good digest in the same test; `with_retries` (unknown outcome) is each half of the
other.

## Types

`npm --prefix src/frontend run typecheck`: clean. No TypeScript file changed and nothing here imports one. The Python
imports of modules that do not exist yet are the load errors above (`seed.replay`, `shared.cache`, `act_as_membership`,
`shape_updates`, `loaded_members`, `stores_from_environ`).

## BDD

None: the plan adds no scenario (`tests/bdd/` is deliberately unchanged). The smoke test collects.

## Departures from the plan

1. **`ApiWriter`'s constructor is fixed here: `ApiWriter(settings, pkg)` with `await writer.aclose()`**, where
   `settings = replay_settings(environ)`. The plan lists `ApiWriter` with no signature and Task 4 needs one. Nothing else
   of the writer is touched by a test.
2. **`run_cycle` and `run_forever` are imported from `seed.replay.runner`.** The plan's interface block prints them under
   the `# seed/replay/writer.py` heading, but its task table (`test_replay_runner.py`: "the end, the loop") and Task 8
   put them in the runner. Code-writer: build them in `runner.py`.
3. **Bare 404 has no `detail`.** The plan says detail `Not Found`; Auth's stock not-found Problem carries `title`,
   `status` and no `detail` (observed). The tests assert status 404 and `"detail" not in body` for "bare", and
   `detail == "No such member."` for the member refusal.
4. **Added tests:** `test_load_members.py` (2, `loaded_members` alone); `test_plan_cycle_puts_the_posts_…` (the one
   function that composes the plan); `test_a_drawing_whose_join_is_skipped_is_abandoned` (decision 39 names join, the
   plan's list does not); `test_a_failure_known_not_to_have_applied_is_retried_even_for_a_create` is the plan's 4xx test
   widened to 404, 422 and a no-connection error; `test_status_before_the_first_cycle…` (the all-null start).
5. **"A new cycle sets `posted` 0, `total` and `lastPostedAt` afresh"** is proven in `run_forever`'s test (the status
   object a cycle sees is reset), not in `test_replay_status.py`: the plan gives `Status` no method to start a cycle.
6. **`replay_settings`' fields are not pinned**: `test_a_fractional_cycle_length…` looks for `0.5` (or `1800`) and
   `6` (or `21600`) among the dataclass's values, in hours or seconds.
7. **Deleted by the plan:** `test_a_demo_preview_resets`, `test_an_ordinary_preview_does_not_seed` (×3) and their fake
   `seed.sh` helper, with `preview_seed_demo`. `test_preview_up_seeds_with_demo…` is now
   `test_a_demo_preview_installs_both_charts_in_demo_mode_and_seeds_nothing`. `_preview_up` gained a fake `gh` that writes
   `seed-v999.*` (a demo preview builds the `demo` image, which downloads the package) and removes it afterwards.
8. **Reading the plan's `act-as` token mint:** the service token comes from the served app's own `service-token`
   route; the user token for the 401 case from `app.state.token_issuer` — the same issuer `/auth/userinfo` verifies.

## Picked up from earlier reviews

From plan-reviewer-2, *Left for later stages*: the uncertain-create case reaches the map only through
`test_a_skipped_messages_reply_goes_top_level…` (a skip); no timing test of a real read timeout was added, as asked.
The code pair's note on closing an earlier `AsyncClient` before a `join` retry is not a test — left for the code-writer.
Round 1's items (literal scope, `FAKE_SHASUM` guard, per-cycle `Status`, late message pinned to a recorded `sleep`) are in
the tests: the scope is the literal `"demo:act"`; the build test uses `FAKE_SHASUM` when `shasum` is absent.

## For the code-writer

What the tests pin that the plan leaves open:

- **`WriteFailed` is built with keywords only:** `WriteFailed(status=404, outcome_unknown=False)` and
  `WriteFailed(status=None, outcome_unknown=True)`. Give `status` no required position.
- **`with_retries`:** `on_401` is a **sync, zero-argument** callable called once, before the retry, only for status 401.
  Log records are standard `logging` WARNINGs whose message is exactly `replay write skipped` or `replay write uncertain`
  with `extra={"seedId": …}` (a message's `seedId` is its `SeedMessage.id`, a design's is `Design.id`; tests compare
  with `str()` for messages). `delays` and `sleep` are keyword arguments.
- **Retries inside `run_cycle` use `timings.retry_delays`** and `sleep` is the one passed in; a cycle that ignored the
  timings would take 14 s per skipped post and fail the `wait_for` of 5 s.
- **`run_cycle` mutates `status`:** `total` = planned posts, `posted` = successes, `last_posted_at` = an **aware**
  `datetime` taken when the last success returned. It waits `end_pause` after the last post — posted or skipped —
  then cancels what is pending (reaction tasks and unfinished drawings) and returns; tests find no task left.
- **`run_forever` sets `status.cycle_id`, `cycle_started_at` (when the reset returned, aware) and zeroes `posted`,
  `total`, `last_posted_at` before each `cycle(cycle_id)`;** it sleeps only to retry a failed reset (`timings.reset_retry`)
  and logs each failure at WARNING or above.
- **`draw`:** the wait for a shape's gap comes after the previous shape and before this one's `shape` call; the writer
  calls are `create_design, name_design, join, (cursor, shape)×n, cursor(None), leave`, each through `with_retries`.
  `shape_updates` must be what `draw` sends (tests compare bytes).
- **`cursor(document, at)`** takes `(x, y)` as a tuple or `None`; `react(message, posted, person, emoji)`.
- **`Status`** is built with all five fields by keyword; `status_app(status, alive)` reads it live.
- **`seed replay`** returns 2 (not raises) for a bad setting, before reading the package.
- **Test helper added:** `testkit.silent.silent_redis()` (async context manager → `redis://127.0.0.1:<port>/0`) and
  `testkit.silent.timed(awaitable)` → `(result, seconds)` under a 30 s ceiling.
- **Integration (`test_replay.py`)** drives the loop as `command.py` should: `reset` = `seed.reset.reset(…)` returning
  `report.cycle_id`; `cycle` = `plan_cycle(pkg, days=14, cycle=3.0, rng=rng, timings=T)` then
  `run_cycle(pkg, plan, writer, status, origin=…, rng=rng, timings=T)`. The viewer test replaces the plan's drawing gaps
  (`dataclasses.replace`) with `(2.0, 0.05, 0.05)` so a viewer can join in time; `Drawing.gaps` is read per shape.
- **Chart:** `components.demo.enabled` defaults true; the ConfigMap's keys are exactly the plan's list plus `DEMO_MODE`
  and `APP_ORIGIN`; the policy's egress is exactly dns, postgres, redisCache, redisStreams, elasticsearch, objectStore
  and the three component pods (labels `name`, `instance`, `component`; port 8000); the deps chart's `demo` Secret must
  copy each store address from its own service's Secret.
- **`build.sh demo`** puts the package at `build/seed/seed-v<SEED_VERSION>.tar.gz` (relative) and passes
  `--build-arg SEED_PACKAGE=<that>`; the checksum failure's stderr says `checksum mismatch`; a bare build adds `demo` only
  when `DEMO_MODE` is on, and calls `gh` only then.

## Review responses (round 2, test-reviewer-1)

1. Fixed: `test_replay_plan.py::test_default_timings_are_the_issues_numbers` pins `Timings()` to the literals (reaction 5–90, shape gap 2–3, retries 2/4/8, end pause 60, reset retry 30). At red it fails with the file's `ModuleNotFoundError: seed.replay`; it fails any build whose defaults differ. `retry_delays` may be a tuple or list (compared via `tuple()`).
2. Fixed: the draw unit test now asserts each gap is waited before its own cursor as well as its shape (wrong build: cursor, sleep, shape).
3. Left for a later stage: the viewer test's margin is about 1.5 s; a flake there is timing, not a bug.

## Review responses (round 3, code-writer-sendback-3)

1. Fixed: `test_replay_text.py::test_a_link_to_a_mapped_message_is_its_url_with_the_mapped_id` expected output lacked the
   word "and" from the input; the second fragment is now `" and b …"`. It still fails a build that rewrites the wrong id
   or drops either link.
2. Fixed: `test_demo_scripts.py::_demo_builds` matches `docker build ` (trailing space), so `docker buildx imagetools
   inspect` (which `deploy.sh app` runs for the demo image) is not counted as a build. The inspect count is still pinned
   by `test_deploy_app_checks_the_demo_image_only_in_demo_mode`.
