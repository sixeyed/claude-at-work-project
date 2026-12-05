# gh-50 — acceptance proof: accepted

## Summary
- A deploy with `DEMO_MODE` on is a public, read-only showcase. A fresh browser opens straight into `#general` of CollabHub as the shared "Demo viewer", under the banner "A read-only demo of CollabHub." It never shows a sign-in page, and `/sign-in` sends it to `/`.
- The sign-in API is dark: `GET /auth/login/dex` and `POST /auth/token` answer 404. `/auth/config` says `{"demoMode": true, "cycleId": null}`, and `POST /auth/viewer` issues the viewer's token.
- The viewer sees only public channels. CollabHub shows no `#leads` and no DMs. After switching to Northwind, the sidebar lists `#collabhub-canvas` and `#general` and not `#client-orion`.
- Every write refuses the viewer with 403 `This demo is read-only.` The UI offers no composer, reactions, edit/delete, new channel/DM/design, rename, share, settings, canvas tools or reply box. "Reply in thread" and "Copy link" remain.
- Two browsers in one design are both connected, and neither lists the other under "People here".

## Try it
- On GitHub, the PR's own preview: its origin is in the preview comment on the PR, and it stays up until the PR is approved or closed. This is a demo-mode preview, so there is no sign-in — it opens as the viewer. (The preview password only matters for a non-demo preview; it goes to the delivery's Slack thread, `collabhub` where Slack isn't set up.)
- Locally: `BRANCH=feature/gh-50 DEMO_MODE=1 scripts/deploy.sh preview up`, then `preview url`; `preview down` when you're done.

## Acceptance criteria
| # | Criterion | Proven by | Result | Screenshot |
|---|---|---|---|---|
| 1 | A fresh browser lands in `#general` of CollabHub with the banner and no sign-in page | `test_1_fresh_browser_lands_in_general_with_banner` (watches every navigation for `/sign-in`; also types `/sign-in`) and `test_the_demo_opens_as_the_viewer` | proven | [shot](../../../build/acceptance/feature/screenshots/test-1-fresh-browser-lands-in-general-with-banner-chromium-general-with-banner.png) |
| 2 | `GET /auth/login/dex` and `POST /auth/token` answer 404 | `test_2_sign_in_routes_are_404` (also `/auth/config`) | proven | — |
| 3 | Sidebar: CollabHub's public channels, no `#leads`, no DMs; Northwind lists `#general` and `#collabhub-canvas`, not `#client-orion`; a private channel id is the not-found view | `test_3_sidebar_visibility_and_switch`, `test_3b_api_private_channel_hidden` | proven, with one caveat (see For the human) | [CollabHub](../../../build/acceptance/feature/screenshots/test-3-sidebar-visibility-and-switch-chromium-collabhub-sidebar.png), [Northwind](../../../build/acceptance/feature/screenshots/test-3-sidebar-visibility-and-switch-chromium-northwind-sidebar.png), [not found](../../../build/acceptance/feature/screenshots/test-3-sidebar-visibility-and-switch-chromium-unknown-channel-not-found.png) |
| 4 | With the viewer's token, a message post, `POST /documents` and `POST /assets/upload-url` each answer 403 `This demo is read-only.` | `test_4_viewer_writes_are_403`, `test_a_viewer_cannot_post` (standard pack) | proven (REST) | — |
| 4b | A socket `send_message` is refused | Not driven in the browser. Messaging integration `test_read_only.py::test_a_viewer_send_is_refused_and_nothing_is_stored`; the other socket writes are in the same file | internal — test named | — |
| 5 | No composer, reaction control, message actions, new-channel, new-design or Settings in a channel, a thread or a design | `test_5_no_write_controls_in_channel_thread_design` (waits for the canvas to join before asserting) | proven | [channel](../../../build/acceptance/feature/screenshots/test-5-no-write-controls-in-channel-thread-design-chromium-channel-no-controls.png), [thread](../../../build/acceptance/feature/screenshots/test-5-no-write-controls-in-channel-thread-design-chromium-thread-no-reply-box.png), [design](../../../build/acceptance/feature/screenshots/test-5-no-write-controls-in-channel-thread-design-chromium-design-no-tools.png) |
| 6 | Two browsers in one design: neither shows the other in "who's here" | `test_6_two_browsers_in_one_design_do_not_see_each_other` (both canvases confirmed Connected first). The "a member's join is shown" positive is in Canvas integration `test_a_viewer_join_tells_no_one_and_a_members_does`; the whole behaviour in `test_two_viewer_tabs_never_see_each_other` | proven | [A](../../../build/acceptance/feature/screenshots/test-6-two-browsers-in-one-design-do-not-see-each-other-chromium-design-browser-a.png), [B](../../../build/acceptance/feature/screenshots/test-6-two-browsers-in-one-design-do-not-see-each-other-chromium-design-browser-b.png) |
| 7 | `scripts/smoke.sh` passes, sign-in checks skipped for demo mode | Standard pack: 4 passed, 4 skipped (reason `demo mode: no sign-in`) | proven | — |

Which build each test must fail (this branch without its change): 1, 2 and 7 fail on `main` (sign-in page; a 302 or non-404 answer; sign-in checks fail). 3 and 5 fail on `main` (nothing is visible without signing in; the composer and actions are there). 4 fails on `main` (no `/auth/viewer`, so the pack's setup call fails). 6 fails on `main` (two sessions list each other).

## Preview
- Branch `feature/gh-50`, commit `9d67843` plus the uncommitted work of this pass (the runner commits after the stage).
- Namespace `preview-feature-gh-50`. The deploy outcome was "preview is up". The log ends with the seed load: 14 people, 20 channels, 17585 messages, 14209 reactions, 97 read markers, 714 mentions, 7 designs. So `preview up` did seed with `--demo` (Req 14).
- Origin checks: `/api/v1/auth/config` answers `demoMode: true`; `/.well-known/jwks.json` and the internal-API check pass in the standard pack. The tunnel is gone by the time you read this.

## Standard smoke pack
4 passed, 4 skipped, 0 failed. Passed: the signing keys are published; the internal API isn't routed; the demo opens as the viewer; a viewer cannot post (403 with the detail). Skipped, as designed: the app loads at the sign-in page; Ada signs in; a message survives a reload; an image round-trips (`demo mode: no sign-in`).

## Feature smoke pack
11 passed, 4 skipped (the standard pack's skips, run again beside it). It took three iterations of my own tests; the feature was right each time:
- `test_1_…` loads `/` fresh, watches navigations for `/sign-in`, types `/sign-in`, and shows the banner and `#general`.
- `test_2_…` shows login and token answering 404, and the config body.
- `test_3_…` reads the sidebars before and after the switch, and a random UUID channel gives "No such channel."
- `test_3b_…` shows the viewer's channel list over the API is all public, with no `leads`.
- `test_4_…` shows the three 403s with the detail.
- `test_5_…` opens the message menu (only "Reply in thread" and "Copy link"), opens the thread (no reply box) and a design (no tools, no title edit, no Share).
- `test_6_…` shows two contexts in one design, both Connected, with no presence avatars and no remote cursors.

## Screenshots
**1. A fresh browser opens `#general` with the demo banner and "Demo viewer" in the footer; no sign-in page.**

![general with the banner](../../../build/acceptance/feature/screenshots/test-1-fresh-browser-lands-in-general-with-banner-chromium-general-with-banner.png)

**3a. CollabHub's sidebar: public channels only, empty Direct messages, no `#leads`.**

![CollabHub sidebar](../../../build/acceptance/feature/screenshots/test-3-sidebar-visibility-and-switch-chromium-collabhub-sidebar.png)

**3b. After switching: Northwind lists `#collabhub-canvas` and `#general` only. The main pane shows "No such channel." (see For the human).**

![Northwind sidebar](../../../build/acceptance/feature/screenshots/test-3-sidebar-visibility-and-switch-chromium-northwind-sidebar.png)

**3c. A channel id the viewer cannot see is the not-found view, under the banner.**

![not found](../../../build/acceptance/feature/screenshots/test-3-sidebar-visibility-and-switch-chromium-unknown-channel-not-found.png)

**5a. In a channel: no composer; the message menu offers only "Reply in thread" and "Copy link".**

![channel menu](../../../build/acceptance/feature/screenshots/test-5-no-write-controls-in-channel-thread-design-chromium-channel-no-controls.png)

**5b. A thread opens to read, with no reply box.**

![thread](../../../build/acceptance/feature/screenshots/test-5-no-write-controls-in-channel-thread-design-chromium-thread-no-reply-box.png)

**5c. A design: Connected, with no tool palette, no Share and no title editing; only "Copy link".**

![design](../../../build/acceptance/feature/screenshots/test-5-no-write-controls-in-channel-thread-design-chromium-design-no-tools.png)

**6. Browser A in the design with browser B also connected: no one is listed under "People here".**

![browser A](../../../build/acceptance/feature/screenshots/test-6-two-browsers-in-one-design-do-not-see-each-other-chromium-design-browser-a.png)

## For the human
**Findings from this pass**
- **Criterion 3, `#leads` by id.** Demo mode gives the viewer no way to learn a private channel's id, so I opened a random UUID. That shows the not-found view but not that `#leads` specifically does. The private-channel case is held by Messaging integration `test_read_only.py::test_a_viewer_write_to_a_private_channel_is_…` (write → 403) and the visibility query's existing tests (read → 404). The channel list also contains no `leads` (`test_3b_…`).
- **After a workspace switch the main pane shows "No such channel."** (screenshot 3b): the URL still carries the old workspace's channel id. This is the same as on `main` (plan-reviewer-1 and code-reviewer-1 knew it), but it is a rough first impression for a demo. A visitor must click a channel. A follow-up could send a switch to the new workspace's `#general`.
- **Criterion 4's socket refusal** is not driven in a browser (no socket client in the pack); it is held by integration tests.
- **Konva no-drag/no-transformer for a viewer** (unpinned by any unit test, per code-reviewer-1): I saw no tools or layer editing on the design screen, but did not try to drag a shape. A person might.
- **Criterion 6 positive:** the browser test cannot show the contrasting "a real member is listed", because demo mode has no second identity. Canvas integration `test_a_viewer_join_tells_no_one_and_a_members_does` supplies it.
- **Standard-pack contrast.** The existing sign-in checks stay skipped here and were not run against a non-demo deploy; `DEMO_MODE` off is held by Auth's unit and integration tests (code-reviewer-1).

**From earlier stages**
- **Lint layer is red** (green report, code-reviewer-1): `tools/delivery/delivery/labels.py` from #49 on `main` is not `ruff format`-clean; no stage may write it. Run `ruff format` on it.
- **Req 9 question** (code-reviewer-1): `POST /api/v1/auth/service-token` stays routable in demo mode, returning a `collabhub-internal` token to a caller with a client secret. The code and plan decision 11 read Req 9 as being about browsers. The stricter reading would also darken that route; check the Worker calls Auth in-cluster first.
- **Plan's *Found while building* 1 overstates its proof** (code-reviewer-1 finding 1): no test pins `useLayoutEffect` in `App`; the probe shows the code is right. Reword it.
- **Unpinned** (code-reviewer-1): the `useLayoutEffect` start order (mutant 3 survived); Konva `draggable`/`Transformer` (mutant 11 survived, Konva mocked); the socket refusal before visibility on `/messaging`; `/auth/viewer` with no viewer row or malformed body; `seed.sh --demo`'s arm.
- **Normal deploys** (code-reviewer-1): `completeSignIn` now waits for `start()`'s `restore()`, one extra round trip on a first sign-in; e2e passed.
- **Assumed decisions:** the plan records 24 as assumed (decisions 1–24a), including the BDD scenario replaced by Vitest at `App` level plus the smoke pack (Correction 2). They are in the plan's decisions table and D58 in the register.
- **Human answer (needs-human.md)** is applied: option (a), narrowed, merged as PR #53.
- The 0.5 s sleeps in the socket negatives were left untouched (green report).

## The run
- 01 plan-writer needs_human [13.8m, 129 turns, $7.25, opus]: wrote the plan; stopped because no stage could write `tools/seed/` or `tests/smoke/`.
- 02 plan-writer done [0.9m, 21 turns, $0.86]: plan finished after the human chose option (a) (PR #53).
- 03 plan-reviewer changes_requested [8.1m, 83 turns, $3.96]: 0 critical, 3 major, 4 minor.
- 04 plan-writer done [2.3m, 35 turns, $1.2]: all seven findings answered.
- 05 plan-reviewer approved [0.9m, 12 turns, $0.77].
- 06 test-writer done [20.3m, 269 turns, $7.86]: all RED tasks, failing for the plan's reasons.
- 07 test-reviewer changes_requested [7.2m, 104 turns, $2.16]: 1 critical (the 5 s retry test), 1 major (deploy.sh wiring untested), 2 minor.
- 08 test-writer done [10m, 45 turns, $0.78]: both fixed.
- 09 test-reviewer approved [0.8m, 17 turns, $0.3].
- 10 code-writer done [28.2m, 376 turns, $5.26]: every GREEN task and the record; the lint layer red only on `labels.py`.
- 11 code-reviewer approved [8.4m, 106 turns, $4.67]: 1 minor; 9 of 11 mutants caught.
