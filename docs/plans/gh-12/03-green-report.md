# Green — gh-12, round 1

Canvas now creates, lists, opens and renames designs (Alembic, four routes, openapi, CORS, Compose, test stack,
chart), and the SPA has a Designs page, an open design with an in-place rename, and a sidebar link. Every
test and check is green, including the new journey on its first run.

## Baseline
Not rerun in full before building: I read the red report and built against it. The red files were all
absent-module or missing-feature failures as that report says (Canvas unit/integration, chart, Vitest
files, journey); no existing test was seen failing. After building, every file the report lists passes:
Canvas 39 (unit 19 incl. `test_health`, integration 20), testkit chart tests within the 133 testkit unit
tests, Vitest 82 across the seven files the red report named.

## Built
| Task | Files | Tests now | Notes |
|---|---|---|---|
| 6 Canvas | `canvas/{rules,models,db,migrations,migrate,documents,openapi}.py`, `routers/{__init__,documents}.py`, `alembic/env.py`, `alembic/versions/0001_documents.py`, `alembic.ini`, `main.py`, `settings.py`, `pyproject.toml`, `uv.lock` | `uv run pytest src/services/canvas` 39 passed | `alembic>=1.14` via `uv add` |
| 7 Compose, chart | `docker/canvas/{entrypoint.sh,Dockerfile}`, `docker-compose.yml`, `docker-compose.test.yml`, `.env.example`, chart `migrate-job.yaml`, `values.yaml`, `ingress.yaml` | testkit unit 133 passed | Canvas published on 8013 in the test stack |
| 8 Contract | `openapi/canvas.json`, `package.json`, `types/canvas.ts` (generated), `lib/config.ts`, `lib/api/canvas.ts` | `tsc` clean | |
| 9 SPA | `features/canvas/{relativeTime.ts,useDesigns.ts,DesignsPage.tsx,DesignView.tsx,DesignTitle.tsx}`, `App.tsx`, `ChatLayout.tsx` | Vitest 82 of the 7 files; full suite 707 | |
| 10 Record | register D49 and D23, Conventions §3, docs 03 and 06, both READMEs, vocabulary §37 | lint | |

## What ran
- `npm --prefix src/frontend test` (full): 68 files, **707 passed**.
- `npm --prefix src/frontend run typecheck`: clean. `run lint`: clean. `run build`: built.
- `scripts/test.sh lint unit integration`: passed — unit 2206, integration 653.
- `scripts/test.sh e2e` (whole layer): passed — **28 passed**, including "Grace opens the design Ada created and renamed".
- `docs/test-report.md` is from those runs (revision `6857d520d620-dirty`); nothing changed after the e2e run except the plan's *Found while building* and this report.
- `python3 .claude/hooks/checks/conventions.py` over every new Canvas Python file: no findings. `.claude/hooks/security.sh`: clean ("ruff-bandit, conventions, gitleaks, semgrep"); note mktemp warnings from the script in this environment.

## Beyond the tests
- Doc-comments on the rules, route module, `rename_document`, `DesignTitle`, `useDesigns`, `relativeTime` (why `Intl` is not used, why options-level cache writes).
- `version` incremented and not returned or checked: `documents.rename_document`.
- `visibility` set explicitly on insert (`documents.create_document`), default `workspace` and CHECK in migration `0001`.
- Partial index `ix_documents_workspace_updated` (no test; by reading the migration).
- Malformed id → the same 404 (`routers/documents._parse_id`); name rule before any SQL.
- Workspace guard: `DesignView` disables its query and `<Navigate to="/d">` when the session's workspace differs from the one it opened in.
- Create across a switch: `DesignsPage` navigates only if still in the starting workspace.
- Sidebar Designs link closes the drawer (`onClick={closeDrawer}`); `data-testid`s exactly those of Task 5.
- `.env.example` `BDD_CANVAS_PORT`; README, compose header and doc 06 updated for eight ports / shell screens.

## Departures from the plan
- `clock_timestamp()` instead of `now()` for a rename's `updated_at` (reason in *Found while building*).
- `createDesign` checks `data === undefined` (typed `error: never`).
- A `DesignTitle` component, as the file map allowed.
- The first real run by hand on Compose and the no-test items in the plan were not done by me (see below).

## Picked up from earlier reviews
- Plan review 3 (typecheck gate): `tsc` clean after Task 9; 4 (create across a switch): guarded as above; 5 (doc 06 D48 paragraph): updated.
- Test review "Left for later stages": `DesignView` adds no second **Designs** link on an open design (only on not-found, where the shell link is also present but no test is on that screen).

## Left for the human
- **First real run** on `docker compose up -d --build`: create, rename, a blank rename, a made-up UUID v7 under `/d/`, a workspace switch on a design, two browsers renaming one design. Look for: the blank rename showing "A design needs a name." beneath the input; the made-up id showing the not-found text; the switch landing on `/d`.
- `CLAUDE.md`'s Testing section still says "seven ports" with no Canvas 8013 (not a delivery's to edit).
- The chart's migrate Job is proven only by the acceptance deploy.
- The assumed decisions 12–20 in the plan (e.g. `myRole` "editor" for non-owners).
