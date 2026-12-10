# Green — gh-57, round 1

The workspace-switch landing is built: a switch under a `/c/…` address replaces it with the new workspace's `general` (exact name) or `/`, and the old channel is never fetched under the new token. Every test and check is green, including the changed BDD scenario's first real run.

## Baseline
Before the change: `workspaceLanding.test.ts` failed to load (missing module); 17 of 22 `App.switch.test.tsx` tests failed as the red report says (the 5 green-by-design ones and the `session.test.ts` test passed); typecheck had the one expected TS2307. Matches the red report. (Observed through the test review's identical run; I did not re-capture counts before building.)

## Built
| Task | Files | Tests now | Notes |
|---|---|---|---|
| 4 | `features/channels/workspaceLanding.ts` | `workspaceLanding.test.ts` 3 pass | `LANDING_CHANNEL`, `landingPath` as planned |
| 4 | `features/channels/useSwitchedAway.ts`, `SwitchLanding.tsx` | `App.switch.test.tsx` 22 pass | split and renamed — see Departures |
| 4 | `App.tsx` | `App.narrow/cycle/demo/designs/settings`, `session` pass | `ChannelRoute` lands when switched away; `Home` uses `landingPath` |
| 5 | `docs/design/06-frontend-spa.md` | — | §4 *Workspace switching* step 5 |

Targeted run (8 files: switch, session, workspaceLanding, narrow, cycle, demo, designs, settings): 157 passed. Typecheck clean.

## What ran
- `scripts/test.sh lint unit`: passed — unit 3701 passed, 0 failed, 11 skipped (baseline 3675). Two earlier whole runs each failed on one unrelated test (`App.test.tsx` "sends a signed-out visitor…", then `test_preview_script.py::test_a_tunnel_that_prints_no_url_is_replaced…`); each passed when its file was rerun alone, and the third whole run passed. Flaky under load, not on a path this change reaches.
- `npm --prefix src/frontend run build`: built.
- `scripts/test.sh e2e`: passed — 36 passed, 0 failed (baseline 36), including the changed `Ada switches workspace…` scenario (first run, green).
- `python3 .claude/hooks/checks/conventions.py <changed files>`: no findings. `.claude/hooks/security.sh`: clean.
- Frontend lint ran inside `lint` (the lint hook also ran on each write).

## Beyond the tests
- `useSwitchedAway`'s doc-comment (why derived state in render, why sticky, why every navigation resets) — `useSwitchedAway.ts`.
- `WorkspaceLanding` comment on the empty pane, no pass through `/`, failed list → `/`, and production retries delaying that — `SwitchLanding.tsx` (plan review finding 3).
- `landingPath` comment on the one shared rule — `workspaceLanding.ts`.
- Design doc step 5 — `docs/design/06-frontend-spa.md`.

## Departures from the plan
- The plan's `WorkspaceLanding.tsx` would sit beside `workspaceLanding.ts`, names differing only in case (collide on a case-insensitive checkout) and a hook next to a component trips `react-refresh/only-export-components`. Built `useSwitchedAway.ts` and `SwitchLanding.tsx` (component still exported as `WorkspaceLanding`, same props). Tests only go through `App`, so nothing imports the plan's path.
- `JSX.Element` return type left inferred (plan review finding 1).
- Sweep for text saying a switch leaves the user on the old channel: `grep` found none in `docs/design` or the SPA sources.
Also in the plan's *Found while building*.

## Picked up from earlier reviews
- Plan review 1: finding 1 (inferred return type) done; 3 (retry wait) commented in `SwitchLanding.tsx`; 2 (vocabulary) not done — `docs/plans/ch06/gherkin/00-scenario-vocabulary.md` is a closed ch06 plan document, not this delivery's record; the new phrase is listed in the red report.
- Test review 1: both minors need no action.

## Left for the human
- The plan's first real run by hand (`docker compose up -d --build`): (1) Ada on the shared `general` switches to "ada's Workspace" → `/`, "Pick a channel"; (2) Grace on `notes` switches to the shared workspace → its `general` with messages; (3) at 390×844 with a thread open → drawer open, no `?thread=`; (4) Back after (2) goes to the page before the channel.
- Assumed decisions 7, 8, 9, 11 of the plan (address waits for the list with an empty pane; A→B→A lands in A's general; failed list → `/`).
- The scenario vocabulary entry for `Ada is asked to pick a channel`.
