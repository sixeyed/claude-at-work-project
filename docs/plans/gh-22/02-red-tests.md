# Red tests — gh-22, round 1

TDD, as the plan recommends. One new unit file (`testkit/tests/unit/test_example_domain.py`, 7 tests) pins the Dex configs, Auth's address acceptance and the Worker pool selector; the Problem `type` assertions in `shared`, `messaging` and `asset` move to `collabhub.example`; every other address (tokens, factories, Vitest, Auth data, BDD conftest) is renamed. 5 new unit tests and 7 shared unit assertions fail as planned (12 unit); 18 integration tests fail on the `type` (the plan's 12 assertions, some parametrised); two new tests pass by design (guards).

## Baseline
Before my edits (run with the new file already present, so its 4 reds at that point are mine; every existing test passed):
- `testkit/tests/unit` + `shared/tests/unit` + `auth/tests/unit/test_oidc.py`: 283 passed + 4 of my new tests failing (287 tests).
- Vitest, whole suite: 1059 passed.
After: all existing tests in changed files pass, except the 7 shared unit tests and 18 integration tests whose assertion the plan changes. Vitest on the 12 touched files: 153 passed (one transient failure on the first run, see Flaky). `tsc --noEmit`: clean.

## Tests
| File · test | Layer | Plan task | Proves | Expected red (plan) | Observed red (verbatim first line) | Match |
|---|---|---|---|---|---|---|
| `test_example_domain.py::test_each_dex_config_serves_the_example_accounts[compose]` `[test-stack]` `[deps-chart]` | unit | 1 | each config's accounts equal the `.example` list exactly | AssertionError, `.dev` vs `.example` | `AssertionError: assert [('ada@collab...0c04fc964ff')] == [('ada@collab...0c04fc964ff')]` — index 0 `ada@collabhub.dev` != `ada@collabhub.example` | yes |
| `…::test_the_three_dex_configs_list_the_same_accounts` | unit | 1 | the three lists are equal | passes at red | passes — **green by design** (guard; positive half is the parametrized test). Wrong build it fails: two configs moved, third not, or a fourth account in one | yes |
| `…::test_testkit_dex_serves_the_accounts_the_test_stack_serves` | unit | 1 | `DEX_CONFIG` accounts equal `config.test.yaml`'s | AssertionError | `AssertionError: assert [{'email': 'a...SSWORD_HASH'}] == [{'email': 'a...SSWORD_HASH'}]` (testkit `.example` vs file `.dev`) | yes |
| `…::test_auth_accepts_every_dex_address_and_refuses_a_special_use_one` | unit | 1 | `AddMemberRequest` accepts every Dex email; `.test` raises | passes at red | passes — **green by design** (guard; positive is the `.test` refusal in the same test). Wrong build: addresses moved to `.test` | yes |
| `…::test_each_worker_pool_selects_its_own_pods_by_the_example_pool_label` | unit | 1 | both Deployments select and label pods by `collabhub.example/pool`; no `collabhub.io/` | `KeyError` | `KeyError: 'collabhub.example/pool'` | yes |
| `shared/tests/unit/test_problems.py` ×6 (lines 64, 97, 108, 146, 180, 221) | unit | 1 | new `type` base | AssertionError on `type` | `AssertionError: assert 'https://coll...ems/not-found' == …` (and `validation-error`, `forbidden`, `internal`, dict-diff at `type`; line 221 `assert False` on `startswith`) | yes |
| `shared/tests/unit/test_security.py::test_an_internal_audience_token_without_a_service_subject_is_refused` | unit | 1 | `unauthorized` type | AssertionError | `AssertionError: assert 'https://coll.../unauthorized' == …` | yes |
| `shared/tests/integration/test_security.py` ×2 (`test_a_missing_authorization_header_is_rejected`, `test_a_sensitive_request_refuses_when_the_denylist_is_unreachable`) | integration | 2 | `type` through the app | AssertionError | `AssertionError: assert 'https://coll.../unauthorized' == …`; `…e-unavailable` | yes |
| `messaging/tests/integration/test_channels.py` ×10 (3 case-collision params, 5 invalid-name params, stale version, non-admin rename) | integration | 2 | `type` | AssertionError | `AssertionError: assert 'https://coll...lems/conflict' == …` / `…idation-error` / `…ems/forbidden` | yes |
| `messaging/…/test_messages.py` ×3 (empty message, non-author edit, stale edit) | integration | 2 | `type` | AssertionError | `AssertionError: assert 'https://coll...idation-error' == …` etc. | yes |
| `messaging/…/test_realtime.py::test_joining_a_private_channel_you_are_not_in_acks_a_404` | integration | 2 | `type` in a Socket.IO ack | AssertionError | `AssertionError: assert 'https://coll...ems/not-found' == …` | yes |
| `messaging/…/test_search.py::test_elasticsearch_being_down_is_a_503` | integration | 2 | `type` | AssertionError | `AssertionError: assert 'https://coll...e-unavailable' == …` | yes |
| `asset/…/test_uploads.py::test_upload_url_refuses_svg_with_the_field` | integration | 2 | `type` | AssertionError | `AssertionError: assert 'https://coll...idation-error' == …` | yes |

Data renames (green before and after, by design): `testkit/tokens.py` default and `dex.py` constants (helpers), `auth/tests/unit/test_oidc.py` (66, 248, 286), `auth` integration `test_members.py`/`test_display_names.py`, `canvas`/`asset`/`messaging` conftests, `test_dms.py`, `test_search.py` data lines, `shared/tests/integration/test_security.py:96`, `factories.ts` and ten Vitest files, `tests/bdd/conftest.py`. Run: auth unit `test_oidc` pass; messaging integration 354 pass; asset/canvas/auth files 145 pass; Vitest 153 pass.

## Types
`npm --prefix src/frontend run typecheck`: no errors. No TypeScript imports a missing module; the Python tests import only existing modules, so nothing is red on a load failure.

## BDD
`uv run pytest tests/bdd --collect-only -q`: 33 tests collected, no error. The step bindings didn't change (only the three constants in the conftest). Expected red when run against the stack as it stands: every scenario's sign-in is refused by `docker/dex/config.test.yaml` (still `.dev`) and `SignInPage` stays on Dex's login form. Green after Task 4.

## Departures from the plan
- **Seven tests, not as the plan counts them:** plan said "5 new failures (3+1+1) and 2 passes" — matches.
- `testkit-dex vs test-stack` fails because testkit changed in this task and the test-stack config has not, as the plan says.
- The three Dex config readers and the helm render are helper functions in the new file (the compose and test-stack ones take unused `helm`/`home` args so all three share a signature in the `CONFIGS` map).
- Integration reds are 18 *tests* (parametrised) for the plan's 12 *assertions*.
- Not run: nothing skipped. Docker was reachable; every integration file named in the plan ran.

## Flaky
First Vitest run of the 12 touched files: 1 failed / 152 passed with no failure line captured; rerun twice, 153/153 passed. No file in it can fail on a domain (the rename is data); unattributed, treat as flaky.

## Picked up from earlier reviews
The plan review's *Left for later stages* items 1–3 concern the code-writer's Task 6, the README and the acceptance-reviewer; none concern tests. Nothing to do here.

## For the code-writer
- The deps-chart test renders `templates/dex.yaml` with `values-k3d.yaml` + `DEPS_CHART_FILES` + `origin=http://a.localhost`; it reads the Secret named `dex`. Keep that Secret and its `config.yaml` key.
- The Worker test derives the pool name from the Deployment name's last `-` segment (`batch`, `notify`), and expects exactly two Deployments when `notify` is enabled.
- `testkit.dex.DEX_CONFIG` and `config.test.yaml` must list identical `staticPasswords` (the order and `hashFromEnv: DEX_PASSWORD_HASH` included).
- Req 6's grep: the Grep tool is the allowed way to run it for the code-writer (see plan review finding 1).
