# Code review — gh-57, round 1: approved

Approved. The build does what the plan says, item by item, with one recorded and reasoned
departure (the file split). Every check the plan names is green, the changed journey passed its
first run, and doc 06 §4 step 5 describes what the code does. Three mutants survived, and each is
a plan choice the real code makes correctly. One of them, the reset keyed on `location.key`,
guards a real path that no approved test takes. A probe shows the real code right there and the
mutant wrong, so it is the first test I'd add. No critical, major or minor findings.

## Expectations

Written from the issue, the plan, both earlier reviews, the red report, `App.switch.test.tsx`,
`workspaceLanding.test.ts`, and `useChannels.ts` / `ChatLayout.tsx` / `session.ts` as they stood
at `514e308`. **One slip, recorded so the human can weigh it:** I read `git show HEAD:src/frontend/src/App.tsx`
meaning the pre-build file, and HEAD is already the code-writer's commit (`5982664`), so I saw the
new `ChannelRoute` and `Home` before writing this. I have not opened `useSwitchedAway.ts`,
`SwitchLanding.tsx`, `workspaceLanding.ts`, the green report or the doc change.

**Task 4 — `landingPath` / `LANDING_CHANNEL`.**
- No test pins: the exported constant `LANDING_CHANNEL` existing and being used by `landingPath`;
  that `Home`'s viewer redirect goes through `landingPath` (decision 12) — an inline `find` in
  `Home` would pass every test.
- Wrong build: `toLowerCase`/`startsWith`/first-channel — the unit tests catch each. An archived
  `general` in the list: the list query returns only what the server lists, so not our concern.

**Task 4 — `useSwitchedAway`.**
- No test pins directly: that it is derived during render (not in an effect — an effect would let
  `ChannelView` render one commit under B and fire `['channel', B, oldId]`; the `misses` check
  should catch that); that the reset keys on `location.key`, not `channelId` or pathname
  (`App.narrow.test.tsx:429`'s same-id landing should catch a `channelId` build — it would loop
  or stick); stickiness (the A→B→A test).
- Takes for granted: `ChannelRoute` mounts only once signed in, so the "entered" workspace at
  mount is real (`Protected` returns `Loading`/`Navigate` otherwise — true at `App.tsx` before);
  `adopt` goes straight from one signed-in session to the next with no `loading` between
  (`session.ts:129-138` — true), so `ChannelRoute` stays mounted across the switch; every
  `<Navigate>`/`navigate` produces a fresh `key` (plan's router reading, plan-reviewer checked).
- Could go wrong: too little — a navigation that lands *while* the session is already B
  (a same-address replace from some still-mounted component) resets "entered" to B and renders
  the old channel under B: the 404 again. Too much — a renewal that re-adopts the *same*
  workspace must not fire (pinned by "switch during a renewal"); a sign-out (workspace → null)
  flips the flag but `Protected` unmounts the route first.

**Task 4 — `WorkspaceLanding`.**
- No test pins: `pending → null` versus a `Loading…` (the held-list test asserts no alert, no
  heading, no "Pick a channel" — `Loading…` would pass it); `replace` on the error branch (only the
  success branch has a Back test); that it reads the *same* `useChannels` key as the sidebar
  (a second query key would double the request and pass).
- Takes for granted: `useChannels(accessToken, workspaceId)` keys on the *current* workspace, so a
  late list for an earlier workspace has no navigator (re-render switches key). True by
  `channelKeys.list`. With a cached, stale list for B (switch back to a visited workspace) the
  landing is immediate from the cache — accepted by the plan review.
- Could go wrong: error state with cached data (a background refetch failed) — `isError` with
  `data` present; which wins? Production retries 5xx (`main.tsx`), so a failing list leaves a
  blank pane through the backoff (plan-review finding 3 asks decision 11 to say so).
  `<Navigate>` under StrictMode fires twice — two replaces to the same path, harmless.

**Task 4 — `ChannelRoute` / `Home`.**
- No test pins: hooks before the signed-in check (rules of hooks — lint would catch);
  `Home` for a signed-in non-viewer stays "Pick a channel" at once (existing tests).
- Wrong build: rendering `ChannelView` hidden beside the landing (test-reviewer's sketch: caught).

**Task 5 — the record.** Doc 06 §4 *Workspace switching* gains a step 5 saying: `#general` by
exact name else `/`; by replace; keyed on the active workspace so renewals and the viewer's
switch count; the old channel never fetched under the new token; the address waits for the list
with an empty pane; refused switch moves nothing; other pages stay; `/d/:id` → `/d`; names
`landingPath` as shared with `Home`. Decision 11's retry delay said somewhere. The sweep finds
nothing else saying a switch "navigates nowhere" for a channel page — check `session.ts`'s and
`WorkspaceSwitcher.tsx`'s comments, which the plan keeps unchanged.

**Task 6.** `docs/test-report.md` shows lint, unit and **e2e** passed at this tree (`-dirty` or
the committed revision), with the changed `session.feature` scenario among the passed in
`build/test-results/e2e.xml`. Frontend Vitest ≥ 1570 + new.

## What ran

- `npm --prefix src/frontend test`: **149 files, 1596 passed**, matching the test report's
  frontend count. The "navigation to another Document" lines are jsdom noise from existing tests.
- `npm --prefix src/frontend run typecheck`: clean. `npm --prefix src/frontend run lint`: clean.
  `npm --prefix src/frontend run build`: built (only the usual chunk-size warning).
- `python3 .claude/hooks/checks/conventions.py` over `App.tsx`, `SwitchLanding.tsx`,
  `useSwitchedAway.ts`, `workspaceLanding.ts` and `06-frontend-spa.md`: no findings.
- `git diff 514e308 HEAD --name-only -- tests src/frontend/src/test src/frontend/src/App.switch.test.tsx`:
  empty, so the code commit touched no test, helper or fixture. `git status --short`: only this review.
- **Evidence for `scripts/test.sh`:** `docs/test-report.md` shows Lint ✅, Unit ✅ 3701/0/11 and
  End-to-end ✅ 36/0/0, all at `514e3089ae09-dirty`. That is the test-reviewer's commit plus the
  code-writer's edits, which the runner then committed unchanged as `5982664` (the diff
  `514e308..HEAD` holds only those edits, the run state and the report). Integration shows
  "not run", which the plan's verification doesn't ask for (SPA only).
  `build/test-results/e2e.xml`: `tests="36" failures="0" errors="0"`, and the testcase
  `test_ada_switches_workspace_and_leaves_the_demo_channels_behind` is present, so the changed
  journey passed.
- **Mutants and probes** (`sketch.sh`, `src/App.switch.test.tsx` plus `App.narrow.test.tsx` for
  the first):
  1. `useSwitchedAway`: reset on `pathname` instead of `location.key` (decision 10). **Survived**,
     59/59.
  2. Probe P1, in the copy: start on `/c/aGeneral`, hold B's list, switch A→B→A, and expect A's
     `general` to show again. It **fails against mutant 1** (`never happened: A general shown
     again`: the landing replaces with the same path, nothing resets, and the pane stays blank)
     and **passes against the real code**.
  3. Probe P2, a second time through: land in B's `general` from `x-files`, then switch to Empty.
     It lands on `/`, with no misses and no 404 seen. **Passes** on the real code.
  4. Probe P3: a same-workspace renewal on a channel page leaves `visited()` at `[/c/x-files]`
     and the heading shown. **Passes** on the real code.
  5. `useSwitchedAway` returns `false` on the render where the workspace first differs (it still
     sets `left`). **Survived** 25/25, but it is an **equivalent mutant**: a set-state during render
     makes React throw that render away before commit, so the `false` never paints.
  6. `useSwitchedAway` rewritten to derive in a `useEffect` (one committed render late).
     **Caught**: 13 failed, among them "never fetched, even while the list loads" and "lands in
     the new workspace's general".
  7. `WorkspaceLanding` shows `<p>Loading…</p>` while pending (decision 8). **Survived**, 25/25.
  8. `WorkspaceLanding`'s error branch uses `<Navigate to="/" />` without `replace`. **Survived**,
     25/25.
- `sketch.sh clean` run.

## Conformance

| Plan task or decision | Code | Outcome |
|---|---|---|
| 1 `#general` by exact name, else `/` | `workspaceLanding.ts`: `find(name === LANDING_CHANNEL)` | as planned |
| 2 keyed on `activeWorkspaceId`, not the menu | `ChannelRoute` passes the session's workspace to `useSwitchedAway`; `session.ts` and `WorkspaceSwitcher.tsx` unchanged | as planned |
| 3 replace | `<Navigate … replace />` on both branches | as planned |
| 4 refused switch moves nothing | no workspace change, so no landing; sign-out unmounts the route through `Protected` | as planned |
| 5 other pages, viewer's first load | rule lives only in `ChannelRoute`; `Home` behaviour unchanged (an error or empty list still gives `NoChannelSelected`) | as planned |
| 6 rule in `ChannelRoute` | hook called before the signed-in check; `ChannelView` not rendered when switched away | as planned |
| 7 address waits for the list, no `/` between | `WorkspaceLanding` navigates only once data or error is known | as planned |
| 8 empty pane while loading | `isPending → null` | as planned (unpinned, mutant 7) |
| 9 sticky A→B→A | `left` stays true until the key changes | as planned |
| 10 reset on every navigation (`location.key`) | `useLocation().key` | as planned (unpinned, mutant 1 / P1) |
| 11 failed list → `/` | `isError → <Navigate to="/" replace />`; the retry delay is noted in the component's comment | as planned |
| 12 one rule, shared by `Home` | `Home` calls `landingPath`; `'/'` renders `NoChannelSelected`, never a self-redirect | as planned |
| 13 no register entry or ADR | none | as planned |
| Task 4 interfaces | `useSwitchedAway(workspaceId)`, `WorkspaceLanding({accessToken, workspaceId})` with the given names and props; file paths differ | **departed**: `useSwitchedAway.ts` + `SwitchLanding.tsx`, given in the report and *Found while building* (case-only collision with `workspaceLanding.ts`; `react-refresh/only-export-components`). The reason holds |
| Task 4 `JSX.Element` | return type inferred | departed, as plan-review finding 1 advised |
| Task 5 doc 06 §4 step 5 | present; every clause the plan lists is there and names `landingPath` | as planned |
| Task 5 sweep | report: nothing found | as planned |
| Task 6 `lint unit`, `e2e`, conventions, security | evidence above | as planned |
| Task 6 first real run by hand | under the report's *Left for the human*: not done | see *Left for the human* |

## Findings

None.

## Unpinned

- **The reset keys on `location.key` (decision 10), and no approved test holds it.** A build that
  resets on `pathname` passes all 59 tests in `App.switch` and `App.narrow` (mutant 1). It
  matters on a real path. Stand on A's `#general`, switch to B, and switch back to A before
  B's list arrives: the landing replaces `/c/aGeneral` with itself, and under a `pathname` reset
  the pane stays blank for good. Probe P1 drives the real code down that path and passes. The
  same probe fails the mutant. It is the first test to add if this rule is ever touched.
- **The pane while pending is empty (decision 8).** A `Loading…` build survives (mutant 7): the
  held-list test asserts no alert, no heading and no "Pick a channel", and `Loading…` is none of
  those. The code renders `null`, as planned.
- **A failed list lands with `replace` too.** A push build survives (mutant 8); only the success
  branch has a Back test. The code uses `replace`.
- **`Home` uses `landingPath` (decision 12).** An inline `find` would pass every test. The code
  calls `landingPath`, read at `App.tsx:143`.
- Read and sound, not mutated: the landing reads `useChannels` with the sidebar's key, so it adds
  no request and a late list for an earlier workspace has nothing to navigate it (the re-render
  moves to the new key). Pinned by both orders of "two quick switches".

## Left for the human

- **The plan's Task 6 first real run by hand was not done.** The green report lists it under
  *Left for the human*. The changed BDD scenario covers check (1) in a real browser. Checks (2),
  (3) and (4) — Grace landing in the shared `general` with messages, the phone drawer with
  `?thread=` dropped, and Back after a landing — are the acceptance-reviewer's preview checks and
  are held at Vitest level. Look at those three on the preview.
- **Back during the wait.** In the ~150 ms before the new list arrives, Back goes to the entry
  before the channel. If that entry is another of A's channels, it opens under B's token and
  shows "No such channel." The same happens to any link into another workspace, which the issue
  puts out of scope. It existed before this change.
- **A list already in error from the cache.** If B's cached list is in error after a failed
  background refetch, the switch lands on `/` even though the list has data. This is an edge of
  decision 11, not reachable in normal use.
- **Assumed decisions 7, 8, 9 and 11** stand as the plan records them. In particular, the address
  stays on the old channel, with an empty pane, until the new list arrives. That goes against
  the issue's timeline line "same render: the address leaves".
- **The scenario vocabulary.** `Ada is asked to pick a channel` is not in
  `docs/plans/ch06/gherkin/00-scenario-vocabulary.md` (plan-review finding 2). The code-writer
  declined to add it because that file is a closed ch06 document. Whoever owns the vocabulary
  should add it or not.
- **This review's own slip.** I read `HEAD`'s `App.tsx`, the build, before writing
  *Expectations* (see there). Every other built file was opened after.

## Checked and sound

- Hooks order: `useSwitchedAway` runs before the `status !== 'signedIn'` return. Lint is clean.
- `adopt` goes from one signed-in session to the next with no `loading` between
  (`session.ts:129-138`), so `ChannelRoute` stays mounted across a switch and the derived state
  sees the change.
- Effect-based derivation (mutant 6) is caught: 13 tests fail.
- Sticky A→B→A, push instead of replace, and the old channel rendered beside the landing: the
  test-reviewer's sketches caught each. Not rerun, because the code matches the plan on each.
- A second switch after a landing (P2) and a same-workspace renewal (P3) both behave.
- D24: nothing enters Zustand. No convention finding, no suppression comment, no generated file
  edited, no file outside the plan's file map except the recorded split.
- The report matches the tree: frontend 1596 and unit 3701 match the report and my run, e2e is
  36/0, and *Beyond the tests* comments are where it says (`useSwitchedAway.ts`,
  `SwitchLanding.tsx`, `workspaceLanding.ts`, doc 06).
