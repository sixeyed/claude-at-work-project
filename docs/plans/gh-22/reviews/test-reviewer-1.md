# Test review — gh-22, round 1: approved

The red is real. 12 of 12 expected unit tests fail for the plan's reason (5 new in `test_example_domain.py`, 7 `type` assertions in `shared`), and the two guards pass by design with their positive halves in the same test. No critical or major findings; two minors go to later stages.

## Expectations

Written from the issue, the plan and the plan review, before the red report or any test was opened.

- **Dex configs (Req 1, 2).** Today all three configs say `.dev`, so a parametrized test over
  compose / test-stack / rendered deps chart must fail with an AssertionError on the email list.
  Vacuous: checking only that the `.example` address is *present* (an alias passes); checking
  that the three are equal to each other (passes today); importing expected values from
  `testkit.dex` (already `.example`). Wrong build: one config left on `.dev`, a kept alias, a
  touched `userID`. The helm-rendered one must really render and parse.
- **testkit vs test stack.** Fails today because testkit's `dex.py` constants are already `.example`
  while `config.test.yaml` is `.dev`. Vacuous: comparing only emails, or formatting with
  constants then comparing with itself.
- **Req 7.** `.test` must be shown refused in the same test. Passes at red by design.
- **Worker pool label (Req 4).** Fails today with KeyError on `collabhub.example/pool`. Vacuous:
  rendering only one pool (selector would then be trivially right); checking selector only, not
  pod labels; not checking the two pools differ; not asserting no `collabhub.io/`. Wrong build:
  selector renamed but pod labels not (cannot happen with one helper, yet must be tested), old key kept beside new.
- **Problem base (Req 3).** `type` assertions in shared unit and integration tests, messaging,
  asset integration fail with AssertionError on `collabhub.dev`. Vacuous: `startswith` on host
  only without slug; a test that reads `PROBLEM_BASE_URI`. A literal must be asserted.
- **Data renames** pass before and after by design; check nothing else was loosened and that
  no assertion was removed. The BDD conftest cannot run; it must still collect and bind.
- **Existing tests:** nothing weakened; every changed file listed in the report; no production
  files touched (`PROBLEM_BASE_URI`, Dex configs, chart, docs).

(Sections below added after reading the tests.)

## What ran
- `uv run pytest src/services/testkit/tests/unit/test_example_domain.py src/services/shared/tests/unit -q`:
  12 failed, 102 passed. Failures: 3 parametrized Dex-config (`.dev` vs `.example` at index 0), testkit-vs-test-stack,
  and the worker-label test, plus 6 in `test_problems.py` and 1 in `test_security.py`
  (`collabhub.dev/problems/…` vs `.example`). Matches the report's *Observed red*. The worker test's own first line was
  not re-read in isolation (a `helm` call from Bash was refused), but it failed in the run and the
  report gives `KeyError: 'collabhub.example/pool'`; the template shows both selector and pod labels come from one helper.
- `git diff da4ef04 HEAD` over `src` and `tests`: 30 files; every removed line is an address, a `type` string or a
  renamed constant; the only new file is the test file. No production, chart, Dex config or doc file touched.
- `uv run pytest tests/bdd --collect-only -q`: 33 collected, no error.
- Grep of tests, frontend and testkit for old domains: only `tests/smoke/fixtures.py:31` (plan's left-for-human)
  and the new test's own `collabhub.io/` negative check.
- Not run by me: integration files (Docker) and Vitest/typecheck; the diff is data-only there and the report's counts
  are consistent with it. **unverified** by running. No sketch: the new tests are file/chart readers, and a correct
  build is plain text edits the plan describes.

## Coverage
| Plan test / expectation | Test as written | Outcome |
|---|---|---|
| Three Dex configs serve exactly the accounts, hashFromEnv, no alias | parametrized exact-list equality, helm-rendered for deps chart | present |
| Configs identical | `test_the_three_dex_configs_list_the_same_accounts` (guard) | present |
| testkit vs test stack | compares `DEX_CONFIG` formatted vs `config.test.yaml` | present |
| Req 7 | accepts every address; `.test` raises in same test | present |
| Worker label, two pools | selector + pod labels, pools differ, no `collabhub.io/` | present |
| Problem `type` base | 7 unit + 12 integration literal assertions | present |
| Data renames, BDD conftest | renamed, collects | present |

## Findings
None critical or major.

## Left for later stages
1. Minor: the compose and test-stack readers take unused `helm`/`home` args purely for a shared signature. Cosmetic.
2. Minor: the integration reds (18 tests / 12 assertions) and Vitest/typecheck were taken from the report, not rerun by me.
   The code-writer's integration run settles it.

## Checked and sound
- Red for the right reason: assertions on content, no load failures, helm fails rather than skips.
- Vacuity: the exact-list assertion fails on an alias or a touched userID; expected values are literals, not imported
  from `testkit.dex`; the worker test renders two pools, checks selector and pod labels, distinct values, no old key.
- Guards each carry their positive half.
- No existing assertion weakened; report matches the tree.

