# Red tests — gh-57, round 1

BDD outside-in for the one changed journey, then Vitest at `App` level (real `App`, MSW) with one
pure unit for the rule, as the plan recommends. 17 of the 22 new `App.switch.test.tsx` tests
fail as planned, plus the whole of `workspaceLanding.test.ts` (3 tests, load failure). 6 tests
pass by design (listed below); the BDD scenario cannot run here and is proven to bind.

## Baseline
Run before any change: `session.test.ts` + `ChatLayout.test.tsx` = 49 passed (the `src/test` path
holds no test file). After: the six existing App/session files that touch a switch
(`session`, `App.cycle`, `App.narrow`, `App.designs`, `App.settings`, `App.demo`) = 132 passed,
i.e. every existing test passes and `session.test.ts` gained one. `render.tsx` is additive
(`visited`, `back`); its existing callers are unchanged and pass.
`tests/bdd --collect-only`: 36 collected before and after (a scenario was changed, none added).

## Tests
| File · test | Layer | Plan task | Proves | Expected red (plan) | Observed red (verbatim) | Match |
|---|---|---|---|---|---|---|
| `workspaceLanding.test.ts` · 3 tests (`lands on the channel named general, not the first`, `a near name is not general`, `an empty list lands on root`) | unit | 1 | exact name, not first, case-sensitive, fallback `/`; each carries its positive | `Failed to resolve import "./workspaceLanding"` | `Failed to resolve import "./workspaceLanding" from "src/features/channels/workspaceLanding.test.ts"` | yes — load failure, every test needs the module |
| `App.switch.test.tsx` · `a switch on a channel lands in the new workspace’s general` | Vitest App | 2 | Req 1, 2, 4; one replace, no `/`, no 404 fetched or seen | `never happened: lands on /c/bGeneral` | `Error: never happened: lands on /c/0199a000-0000-7000-8000-00000000c202` | yes |
| · `a switch to a workspace with no general lands on Pick a channel` | App | 2 | Req 3 | timeout on `/` | `never happened: lands on /` | yes |
| · `at phone width, no general: the drawer opens on Pick a channel` | App | 2 | Req 3 drawer | stays on channel | `never happened: lands on /` (fails before the dialog check) | yes, earlier step |
| · `at phone width, a general: the drawer stays closed` | App | 2 | decision 7; drawer watch + no `/` visit | timeout on `/c/bGeneral` | `never happened: lands on /c/…c202` | yes |
| · `a thread anchor is dropped` / `a message anchor is dropped` | App | 2 | Req 2 anchors dropped | timeout on `/c/bGeneral` | `never happened: lands on /c/…c202` (both) | yes |
| · `a DM is left like any channel` | App | 2 | row 4 | timeout | `never happened: lands on /c/…c202` | yes |
| · `the old channel is never fetched, even while the new list loads` | App | 2 | Req 4, decision 8 | alert "No such channel." appears | `expected document not to contain element, found <p … data-testid="channel-error" role="alert"> No such channel.` | yes |
| · `other pages stay put` ×4 (`/`, `/mentions`, `/search`, `/settings`) | App | 2 | Req 6, each with the positive (B's `random` link, switcher "Away") | **green by design** | passes | by design — fails a build that lands from any page |
| · `a refused switch signs out from where the user was` | App | 2 | Req 7 (`main`); `state.from === '/c/x-files'` | **green by design** | passes | by design — fails a build that moved the address before the sign-out |
| · `in demo keeps the channel, and the next switch lands` | App | 2 | Req 7, 8 | first half green, second times out | `never happened: lands on /c/…c202` (the first half passed: it is reached) | yes |
| · `the demo viewer’s switch lands in Northwind’s general` | App | 2 | Req 5, 8 | no landing | `never happened: lands on /c/…c202` | yes (timeout, not the alert: the 404 is seen only after the wait that failed) |
| · `a renewal that comes back in another workspace lands too` | App | 2 | Req 5 | timeout | `never happened: lands on /c/…c202` | yes |
| · `a switch during a renewal lands once, when the switch is adopted` | App | 2 | Meet 1; `visited()` exactly `[x-files, bGeneral]` | timeout | `never happened: lands on /c/…c202` | yes |
| · `two switches … empty, then general` | App | 2 | Meet 2 | timeout `/c/bGeneral` | `never happened: lands on /c/…c202` | yes |
| · `two switches … general, then empty` | App | 2 | Meet 2, other order | timeout `/` | `never happened: lands on /` | yes |
| · `away and back before the list loads lands in the first workspace’s general` | App | 2 | decision 9 | timeout `/c/aGeneral` | `never happened: lands on /c/0199a000-0000-7000-8000-00000000c102` | yes |
| · `Back after a landing goes to the page before the channel` | App | 2 | row 10, decision 3 | timeout | `never happened: lands on /c/…c202` | yes |
| · `a list that fails lands on Pick a channel` | App | 2 | decision 11 | timeout `/` | `never happened: lands on /` | yes |
| `session.test.ts` · `a renewal answered in another workspace moves the session there` | unit | 2 | the issue's first assumption: `adopt` takes `wsp` from a renewal; asserted HOME first, then AWAY | **green by design** | passes | by design — fails a `session.ts` that kept the old workspace on renewal |
| `session.feature` · `Ada switches workspace and leaves the demo channels behind` (+ `Then Ada is asked to pick a channel`) | BDD | 3 | the journey, in a real browser | step returns False | cannot run before the code (see BDD) | n/a |

Totals for `App.switch.test.tsx`: `22 tests | 17 failed` — the 4 `other pages` tests and the
sign-out test pass by design.

## Types
`npm --prefix src/frontend run typecheck` prints one error:
`src/features/channels/workspaceLanding.test.ts(9,29): error TS2307: Cannot find module './workspaceLanding'` —
the missing module Task 4 creates. Nothing else; `render.tsx`, `App.switch.test.tsx` and
`session.test.ts` type-check.

## BDD
- `uv run pytest tests/bdd --collect-only -q`: 36 tests collected, the feature parses.
- `uv run pytest tests/bdd --generate-missing --feature tests/bdd/features`: prints no stub
  ("Please place the code above…" with nothing above it), so every step binds.
- **New phrase:** `Then Ada is asked to pick a channel` (`test_session_steps.py`, beside `Ada is
  asked to sign in`), asserting `ChatPage.is_asking_to_pick_a_channel()`: retrying — `no-channel-selected`
  visible, `channel-error` count 0, URL path `/`. Not yet in `docs/plans/ch06/gherkin/00-scenario-vocabulary.md`
  (plan review finding 2: neither test stage writes it — left for whoever owns it).
- **Expected red:** the scenario stops at that step. Today the page stays on `/c/<general's id>`,
  `channel-error` ("No such channel.") is shown and `no-channel-selected` never is, so the
  retrying expectation times out and the assert fails with the page URL.

## Departures from the plan
- **`LANDING_CHANNEL` has no test.** It is a constant of the module; the three `landingPath`
  tests pin the value `'general'` through behaviour, so a test of the constant alone would pin
  nothing more.
- **`at phone width, no general`** fails earlier than the plan says (`never happened: lands on /`,
  not "no dialog Sidebar"): the path check comes first. The dialog assertion is still there for
  the green build.
- **`the demo viewer’s switch`** fails with the landing timeout, not the alert: the test waits
  for the landing before it looks at the page, so the failure is the first step that cannot hold.
  `misses` and the watch are still asserted after it for the green build.
- **`in demo keeps the channel`** takes `visited()` before the refused switch and asserts it
  equal after, rather than "unchanged" by eye.
- `?message=` needs `stubScrollIntoView()` (jsdom has no `scrollIntoView`; `useMessageJump`
  throws without it) — added in that test; no new shared helper.
- `vi.setConfig({ testTimeout: 20_000 })` in `App.switch.test.tsx`: the file's waits are real
  time (`until`, up to 4 s) and several tests have two.

## Picked up from earlier reviews
Plan review 1 (approved) — *Left for later stages*:
- Finding 1 (`JSX.Element` is not global) and 3 (decision 11's wait through production retries):
  code-writer's; no test concerns them (the test client has `retry: false`, which the
  `a list that fails` test relies on and says so by being quick).
- Finding 2 (vocabulary): not a test file; see *BDD*.
- A switch back to a workspace visited earlier lands from its cached list: not tested (it is
  Req 2's "as the list returns it").

## For the code-writer
- **Helpers added** to `src/test/render.tsx`: `visited()` (pathname+search of every location the
  router showed, first included) and `back()` (the router's `navigate(-1)` in `act`), both
  returned by `renderWithProviders` and `renderHookWithProviders`.
- **Exact histories are pinned** where the plan says so: the plain landing asserts
  `visited()` equals `[/c/x-files, /c/bGeneral]` — one replace, no pass through `/`, and no
  second replace to the same path; `a switch during a renewal` the same. Other tests only
  assert no `/` (or no `/c/bGeneral`).
- **The pane while loading shows nothing**: the held-list test asserts no `alert`, no heading,
  no "Pick a channel" text and an unchanged path while B's list is held. The sidebar may show
  anything it likes.
- **A landing at phone width must not reopen the drawer** when it is `general` (a `MutationObserver`
  watch for the `Sidebar` dialog, started once the menu has closed it); and must open it for `/`.
- **`/c/<id>` for the old channel must never be requested under the new token** (`misses` empty
  in every landing test), not merely hidden.
- Tests drive `session.changeWorkspace` inside `act` for the races, the wordmark menu
  (`button` named for the workspace → `menuitemradio`) elsewhere.
- The fixture's list stub is a raw MSW handler (it must hold, fail and count per workspace); the
  channel-detail stub is raw too (it must answer a 404 problem and count it).
- Wrong builds each test fails: a "first channel" landing (`random` precedes `general`; unit
  and App); a landing through `/` (`visited()`; drawer watch); landing on every adopt (renewal
  test visits A's general); a push instead of replace (`Back` test); a landing that keys on
  `channelId` or lands from any page (`other pages`); keeping the thread/anchor query
  (`search === ''`); ignoring the later switch or the late list (both orders and away-and-back).
