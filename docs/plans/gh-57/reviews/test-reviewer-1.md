# Test review — gh-57, round 1: approved

The red is real: 17 of 17 planned-red `App.switch.test.tsx` tests fail as the plan and report say, and `workspaceLanding.test.ts` fails to load because every test in it needs the missing module. A correct sketch turns all 22 App tests and the unit tests green. The three wrong builds I sketched (push, non-sticky, old channel still rendered) each fail the test meant to catch them. No critical or major findings; two minor ones are left for the code pair.

## Expectations

Written from the issue, the plan and `App.tsx` / `ChannelRoute` as it stands, before opening the tests.

- **landingPath unit.** Fails today: `Failed to resolve import "./workspaceLanding"` for the whole file (all tests need it). Vacuous: a single `general`-only list (first-channel build passes); no near-name case (a case-insensitive/`startsWith` build passes). Must pin "named exactly `general`" — `General`, `general-chat`, and `general` not first.
- **Switch lands in B's general.** Today: address stays `/c/<A>`, `ChannelView` refetches under B's token → 404 "No such channel.". Vacuous: asserting only the path (not messages/no 404), or fixture where A and B share channel ids. Wrong builds: navigate via `/` first (drawer opens at phone width); push rather than replace; keep `?thread=`.
- **No `general`.** Wrong build: "first channel" landing or staying on old channel. Must assert "Pick a channel" and the 404 never shown, and (phone) drawer opens — positive and negative drawer cases.
- **Never 404 while list loads.** Needs held list and an observer across the whole interval, with the old-id stub answering 404 under B's token; else a build that hides the 404 late passes.
- **Other pages stay.** Green at red by design; each needs a positive half (the switch really happened) or "does nothing" passes.
- **Refused switch.** Main: sign-out from where the user was; demo: address unchanged, then a later switch lands. Wrong build: navigate before the session is adopted.
- **Two quick switches**, both orders, with the late list released *after* landing, with `visited()` showing no navigation by the stale one.
- **Renewal adopts another workspace / switch during a renewal.** A build landing on any `adopt` rather than a workspace change; a build ignoring renewals.
- **Back button**: replace vs push.
- **session.test.ts**: renewal in another workspace changes `activeWorkspaceId`.
- **BDD**: new step "Ada is asked to pick a channel" binds; asserts `/` path, no-channel-selected, no channel-error.
- Harness `visited()`/`back()` additive; typecheck clean.

## What ran
- `npm --prefix src/frontend test -- src/App.switch.test.tsx src/lib/auth/session.test.ts src/features/channels/workspaceLanding.test.ts`: `17 failed | 53 passed (70)`. All 17 are `App.switch.test.tsx`, each first line matching the report's *Observed red* (`never happened: lands on …`; the held-list test fails on the `channel-error` alert "No such channel."). `workspaceLanding.test.ts` is a load failure. The 5 green-by-design tests and the `session.test.ts` assumption test pass, as stated.
- `npm --prefix src/frontend run typecheck`: one error, `workspaceLanding.test.ts(9,29) TS2307`, as the report says.
- `uv run pytest tests/bdd --generate-missing --feature tests/bdd/features`: collected 36, no stub printed, so every step binds. The scenario itself cannot run before the code.
- Sketch, correct (`workspaceLanding.ts`, `WorkspaceLanding.tsx`, `ChannelRoute`): `App.switch`, `workspaceLanding`, `App.narrow` and `App.cycle` tests: 71 passed. Every new test can pass, and the guarded existing ones stay green.
- Sketch, wrong build "push, not replace": only `Back after a landing…` fails.
- Sketch, wrong build "switched-away not sticky" (A→B→A reopens the old channel): only `away and back…` fails.
- Sketch, wrong build "old channel still rendered beside the landing": 11 of 22 fail, including `never fetched, even while the new list loads` and `lands in the new workspace's general` (via `misses`).
- `.claude/delivery/sketch.sh clean` run.

## Coverage
| Plan test / expectation | Test as written | Outcome |
|---|---|---|
| `landingPath` exact, not first, near names, empty | 3 tests, each with a positive half | present |
| Lands in B's general, no 404, no `/` visit | present; `visited()` exact | present |
| No general → `/`; phone drawer opens; phone with general stays closed | 3 tests, with a precondition on the drawer watch | present |
| Thread / message anchor dropped, DM | `it.each` + DM test | present |
| Old channel never fetched while list held | held list, `misses`, watch, empty pane | present |
| Other pages stay (positive in each) | 4 tests, green by design | present |
| Refused: main sign-out from where the user was; demo keeps, next lands | present | present |
| Demo viewer's switch; renewal in another workspace; switch during a renewal | present, `visited()` exact | present |
| Two switches, both orders, plus away-and-back | present, late list released after the landing | present |
| Back = replace; failed list → `/` | present | present |
| `session.test.ts` assumption | present, green by design | present |
| BDD step, page object, scenario line | present, binds | present |
| `LANDING_CHANNEL` untested | departure, reasoned (pinned through behaviour) | accepted |

## Findings
### 1. `other pages stay put` not sketched against a landing-from-any-page build — minor
**Where:** `App.switch.test.tsx`, `other pages stay put` · **Checked:** read, not sketched (**unverified**). Each case carries a positive (B's `random` link, switcher names "Away") and asserts `visited()` equals `[path]`, so a build that lands from `/mentions` etc. would fail. Nothing to change.

### 2. The BDD step proves the Pick-a-channel page, not the drawer — minor
**Where:** `chat_page.py::is_asking_to_pick_a_channel` · The journey runs at desktop width, so the drawer is covered by Vitest only. Acceptable under D32; no action.

## Left for later stages
- Plan review findings 1 (`JSX.Element` is not global under React 19 types; use `ReactElement` or infer) and 3 (decision 11's wait through production retries) — code-writer.
- Plan review finding 2: `Ada is asked to pick a channel` is not in `docs/plans/ch06/gherkin/00-scenario-vocabulary.md`; Task 5's record could add it.
- The BDD scenario's first run is Task 6's `scripts/test.sh e2e`.

## Checked and sound
- Red for the right reason: every failure is the landing missing, not a fixture error. The only load failure is the file whose tests all import the missing module.
- Nothing from a missing module drives a test: names and paths are literals or fixtures.
- Fixtures keep readings apart: `random` precedes `general`; distinct ids per workspace; the detail stub counts misses by the bearer's workspace.
- Races in both orders, the late list released after the landing; `visited()` pins a single replace.
- Existing tests: the `render.tsx` change is additive; `App.narrow` and `App.cycle` pass against the correct sketch.
- Report matches the tree: all changed files are in the plan's file map; no production code or docs changed.
