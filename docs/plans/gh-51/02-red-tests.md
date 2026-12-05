# Red tests — gh-51, round 1

TDD, as the plan recommends. Five test files created and six changed across Python (unit, integration, bash) and Vitest, plus the smoke test (written, not run). Every new test fails for the plan's reason except two that **pass by design** and pin a guard: Auth's fail-open `cycleId` and `demo_off_never_polls`. `test_reset.py` (20 cases) and `cycle.test.ts` (5) are load failures, right because every test in them needs the missing module. Nothing under `src/` or `tools/seed/seed/` was written.

**One stray file I could not remove:** `tools/seed/tests/integration/test_zz_probe.py`. I made it to prove `test_reset.py`'s `planted` fixture really puts a row in every table (it did: the probe passed), then `rm` was refused by the harness (`Permission … denied`, three tries). I overwrote it with a docstring, so it holds no test and imports nothing. **A person or the runner must delete it.**

Install: `uv run` alone did not make `seed` importable (the existing seed tests also failed to collect); `uv sync --all-packages --quiet` fixed it. `npm --prefix src/frontend ci` for the SPA.

## Baseline
| File | Before | After |
|---|---|---|
| `tools/seed/tests/integration/test_load.py` | 30 passed | 30 passed, 4 new failed |
| `src/services/auth/tests/integration/test_demo_mode.py` | 15 passed | 16 passed (incl. 1 new, by design), 1 new failed |
| `src/services/testkit/tests/unit/test_demo_scripts.py` | 18 passed | 14 passed, **4 failed** — the three tests the plan says the change breaks, edited (one per parametrised case: 1 + 3) |
| `src/frontend/src/lib/auth/session.test.ts` | all passed (existing) | existing pass; 5 new fail |
| `tools/seed/tests/integration/conftest.py` | — | `asset_dsn`, `ASSET_TABLES` in `empty`, `cache_url` added; every existing test still runs |

## Tests
Observed red is the first line of the failure. "Right" means it is the plan's reason or an equivalent one (the test stops at the first anchor that needs the new behaviour).

| File · test | Layer | Task | Proves | Observed red | Match |
|---|---|---|---|---|---|
| `test_demo.py` ×22 cases (opening ×6, moved_to ×2, demo_mode_on ×3+4+1, opening_days ×2+4) | unit | 1 | cutoff strict, `days`, replies, no designs, shift, env switches | `ERROR … ModuleNotFoundError: No module named 'seed.demo'` (in the `demo` fixture, so each case errors in setup) | ✓ |
| `test_reset.py` ×20 cases | integration | 2 | see below | whole file: `ModuleNotFoundError: No module named 'seed.reset'` (load failure — every test needs it) | ✓ |
| `test_load.py::test_force_reload_leaves_no_stale_search_document` | integration | 2 | only `--force` clears search; strict mapping | `TypeError: load() got an unexpected keyword argument 'elasticsearch_url'` | ✓ |
| `…::test_force_on_an_empty_stack_still_empties_search` | integration | 2 | decision 26 (outside the "already loaded" branch) | same `TypeError` | ✓ |
| `…::test_load_force_without_an_elasticsearch_url_is_refused` | integration | 2 | exit 2 naming `ELASTICSEARCH_URL`, nothing changed; positive with the URL | `assert 0 == 2` | ✓ |
| `…::test_a_held_lock_refuses_a_load_and_changes_nothing` | integration | 2 | decision 34 | `ModuleNotFoundError: No module named 'seed.stores'` | ✓ |
| `test_demo_mode.py::test_config_carries_the_cycle_from_r1_in_demo_mode` | integration | 3 | key `demo:cycle`; demo-off never reads it; absent → null | `{'cycleId': None} != {'cycleId': '<uuid7>'}` | ✓ |
| `…::test_config_cycle_is_null_when_r1_is_unreachable` | integration | 3 | fail-open | **passes — by design** (pins fail-open; fails a build that lets `RedisError` out as a 500) | ✓ |
| `…::test_config_says_demo_mode_in_both_modes` | integration | 3 | flushes R1 | passes (helper change) | ✓ |
| `test_seed_script.py::test_reset_on_k3d_runs_seed_reset_with_every_store` | bash | 4 | argv, 5 env values, 5 forwards | `error: unknown argument: --reset (see --help)` | ✓ |
| `…::test_reset_passes_DEMO_MODE_through_and_never_makes_it_up` (added) | bash | 4 | unset in → unset out | `error: unknown argument: --reset` | ✓ |
| `…::test_load_on_k3d_gives_the_loader_elasticsearch_and_no_reset_stores` | bash | 4 | ES URL on a plain load, no cache/garage forward | `assert 'unset' == 'http://localhost:59200'` | ✓ |
| `…::test_reset_with_force_or_demo_is_refused` ×4 | bash | 4 | both flags named, uv never ran | `assert '--force' in 'error: unknown argument: --reset…'` (all four die on the unknown argument, which names neither flag) | ✓ |
| `test_demo_scripts.py` ×4 (the three edited tests, one parametrised ×3) | bash | 4 | the preview resets | `'--target k3d --demo --force' != '--target k3d --reset'` | ✓ |
| `cycle.test.ts` ×5 | Vitest | 5 | `nextCycle` | `Failed to resolve import "./cycle"` (no tests ran; right — every test needs it) | ✓ |
| `session.test.ts` `restartViewer` ×5 | Vitest | 5 | bare token, failure kept, waits for a renewal, joins, demo-off silent | `TypeError: session.restartViewer is not a function` | ✓ |
| `App.cycle.test.tsx` ×8 failing | Vitest | 5 | the poll, cache, notice, paths | `Error: never happened: <anchor>` — the first thing that needs a poll or a notice: `a config read at 60 000 ms`, `a bare viewer token asked for`, `the poll read the config`, `the notice`, `the poll read c1`, `the poll read null`, `general opened`, `CollabHub's general opened` | ✓ (the plan's "no notice"; the anchor comes first) |
| `App.cycle.test.tsx::demo_off_never_polls` | Vitest | 5 | decision 27 | **passes — by design** | ✓ |
| `tests/smoke/test_platform.py::test_a_demo_deploy_has_a_cycle` | smoke | 5 | a demo deploy has a UUID v7 cycle | not run; `uv run pytest tests/smoke --collect-only -q -p smoke.fixtures` collects it | ✓ |

**`test_reset.py`** (all 20 cases, never run past import): without demo mode nothing changes, then everything does · every table but `alembic_version` emptied (after asserting each is ≥ 1 first) · R1 holds only the new cycle · streams (5 jobs, group gone, `jobs:keep` kept) · bucket emptied and kept · search rebuilt empty and strict · no index at all · a concrete `messages` index replaced · team + opening only · moved to now (reactions and each job's `createdAt` too) · ids outlive two resets · viewer markers · unreachable search queues/loads/writes nothing · cycle is a UUID v7 after the last `XADD` (MONITOR) · failure part-way leaves no cycle · held lock refuses and changes nothing · two resets at once · load+reset at once ×2 start orders · the command (exit 2 and 0).

**I proved `planted` works.** With a throwaway stub of `seed.reset` (the probe above) the fixture ran against real Postgres, Redis, Elasticsearch and Garage: every table of the four databases held a row, and both objects were listed. That is all the red run could prove about the file; the reset's own assertions need the build.

## Types
`npm --prefix src/frontend run typecheck` — six errors, all the missing code: `cycle.test.ts` `Cannot find module './cycle'` and five `session.test.ts` `Property 'restartViewer' does not exist on type 'typeof import(…/session)'`. Nothing else.

## BDD
None: the plan has no journey (demo mode cannot run on the e2e stack).

## Departures from the plan
1. **The sidebar polls every 30 s through the same faked `setInterval`**, so inside every 60 s advance it refetches its list. The plan's `an_unchanged_cycle_keeps_the_cache` (list changes to `fresh-room`, expect `old-room` still shown and no list request) cannot pass on a correct build. Both cache tests instead **hold the channel-list answer**: stale data stays on screen under a held refetch, and only a reset clears it. `unchanged…` asserts `old-room` stays (fails a reset on every poll); the new-cycle test waits for `old-room` to disappear and the location to be `/` while the new list is held. **Cost:** a build that *invalidates* on every poll passes `unchanged…` — it cannot be told from the sidebar's own poll. The plan's wording ("resets or invalidates") overreaches by that.
2. The new-cycle test's anchor is `old-room` disappearing, not "the held list request arrived": that request could be the sidebar's own poll at 60 s, arriving before the reset.
3. **A local `until` (real `setTimeout`, 10 ms) replaces Testing Library's `waitFor`/`findBy`** in `App.cycle.test.tsx`: `waitFor`'s polling interval is the faked global `setInterval` (`dist/wait-for.js:91`), so a condition that changes with no DOM mutation — a request arriving — would never be re-checked. `clearInterval` is faked with `setInterval` so no fake timer outlives a test.
4. `test_two_resets_at_once…` is not parametrised by start order: the two calls are identical, so order means nothing. `test_a_load_and_a_reset_at_once…` is, both orders.
5. `planted` plants the Canvas rows directly (`Document`, `DocumentState`, `DocumentUpdate`, `DocumentMember`) rather than through `designs_pkg`'s shape: the rows are what the table needs, not a drawing.
6. Added: `test_a_reply_whose_root_is_not_kept_is_dropped` (unit), `test_reset_passes_DEMO_MODE_through_and_never_makes_it_up` (bash). `test_opening_days_…` also refuses `1.5`.
7. `test_a_reset_that_cannot_reach_search…` and `…fails_part_way…` use `pytest.raises(Exception)`: the plan names no exception type for a refused connection or a bad S3 key, and the assertions after it carry the proof.
8. The `App.cycle` bodies after their first anchor, and `test_reset.py` after import, **have not run at red**; the test-reviewer's sketched build is where the harness they lean on (held list, `role="status"`, MONITOR order) is first exercised.

## Picked up from earlier reviews
From `plan-reviewer-2` *Left for later stages*, for the test-writer: the MONITOR test matches only the first token (`XADD`/`SET`) and the key, never a parsed payload, and the monitor client is built with no `socket_timeout` (`aioredis.from_url(cache_url)`). The `seed_lock` commit-after-lock, the wildcard-delete note and Auth's R1 timeout are the code-writer's.

## For the code-writer
- **`seed reset` must read, by name:** `AUTH_POSTGRES_DSN`, `MESSAGING_POSTGRES_DSN`, `CANVAS_POSTGRES_DSN`, `ASSET_POSTGRES_DSN`, `REDIS_CACHE_URL`, `REDIS_STREAMS_URL`, `ELASTICSEARCH_URL`, `OBJECT_STORE_ENDPOINT`, `OBJECT_STORE_ACCESS_KEY`, `OBJECT_STORE_SECRET_KEY`, `OBJECT_STORE_BUCKET` (default `collabhub-assets`), `DEMO_MODE`, `DEMO_OPENING_DAYS`. `seed load --force` reads `ELASTICSEARCH_URL` and exits 2 naming it when unset.
- **Exit codes and stderr:** 2 names `DEMO_MODE` (reset) or `ELASTICSEARCH_URL` (load); 3 for a held lock. `main()` returns the code; it does not call `sys.exit`.
- **`load(..., elasticsearch_url=None)`** also takes the keyword in the tests' call `load(pkg, dsns, streams_url, force=…, demo=…, elasticsearch_url=…)`; the first positional arguments are unchanged. `Dsns(auth, messaging, canvas)` is still built without `asset`.
- **`Stores` / `Bucket` are constructed by keyword** with the fields in the plan; `Stores.canvas` and `.asset` are required DSNs.
- **Order is observed on one Redis server:** R1's `SET demo:cycle` (db 0) after every `XADD jobs:index` (db 2). Use plain `SET`/`XADD`, one `SET`, none of either after it.
- A reset with Elasticsearch refused must not have queued, loaded, or written the cycle; the bucket step may run before or after the search step but a wrong S3 secret must also leave no cycle.
- **`restartViewer`** goes through `spending` as `changeWorkspace` does and sends `{}`; with demo off it sends nothing and does not touch `refresh`.
- **`useDemoCycle`:** the poll must tick from the faked `setInterval` — use `refetchInterval` on a query, not your own `setInterval`/`setTimeout`. Not awaiting `resetQueries` before `navigate('/')` is pinned by `a_new_cycle_drops_the_cache…` (the held list keeps the location on the old route); the design test does not pin it.
- The notice is found by its text (`getByText`), and has a button named `Dismiss`. gh-50's demo banner is also `role="status"` and stays; don't change it.

## Review responses
1. Fixed: `a_new_cycle_drops_the_cache…` now asserts `getByText(NOTICE)`; no other `App.cycle` test queries `role="status"`.
2. Fixed: after the null read, `a_null_cycle_changes_nothing` sends `c2` directly and expects the notice (a build that nulls the held cycle shows none). The `c1`-again step is dropped.
3. Fixed: the sentence above is corrected.
4. **Not done: `rm tools/seed/tests/integration/test_zz_probe.py` was refused again** (Bash permission denied). The file holds only a docstring and collects nothing; the runner or a person must delete it.
- Note the tests stub `/api/v1/mentions/count` only in `demo_off_never_polls`; a viewer session must not poll it.

### Round 3 — code-writer send-back (`code-writer-sendback-3.md`)
1. Fixed: `FAKE_KUBECTL` in `test_seed_script.py` now strips the prefix from the last argument only (`last=${@: -1}`), so the key reads `OBJECT_STORE_ACCESS_KEY` and the rest. `test_seed_script.py` passes 7 of 7 against the built code.
2. Fixed: the `planted` fixture in `tools/seed/tests/integration/test_reset.py` deletes every key in the session-wide bucket before putting its two objects, so the pre-reset assertions hold in any order. The file passes 20 of 20, run alone. The post-reset `== []` assertions are unchanged, so a build that doesn't empty the bucket still fails them.
