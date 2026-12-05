# Green — gh-50, round 1

Built every GREEN task (7–11) and the record (12), then verified. Unit, integration and end-to-end are green
and the SPA builds and typechecks. The **lint layer of `scripts/test.sh` is red for a reason outside this
work**: `tools/delivery/delivery/labels.py` (merged to `main` in #49) is not `ruff format`-clean, and no stage
may write `tools/delivery/`. Everything else in lint passes (ruff check, ESLint, hooks).

## Baseline

Not taken separately: the worktree matched the red report's description on the first runs (the first
`pytest` of Task 7's files failed at collection exactly as *Observed red*). The seed tests could not be run at
red or by hand (`uv run --all-packages` is not permitted); they ran, and passed, under `scripts/test.sh integration`.

## Built

| Task | Files | Tests now | Notes |
|---|---|---|---|
| 7 | `shared/security.py`, `shared/__init__.py`, four `settings.py` | shared + settings unit pass | `is_read_only`, `refuse_read_only`, `RequireUser(writes=)`, `require_writer(_sensitive)` |
| 8 | `auth/{identities,schemas,main}.py`, `routers/{demo,auth,federation,users,preferences,workspaces}.py` | Auth unit + `test_demo_mode`, `test_read_only` pass | six routes dark via `not_in_demo`; `/auth/config`, `/auth/viewer` |
| 9 | Messaging routers + `realtime_writes.py`; Canvas `documents.py`, `realtime.py`; Asset `assets.py` | the three walks and socket/presence tests pass | 14 + 2 + 2 routes; socket refusals; viewer presence silent |
| 10 | `tools/seed/seed/load.py`, `scripts/{seed,deploy}.sh`, `scripts/lib/{common,preview}.sh`, chart values + 4 ConfigMaps, `.env.example` | chart, script and seed tests pass | `--demo`, `DEMO_MODE`, `preview_seed_demo` |
| 11 | `lib/auth/{api,session,readOnly}.ts`, `App.tsx`, 20 feature files | all 145 Vitest files pass; `tsc` clean | see the plan's *Found while building* |
| 12 | register D58 (+ D51 amendment), conventions §5.3/§5.4, docs 01, 03, 06, ADR 261205, README | — | sweep: no other role list to amend |

## What ran

- `uv run pytest` over shared, Auth, Messaging, Canvas, Asset unit and the read-only/demo integration files: green while building.
- `npm --prefix src/frontend test`: **145 files, 1551 tests passed**. `run typecheck`: clean. `run lint`: clean. `run build`: built.
- `scripts/test.sh lint unit integration`: lint **failed** (the `labels.py` format above, nothing else); the script stops there, so I ran `scripts/test.sh unit integration`: **unit 3523 passed, 0 failed, 11 skipped; integration 857 passed**, including all 30 `tools/seed` load tests.
- `scripts/test.sh e2e`: **36 passed** (baseline 35 + the existing set; the whole layer, once).
- `python3 .claude/hooks/checks/conventions.py` over the 19 changed Python files: clean. `.claude/hooks/security.sh`: clean (ruff-bandit, conventions, gitleaks, semgrep).
- `docs/test-report.md` shows Lint ❌, Unit ✅, Integration ✅, End-to-end ✅ at `bd859f5…-dirty`.

## Beyond the tests

- Doc-comments on the rule (`shared/security.py`), the viewer constants (`identities.py`), `demo.py`, `renewViewer`, `CanvasSync`/`AwarenessClient` read-only notes, the `realtime_writes.py` and `canvas/realtime.py` module docstrings.
- Messaging/Canvas/Asset `demo_mode` fields commented as acted on by nothing yet (decision 13).
- The record: D58, the D51 amendment, conventions, docs 01/03/06, ADR, README.
- `scripts/seed.sh` usage and `deploy.sh` header name `DEMO_MODE`/`--demo`; `.env.example` has `DEMO_MODE=false`.

## Departures from the plan

None to an interface. The five build-time choices (layout effect, `Home`, `only_in_demo`, `leave_document`, OpenAPI) are in the plan's *Found while building*.

## Picked up from earlier reviews

- Run `tools/seed`'s four loader tests: done, passing.
- Walks demand `require_writer` on every non-GET `require_user` route: done (Asset's two, Canvas's two, Messaging's fourteen, Auth's five).
- The 0.5 s sleeps in the socket negatives: untouched.
- No test for `/auth/viewer` with no viewer row or a malformed body, nor `leave_channel` as a viewer: the first is the same 404 branch as a non-member; both are minor and unpinned.

## Left for the human

- Fix `tools/delivery/delivery/labels.py` formatting (`ruff format`), so `scripts/test.sh lint` is green.
- First real run: the acceptance pass deploys `preview:demo`. Watch: opens in `#general` with the banner, no composer, never `/sign-in` (nor via `/auth/callback`); a switch to Northwind lists its public channels; two tabs on one design show an empty *People here* yet see a member's edits; a token held past 14 minutes renews; an idle peer's cursor shows only at its next heartbeat (expected); Konva's no-drag/no-transformer for a viewer (no unit test can see it).
- Nothing was deployed or seeded by this stage.
