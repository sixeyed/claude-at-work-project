# Red tests — gh-59, round 1

TDD in Vitest, no scenario (plan decision 14). Task 1's harness (the fake `ResizeObserver`, `giveLayout`'s `writes`) is in place and every existing test passes as before. Tasks 2–4 are written: 22 new tests run and fail for the plan's reasons, and the 6 tests of `useStickToBottom.test.tsx` fail together on the missing module. Nothing new passes.

## Baseline
Before any change, the 9 files I touched or sit beside (`MessageList*`, `ThreadPanel.test.tsx`): 87 passed. Whole Vitest suite after my changes: **1570 passed** (= the plan's baseline of 1570), 22 failed (all new), plus the one file that doesn't load. Typecheck was clean before.

| File | Before | After |
|---|---|---|
| `MessageList.jump/window/reading.test.tsx`, `ThreadPanel.test.tsx` (modified) | existing tests all passed | the same existing tests pass; new ones fail |
| `MessageList.growth.test.tsx`, `useStickToBottom.test.tsx` | new | 11 fail · load failure |

## Tests
All Vitest. "Match" is against the plan's expected red.

| File · test | Plan task | Proves | Observed red (verbatim) | Match |
|---|---|---|---|---|
| `useStickToBottom.test.tsx` · all 6 (`atLiveEnd…`, `observes the scroller and exactly its children…`, `a remounted scroller…`, `a callback with nothing changed…`, `suspended() and a reader off the bottom…`, `a height change seen while held off…`) | 2 | the hook's contract | `Failed to resolve import "./useStickToBottom"` | yes — every test needs the module |
| `MessageList.growth` · `…row grows — a reaction / a thread summary / an edit / an image` | 3 | Req 1, 2: the row's `article` is observed, then re-scroll to 1100 | `expected [] to include <article …>` | yes |
| · `the unread divider appearing is observed` | 3 | Req 2 divider | `expected [] to include <div role="separator" …>` | yes |
| · `a reader scrolled up is not moved, and is again…` | 3 | Req 3 + positive | `expected 800 to be 1400` | yes (second half) |
| · `a scroll up after a growth is the reader's latest word` | 3 | race | `expected 500 to be 1100` | yes (first half) |
| · `a new message and the growth it causes make one scroll` | 3 | one write, then one | `expected [] to deeply equal [ 1040 ]` | yes |
| · `a prepend keeps its anchor, and growth after it still sticks` | 3 | Req 5 | `expected 390 to be 980` | yes (anchored value, expected the bottom) |
| · `an older page cancelled before it lands…` | 3 | decision 17(b), list | `expected 50 to be 640` | yes |
| `MessageList.jump` · `does not pull … during the highlight, and does once it has ended` | 3 | Req 4 jump, decision 16 | `expected 800 to be 1400` | yes |
| `MessageList.window` · `a detached window is not pulled down by growth; after Jump to latest the new list is` | 3 | Req 4 detached, remount | `expected [] to include <div …>` (the new scroller) | yes |
| · `the page that reaches the present is not jumped past…` | 3 | decision 12 | `expected 1240 to be 1780` | yes (positive step) |
| `MessageList.reading` · `growth at the bottom keeps the channel read…` | 3 | Req 6 | `expected 700 to be 1300` | yes |
| · `a re-scroll that does not reach the bottom is measured…` | 3 | Req 6 measured | `expected 'channel-general' to be null` | yes |
| `ThreadPanel` · `at the bottom, a reaction on the last reply keeps it in view` ×2 (`fullScreen` false/true) | 4 | wide + phone | `expected [] to include <article …>` | yes |
| · `scrolled up, a reaction … moves nothing — and back at the bottom it does` | 4 | Req 3 at 80px | `expected 500 to be 1100` | yes |
| · `your own reply from far up, then its row settling taller…` | 4 | own reply, decision 12 | `expected 2000 to be 2040` | yes |
| · `a prepend keeps its anchor, and growth after it still sticks` | 4 | Req 5 | `expected 100 to be 340` | yes |
| · `a scroll to the top during a thread refetch…` | 4 | decision 17(a) | `expected +0 to be 240` | yes |
| · `a page fetch cancelled by a thread refetch…` | 4 | decision 17(b), panel | `expected +0 to be 240` | yes |

Wrong build each half pins (the plan's, confirmed): no observer → every "grows" assertion; observer with no `settle()` in the layout effect → window `the page that reaches the present…` (first half) and the panel own-reply test; observer without decision 10's early recording → hook test `a height change seen while held off…`; observer without 17(b)/17(a) → the three cancelled/joined tests.

## Types
`npm --prefix src/frontend run typecheck`: one error — `useStickToBottom.test.tsx(21,45): Cannot find module './useStickToBottom'`. It expects `atLiveEnd` and `useStickToBottom` there. Nothing else.

## BDD
None, as planned.

## Departures from the plan
- `MessageList.window` · *a detached window…*: real timers (`openWindow()`, `sleep(2100)`) instead of the file's fake clock, and the present's `plain` request is held as well. With nothing held the reset's loading state never rendered and the same scroller element survived, so "a new scroller mounts" couldn't be asserted; holding it makes `Loading messages…` appear and the old element leave the document. The held newer page is what keeps the list detached.
- `MessageList.growth` · *a prepend keeps its anchor…*: with the 40px growth made while the fetch is held, the anchor writes `50 + 340` (390), not `50 + 300`; the plan's "gained" includes that growth. Observed red is 390 vs 980.
- `MessageList.growth` it.each: each case first asserts the cause rendered (chip, "1 reply", edited text, `img` after `fireEvent.load`) in the observed `article`, then growth. The image row is changed by `upsertMessage` with an attachment on the existing newest message, not a newly arriving one.
- `ThreadPanel` *at the bottom, a reaction…*: the last reply *arrives* with the reaction, so the observed row is the new one; the growth is applied at the post-arrival `scrollTop`.
- `useStickToBottom.test.tsx`: the observed-set assertions use length plus `arrayContaining`, so the order of `observe` calls isn't pinned.

## Picked up from earlier reviews
Plan-reviewer 3's *Left for later stages*: the cancelled-page tests don't assert "no layout effect reruns" (said not needed) — done, they don't. The decision 12 ripple (an existing test broken by `wasAtBottom` being written) cannot show yet; no existing test fails now. `ThreadPanel` `olderWanted`-style memory is the code-writer's option; my positive step (a later scroll to the top loads) holds either way.

## For the code-writer
- The hook returns `{ settle }`, and the tests' harness calls it from its own layout effect declared **after** the hook's; `settle` should be stable enough that a rerender doesn't matter.
- Hook tests rely on: a callback whose `{scrollHeight, clientHeight}` equals the recorded pair does nothing; every changed callback records before the guards; `scrollTop = scrollHeight` is the only write.
- `MessageList.window` test 2 needs `settle()` in the layout effect so a page landing below the reader re-measures `wasAtBottom`; panel own-reply needs the same in `ThreadPanel`.
- The fake `ResizeObserver` is on `globalThis`; the hook must create it with `new ResizeObserver(cb)` at effect time (not module load), and use `observe`/`unobserve`/`disconnect` only.
- `giveLayout` now returns `{ writes }`; `fireResize()` wraps in `act`.
- Files I added or changed outside the plan's test files: none.

## Review responses (round 2)
1. **Divider test unstable — fixed.** Cause found: `aMessage` ids are random (`id()`), and the divider takes the first message after the marker by id order, so in some runs `unread` sorted before `read` and no divider was drawn (the earlier tests in the file only changed which random ids came up). The test now gives the two messages `messageIdAt(1)` / `messageIdAt(2)`, as `MessageList.divider.test.tsx` does. Deterministic; the file's 10 tests all still fail at red, the divider one at `expected [] to include <div role="separator" …>` as before. The other growth tests don't depend on id order (one list, rendered newest-first by the stub). Minor items left for later stages as the review records.
