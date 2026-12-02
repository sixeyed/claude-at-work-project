# Plan review — gh-22, round 1: approved

Approved. The plan covers every requirement clause by clause, and records each place it
departs from the issue (three files no stage may write, Req 6's grep printing exactly those
four lines, new unit tests the issue didn't ask for). Every path, line, test name and library
claim I checked holds. Three minor findings are below for the later stages.

## Expectations

Written before the plan was opened, from the issue, `agent-context.md`, `rules.py` (write
scopes), the live grep (73 hits, 48 files), `testkit/dex.py`, `charts/collabhub-deps/templates/dex.yaml`,
`_helpers.tpl`, conventions §4.2 and the installed `email-validator` 2.3.0.

### Decisions
- E1. **Files no stage may write.** `.github/workflows/preview.yml` (denied to every stage),
  `tests/smoke/fixtures.py` (outside the test-writer's `TESTS|tests/bdd/` scope and inside the
  code-writer's `tests/` denial) and `tools/delivery/delivery/run/__init__.py` (`tools/` is in
  no stage's write scope). The issue's *Services touched* and Req 5 name all three. How does
  the plan route each — left for the human, with the exact edit — and what does it do about
  Req 6, whose grep cannot be empty while they are untouched?
- E2. **Req 6's grep at verification.** Is "finds nothing" read as literally nothing (unmeetable
  — see E1), or "nothing but the named human-owned files"? Which, recorded where?
- E3. **RED vs GREEN split.** Every test, test helper and fixture that names an address
  (`testkit`, conftests, `factories.ts`, Vitest files, `tests/bdd/conftest.py`) is test-writer
  work; production, config, charts, docs, scripts are code-writer work. Does every file-map row
  sit in its stage's scope?
- E4. **Which RED tests are expected to stay green at the gate**, and is that declared? A pure
  data rename (Vitest emails, `test_oidc.py`, conftests) passes before and after; only
  `PROBLEM_BASE_URI` assertions go red.
- E5. **Does anything new pin Req 1/2** — all three Dex configs identical, `.example` accounts,
  no `.dev` account — or is it left to e2e plus the grep? If left, declared under what no test
  covers?
- E6. **Conventions doc line**: the issue says line 128; the example is at line 131. Correction
  recorded?
- E7. **Seed tool** — is `tools/seed` on this base? (It isn't in the worktree.) Settled per
  *Decided already*?

### Conflicts
- C1. Req 5/6 and *Services touched* (preview.yml, smoke fixtures, runner) against the shared
  context's write rules — the issue asks the delivery for files it cannot write.
- C2. Req 1 ("all three configs say exactly the same") against `testkit/dex.py`, which generates
  a fourth Dex config for integration tests — kept in step?
- C3. Req 2 ("the old address does not sign in") against existing local Compose/k3d stacks:
  Dex's `checksum/config` annotation hashes only `.Values.origin` and `.Values.dex`, not the
  static passwords in the template, so `helm upgrade` of the deps chart would not restart Dex.

### Tests
- T1. `test_problems.py`, `test_security.py` (unit and integration) and every messaging/asset
  integration assert on the new base URI and fail at RED for the right reason
  (assertion on `type`, not a load error).
- T2. A test where `type` is built from `PROBLEM_BASE_URI` vs a literal — at least one asserts
  a literal so a build that changes nothing fails.
- T3. Integration sign-in through testkit's Dex with `.example` proves Dex and Auth accept the
  domain (the issue's assumption "Dex accepts `.example`").
- T4. BDD sign-in with `.example` against the changed `docker/dex/config.test.yaml`.

### Risks
- R1. Worker Deployment selector is immutable: an existing k3d or preview namespace upgraded in
  place fails. Does the plan say how the acceptance preview is fresh, or what to do if not?
- R2. Dex not restarted on a deps upgrade (C3).
- R3. Existing dev databases: ada matched by `(provider, subject)` keeps `ada@collabhub.dev`
  as her stored email — acknowledged, no migration (Decided already)?
- R4. A Problem `type` reader outside `shared`'s tests — checked: messaging conftest line 255
  stubs one, nothing reads it; SPA and smoke don't.
- R5. `.claude/agents/acceptance-reviewer.md` already says `.example` on this base — confirmed.

## Coverage

| Issue item or expectation | Plan | Outcome |
|---|---|---|
| Req 1: three accounts on `.example`; usernames, `userID`s, password unchanged; configs identical | D2, Task 1 parametrized test (exact list, `hashFromEnv`) and the same-accounts test, Task 4 | covered |
| Req 2: no `.dev` account, no alias, old address refused | the parametrized test pins the exact list, so a fourth entry fails; acceptance check 2 | covered |
| Req 3: `PROBLEM_BASE_URI` new host, slugs unchanged | Task 1 (7 unit assertions), Task 2 (12 integration), Task 4 | covered |
| Req 4: pool key in selector, pod labels and comments | Task 1 worker-pool test (two pools rendered, selector and pod labels, no `collabhub.io/`), Task 4 | covered |
| Req 5: every test, fixture, script, workflow, comment, runner message, doc | file map: 47 files, every grep hit I found; three left for the human (D9) | covered, with D9 |
| Req 6: grep finds nothing | D10: it prints exactly four lines until a person edits them; correction 2 | settled (E1, E2, C1) |
| Req 7: no special-use domain | Auth-accepts test, which also proves `.test` is refused in the same test | covered |
| *Where the rules meet*: linking, test layers, selector with pod label | e2e, the testkit-vs-test-stack test, the worker-pool test | covered |
| *Paths*: Compose, test stack, PR preview, k3d, any 4xx/5xx | Task 6, e2e, left for the human (D9), README recreate note (D15) plus acceptance, Tasks 1–2 | covered |
| Assumptions: no outside `type` reader; Dex accepts `.example`; no secret names an address | self-review; also proven at integration by testkit's real Dex, which moves at RED | covered |
| Decided already: domain, history, `.claude`, no migration, seed | D1, D6, D7, D8 (`tools/seed` absent — confirmed), deliberately unchanged list | covered |
| Tests section: `test_problems`, `test_oidc`, `test_security`; grep at verification | Tasks 1, 2, 6; new tests recorded as D11 (assumed) | covered |
| Record: conventions doc, READMEs, `.env.example` | Task 5; line 131 corrected (E6) | covered |
| Not in this issue | *Not in this plan* | covered |
| E3: RED/GREEN split in scope | self-review, checked against `rules.py:243-288` row by row | settled |
| E4: tests green at red declared | *Green at red, by design*; the two guards named | settled |
| E5: Req 1/2 pinned | Task 1 | settled |
| C2: testkit's fourth Dex config | `test_testkit_dex_serves_the_accounts_the_test_stack_serves` | settled |
| C3/R1/R2: in-place upgrade | D15 (recreate, README sentence). The recreate also covers Dex's checksum gap | settled |
| R3: stored email on an old dev DB | not mentioned | see finding 3 |

## Findings

### 1. Task 6 runs commands the code-writer may not run — minor
**Where:** Task 6, the grep and *First real run*, and *For the acceptance-reviewer*, check 4 ·
**Checked:** `rules.py:108-204`. The code-writer's Bash covers `git log/show/diff/status/branch`,
`scripts/test.sh`, `security.sh` and `conventions.py`. It does not cover `git grep`, `docker compose`,
`$(…)` or a browser. The acceptance-reviewer has no `git grep` either.
Req 6's only check is written as a `git grep` that both stages will find refused. The Grep tool
does the same job. Searched case-insensitively, without the path filter, it found
the same 47 files here, `.github/` and `.env.example` included. Name it, with the five excluded
directories as a glob, so the green report and the proof show the same search the issue
specifies. `conventions.py` with no arguments already runs over the files changed since HEAD. The
first real run is in the exemplar, so it isn't this plan's invention. If it can't run, the e2e
layer's fresh Compose test stack already covers *Paths* row 1. Req 2 is then covered by the unit
test and acceptance check 2, and the green report should say so.

### 2. Is acceptance meant to approve or to stop? — minor
**Where:** *For the acceptance-reviewer* against *Left for the human* item 1 · **Checked:** the
`ada` fixture at `tests/smoke/fixtures.py:31,93` and the three tests in `test_platform.py:50-66`.
The first section tells the acceptance-reviewer to record the three failing `ada` smoke tests in
the proof, which reads as "not a blocker". Item 1 says to make the fixture change "before
acceptance is rerun", which reads as "acceptance will stop". A stop here would be a predictable,
avoidable one. The acceptance-reviewer's own pack under `build/acceptance/` covers the
sign-in for checks 1–3. Settle it by saying plainly that those three failures, explained by
D9, do not by themselves block approval.

### 3. A developer's existing Compose database keeps `ada@collabhub.dev` — minor
**Where:** D7, D15, Task 6 step 1 · **Checked:** `link_identity` matches on `(provider, subject)`
first, and `userID`s are unchanged, so the Dex subject is the same.
On a Compose stack whose Postgres volume predates the change, `ada@collabhub.example` signs in to
her old account, which still stores and shows `ada@collabhub.dev`. That is no migration, as
the issue decided, but nothing tells a developer. The README note covers k3d only. It also means
Task 6 step 1 proves "a fresh stack" only if the stack really is fresh (`down -v` first).
One clause in the README note would settle it.

## Left for later stages

- Findings 1–3, for the code-writer (Task 6, README) and the acceptance-reviewer (finding 2).
- The deps chart's Dex `checksum/config` hashes only `.Values.origin` and `.Values.dex`, not the
  `staticPasswords` in the template (`dex.yaml:89`). A `deploy.sh infra` on an old cluster
  updates the Secret but doesn't restart Dex, which would keep serving `.dev`. D15's "recreate the
  cluster" covers it. If the code-writer words the README note as "the app" only, it no longer
  does.
- D11 and D14 are **assumed** (new unit tests; no ADR or register entry). Both are defensible, and
  listed for the human.

## Checked and sound

- Base: the branch's parent is `da4ef04` (`git log`). No unmerged sibling branch (`git branch -a --no-merged main`).
- Sweep: every one of the 47 files a case-insensitive Grep found is in the file map or *Left for the human*.
  The three left-for-human files really are outside every stage's scope (`rules.py:243-288`).
- Corrections 1–3 hold: conventions example at `:131`; the three files; the smoke `ada` fixture.
- Library: `email-validator` 2.3.0 rejects special-use names at `syntax.py:638-645`; `example` is
  commented out of the list; pydantic calls it with `check_deliverability=False` (`networks.py:1320`).
- `AddMemberRequest` (`auth/schemas.py:159-176`): `{"email": e}` alone validates, because `role`
  has a default and the model validator needs exactly one subject. So the `.test` refusal fails on the
  email, not on a missing field.
- Chart: `selectorLabels` feeds both the selector (`deployment.yaml:28`) and the pod labels (`:36`).
  `notify` is disabled by default but lists a stream (`values.yaml:267-280`). `test_preview_charts.py:42-51`
  takes `DEPS_CHART_FILES` from `common.sh`. testkit depends on `collabhub-auth`.
- Expected reds: the seven unit and twelve integration `type` assertions match the files line
  by line. `KeyError` on a missing `matchLabels` key is right. The data renames and two guards are
  declared green at red, and each guard proves its positive.
- `messaging/tests/integration/conftest.py:255` is a stub that `messaging/` never reads `type` from.
- Workflow rules: 397 lines; header and sections in the exemplar's order; RED tasks 1–3 run before
  GREEN, behind the test-reviewer gate; no task commits; *Found while building* empty; nothing built
  on a 🔴 (D6 untouched, D5 🟢); the record is in Task 5; verification names lint, unit,
  integration and e2e.
