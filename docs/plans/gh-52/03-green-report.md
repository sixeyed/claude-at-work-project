# Green — gh-52, round 1 (after the send-back returned)

Every GREEN and finishing task is built and every layer is green. The two tests sent back
(`reviews/code-writer-sendback-3.md`) were fixed by the test-writer; against the unchanged code both pass, and
`scripts/test.sh lint unit` now passes (Vitest 147 files, 1570 tests; Python unit all green).
Integration (900) and e2e passed on the earlier run; no input to them changed since (only two unit test files), so
they were not rerun. The committed `docs/test-report.md` holds unit and lint from this run.

## Baseline
Not rerun before building: the red report's counts were taken as given, and the first runs of each file failed
as its *Observed red* says (`ModuleNotFoundError: seed.replay`, `cannot import name …`). The unit run after the build:
`2 failed, 2103 passed, 11 skipped` (red report baseline 3575 passed at a different revision, the layer's
count differs by what `scripts/test.sh unit` selects now).

## Built
| Task | Files | Tests now | Notes |
|---|---|---|---|
| 6 `cache_client` | `shared/cache.py`, `shared/__init__.py`, four `main.py` | Task 2: 6 passed (unit 1, integration 5) | 1 s timeouts, no retries |
| 7 `act-as` | `auth/identities.py` (`act_as_membership`), `schemas.py`, `routers/internal.py`, `main.py` | Task 1: 8 passed | CH001 waiver names the scope |
| 8 the replay | `seed/replay/{plan,text,tokens,runner,writer,status,command}.py`, `seed/{demo,designs,load,reset,stages}.py`, `tools/seed/pyproject.toml`, `uv.lock` | unit 285 passed of 286; integration `tools/seed` 60 passed | the one unit failure is send-back item 1 |
| 9 chart, image, scripts | `charts/collabhub/{values.yaml,templates/demo/*,templates/{auth,messaging,canvas}/networkpolicy.yaml}`, `charts/collabhub-deps/*`, `docker/demo/Dockerfile`, `scripts/{build,deploy,seed}.sh`, `scripts/lib/{common,preview}.sh`, `.env.example` | chart 9/9, build 3/3, dockerfiles, scripts: all but send-back item 2 | |
| 10 record | register D60 (+D58, D59 text), Conventions §5.2 and §5.5, doc 01 (route, client), ch10 design, README, ADR `261207-a-demo-replays-through-the-apis.md` | lint | sweep for `preview_seed_demo`, `no image installs`, `dev-only`, `stalls`: nothing stale left in docs, scripts, charts |

## What ran
- `scripts/test.sh lint unit integration` stopped after unit: `2 failed, 2103 passed, 11 skipped` (the two sent back).
- `scripts/test.sh integration`: **900 passed**. `scripts/test.sh e2e`: **passed**. `scripts/test.sh lint`: **passed**
  (ruff, eslint/types, helm). The committed `docs/test-report.md` therefore shows unit failed, the rest passed.
- `uv run pytest tools/seed/tests/integration`: 60 passed (a cycle against the real services, viewer watching, no token in log).
- `helm lint charts/collabhub --values values-k3d.yaml --set demo.enabled=true …`: 0 failed.
- `python3 .claude/hooks/checks/conventions.py` on every new and changed Python file: clean. `.claude/hooks/security.sh`: clean.
- The Vitest, typecheck and SPA build were not run: no SPA file changed (plan: SPA unchanged).

## Beyond the tests
- `act-as` doc-comment, the CH001 waiver and the log line: `auth/routers/internal.py`.
- `shared/cache.py` doc-comment on why 1 s and no retries; Conventions §5.2 text.
- `ApiWriter.join` closes an earlier client before reconnecting (`replay/writer.py`); quiet socket loggers so the handshake
  token is never logged.
- `Deployment` strategy `Recreate`, one replica, no Service, ingress `[]` (`templates/demo/`); chart comments for decision 19/20.
- `draw`'s cancel-safe `leave`, and `run_forever` logging a failed reset or a stopped cycle (`replay/runner.py`).
- The pace and the `unpostable` count are logged at each cycle start (`replay/command.py`): `replaying N messages over H h: one every S s, gap scale K`.

## Departures from the plan
See *Found while building* in the plan: a 401 handled inside `ApiWriter`; `APP_ORIGIN` required; `seed_package` split;
quiet socket loggers; liveness probe only; the two sent-back tests.

## Picked up from earlier reviews
- plan-reviewer-2: close an earlier client before a `join` retry — done. D60 text does not repeat the "empty named
  design when join is skipped" note (minor, left).
- test-reviewer-2: viewer test margin — a timing note; the integration test passed on this run.
- plan-reviewer-2 (Worker lag under about one message a second): left for the acceptance pass.

## Left for the human
- The first real run: the `preview:demo` preview. Watch the demo pod's log for the reset, `replaying N messages over 6 h`
  and the `unpostable` count; `kubectl port-forward deploy/collabhub-demo 8000` then `/status`; `#general` gaining messages;
  a design appearing with shapes and a cursor; `GET /api/v1/internal/demo/act-as` on the origin answering the SPA.
- `scripts/build.sh demo` downloads the real seed package (a release asset): not run here.
- The Dockerfile `docker/demo/Dockerfile` was not built (no Docker build in this stage).
