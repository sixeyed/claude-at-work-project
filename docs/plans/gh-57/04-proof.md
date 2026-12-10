# gh-57 — acceptance proof: accepted

## Summary
- Switching workspace from a channel page no longer leaves you on the old channel's address with "No such channel.".
- Switching to a workspace with no `general` (Ada → "ada's Workspace") lands on `/`, "Pick a channel, or create one."
- Switching to one with a `general` (Grace → the shared workspace) lands on that workspace's `#general`, its messages showing.
- At phone width with a thread open, the switch drops `?thread=`, lands on `/` and the channel drawer is open.
- "No such channel." was never in the DOM at any point during the three switches (a MutationObserver watched for it).

## Try it
- On GitHub, the PR's own preview: its origin is in the preview comment on the PR, and it stays up until the PR is approved or closed. Sign in as ada@collabhub.example (grace@collabhub.example too) with the preview password, which goes to the delivery's Slack thread — `collabhub` where Slack isn't set up
- Locally: `BRANCH=feature/gh-57 scripts/deploy.sh preview up`, then `preview url`; `preview down` when you're done

## Acceptance criteria
| # | Criterion | Proven by | Result | Screenshot |
|---|---|---|---|---|
| 1 | Ada, on the shared `general`, switches to "ada's Workspace": address `/`, "Pick a channel, or create one.", no "No such channel." | `test_1_ada_shared_general_to_own_workspace_asks_to_pick` | proven (on `main` the address stays on the old channel and shows the error) | [shot](../../../build/acceptance/feature/screenshots/test-1-ada-shared-general-to-own-workspace-asks-to-pick-chromium-picks-a-channel.png) |
| 2 | Grace, on `notes` in her workspace, switches to the shared one: address is its `general`, messages show | `test_2_grace_notes_to_shared_lands_in_general` | proven | [shot](../../../build/acceptance/feature/screenshots/test-2-grace-notes-to-shared-lands-in-general-chromium-grace-lands-in-shared-general.png) |
| 3 | At 390×844, Ada with a thread open switches to "ada's Workspace": drawer open, no `?thread=` | `test_3_phone_thread_switch_opens_drawer_without_thread` | proven | [shot](../../../build/acceptance/feature/screenshots/test-3-phone-thread-switch-opens-drawer-without-thread-chromium-drawer-open-on-pick-a-channel.png) |
| 4 | `scripts/smoke.sh` passes | standard pack | proven — 7 passed, 3 skipped (demo-only) | — |

"Proven" here: each test's state is decided by the change — on `main` the address stays on the old workspace's channel, `channel-error` shows and the URL assertions fail. I did not run the pack against `main`; that is by reading the code and the issue's stated `main` behaviour. The branch's own `App.switch.test.tsx` and the `session.feature` scenario (journey, 36/36 e2e green) are the discriminating tests at lower layers.

## Preview
- Branch `feature/gh-57`, commit `c744c7a` (clean tree at my pass), namespace `preview-feature-gh-57`, deployed OK (helm `deployed`; first curl 503 during start-up, then "CollabHub is up").
- Origin `https://feature-gh-57-collabhub.claude-at-work.com`; object-store origin `…-s3.claude-at-work.com`.

## Standard smoke pack
7 passed, 0 failed, 3 skipped (the three demo-mode tests: not a demo deploy). Same again in the feature run beside the feature pack.

## Feature smoke pack
`build/acceptance/smoke/test_gh_57.py`, 3 tests, all passed (feature run: 10 passed, 3 skipped).
- **test_1** — Ada in the shared workspace ensures `general` exists and opens it, switches via the wordmark menu; asserts `/`, "Pick a channel", no `channel-error`, and the observer never saw "No such channel.". Shows the empty landing.
- **test_2** — Grace posts a message in the shared `general`, switches to her workspace, creates `<run_id>-notes` (so she is on a channel page whose id differs), switches back; asserts the URL is `/c/<shared general id>`, header `general`, her message, observer clean.
- **test_3** — Ada at 390×844 in the shared `general`, opens a thread (reply posted), switches; asserts the sidebar drawer visible, `/`, no `thread=`, observer clean.

## Screenshots
**1 — Ada in "ada's Workspace" on `/`: "Pick a channel, or create one.", empty channel list.**

![picks a channel](../../../build/acceptance/feature/screenshots/test-1-ada-shared-general-to-own-workspace-asks-to-pick-chromium-picks-a-channel.png)

**2 — Grace in the shared workspace on `#general`, showing her message.**

![grace lands in shared general](../../../build/acceptance/feature/screenshots/test-2-grace-notes-to-shared-lands-in-general-chromium-grace-lands-in-shared-general.png)

**3 — Phone width: the drawer open over "Pick a channel" in "ada's Workspace".**

![drawer open](../../../build/acceptance/feature/screenshots/test-3-phone-thread-switch-opens-drawer-without-thread-chromium-drawer-open-on-pick-a-channel.png)

## For the human
**Assumed decisions (plan):**
- 7 — the address stays on the old channel, with an empty pane, until the new workspace's list arrives; it does not leave "in the same render" as the issue's timeline says (avoids opening the phone drawer for a `#general` landing).
- 8 — the pane shows nothing while the list loads.
- 9 — A→B→A before B's list arrives lands in A's `#general`.
- 11 — a failed list lands on `/`.

**Departures:** `WorkspaceLanding.tsx` built as `useSwitchedAway.ts` + `SwitchLanding.tsx` (case-only filename collision, react-refresh lint). `JSX.Element` return type left inferred. Plan correction: the demo's cycle notice *can* change the workspace; both rules end on CollabHub's `#general`.

**Left open:**
- `Ada is asked to pick a channel` is not in `docs/plans/ch06/gherkin/00-scenario-vocabulary.md` (closed ch06 doc; plan-review finding 2).
- Code review: Back during the ~150 ms before the list arrives can open an earlier A channel under B's token (pre-existing; links across workspaces are out of scope). A cached-in-error list lands on `/` even with data (edge of decision 11). Production retries a failing list, so the pane stays blank through the backoff.
- Plan check "Back after a landing" by hand (Task 6 item 4) — not exercised on the preview; held at Vitest level (`Back after a landing goes to the page before the channel`).

**Unpinned (code review):** the reset on `location.key` (decision 10) — survives a `pathname` mutant; code is right on the A→B→A path by probe; empty pane vs `Loading…` (decision 8); `replace` on the failed-list branch; `Home` using `landingPath`.

**Found by me:**
- Screenshot 2 shows the composer "Reconnecting… Not connected" — the socket was still joining when captured; unrelated to the switch, but visible to anyone opening that image.
- The preview now holds `smoke-…` channels in the shared workspace and a `general` there; the tests are not first-time-sensitive and rerun cleanly.
- The pack's assertion that the old build fails is by reading, not by running `main`.

## The run
- 01 plan-writer done · 02 plan-reviewer approved · 03 test-writer done · 04 test-reviewer approved · 05 code-writer done (lint/unit 3701 pass, e2e 36/36) · 06 code-reviewer approved (no findings, 3 surviving mutants, all plan choices).
