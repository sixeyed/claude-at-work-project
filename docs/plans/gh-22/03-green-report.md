# Green — gh-22, round 1

Built Tasks 4 and 5: the three Dex configs, `PROBLEM_BASE_URI`, the Worker pool label key and every script, doc and comment now say `collabhub.example`. Every test layer and check is green; three files no stage may write are left for the human.

## Baseline
`uv run pytest testkit/tests/unit/test_example_domain.py shared/tests/unit`: 12 failed, 102 passed — exactly the red report. Vitest/typecheck were data-only renames, taken from the red report.

## Built
| Task | Files | Tests now | Notes |
|---|---|---|---|
| 4 | `shared/shared/problems.py`; `docker/dex/config.yaml`, `config.test.yaml`; `charts/collabhub-deps/templates/dex.yaml`; `charts/collabhub/templates/_helpers.tpl`, `worker/networkpolicy.yaml` | 114 passed (Task 1 files) | only the three `email:` values per config, the base host, the pool key and two comments |
| 5 | `scripts/deploy.sh`, `scripts/manual/seed-chat.py`, `auth/scripts/sign-in.py`, `auth/auth/cookies.py`, `auth/api.http`, `auth/README.md`, `README.md`, `.env.example`, `docs/design/00-platform-conventions.md` | lint, e2e | README gains the recreate note (decision #15) |

## What ran
- `scripts/test.sh lint unit integration`: lint clean (ruff, conventions, workflows, frontend, helm); unit pytest 1648 passed, Vitest 1059 passed (86 files); integration 747 passed.
- `scripts/test.sh e2e`: 33 passed (fresh test stack; every scenario signs in as `.example`).
- `npm --prefix src/frontend run typecheck`: clean. `run build`: built.
- `python3 .claude/hooks/checks/conventions.py`: no findings. `.claude/hooks/security.sh`: clean (its `mktemp` noise is environmental).
- Req 6's search (Grep tool, case-insensitive, excluding the five directories) prints exactly:
  `.github/workflows/preview.yml:167`, `:184`; `tests/smoke/fixtures.py:31`; `tools/delivery/delivery/run/__init__.py:651` — plus `testkit/tests/unit/test_example_domain.py:194`, the new test's own deliberate `collabhub.io/` negative check.
- After the last run only `README.md` wording changed (Markdown), so lint and the other layers were not rerun.

## Beyond the tests
- `README.md` ~l.279–285: recreate-not-upgrade note covering selector immutability, Dex not restarting, and an old Compose DB keeping its stored `.dev` email (plan review finding 3).
- Conventions doc example, `.env.example`, sign-in docs/scripts, `cookies.py` docstring.

## Departures from the plan
None in the code. The README note words the old address as "the old `.dev` address" so it doesn't add a grep hit.

## Picked up from earlier reviews
- Plan review 1: used the Grep tool for Req 6 (done); README note covers Compose DB and Dex checksum (done); finding 2 is for the acceptance-reviewer.
- Test review: minors are cosmetic / settled by this run's integration pass (747 passed).

## Left for the human
- `tests/smoke/fixtures.py:31` → `ADA = "ada@collabhub.example"` (needed for the standard smoke pack's three `ada` tests).
- `.github/workflows/preview.yml:167,184` and `tools/delivery/delivery/run/__init__.py:651` → `.example` addresses.
- The first real run by hand on Compose (`docker compose down -v && up -d --build`): sign in as `ada@collabhub.example`/`collabhub`; `ada@collabhub.dev` must be refused; a random-UUID `GET /api/v1/channels/<id>` must be 404 with `type` `https://collabhub.example/problems/not-found`. Not run here (no browser/`docker compose` in this stage).
