# gh-22 — acceptance proof: needs a human

## Summary
- The branch moves every CollabHub address to `collabhub.example`: the three Dex accounts, `PROBLEM_BASE_URI` and the Worker pool label key.
- **Not seen running.** The preview is up, but this runner has no Playwright browser (`~/.cache/ms-playwright` is missing), so no browser test could start.
- Nothing here shows the feature working or failing. The branch's own unit, integration and e2e results are recorded under *For the human*.

## Try it
- On GitHub, the PR's own preview: its origin is in the preview comment on the PR. Sign in as ada@collabhub.example or grace@collabhub.example with the preview password, which goes to the delivery's Slack thread (`collabhub` where Slack isn't set up).
- Locally: `BRANCH=feature/gh-22 scripts/deploy.sh preview up`, then `preview url`; `preview down` when you're done.

## Acceptance criteria
| # | Criterion | Proven by | Result | Screenshot |
|---|---|---|---|---|
| 1 | grace@collabhub.example signs in with the preview password | feature pack (not run) | **not run** | — |
| 2 | ada@collabhub.dev is refused at Dex | feature pack (not run); branch's `test_each_dex_config_serves_the_example_accounts` (exact account list, no alias) | **not run** | — |
| 3 | alan@collabhub.example's `GET /api/v1/channels/<random id>` is 404, `type` on `collabhub.example` | feature pack (not run); branch's `shared/tests/unit/test_problems.py` and the service integration `type` assertions | **not run** | — |
| 4 | Req 6's grep prints nothing | Grep tool over the tree: only `testkit/tests/unit/test_example_domain.py:194` matches, the new test's deliberate `collabhub.io/` negative check | internal, met apart from that line | — |

None of 1–3 has a result: the browser could not launch.

## Preview
- Branch `feature/gh-22`, commit `1e2f30f`, no uncommitted changes. Namespace `preview-feature-gh-22`.
- Deploy outcome: up at https://sandy-pubs-operated-com.trycloudflare.com (log `build/acceptance/preview-up.log`; the log has one early 503 from curl before it came up). Object store origin https://healthy-standing-phpbb-would.trycloudflare.com.

## Standard smoke pack
`scripts/smoke.sh --out build/acceptance/standard`: **2 passed, 4 errors.**
- Passed: `test_the_signing_keys_are_published`, `test_the_internal_api_is_not_routed`.
- Errors: `test_the_app_loads_without_errors`, `test_ada_signs_in_to_the_shared_workspace`, `test_a_message_survives_a_reload` and `test_an_image_round_trips_through_object_storage`.
- All four errored the same way before the test ran: `BrowserType.launch: Executable doesn't exist at /home/runner/.cache/ms-playwright/chromium_headless_shell-1234/…`.
- This is the environment's fault, not the branch's. The rerun the instructions call for would give the same error, so I did not spend it.

## Feature smoke pack
Not written or run. The standard pack shows no browser test can start on this runner.

## Screenshots
None.

## For the human
- **To unblock:** run `playwright install chromium` on the runner, then rerun the acceptance stage.
- The earlier stages' results, from their reports and not seen on the preview:
  - Unit 2707, integration 747 and e2e 33 all passed at the code-writer's tree (the code-reviewer cross-checked `docs/test-report.md`).
  - The e2e run signed in as `.example` on a fresh test stack.
  - `test_example_domain.py` pins the Dex accounts, Auth's acceptance of the new addresses and the Worker pool selectors.
- The plan's three files no stage may write (decision #9) are already changed in `1e2f30f`: the smoke fixtures, `preview.yml` and the runner message. Only the new test's own `collabhub.io/` check remains in Req 6's grep. The plan expected four extra lines.
- Plan *assumed* decisions:
  - #11: new unit tests were added.
  - #14: no ADR or register entry.
  - #15: an old k3d cluster is recreated, not upgraded, which is a README note only.
- Still open from the code review:
  - README line 284 says "for her account" where it should say each account.
  - The Compose Dex configs' issuer and redirect URIs are unpinned; the diff shows only `email:` lines changed.
  - The deps chart's `checksum/config` doesn't hash `staticPasswords`.
- The first real run on Compose was never done by hand: sign in as `ada@collabhub.example`, check that `ada@collabhub.dev` is refused, and check a random-id channel GET returns 404 with the `.example` `type`.

## The run
- 01 plan-writer done
- 02 plan-reviewer approved
- 03 test-writer done
- 04 test-reviewer approved
- 05 code-writer done
- 06 code-reviewer approved
