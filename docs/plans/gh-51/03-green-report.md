# Green — gh-51, round 1

Every GREEN task and the record are built. Vitest (1570), typecheck, ESLint, the SPA build, the seed tool's unit and integration tests, Auth's, and the whole e2e layer (36) are green. **Two tests cannot pass against any correct build and are sent back** (`reviews/code-writer-sendback-3.md`): a fake `kubectl` that mis-parses bash's `${*##…}`, and an assertion on a Garage bucket shared by the whole pytest session. They leave `scripts/test.sh unit` and `integration` red by one test each; `lint` was already red on `tools/delivery/delivery/labels.py`.

## Round 2 — after the send-back (`reviews/code-writer-sendback-3.md`)
The test pair fixed both tests. Reran: `test_seed_script.py` 7 passed; `scripts/test.sh unit integration`: **both green (883 integration passed)**. The code was unchanged since the e2e run (36 passed), so e2e was not rerun and `docs/test-report.md` holds its last result. `lint` remains red only on `tools/delivery/delivery/labels.py` (not this branch's). Send-back 1 and 2 are resolved; the "Left for the human" list below stands.

## Baseline
Taken from the red report rather than rerun by hand: the tree was as `02-red-tests.md` says (`seed.demo`, `seed.reset`, `seed.stores`, `./cycle` and `restartViewer` missing; `test_load.py` 30 existing tests passing; `test_demo_mode.py`'s existing tests passing). The first runs after each task matched it. No difference found.

## Built
| Task | Files | Tests now | Notes |
|---|---|---|---|
| 6 | `tools/seed/seed/{demo,stores,reset}.py` (new), `load.py`, `stages.py`, `pyproject.toml`, `uv.lock` | `test_demo.py` 22 pass; `tools/seed/tests/integration` 54 pass (test_reset 20, test_load 34) | one lock (`SEED_LOCK_KEY`), `empty_*`, `write_cycle`; `load` takes the lock and empties search on every `--force` |
| 7 | `auth/{cycle,main,schemas}.py`, `routers/demo.py` | `test_demo_mode.py` 17 pass | `read_cycle` fails open; `app.state.cache` |
| 8 | `scripts/{seed,deploy}.sh`, `scripts/lib/preview.sh`, `docker-compose.seed.yml`, `.env.example` | `test_demo_scripts.py` 18 pass; `test_seed_script.py` 6 of 7 pass | the seventh is send-back 1 |
| 9 | `features/demo/{cycle,useDemoCycle}.ts`, `DemoRestartedNotice.tsx`, `lib/auth/{session,api}.ts`, `App.tsx` | `cycle.test.ts` 5, `session.test.ts`, `App.cycle.test.tsx` 9 pass | |
| 10 | register D59 (+ D58, D29 notes), docs 01/05/06, ch10 seed design, README, `values.yaml`, `worker/index.py` docstring, ADR `261205-a-demo-resets-by-emptying-and-reloading.md` | — | sweep clean |

## What ran
- `npm --prefix src/frontend test`: **1570 passed**. `run typecheck`: clean. `run lint`: clean. `run build`: built (chunk-size warning, as before).
- `scripts/test.sh lint unit integration`: **lint ❌** — `tools/delivery/delivery/labels.py` not `ruff format`-clean, as in the plan's baseline (ruff itself passes on my files); it stopped there. `scripts/test.sh unit integration`: **unit ❌ 2004 passed, 1 failed, 11 skipped** — `test_seed_script.py::test_reset_on_k3d_runs_seed_reset_with_every_store` (send-back 1); it stopped before Vitest, which I ran by hand (above).
- `scripts/test.sh integration` (twice): **882 passed, 1 failed** — `test_reset.py::test_without_demo_mode…` (send-back 2). `scripts/test.sh integration -- tools/seed src/services/asset`: 89 passed.
- `scripts/test.sh e2e`: **36 passed**. Last run, so the committed `docs/test-report.md` has e2e green and unit/integration/lint red as above.
- `python3 .claude/hooks/checks/conventions.py` over the seven Python files changed or created: no findings. `.claude/hooks/security.sh`: clean.
- No rerun after my last change except lint/Markdown: the code was unchanged after the integration and e2e runs.

## Beyond the tests
- `seed_lock` commits after `pg_try_advisory_lock` (`stores.py`), so an `idle_in_transaction_session_timeout` cannot kill the lock mid-run (plan-reviewer-2).
- Search is emptied by resolving to **concrete** index names, never a wildcard (`stores._delete_indices`), with the auto-created-`messages` retry in `empty_search`.
- `load` exits 2 for `--force` without `ELASTICSEARCH_URL`, 3 for a held lock, printing to stderr (`load.run`); `reset` exits 2/3 likewise (`reset.run`).
- `Dsns.asset`, `ensure_messages_index`'s docstring, the `AuthConfigResponse` and `AuthConfig` comments, `seed.sh`'s usage block, `.env.example` (`DEMO_OPENING_DAYS`, `SEED_REDIS_CACHE_PORT`).
- `DEMO_MODE` is inherited from the caller's environment; `seed.sh` never sources it from `.env`.

## Departures from the plan
1. `empty_databases` takes an iterable of DSNs (not `Dsns`): `stores` cannot import `load`. `Dsns.asset` is still added.
2. `seed.sh`'s forwards are built in a loop; the same argv.
3. `seed reset` also reports no `designs` count (there are none).
All three are in *Found while building*.

## Picked up from earlier reviews
- *commit after the try-lock*: done. *Concrete index names only*: done. *Auth's R1 client has no socket timeout*: unchanged, made no worse (one read in demo mode only).
- *gh-50's `role="status"` banner stays*: untouched; the notice is found by text.
- *`test_zz_probe.py`*: could not be removed — `rm` of a test file is refused to this stage. A person deletes it; it holds a docstring only.
- *Known limit* (a build that invalidates on every unchanged poll passes `an_unchanged_cycle_keeps_the_cache`): `useDemoCycle` does neither.

## Left for the human
- Delete `tools/seed/tests/integration/test_zz_probe.py`.
- `scripts/test.sh lint` stays red until `tools/delivery/delivery/labels.py` is formatted (not this branch's).
- The first real run is the acceptance pass: `preview up` under `DEMO_MODE` runs `seed.sh --target k3d --reset`. Watch what the plan's *For the acceptance-reviewer* lists; in particular that `collabhub-asset` carries `OBJECT_STORE_ACCESS_KEY`/`SECRET_KEY` and that `svc/elasticsearch`, `svc/garage` and `svc/redis-cache` forward — none of that runs in a test.
- Compose target of `seed.sh --reset` is untested (it reads the developer's `.env`), as the plan says.
