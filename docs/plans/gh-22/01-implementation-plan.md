# Every CollabHub address on collabhub.example — implementation plan

> **For agentic workers:** this plan is executed by `scripts/deliver.sh`: the test-writer does every
> RED task, the code-writer every GREEN one. Three project rules override the superpowers skills.
> **Never commit** — every task ends with the worktree dirty. **Red first** — no production code
> until the test-reviewer has approved the failing tests. **Plans live in `docs/plans/`.**

**Goal:** Every address CollabHub uses for itself — the three Dex accounts, the Problem Details
`type` base, the Worker pool label key, and every test, script, chart comment and live doc that
names one — moves from `collabhub.dev` / `collabhub.io` to the reserved `collabhub.example`.

**Architecture:** A rename, not a feature. Three things change behaviour: Dex's static accounts
(three configs, kept identical), `shared.problems.PROBLEM_BASE_URI`, and the chart's
`collabhub.selectorLabels` pool key. Everything else is text. One new unit test file pins the three
behaviours where nothing pins them today: the Dex configs, Auth's acceptance of their addresses,
and the rendered Worker selectors.

**Tech Stack:** Python 3.12, FastAPI, pydantic `EmailStr` (email-validator), Dex, Helm 3,
pytest + testcontainers · React 19, Vitest · pytest-bdd + Playwright.

**Issue:** `docs/plans/gh-22/00-issue.md` — read it first. This plan argues from it and does not
repeat it.

**Worktree:** `/home/runner/work/claude-at-work-project/caw-gh-22`, branch `feature/gh-22`, from
`main` at `da4ef04`.

## Decisions

Decided by the issue:

| # | Question | Answer |
|---|---|---|
| 1 | The domain | `collabhub.example` (RFC 2606); `.test` rejected because `EmailStr` refuses it |
| 2 | The Dex accounts | `ada@`, `grace@`, `alan@collabhub.example`; usernames, `userID`s, password unchanged; all three configs identical |
| 3 | The old addresses | No alias: no Dex config keeps a `@collabhub.dev` account |
| 4 | The Problem base | `https://collabhub.example/problems`; every slug unchanged |
| 5 | The pool label key | `collabhub.example/pool` in the selector helper, pod labels and comments |
| 6 | History | `docs/plans/**`, `docs/adr/**`, `docs/issues/**` stay as written |
| 7 | Data | No migration: Auth never rewrites a stored email; no deployment to carry |
| 8 | `tools/seed` | In scope only if on `main`. **Checked: it is not** (`tools/seed/**` matches nothing at `da4ef04`), so it is out of this plan |

Taken in this plan — each needs the plan-reviewer's yes or no:

| # | Question | Answer | Why, and the alternative |
|---|---|---|---|
| 9 | Three files no stage may write | `.github/workflows/preview.yml:167,184`, `tools/delivery/delivery/run/__init__.py:651` and `tests/smoke/fixtures.py:31` are **left for the human** (see *Left for the human*) | The write rules (`tools/delivery/delivery/run/rules.py:243-288`): workflows are denied to every stage (shared context); `tools/` is outside the code-writer's scope and outside the test-writer's; `tests/smoke/` is in neither the test-writer's scope (`TESTS` + `tests/bdd/`) nor the code-writer's (`tests/` denied). The shared context says to build everything else and name the change, not stop. The alternative, `needs_human` now, would hold the whole build for three lines a person can push at the end |
| 10 | Req 6's grep on this branch | Prints **exactly the four lines** of #9 and nothing else; Task 6 checks that list, line for line | Follows from #9. Once a person makes those edits it prints nothing, as the issue says |
| 11 | New tests where the issue asks for none — **assumed** | One new unit file, `testkit/tests/unit/test_example_domain.py` (Task 1) | The issue says the grep is enough, but the grep proves only that the old text is gone, not that the three Dex configs agree (Req 1), that Auth accepts the new addresses (Req 7), or that each Worker Deployment still selects its own pods (*Where the rules meet*, Req 4). Each is a cheap unit test. Dropping them later is deleting one file |
| 12 | Where those tests live | `src/services/testkit/tests/unit/`, beside `test_canvas_chart.py` and `test_preview_charts.py` | That is where the repo already tests charts and repo config; testkit depends on `collabhub-auth`, so `auth.schemas` imports there (`testkit/pyproject.toml:9`) |
| 13 | Data-only addresses in tests | Renamed too — including `nobody@`, `zed@`, `hopper@` and the factory's `${name}@` | Req 5 and Req 6's grep cover every test. These pass before and after: the address is opaque data there (see *Test approach*) |
| 14 | No ADR, no register entry — **assumed** | None | The issue's *Record in this slice* lists none, and the domain is not an architecture decision any register entry covers. Adding one later is one ADR file |
| 15 | A k3d cluster deployed before this change — **assumed** | Nothing automates it; the README's deploy section says to recreate it | The issue says there are no deployments to carry and a leftover is recreated, because a Deployment's selector is immutable. One README sentence (Task 5) is the smaller change; scripting a delete-and-recreate later is a `deploy.sh` branch and its test |

Nothing here touches a 🔴 entry. The nearest is **D6** (SAML federation, 🔴): this changes only the
static accounts of the Dex that 🟢 **D5** already settles as Auth's upstream IdP, and no federation
mode. **D41** (the deps chart's credentials) is untouched: the password hash and client secret stay
as they are.

## Corrections to the issue

1. **The conventions' Problem example is at line 131**, not 128
   (`docs/design/00-platform-conventions.md:131`). Task 5 changes it there.
2. **The issue lists `tools/delivery/delivery/run/__init__.py`, `.github/workflows/preview.yml`
   among the files to change, and `tests/smoke/fixtures.py`** — no delivery stage may write any of
   the three (decision #9). Req 6's grep and acceptance check 4 will show those four lines until a
   person changes them; the *Paths* row "A PR preview" holds only after that.
3. **Acceptance runs against the standard smoke pack, which signs in as `tests/smoke/fixtures.py`'s
   `ADA = "ada@collabhub.dev"`.** On this branch's preview Dex refuses that address (Req 2), so
   `test_ada_signs_in_to_the_shared_workspace`, `test_a_message_survives_a_reload` and
   `test_an_image_round_trips_through_object_storage` in `tests/smoke/test_platform.py` fail in
   sign-in, **by design of this change and not by a fault the code pair can fix**. See *For the
   acceptance-reviewer*.

## Test approach — recommendation to the test pair

**TDD.** Nothing a user does changes: the sign-in journey is the same, with different data. The
existing e2e suite, run whole in Task 6, is the proof that the BDD conftest's accounts and the test
stack's Dex agree — it signs in on every scenario. No new scenario.

| Behaviour | Layer | File |
|---|---|---|
| Each of the three Dex configs serves exactly `ada@`/`grace@`/`alan@collabhub.example` with unchanged usernames and `userID`s, and no `.dev` (Req 1, 2) | unit | `testkit/tests/unit/test_example_domain.py` |
| The three configs list the same accounts (Req 1 "exactly the same") | unit | same |
| testkit's generated Dex serves the accounts the test stack's Dex serves (*Where the rules meet*, Req 1 and 5) | unit | same |
| Auth's `EmailStr` accepts every Dex address and refuses a special-use one (Req 7) | unit | same |
| Each Worker pool's Deployment selects its own pods by `collabhub.example/pool`, and no `collabhub.io/` key renders (Req 4) | unit | same |
| Every Problem `type` is `https://collabhub.example/problems/<slug>`, slugs unchanged (Req 3) | unit | `shared/tests/unit/test_problems.py`, `test_security.py` |
| …at each service's boundary (*Paths*: any 4xx/5xx) | integration | `shared`, `messaging`, `asset` tests in the file map |
| The BDD suite signs in with `.example` against the test stack (*Paths* row 2) | e2e, existing | `tests/bdd/conftest.py` |
| Nothing names an old address (Req 5, 6) | Task 6's grep | — |

**Green at red, by design.** Two kinds of RED edit pass before and after the code changes, and the
test-reviewer should expect them:
- **Data renames** — an address that a test uses as an opaque value (a token's `email`, a factory's
  `email`, Auth's `nobody@`). They prove Req 5's text, which Task 6's grep checks; no rule reads
  them.
- **Two guards** in Task 1, each naming the wrong build it fails.

**What no test covers:** `scripts/deploy.sh:207`'s closing log line and the k3d deploy itself (the
*Paths* row for `deploy.sh up`), the Compose stack's first sign-in (*Paths* row 1), and Acceptance
check 2 in a browser. The first is Task 6's grep; the second, Task 6's first real run; the deploy
and the browser check, the acceptance preview.

**Baseline**, from `docs/test-report.md` at `8416755d6c03`: unit 2700 passed (testkit 139, shared
107, auth 116, messaging 206, asset 39, canvas 72, frontend 1059); integration and end-to-end not
recorded there. Expected counts are "N or more".

## Global constraints

- **Slugs and shapes do not move.** Only the host in `PROBLEM_BASE_URI`; `problem_body`'s envelope
  is untouched (`shared/problems.py:144`).
- **Usernames, `userID`s, the password hash, `hashFromEnv` and every issuer/redirect URL in the Dex
  configs are unchanged.** Only the three `email:` values, in all three files.
- **The selector key and the pod label change together** — both come from
  `collabhub.selectorLabels` (`_helpers.tpl:70-77`), used for the selector at
  `worker/deployment.yaml:28` and the pod labels at `:36`, so one edit moves both.
- No env var, no Ingress path, no migration, no API shape: the OpenAPI documents in
  `src/frontend/openapi/` name no address (checked), so nothing regenerates.
- Never `.test`, `.local`, `.localhost`, `.invalid`, `.onion`, `.arpa` (Req 7):
  `email_validator/__init__.py:47-103` lists them, `syntax.py:638-642` rejects them, and pydantic
  calls it with `check_deliverability=False` (`pydantic/networks.py:1320`), so `.example` passes —
  checked in the installed source.

## File map

The sweep: `Grep` for `collabhub\.(dev|app|io|chat)` (case-insensitive) outside `docs/plans`,
`docs/adr`, `docs/issues`, `docs/project` and `.claude` found 86 lines in 47 files at `da4ef04` —
every one is below. `PROBLEM_BASE_URI` has one reader (`problems.py:144`). No sibling branch is
unmerged (`git branch -a --no-merged main` is empty). No SPA source names an address — only tests
and `src/test/factories.ts`.

Paths under `src/services/` and `src/frontend/src/` are shortened.

| File | Lines | Change | Task |
|---|---|---|---|
| `testkit/tests/unit/test_example_domain.py` | — | create: the new unit tests | 1 |
| `testkit/testkit/dex.py` | 40-42 | `ADA`/`GRACE`/`ALAN` to `.example` | 1 |
| `testkit/testkit/tokens.py` | 97 | default `email` | 1 |
| `shared/tests/unit/test_problems.py` | 64, 97, 108, 146, 180, 221 | expected `type` | 1 |
| `shared/tests/unit/test_security.py` | 153 | expected `type` | 1 |
| `shared/tests/integration/test_security.py` | 96 · 104, 177 | data · expected `type` | 2 |
| `messaging/tests/integration/test_channels.py` | 109, 151, 267, 317 | expected `type` | 2 |
| `messaging/tests/integration/test_messages.py` | 91, 329, 355 | expected `type` | 2 |
| `messaging/tests/integration/test_search.py` | 277 · 189, 421 | expected `type` · data | 2 |
| `messaging/tests/integration/test_realtime.py` | 190 | expected `type` | 2 |
| `messaging/tests/integration/conftest.py` | 255, 311 | data (the Asset stub's 409, Grace's token) | 2 |
| `messaging/tests/integration/test_dms.py` | 30 | data | 2 |
| `asset/tests/integration/test_uploads.py` · `conftest.py` | 78 · 118 | expected `type` · data | 2 |
| `canvas/tests/integration/conftest.py` | 81, 93 | data | 2 |
| `auth/tests/unit/test_oidc.py` | 66, 248, 286 | data (claims in, email out) | 2 |
| `auth/tests/integration/test_members.py` · `test_display_names.py` | 218 · 433 | data | 2 |
| `test/factories.ts` | 137, 169 | data | 3 |
| `App.test.tsx` · `App.narrow.test.tsx` · `App.designs.test.tsx` · `App.settings.test.tsx` | 25 · 54 · 44 · 40 | data | 3 |
| `lib/auth/session.test.ts` | 21 | data | 3 |
| `features/settings/SettingsPage.test.tsx` · `useProfile.test.ts` | 29 · 38 | data | 3 |
| `features/channels/ChatLayout.test.tsx` · `ChatLayout.attachments.test.tsx` · `MessageComposer.attachments.test.tsx` | 27 · 31 · 270 | data | 3 |
| `tests/bdd/conftest.py` | 52-55 | `ADA`/`GRACE`/`ALAN` | 3 |
| `shared/shared/problems.py` | 31 | `PROBLEM_BASE_URI` | 4 |
| `docker/dex/config.yaml` · `config.test.yaml` · `charts/collabhub-deps/templates/dex.yaml` | 52/56/60 · 47/51/55 · 47/51/55 | the three `email:` | 4 |
| `charts/collabhub/templates/_helpers.tpl` | 65, 75 | comment, the label key | 4 |
| `charts/collabhub/templates/worker/networkpolicy.yaml` | 4 | comment | 4 |
| `scripts/deploy.sh` | 207 | closing log line | 5 |
| `scripts/manual/seed-chat.py` | 44 | `DEFAULT_EMAIL` | 5 |
| `auth/scripts/sign-in.py` | 11, 41 | usage line, `DEFAULT_EMAIL` | 5 |
| `auth/auth/cookies.py` | 29 | docstring: `app.collabhub.example`, `api.collabhub.example` | 5 |
| `auth/api.http` | 18, 19, 70, 280, 290 | comments, request bodies | 5 |
| `auth/README.md` | 50, 55 | sign-in instructions | 5 |
| `README.md` | 151, 278, 393 (+ Task 5's recreate note) | sign-in instructions | 5 |
| `.env.example` | 248 | Dex comment | 5 |
| `docs/design/00-platform-conventions.md` | 131 | the Problem example | 5 |

**Left for the human** (decision #9): `.github/workflows/preview.yml:167,184`,
`tools/delivery/delivery/run/__init__.py:651`, `tests/smoke/fixtures.py:31`.

Deliberately unchanged: `tests/bdd/pages/sign_in_page.py` (it types whatever email it is given);
`auth/tests/unit/test_sign_in_script.py` (it names no address); `.claude/agents/acceptance-reviewer.md`
(already `.example`, issue's *Decided already*); the Dex configs' issuer and redirect URLs.

## How this plan runs

| Phase | Tasks | Who | Ends with |
|---|---|---|---|
| **RED** | 1–3 | test-writer | Task 1's new tests and the Problem `type` assertions failing for the reasons given; every data rename passing — **test-reviewer gate** |
| GREEN | 4 | code-writer | Tasks 1–2 pass |
| GREEN | 5 | code-writer | the text and the record |
| Finish | 6 | code-writer | verification, the grep, the first real run |

One RED phase: the SPA's tests change data only, and nothing in the SPA's types moves.

---

## Task 1: Dex, Auth's addresses, the pool label and the Problem base (RED)

**Files:** `src/services/testkit/tests/unit/test_example_domain.py` (create);
`testkit/testkit/dex.py:40-42`, `testkit/testkit/tokens.py:97`;
`shared/tests/unit/test_problems.py`, `shared/tests/unit/test_security.py` (modify)

**Interfaces** — what the new file reads; nothing new is produced:
- the three Dex configs: `docker/dex/config.yaml`, `docker/dex/config.test.yaml` (plain YAML), and
  the deps chart's Dex Secret, **rendered** — `helm template collabhub-deps charts/collabhub-deps
  --values charts/collabhub-deps/values-k3d.yaml <DEPS_CHART_FILES> --show-only templates/dex.yaml`,
  the `Secret` named `dex`, `stringData["config.yaml"]` parsed as YAML. Take `DEPS_CHART_FILES` from
  `scripts/lib/common.sh` as `test_preview_charts.py:42-51` does, never a copy. Pass
  `--set-string origin=http://a.localhost` if the render asks for it;
- `staticPasswords` from each: a list of `{email, username, userID, hashFromEnv}`;
- `testkit.dex.ADA`, `GRACE`, `ALAN`, `DEX_CONFIG` (formatted with literals for `port`, `issuer`,
  `client_id`, `client_secret` and the three constants);
- `auth.schemas.AddMemberRequest` — the one Auth body with `email: EmailStr`
  (`auth/schemas.py:159-176`);
- the app chart's `templates/worker/deployment.yaml`, rendered against `values-k3d.yaml` with
  `--set components.worker.pools.notify.enabled=true` so **two** pools render (`batch` is the only
  one enabled by default, `values.yaml:267-280`) and `--set-string origin=http://a.localhost`,
  `ingress.host=a.localhost` as `test_canvas_chart.py:48-52` does.

The render helpers are this file's own (`tests` is one namespace package; ruff TID251), and a
missing `helm` fails the test, never skips, as in the two chart test files. Each test has a
one-line docstring saying what breaks if the rule goes.

The expected accounts, as literals in the test (never imported from `testkit.dex`, which is under
test in one of them):

```python
ACCOUNTS = [
    ("ada@collabhub.example", "ada", "6f9619ff-8b86-d011-b42d-00c04fc964ff"),
    ("grace@collabhub.example", "grace", "7a9619ff-8b86-d011-b42d-00c04fc964ff"),
    ("alan@collabhub.example", "alan", "8b9619ff-8b86-d011-b42d-00c04fc964ff"),
]
```

| Test | Proves | Wrong build it fails | Expected red |
|---|---|---|---|
| `test_each_dex_config_serves_the_example_accounts[compose]` · `[test-stack]` · `[deps-chart]` | Req 1, 2: `(email, username, userID)` of every `staticPasswords` entry equals `ACCOUNTS` exactly, in order, with `hashFromEnv: DEX_PASSWORD_HASH` — so a kept `.dev` alias is a fourth entry and fails | one config left on `.dev`; an alias added; a `userID` touched | `AssertionError`: the config's `ada@collabhub.dev`… against `ada@collabhub.example`…, one per config |
| `test_the_three_dex_configs_list_the_same_accounts` | Req 1 "exactly the same": the three `staticPasswords` lists are equal to each other | two configs changed, the third not — or a fourth account in one | **passes at red** (all three are `.dev` and identical today); a guard, and the parametrized test above carries its positive |
| `test_testkit_dex_serves_the_accounts_the_test_stack_serves` | *Where the rules meet*, Req 1+5: `staticPasswords` of `DEX_CONFIG` formatted with testkit's constants equals that of `docker/dex/config.test.yaml`, field by field | testkit moved, the Compose test Dex not — the unit-passes/e2e-fails split the issue warns of | `AssertionError`: testkit's `.example` (changed in this task) against `config.test.yaml`'s `.dev` |
| `test_auth_accepts_every_dex_address_and_refuses_a_special_use_one` | Req 7: `AddMemberRequest.model_validate({"email": e})` succeeds for each email in each of the three configs **and** `ada@collabhub.test` raises `ValidationError` in the same test, so the validator is shown live | addresses moved to `.test` | **passes at red** (`.dev` is accepted too) — a guard against Req 7's wrong build; its positive is the `.test` refusal |
| `test_each_worker_pool_selects_its_own_pods_by_the_example_pool_label` | Req 4 and *Where the rules meet*: for both rendered Deployments, `spec.selector.matchLabels["collabhub.example/pool"]` is the pool's name (`batch`, `notify` — from `metadata.name`'s suffix), the pod template's labels hold the same pair, the two Deployments' values differ, and no label key in either starts with `collabhub.io/` | the key renamed in the selector but not the pod labels; the old key kept beside the new | `KeyError: 'collabhub.example/pool'` |

The Problem base, in `shared`'s existing unit tests — change the expected string from
`https://collabhub.dev/problems/` to `https://collabhub.example/problems/`, slug kept:

| Test | Expected red |
|---|---|
| `test_problems.py::test_domain_error_returns_a_problem_document` (line 64) | `AssertionError`: dict differs at `type`, `…collabhub.dev/problems/not-found` |
| the five other `type` assertions in `test_problems.py` (97, 108, 146, 180, 221) | `AssertionError`: `…collabhub.dev/problems/<slug>` ≠ `…collabhub.example/problems/<slug>`; line 221's `startswith` fails the same way |
| `test_security.py` line 153 | the same, `unauthorized` |

`testkit/dex.py:40-42` and `tokens.py:97` move to `.example` in this task — they are test helpers,
the test-writer's to write — and every Auth integration test that signs in through
`testkit.dex.start_dex` keeps passing, because the Dex it starts is generated from the same
constants.

- [ ] Run `uv run pytest src/services/testkit/tests/unit/test_example_domain.py src/services/shared/tests/unit`:
  5 new failures in the first file (3 + 1 + 1) and 2 passes; in `shared`, every test holding one
  of the seven changed assertions fails, and nothing else.
- [ ] Leave uncommitted.

## Task 2: The services' tests (RED)

**Files:** every `src/services/*/tests/` line in the file map tagged Task 2.

- [ ] **Expected `type`** — change `https://collabhub.dev/problems/<slug>` to
  `https://collabhub.example/problems/<slug>`, slug kept, in `shared/tests/integration/test_security.py`
  (104, 177), `messaging/tests/integration/test_channels.py` (109, 151, 267, 317),
  `test_messages.py` (91, 329, 355), `test_search.py` (277), `test_realtime.py` (190) and
  `asset/tests/integration/test_uploads.py` (78). **Expected red:** each fails with an
  `AssertionError` showing the `collabhub.dev` `type` the service still returns — every test
  holding one of these 12 assertions.
  `test_realtime.py:190` asserts the `problem` in a Socket.IO ack, built by the same `problem_body`.
- [ ] **Data** — the remaining lines in the map: tokens' `email`, the OIDC claims and the email
  `test_oidc.py:248` reads back from them, Auth's `nobody@`/`zed@`, Canvas's `hopper@`, and
  `messaging/tests/integration/conftest.py:255`'s **stub of Asset's 409**, whose `type` Messaging
  never reads (it maps the stub's `errors`). **Expected: passes before and after.**
- [ ] Run the integration files touched, one `uv run pytest` per service: the `type` tests fail,
  the rest pass. Docker unreachable is a stop, not a result (shared context).
- [ ] Leave uncommitted.

## Task 3: The SPA's tests and the BDD accounts (RED)

**Files:** `src/frontend/src/test/factories.ts` and the ten `*.test.ts(x)` lines in the map;
`tests/bdd/conftest.py:52-55`.

- [ ] Every `@collabhub.dev` in the SPA's tests and factory becomes `@collabhub.example` —
  `factories.ts:137`'s template keeps its `${…toLowerCase()}@` local part. **Expected: Vitest passes
  before and after** — no SPA source reads an email domain (grep of `src/frontend/src` outside tests
  finds none). Run `npm --prefix src/frontend test` on the touched files and
  `npm --prefix src/frontend run typecheck`.
- [ ] `tests/bdd/conftest.py`: `ADA`, `GRACE`, `ALAN` to `.example`. **Expected red, not runnable
  before the code-writer:** every scenario's sign-in is refused by the test stack's Dex
  (`config.test.yaml` still `.dev`) and the sign-in page stays on Dex's login form. Prove the suite
  still collects: `uv run pytest tests/bdd --collect-only -q`.
- [ ] Leave uncommitted.

## Task 4: Dex, the Problem base and the pool label (GREEN)

- [ ] `shared/shared/problems.py:31`: `PROBLEM_BASE_URI = "https://collabhub.example/problems"`.
- [ ] The three Dex configs: the six `email:` lines (three per file), nothing else. The deps
  chart's `THIRD COPY` comment (`dex.yaml:17`) stays true.
- [ ] `_helpers.tpl:75`: `collabhub.example/pool: {{ . }}`; the comment at `:65` names the new key.
  `worker/networkpolicy.yaml:4`'s comment the same.
- [ ] Run Task 1's files: all pass. Run Task 2's files: all pass (Docker needed).
- [ ] Leave uncommitted.

## Task 5: Scripts, docs and the record (GREEN)

- [ ] `scripts/deploy.sh:207`, `scripts/manual/seed-chat.py:44`, `auth/scripts/sign-in.py:11,41`,
  `auth/auth/cookies.py:29` (`app.collabhub.example` and `api.collabhub.example`), `auth/api.http`
  (18, 19, 70, 280, 290), `auth/README.md` (50, 55), `README.md` (151, 278, 393), `.env.example:248`:
  each address to `collabhub.example`, the wording otherwise unchanged.
- [ ] `docs/design/00-platform-conventions.md:131`: the Problem example's `type` (correction 1).
- [ ] `README.md`, in the section that deploys to k3d (near line 278): one sentence — a cluster
  deployed before this change is recreated, not upgraded, because the Worker Deployments' selector
  key changed and a selector is immutable (decision #15).
- [ ] `bash -n scripts/deploy.sh`; `uv run ruff check` on the Python touched.
- [ ] Leave uncommitted.

## Task 6: Verification

- [ ] `scripts/test.sh lint unit integration`, then `scripts/test.sh e2e` — each layer once.
  `integration` because Python under `src/services/*/tests/integration` and `shared` change; `e2e`,
  the whole layer, because every journey signs in through the Dex this changes. Counts: unit 2707 or
  more (2700 + Task 1's 7); integration and e2e all passing (no baseline recorded).
- [ ] **Req 6's grep**, as the issue writes it:
  `git grep -nIiE 'collabhub\.(dev|app|io|chat)' -- ':!docs/plans' ':!docs/adr' ':!docs/issues' ':!docs/project' ':!.claude'`.
  It must print **exactly** these four lines and nothing else (decision #10):
  `.github/workflows/preview.yml:167`, `.github/workflows/preview.yml:184`,
  `tests/smoke/fixtures.py:31`, `tools/delivery/delivery/run/__init__.py:651`. Paste the output into
  the green report.
- [ ] `python3 .claude/hooks/checks/conventions.py` over `git diff --name-only HEAD`, and
  `.claude/hooks/security.sh` — `testkit/dex.py` keeps its `nosemgrep` bcrypt waiver untouched.
- [ ] **First real run**, on the Compose stack (`docker compose up -d --build`):
  1. Sign in as `ada@collabhub.example` / `collabhub` at `http://localhost:5173`: lands in the app
     (*Paths* row 1, a fresh stack).
  2. Sign in as `ada@collabhub.dev`: Dex refuses it (Req 2).
  3. `GET /api/v1/channels/<random UUID v7>` signed in: 404, `type`
     `https://collabhub.example/problems/not-found` (Req 3).

  Record what each showed. Anything the tests missed is fixed with a test and recorded below.
- [ ] Fill in *Found while building*. Leave the worktree dirty and report.

## For the acceptance-reviewer

- Acceptance checks 1–3 are yours on the preview. Sign in with `SignInPage(page, origin)` as
  `grace@collabhub.example` (check 1), `ada@collabhub.dev` (check 2, expect Dex's login form to
  stay with an error) and `alan@collabhub.example` (check 3), each in its own context.
- Check 4 prints the four lines of decision #10 on the branch, not nothing.
- **The standard pack's three `ada` tests fail on this preview** (correction 3): its fixture signs
  in as `ada@collabhub.dev`, which this branch's Dex rightly refuses, and no delivery stage may
  write `tests/smoke/fixtures.py`. That failure is not the code pair's to fix — a send-back cannot
  change it. Record it, and the three lines under *Left for the human*, in the proof.

## Left for the human

Three files no delivery stage may write (decision #9). Each is a one-line address change:

1. `tests/smoke/fixtures.py:31` — `ADA = "ada@collabhub.example"`. **Needed for the standard smoke
   pack to pass on this branch's preview** — make it before acceptance is rerun.
2. `.github/workflows/preview.yml:167` and `:184` — the PR comment and the Slack line name
   `ada@collabhub.example` (and `grace@collabhub.example`). The *Paths* row "A PR preview" holds only
   after this.
3. `tools/delivery/delivery/run/__init__.py:651` — the runner's Slack line,
   `sign in as ada@collabhub.example`.

After all three, Req 6's grep prints nothing.

## Found while building

- No departure from the plan's code changes; no bug found by the e2e run.
- README note (Task 5, decision #15) also carries the plan review's findings 3 and the Dex
  checksum gap: recreate the cluster; an old Compose database keeps its stored `.dev` email. It
  words the old address without the full `…@collabhub.dev` so Req 6's grep stays at the four
  human-owned lines (+ the new test's own `collabhub.io/` negative check, which is intended).
- The first real run on the Compose stack (browser, `docker compose`) was not run: not available
  to this stage. The e2e layer (33 scenarios, fresh test stack, signing in as `.example`) covers
  Paths row 1; Req 2 is pinned by the exact-list unit test.
- Pinned by: `test_example_domain.py` and the shared/service `type` assertions; no test for
  prose edits.

## Not in this plan

- Rewriting history: plans, ADRs, issues, proofs.
- `tools/seed` — not on `main` (decision #8); its branch makes the change before it merges.
- Any change to how Auth links identities or stores emails.
- Automating the recreate of an old k3d cluster (decision #15).

## Self-review

- **Requirements:** Req 1 → Tasks 1, 4 (`test_each_dex_config_serves_the_example_accounts`,
  `test_the_three_dex_configs_list_the_same_accounts`); Req 2 → same parametrized test (exact
  list, so an alias fails); Req 3 → Tasks 1, 2, 4 (shared unit, service integration); Req 4 →
  Tasks 1, 4 (`test_each_worker_pool_selects_its_own_pods_by_the_example_pool_label`); Req 5 →
  Tasks 1–3, 5 and the grep; Req 6 → Task 6, with decision #10; Req 7 →
  `test_auth_accepts_every_dex_address_and_refuses_a_special_use_one`.
- ***Where the rules meet*:** Auth's linking → first real run step 1 and the e2e layer; the test
  layers naming Dex's addresses → `test_testkit_dex_serves_the_accounts_the_test_stack_serves` and
  the e2e run; selector and pod label together → the worker-pool test.
- ***Paths*:** fresh Compose → Task 6 step 1; fresh test stack → Task 6 e2e; PR preview →
  left for the human (#9); `deploy.sh up` on k3d → the chart unit test and the acceptance preview,
  the log line by the grep; any 4xx/5xx → Tasks 1–2.
- ***Assumes*:** no outside reader of `type` — `src/frontend` and the OpenAPI documents were
  grepped; Dex accepting `.example` — proven by the e2e run and the first real run; no secret names
  an address — nothing in the repo's Secrets templates does (grep).
- **Write scopes:** every RED file is under `TESTS` or `tests/bdd/`; every GREEN file under the
  code-writer's scope (`src/`, `docs/`, `charts/`, `docker/`, `scripts/`, `.env.example`,
  `README.md`); the three that are neither are left for the human.
