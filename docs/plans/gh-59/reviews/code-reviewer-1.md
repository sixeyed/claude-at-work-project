# Code review — gh-59, round 1: approved

Approved. `useStickToBottom`, `MessageList` and `ThreadPanel` are built as the plan says, with
no departures. Everything I reran is green: Vitest 1598/1598, typecheck, lint, build and the
convention checks. The committed report shows lint, unit and e2e (36 journeys) passing at this
tree. Doc 06 now says what the code does.

Every wrong build I named before reading the code either fails an approved test, or survives
and fails a probe that the real code passes. None of them is a finding. Four survivors are
behaviour only reading protects; they are listed under *Unpinned*.

## Expectations                 (round 1 — written before the code was opened)

Read: the issue, the plan (decisions 1–18, Tasks 1–7), the red report, test-reviewer 2 and
plan-reviewer 3, the six test files, `test/resize.ts`, and `MessageList.tsx` and
`ThreadPanel.tsx` as they were at `c099b9a`, before the code-writer.

**Task 5 — `useStickToBottom.ts`**
- *What no test pins:*
  - Unmounting disconnects the observer. `setup.ts` resets every fake after each test, so a
    leak can't show.
  - The callback guards a `null` scroller. After a reset the scroller is gone while the
    observer may still be live.
  - Decision 10 compares **`clientHeight`** as well as `scrollHeight`. Every test changes
    `scrollHeight`, so decision 9's "viewport got shorter" (the composer grows, the panel
    root gains a chip) is unpinned.
  - Decision 10 records the pair before the `suspended()` guard. The "hold it off alone"
    test grows again before each fire, and the "seen while held off" test only exercises the
    `wasAtBottom` guard.
  - `scrollTop = scrollHeight` is the only write. `settle()` is stable. The module docblock
    covers the rule, decisions 8–9 and decision 10.
- *What it takes for granted:*
  - A browser's `ResizeObserver` delivers an initial notification for every `observe` call.
    Decision 10 has to make that a no-op whenever the component's layout effect has already
    called `settle()` in the same commit.
  - The hook's sync effect runs before the component's layout effect. If it ran after,
    `settle()` would still record correctly.
  - The rows really are direct children of the scroller (`MessageItem` renders `<article>`
    at its top level).
- *Where it could go wrong:*
  - A stale `suspended`/`wasAtBottom` captured when the observer was created.
  - A new scroller whose recorded pair is carried over from the old one.
  - Not disconnecting when the scroller goes to `null` (the loading state).
  - Too much: writing on a width-only change; writing twice for a new message.
  - Too little: acting only on `scrollHeight`.

**Task 5 — `MessageList.tsx`**
- *What no test pins:*
  - The re-export of `STICK_THRESHOLD`.
  - `measure` is deleted and `atLiveEnd` is used at all four sites.
  - `seeking` is a ref assigned during render.
  - Decision 17(b)'s effect has a comment saying why it comes second.
  - The docblock's *Sticking to the bottom* paragraph is extended.
- *What it takes for granted:*
  - The anchor effect consumes `heightBeforePrepend` in the same commit as the page landing,
    before the clearing effect runs. This needs declaration order, and a landed page arriving
    together with `isFetchingNextPage` false.
  - `returnToPresent` → `isPending` true → a new scroller, so the layout effect reruns and
    `settle()` records a pair for the new element.
  - `windowNotFound` can unmount the scroller without `isPending` changing.
- *Where it could go wrong:*
  - The clearing effect declared before the anchor effect, which would lose the anchor.
  - `settle()` in the effect re-measuring `wasAtBottom` mid-jump.
  - A dropped `atLiveEnd` replacement.
- *Wrong build:* the clearing effect first. The prepend test should catch it.

**Task 5 — `ThreadPanel.tsx`**
- *What no test pins:*
  - `settle()` on the anchor branch. The prepend test may catch its absence.
  - The `isFetching` key is exactly `threadKeys.detail(...)` with `exact: true` and is
    memoised.
  - The `loadOlder` docblock is updated.
  - The `STICK_THRESHOLD` import is dropped.
  - Decision 18: no jump suspension.
- *What it takes for granted:*
  - `useThreadJump` calls `loadOlder` only when nothing is fetching. If it called it while
    the thread query is fetching, the new early return would stall a reply-link jump.
- *Where it could go wrong:* a scroll to the top during a refetch is now dropped (the
  `olderWanted` asymmetry, already recorded).

**Task 6 — the record.** Doc 06 §5.2 *Read state* needs a bullet "Staying at the bottom
(gh-59)" naming the three suspensions, keyed on size. The thread *Scroll* rule needs to say
a reader at the bottom stays there when a reply, the root or the panel changes height,
except while an older page is being anchored. Both components' docblocks need updating. The
sweep should leave no text saying only a new message re-scrolls.

**Task 7.** `docs/test-report.md`: lint, unit and e2e passed at this tree (36 journeys).
The first real run is left for the human.

**Mutants planned:**
1. Drop the `clientHeight` comparison.
2. Record after the `suspended()` guard.
3. Drop the disconnect on unmount.
4. Drop the `null` guard.
5. Declare the clearing effect before the anchor effect, or remove it.
6. Remove `ThreadPanel`'s `isFetching` guard.
7. Drop each `suspended` input (jump, detached, prepend).
8. Drop `settle()` from each layout effect and from the anchor branch.
9. Skip `settle()` after a re-scroll.

## What ran

**Commands and results**

| Command | Result |
|---|---|
| `npm --prefix src/frontend test` | 149 files, **1598 passed** (1598) |
| `npm --prefix src/frontend run typecheck` | clean |
| `npm --prefix src/frontend run lint` | clean |
| `npm --prefix src/frontend run build` | built; only the usual chunk-size warning |
| `python3 .claude/hooks/checks/conventions.py` over `useStickToBottom.ts`, `MessageList.tsx`, `ThreadPanel.tsx` and doc 06 | no output, no findings |

**Evidence for the layers only `scripts/test.sh` runs**
- `docs/test-report.md`, written at `c099b9abdf82-dirty`:
  - Lint passed.
  - Unit: 3703 passed, 11 skipped; the frontend share is 1598.
  - E2E: 36 passed.
  - Integration not run; the plan names none.
- The code-writer's stage was committed afterwards as `7f13884`. `git diff --name-only c099b9a HEAD`
  holds only that stage's files, so the dirty tree the report was written from is this HEAD.
- `build/test-results/e2e.xml`: `tests="36" failures="0" errors="0"`. The plan asks for the whole
  e2e layer and names no journey of its own.
- The counts match the green report's *What ran*.

**Mutants** — in `build/sketch/frontend`, one at a time, each reset before the next.

| # | File | Mutation | Tests run | Result |
|---|---|---|---|---|
| 1 | `useStickToBottom.ts` | compare `scrollHeight` only, not `clientHeight` | hook, growth, reading, ThreadPanel | **survived** (54 passed) |
| 2 | `useStickToBottom.ts` | `record()` after the `suspended()` guard | hook, growth, jump, window, ThreadPanel | **survived** in the approved tests; failed my probe B |
| 3 | `useStickToBottom.ts` | no `disconnect()` on unmount | hook, window, ThreadPanel | **survived** in the approved tests; failed my probe C |
| 4 | `MessageList.tsx` | clearing effect body removed | growth | caught: *an older page cancelled before it lands…* |
| 5 | `MessageList.tsx` | clearing effect declared before the anchor effect | growth, `MessageList.test` | caught: *a prepend keeps its anchor…* |
| 6 | `ThreadPanel.tsx` | `isFetching` guard disabled | `features/threads` | caught: *a scroll to the top during a thread refetch…*; `useThreadJump` tests still pass |
| 7a | `MessageList.tsx` | `seeking` without `jump.jumping` | jump, window | caught: *does not pull … during the highlight…* |
| 7b | `MessageList.tsx` | `seeking` without `detached` | window | caught: *a detached window is not pulled down…* |
| 7c | `MessageList.tsx` | `suspended` without `heightBeforePrepend` | growth | caught: *a prepend keeps its anchor…* |
| 7c′ | `ThreadPanel.tsx` | `suspended: () => false` | ThreadPanel | **survived** (26 passed); failed my probe D |
| 7d | `ThreadPanel.tsx` | clearing effect body removed | ThreadPanel | caught: *a page fetch cancelled by a thread refetch…* |
| 8a | `ThreadPanel.tsx` | no `settle()` in the layout effect | ThreadPanel | caught: *own reply from far up…* and *a prepend keeps its anchor…* |
| 8b | `MessageList.tsx` | layout effect does `setAtBottom(atLiveEnd)` in place of `settle()` | growth, window, jump | caught: *one scroll*, *prepend*, *the page that reaches the present…* |
| 9 | `useStickToBottom.ts` | no `settle()` after the callback's re-scroll | reading, hook | caught: *a re-scroll that does not reach the bottom is measured…* |

**Probes** — run against the real code, then against the matching mutant.

| Probe | Where | Path | Real code | Mutant |
|---|---|---|---|---|
| A | hook harness | settled at the bottom; `clientHeight` 500 → 400 with `scrollHeight` unchanged (the composer grows), then the write; scrolled up with the viewport shrinking, no write | passed | failed under 1: `expected [] to equal [1000]` |
| B | hook harness | growth while `suspended()`, then unsuspended; an unchanged notification writes nothing, and a real growth writes once | passed | failed under 2 |
| C | hook harness | `unmount()` leaves `resizeObserved()` empty | passed | failed under 3 |
| D | ThreadPanel | a short log with the older page held; growth while held leaves `scrollTop` at 0; on release the anchor gives 140 | passed | failed under 7c′: `expected 240 to be 0` |

Mutant 4 of my list (drop the callback's `null` guard) was not run. A disconnected observer
fires in no browser, and the fake forgets it on disconnect, so no path reaches it.
`sketch.sh clean` ran at the end.

## Conformance

| Plan task or decision | Code | Outcome |
|---|---|---|
| T5 hook interface (`STICK_THRESHOLD`, `atLiveEnd`, `StickOptions`, `{ settle }`) | `useStickToBottom.ts:31-59` | as planned |
| D8/D9: observe the scroller and its direct children, re-synced after every commit | layout effect with no deps, `:102-124` | as planned |
| D10: act only on a changed `{scrollHeight, clientHeight}`; record before the guards | `onResize`, `:82-99` | as planned |
| A new scroller starts with no recorded pair; unmount disconnects | `:104-111`, `:126-134` | as planned |
| Module docblock (rule, D8–9, D10) | `:1-26` | as planned |
| MessageList: re-export, `measure` deleted, `atLiveEnd` at all four sites | diff | as planned |
| MessageList: `seeking` ref assigned during render, and its `suspended` | `:294-301` | as planned |
| MessageList: layout effect ends in `settle()`; early return unchanged | `:421-427` | as planned |
| D17(b) MessageList: clearing effect after the anchor effect, with a why-comment | `:429-435` | as planned |
| MessageList docblock | new paragraph *Growth sticks too (gh-59)*, not an extension of *Sticking to the bottom* | as planned; the arrangement is the writer's choice |
| ThreadPanel: local `atLiveEnd` and the `STICK_THRESHOLD` import dropped; `LOAD_THRESHOLD` kept | diff | as planned |
| ThreadPanel: hook with prepend-only `suspended`; `settle()` after both branches | `:110-137` | as planned |
| D17(a): `loadOlder` returns while the exact thread key is fetching; key memoised; docblock | `:150-165` | as planned; the key equals `useThread.ts:53` |
| D17(b) ThreadPanel: clearing effect after the anchor effect | `:139-146` | as planned |
| D16, D18: no catch-up at the jump's end; no panel jump suspension | — | as planned (assumed decisions) |
| T6: doc 06 *Read state* bullet and thread *Scroll* rule | `06-frontend-spa.md:343-347`, `:556-559` | as planned |
| T7: lint, unit and e2e; conventions; *Found while building* | report, plan | as planned; first real run left for the human |

## Findings

None.

## Unpinned

Each item below is behaviour where a wrong build passes every approved test. In each case my
probe, or my reading, says the real code is right.

- **Viewport-only changes (decision 9).** No approved test changes `clientHeight` alone, so a
  build that compared only `scrollHeight` passes them (mutant 1). Probe A shows the real code
  re-scrolls when the viewport shrinks with the reader at the bottom, and doesn't when they have
  scrolled up. That covers the composer growing a line, the panel root gaining a chip, and Jump
  to latest appearing.
- **Recording while suspended (decision 10).** The approved "seen while held off" test exercises
  only the `wasAtBottom` guard (mutant 2). Probe B passes on the real code. In both components a
  `settle()` follows the end of each suspension anyway: the layout effect reruns on `jump.jumping`
  and `detached`, and the anchor effect runs when a page lands. So the mutant could only bite in a
  narrow gap.
- **Disconnect on unmount.** `setup.ts` resets every fake after each test, so a leak can't show
  (mutant 3). Probe C passes. In React 19 StrictMode the passive cleanup runs before the no-deps
  layout effect re-runs, and `observing` is nulled, so the observer is rebuilt. I read this; I did
  not run it.
- **ThreadPanel's prepend suspension (decision 11).** No panel test grows while an older page is
  in flight (mutant 7c′). Probe D passes: no move while it is held, and the anchor is exact on
  release.
- **Same frame, before paint, in a real browser.** Jsdom can't show this. Acceptance 1 and 2 on
  the preview are its proof.

## Left for the human

- **The first real run** (plan Task 7, not done by the writer). Two browsers at 1280×800:
  - acceptance 1 and 2;
  - an image arriving at the bottom;
  - a reaction while scrolled up, where nothing should move.

  Watch the console for "ResizeObserver loop".
- **Re-observing the scroller every commit.** The hook calls `observe(scroller)` after every
  commit. In my memory of Chromium and Firefox, re-observing the same box is a no-op. In the
  spec's text it re-adds the observation, which would mean one extra notification per commit.
  Either way decision 10 makes that notification do nothing unless the height really changed,
  and then acting is right. This is **unverified** in a browser and harmless by reading.
- **A scroll to the top during a thread refetch is dropped in the panel.** `MessageList` remembers
  it (`olderWanted`); the panel does not. A later scroll still loads. This was carried from
  plan-reviewer 3 and test-reviewer 2, and the writer left it as recorded.
- **Assumed decisions 9, 16 and 18 stand as built.**
  - 9: the scroller's own height is observed.
  - 16: no catch-up when a jump ends.
  - 18: the panel's reply-link jump doesn't hold the rule off.

## Checked and sound

- No test, helper or fixture was touched by the code-writer. `git diff --stat c099b9a HEAD` shows
  only the hook, the two components, doc 06, the plan, the reports and `run/`.
- No suppression comments were added. Server state is untouched (refs and an observer only, D24).
  No `data-testid` was added.
- `settle` and `onResize` are stable `useCallback`s. `latest` is a ref refreshed every render, so
  the callback never sees stale options.
- The hook is declared before each component's anchor effect, so a new element is observed
  before `settle()` records its height.
- `useThreadJump` calls `loadOlder` only when its render's `isFetching` is false, and reruns on
  `isFetching`. The new early return can delay a jump's paging but never stall it.
- Mutants 4–9, 7a, 7b and 7d were caught by the approved tests named above.
- The doc 06 sweep is clean: no text still says only a new message re-scrolls. `STICK_THRESHOLD`
  is imported nowhere but through the re-export and the hook.
- *Found while building* is filled in, and it agrees with the green report's "no departures".
