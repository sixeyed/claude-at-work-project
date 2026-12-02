# gh-22 — acceptance proof: accepted

## Summary
- Every CollabHub address now sits on the reserved `collabhub.example`: the three Dex accounts, the Problem Details `type` base and the Worker pool label key.
- On the running preview, `grace@collabhub.example` signs in with the preview password and lands in the app.
- `ada@collabhub.dev` is refused at Dex's login form ("Invalid Email Address and password."). The same form then accepts `ada@collabhub.example`, so the refusal is about the address.
- Signed in as `alan@collabhub.example`, `GET /api/v1/channels/<random UUID v7>` returns 404 `application/problem+json` with `type` `https://collabhub.example/problems/not-found`.
- The tree holds no old address outside history, apart from one deliberate negative check in a new unit test.

## Try it
- On GitHub, the PR's own preview: its origin is in the preview comment on the PR, and it stays up until the PR is approved or closed. Sign in as ada@collabhub.example (grace@collabhub.example too) with the preview password, which goes to the delivery's Slack thread — `collabhub` where Slack isn't set up
- Locally: `BRANCH=feature/gh-22 scripts/deploy.sh preview up`, then `preview url`; `preview down` when you're done

## Acceptance criteria
| # | Criterion | Proven by | Result | Screenshot |
|---|---|---|---|---|
| 1 | grace@collabhub.example signs in with the preview password and lands in the app | `test_criterion_1_grace_signs_in_with_the_preview_password` | **proven** (fails on `main`: Dex has no such user) | [grace signed in](../../../build/acceptance/feature/screenshots/test-criterion-1-grace-signs-in-with-the-preview-password-chromium-grace-signed-in.png) |
| 2 | ada@collabhub.dev with the preview password is refused at Dex | `test_criterion_2_the_old_ada_address_is_refused_at_dex` (also signs in as `.example` on the same form, as the positive half) | **proven** (fails on `main`: it signs in there) | [refused](../../../build/acceptance/feature/screenshots/test-criterion-2-the-old-ada-address-is-refused-at-dex-chromium-old-address-refused.png) |
| 3 | alan@collabhub.example: random-id channel GET is 404 with `type` on `collabhub.example` | `test_criterion_3_a_missing_channel_is_a_404_on_the_example_domain` | **proven** (fails on `main`: `type` is on `collabhub.dev`) | [404 body](../../../build/acceptance/feature/screenshots/test-criterion-3-a-missing-channel-is-a-404-on-the-example-domain-chromium-not-found-problem.png) |
| 4 | Req 6's grep prints nothing | Grep tool over the tree, same exclusions plus `build`/`.venv`: one hit, `testkit/tests/unit/test_example_domain.py:194`, the new test's own `assert not [... startswith("collabhub.io/")]`. Branch test: `test_each_worker_pool_selects_its_own_pods_by_the_example_pool_label` | internal; met apart from that deliberate line | — |

## Preview
- Branch `feature/gh-22`, HEAD `3bd124d` plus uncommitted run files only. Namespace `preview-feature-gh-22`.
- Deploy outcome: up (log `build/acceptance/preview-up.log`; one early curl 503 while it came up). Origin https://rim-linux-household-refresh.trycloudflare.com. The tunnel is gone by the time this is read.
- Origin checks: the standard pack's routing and JWKS tests passed.

## Standard smoke pack
6 passed, 0 failed, 0 skipped: the app loads, the signing keys are published, the internal API isn't routed, Ada signs in (`tests/smoke/fixtures.py` already names `ada@collabhub.example`), a message survives a reload, and an image round-trips through object storage. The earlier pass's browser failure was the runner's, not the branch's (answered in `needs-human.md`).

## Feature smoke pack
`build/acceptance/smoke/test_gh_22.py`, 3 passed (the standard pack ran beside it again: 6 passed).
- **1** signs in as grace through the real Dex flow and shows grace's workspace shell.
- **2** submits `ada@collabhub.dev` and shows Dex's error with the shell absent; then submits `ada@collabhub.example` on the same form and reaches the shell.
- **3** signs in as alan, takes the Bearer token the SPA itself sent, then GETs a fresh random UUID v7 channel. It asserts 404, `application/problem+json` and the exact `type`. The screenshot is a page rendered from that response, because a browser can't show an API call that needs a header. It is not an app screen.

Criterion 1 depends on Dex's user list, not on first-time state. Criterion 3's channel id is new on every run.

## Screenshots
**1 — grace@collabhub.example signed in: her workspace shell.**
![grace signed in](../../../build/acceptance/feature/screenshots/test-criterion-1-grace-signs-in-with-the-preview-password-chromium-grace-signed-in.png)

**2 — ada@collabhub.dev refused at Dex: "Invalid Email Address and password."**
![old address refused](../../../build/acceptance/feature/screenshots/test-criterion-2-the-old-ada-address-is-refused-at-dex-chromium-old-address-refused.png)

**3 — alan's 404 for a random channel: `type` is `https://collabhub.example/problems/not-found`.**
![404 problem body](../../../build/acceptance/feature/screenshots/test-criterion-3-a-missing-channel-is-a-404-on-the-example-domain-chromium-not-found-problem.png)

## For the human
- **Assumed decisions (plan):** #11 new unit tests added although the issue asked for none; #14 no ADR or register entry; #15 an old k3d cluster is recreated, not upgraded, with a README note only.
- **Departure (green report, code review):** Req 6's grep shows one line, `test_example_domain.py:194`, the new test's deliberate `collabhub.io/` negative check. The plan had expected four lines, but the plan's other three files (`tests/smoke/fixtures.py`, `preview.yml`, the runner message) have since been changed outside the delivery.
- **Left for the human, still open:**
  - Code review finding 1 (minor): `README.md:284` says "for her account"; "for each account" would be right.
  - The first real run by hand on Compose (`docker compose down -v && up -d --build`) was never done. The preview shows the same three checks on k3d, and the e2e layer (33 scenarios) signed in as `.example`, but not Compose itself.
- **Unpinned (code review):** the Compose Dex configs' issuer, redirect URIs and client secret are not pinned by a test (the diff shows only `email:` lines changed). The deps chart's `checksum/config` doesn't hash `staticPasswords`, so `deploy.sh infra` on an old cluster won't restart Dex. The README says to recreate. Comments, docs, `deploy.sh`'s closing log line and the `cookies.py` docstring are held only by the grep.
- The preview comment and Slack lines in `preview.yml` and the runner were not exercised here. Their text is covered only by the grep.
- Earlier `needs_human` stop (no Playwright browser on the runner) is resolved: `deliver.yml` now installs Chromium (PR #27).

## The run
- 01 plan-writer done
- 02 plan-reviewer approved
- 03 test-writer done
- 04 test-reviewer approved
- 05 code-writer done
- 06 code-reviewer approved
- 07 acceptance-reviewer needs_human (no browser on the runner)
