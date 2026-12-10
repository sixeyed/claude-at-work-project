# A reader at the bottom stays at the bottom when a message grows — implementation plan

> **For agentic workers:** this plan is executed by `scripts/deliver.sh`: the test-writer does every
> RED task, the code-writer every GREEN one. Three project rules override the superpowers skills.
> **Never commit** — every task ends with the worktree dirty. **Red first** — no production code
> until the test-reviewer has approved the failing tests. **Plans live in `docs/plans/`.**

**Goal:** In the message list and the thread panel, a reader within 80px of the bottom is scrolled
to the bottom again whenever the content's height changes — a reaction, a thread summary, an edit,
an image loading, the unread divider — except while a jump runs, the window is detached or an
older page is being anchored.

**Architecture:** One hook, `useStickToBottom`, used by both components. It keeps a
`ResizeObserver` on the scroller **and each of its direct children** (the rows — there is no content
wrapper, see *Corrections*), re-synced after every commit. On a callback it re-scrolls only when the
content or viewport height differs from the last height it or the component's own layout effect
recorded, the reader was at the bottom, and nothing suspends it; then it measures again. The
components' existing layout effects stay the one place a new row or a prepend is handled, and now
end by calling the hook's `settle()`, which measures `wasAtBottom` (and `atBottom`) and records the
height they laid out — so the observer's own notifications for that same layout do nothing.

**Tech Stack:** React 19, TypeScript, Vite, TanStack Query · Vitest 5.0.1 + jsdom 29.1.1 + MSW.

**Issue:** `docs/plans/gh-59/00-issue.md` — read it first. This plan argues from it and does not
repeat it.

**Worktree:** `/home/runner/work/claude-at-work-project/caw-gh-59`, branch `feature/gh-59`, from
`main` at `8f894b0`.

## Decisions

Decided by the issue:

| # | Question | Answer |
|---|---|---|
| 1 | What triggers the re-scroll | The content's size, whatever changed it (Req 2) — not a list of causes |
| 2 | The threshold | `STICK_THRESHOLD` = 80, `<`, shared by both lists, unchanged |
| 3 | A reader scrolled up | Never moved (Req 3); content shifting above them is out of scope |
| 4 | When the message list holds off | While a jump runs or the window is detached (Req 4) |
| 5 | Prepends | Keep their anchor; never a reason to go to the bottom (Req 5) |
| 6 | After a re-scroll | `atBottom` and `wasAtBottom` are measured again (Req 6) |
| 7 | Shrinking | Nothing added for it (Req 7) |

Taken in this plan — each needs the plan-reviewer's yes or no:

| # | Question | Answer | Why, and the alternative |
|---|---|---|---|
| 8 | What is observed | The scroller's **direct children** (each row, divider, banner), re-synced after every commit so a new row is observed and a removed one unobserved | There is no content element: each `article` is a direct child of the scroller, and 13 test files find the scroller as `article.parentElement` (`MessageList.test.tsx:51`, `App.narrow.test.tsx:716` asserts it). A wrapper `<div>` would be one `observe` call but would break all of those — RED work across 13 files for no behaviour |
| 9 | Also observing the scroller itself — **assumed** | Yes: its `clientHeight` changing (the thread root gaining a chip in its `max-h-48` box above the replies, the composer growing a line, "Jump to latest" appearing) is handled the same way | The issue says the scroller's box "does not change"; it does, and the summary asks for the bottom to hold "whatever made the content taller". It is one more `observe` and one more height compared. Dropping it later: one line and one test |
| 10 | When a callback acts | Only when `scrollHeight` or `clientHeight` differs from the last recorded pair. The pair is recorded by `settle()` at the end of each component layout effect and after every re-scroll, and by every callback that finds it changed, whether it then acts or is held off — so a height change already seen while suspended or scrolled up is never acted on later by a width-only notification | This is what makes "one scroll, not two" (*Where the rules meet*) true: the layout effect has already scrolled a new message in, and the observer's notification for that same layout finds nothing changed. It also stops a width-only change (a panel resize) from writing `scrollTop`. The alternative — always re-scroll when `wasAtBottom` — writes `scrollTop` twice for every new message |
| 11 | A prepend in flight | The observer does nothing while `heightBeforePrepend` is set (both components) — and that ref is set only when a page fetch really starts, and cleared whenever the page fetch ends, landed or not | Until the anchor is applied, the prepend owns `scrollTop`: a re-scroll in between would be added to by the anchor (`scrollTop += gained`). After it lands, decision 10 skips the rows' own notifications. The alternative — let it act — leaves the anchor right only by the browser's clamping. Because the ref now switches Req 1 off, it must never outlive its fetch (decision 17) |
| 12 | Measuring `wasAtBottom` at the end of each layout effect, not only on scroll events | Yes, in both components, through `settle()` | Doc 06 *Read state*: "measured — after a scroll and after any programmatic scroll — never assumed". Without it a newer page appended below a window leaves `wasAtBottom` true from the scroll that asked for it, and the next reaction would pull the reader past the new page; and the thread's own-reply re-scroll from far up (`ThreadPanel.tsx:124-126`) leaves it false until the browser's asynchronous scroll event, so *Where the rules meet*'s "Req 1 then keeps you there" would hang on event timing. The alternative — leave the effects alone — keeps both holes. `atLiveEnd` replaces both components' private copies of the same formula (`measure`, `atLiveEnd`) |
| 13 | Where the hook lives | `features/channels/useStickToBottom.ts`, beside `MessageList`; `STICK_THRESHOLD` and `atLiveEnd` move there, and `MessageList` re-exports `STICK_THRESHOLD` | The thread panel already imports from `features/channels`. Moving the constant avoids a `MessageList ↔ hook` import cycle; the re-export keeps every importer working |
| 14 | Test approach | TDD in Vitest; no scenario | See *Test approach* |
| 15 | The register | No new entry | This is a behaviour rule inside D31 (read state) and D53 (windows), both decided, recorded in doc 06 §5.2 as the issue asks. Nothing open is settled |
| 16 | A growth during a jump's highlight, after which the reader is no longer at the bottom — **assumed** | When the jump ends, the layout effect measures again (decision 12); the reader is pulled down only if that measurement, or a later scroll, says they are at the bottom | The issue says only that nothing pulls *while* the jump runs. Catching up on a growth that happened during it would move a reader who has just been shown a highlighted message. Changing it: one branch in the effect that runs when `jump.jumping` turns false |
| 17 | How the prepend suspension ends when no page lands | (a) `ThreadPanel`'s `loadOlder` returns without recording when the thread query is already fetching (`queryClient.isFetching({ queryKey: key, exact: true }) > 0`, `key = threadKeys.detail(workspaceId, channelId, rootId)`), as `MessageList.tsx:256` already does — `fetchNextPage({ cancelRefetch: false })` would only join that fetch (`@tanstack/query-core/build/modern/query.js:190-192`), so no page and no `isFetchingNextPage`. (b) Both components get a second layout effect, declared after the anchor effect: `if (!isFetchingNextPage) heightBeforePrepend.current = null`, keyed on `[isFetchingNextPage]` | A page fetch cancelled by `invalidateQueries` (its default `cancelRefetch: true`, `query.js:188-189`; the thread join ack does this) or failing ends with `isFetchingNextPage` false (`infiniteQueryObserver.js:41-43`: it is fetching *and* the fetch's meta says forward) and the same rows, so the anchor effect never runs and the ref sticks on — Req 1 off in that list until the next reply, which the anchor branch would then mis-take for a prepend. A landed page and `fetchStatus: "idle"` arrive in one state (`query.js:362-370`), so the anchor effect consumes the ref in that same commit before (b) runs. The alternative — key the suspension on `isFetchingNextPage` alone — leaves the render between `loadOlder` and the fetch starting unsuspended, and the stale ref for the anchor branch. (b) goes in `MessageList` too: one rule for the family, reachable there through a cancelled page |
| 18 | The thread panel's own reply-link jump (`useThreadJump`) — **assumed** | Does not hold Req 1 off | Req 4 names the message list only, and says "the same conditions under which a new message does not pull the reader today": in the panel nothing holds a new reply off during a reply-link jump (`ThreadPanel.tsx:124`), so nothing holds growth off either. A target within 80px of the bottom of a short thread could be pulled down while highlighted. Changing it: `useThreadJump` returns a `jumping` flag and `suspended` reads it — a few lines and one test |

Nothing here touches a 🔴 entry. The nearest is **D20** (React Native vs. PWA, Frontend): the
phone layout is the same two components in the browser, with no platform-specific code. D31, D48,
D53 and D57 are 🟢 and are built on, not changed.

## Corrections to the issue

1. **"`CanvasStage.tsx` already uses a `ResizeObserver`; … Vitest tests of one stub it."** No test
   stubs it: `setup.ts:36-39` replaces `CanvasStage` wholesale, and jsdom 29.1.1 has no
   `ResizeObserver` (no match anywhere in `node_modules/jsdom/lib`). So once `MessageList` creates
   one, every Vitest file that renders it — about 25, `ChannelView*`, `ChatLayout*`, `App*` among
   them — throws `ReferenceError: ResizeObserver is not defined`. Task 1 installs a fake in
   `setup.ts` for every test, the way `installViewport()` is.
2. **"A `ResizeObserver` on the scrolled content (not the scroller, whose own box does not
   change)."** There is no content element to observe (decision 8), and the scroller's box does
   change (decision 9). The plan observes both the rows and the scroller.
3. **"Growth fires no scroll event, so `wasAtBottom` … stay `true`"** — checked, and the layout
   effect never measures `wasAtBottom` either (`MessageList.tsx:416` sets only `atBottom`;
   `ThreadPanel.tsx:112-128` measures nothing). Decision 12.

## Test approach — recommendation to the test pair

**TDD, in Vitest. No new scenario.** This changes scroll mechanics inside two components, not a
journey: no new screen, no new server call. Every rule is a decision over geometry the test can
stub (`giveLayout`) and an observer callback the test can fire. The one thing Vitest cannot reach —
a real browser's `ResizeObserver` firing on real layout — is what the issue's acceptance checks 1
and 2 prove on the preview, in two windows, with the chip's position measured. A `reactions.feature`
scenario would prove the same thing slower, and the e2e layer runs every existing journey over the
changed list anyway (Task 7).

| Behaviour | Layer | File |
|---|---|---|
| `atLiveEnd`; the observed set is the scroller and exactly its current children; a new scroller is observed and the old observer disconnected | Vitest | `features/channels/useStickToBottom.test.tsx` (create) |
| At the bottom, each cause (reaction, thread summary, edit, image, divider) grows a row that is observed, and the list goes to the bottom; scrolled up it does not; new message + growth is one write; a prepend keeps its anchor, and a cancelled one leaves nothing suspended; the scroll race in both orders | Vitest | `features/channels/MessageList.growth.test.tsx` (create) |
| No pull while a jump runs; pulled again once it has ended | Vitest | `MessageList.jump.test.tsx` (modify) |
| No pull while detached, nor past a newer page; after Jump to latest the new scroller sticks | Vitest | `MessageList.window.test.tsx` (modify) |
| After a re-scroll `atBottom` is measured: the channel is still read when the bottom is reached, and stops being read when it is not | Vitest | `MessageList.reading.test.tsx` (modify) |
| Thread panel: at the bottom it sticks (wide and full-screen), scrolled up it does not, your own reply then settles at the bottom, a prepend keeps its anchor, and a joined or cancelled page fetch leaves nothing suspended | Vitest | `features/threads/ThreadPanel.test.tsx` (modify) |

**What no test here covers:** that a browser's `ResizeObserver` reports a row's growth in the same
frame, before paint (the issue's *Timing*). That is the HTML event loop's order — resize observations
are gathered and delivered after layout and before paint, in "update the rendering" — not code
here, and the preview's acceptance checks 1 and 2 see its effect. Also unproven by a test: that
re-scrolling inside the callback does not loop (scrolling changes no element's size); a loop would
show as a "ResizeObserver loop" console error on the preview.

**Baseline**, from `docs/test-report.md` at `db4a549c54a0`: Vitest (frontend unit) 1570 passed; all
unit 3675 passed, 11 skipped; end-to-end 36 passed (recorded at `ed847674e56a-dirty`). Expected
counts are "N or more".

## Global constraints

- **TanStack Query owns server state** (D24): nothing here copies messages anywhere; the hook holds
  only refs and an observer.
- **Vitest tests query by role, label or text** — no `data-testid` added or read. The scroller is
  `getByRole('region', { name: 'Messages' })` or `article.parentElement` as the file already does;
  the thread's is `getByRole('log', { name: 'Replies' })`.
- No new data-testid, environment variable, route, chart, OpenAPI or type change.
- `LOAD_THRESHOLD` stays in `MessageList.tsx`; only `STICK_THRESHOLD` moves (decision 13).
- The hooks lint every write; `.claude/` and `CLAUDE.md` are not this delivery's to change.

## File map

Paths under `src/frontend/src/` unless given in full.

| File | Change | Responsibility | Task |
|---|---|---|---|
| `test/resize.ts` | create | the fake `ResizeObserver`: install, `resizeObserved`, `fireResize`, reset | 1 |
| `test/setup.ts` | modify | install the fake before every file; reset it after each test | 1 |
| `test/layout.ts` | modify | `giveLayout` returns the record of `scrollTop` writes | 1 |
| `features/channels/useStickToBottom.test.tsx` | create | the hook's own contract | 2 |
| `features/channels/MessageList.growth.test.tsx` | create | Req 1–3, 5, the causes, the race, one write | 3 |
| `features/channels/MessageList.jump.test.tsx` · `MessageList.window.test.tsx` · `MessageList.reading.test.tsx` | modify | Req 4, Req 6 and read marking, the new scroller | 3 |
| `features/threads/ThreadPanel.test.tsx` | modify | the panel's paths | 4 |
| `features/channels/useStickToBottom.ts` | create | `STICK_THRESHOLD`, `atLiveEnd`, `useStickToBottom` | 5 |
| `features/channels/MessageList.tsx` | modify | use the hook; re-export `STICK_THRESHOLD`; `settle()` ends the layout effect; docblock | 5 |
| `features/threads/ThreadPanel.tsx` | modify | the same; import `STICK_THRESHOLD` no longer needed; docblock | 5 |
| `docs/design/06-frontend-spa.md` | modify | §5.2 *Read state* and the thread *Scroll* rule | 6 |
| `docs/test-report.md` | regenerated | by `scripts/test.sh` | 7 |

Deliberately unchanged:
- `features/canvas/CanvasStage.tsx` — it already uses `ResizeObserver` and is mocked in Vitest.
- The 13 test files that find the scroller as `article.parentElement` — decision 8 keeps the rows
  direct children, so they need nothing.
- `tests/bdd/pages/chat_page.py` — reads `message-list`'s `scrollTop`, which is still the scroller.
- `useMessageJump.ts`, `useThreadJump.ts` — they scroll with `scrollIntoView` and report through
  `onScrolled`; the hook reads `jump.jumping` from the component.

Sweep (done): `STICK_THRESHOLD` is imported only by `ThreadPanel.tsx:37`; `giveLayout`'s callers all
ignore its return value (it is `void` today), so returning a record breaks none; no sibling branch is
unmerged (`git branch -a --no-merged main` is empty); no env var, Ingress or OpenAPI change; doc 06
§5.2 (lines 336-342) and the thread *Scroll* rule (lines 550-552) are the text that describes the
old behaviour, and the two components' docblocks (`MessageList.tsx:15-20`, `ThreadPanel.tsx:17-22`).

## How this plan runs

| Phase | Tasks | Who | Ends with |
|---|---|---|---|
| **RED** | 1–4 | test-writer | the fake installed; new tests failing for the reasons given; every existing Vitest test still passing — **test-reviewer gate** |
| GREEN | 5 | code-writer | Tasks 2–4 pass; the whole Vitest suite passes |
| Finish | 6–7 | code-writer | the record, then verification |

One RED phase: everything is Vitest, and no generated type is involved.

---

## Task 1: The fake `ResizeObserver` (RED — harness)

**Files:** `test/resize.ts` (create), `test/setup.ts`, `test/layout.ts` (modify)

**Interfaces** — `test/resize.ts`:

```ts
/** Puts the fake on globalThis.ResizeObserver (and window.ResizeObserver). Idempotent. */
export function installResizeObserver(): void
/** Every element observed by a connected observer, in observation order, without duplicates. */
export function resizeObserved(): Element[]
/**
 * Calls, inside act(), each connected observer's callback once with an entry
 * `{ target }` per target it observes — or only those in `targets`, when given.
 * Fires nothing for an observer with no matching target.
 */
export function fireResize(targets?: Element[]): void
/** Disconnects and forgets every observer; called after each test by setup.ts. */
export function resetResizeObservers(): void
```

- The fake implements `observe(target)` (a second `observe` of the same target is a no-op),
  `unobserve(target)`, `disconnect()`. It never fires on its own — not on `observe` either — so a
  test decides when a browser would have reported.
- An entry carries `target`, `contentRect` and `borderBoxSize` read from the target's
  `clientHeight`/`clientWidth`; the production hook must not rely on them (it reads the scroller's
  geometry), so a stub's `0` there is harmless.
- `setup.ts`: call `installResizeObserver()` at load, beside `installViewport()`, and
  `resetResizeObservers()` in the `afterEach`. Add it to the docblock's list.
- `layout.ts`: `giveLayout` returns `{ writes: number[] }`, every value assigned to `scrollTop`
  since that call, frozen or not. Each call starts a new record.

**Expected:** no test fails because of this task — it adds no assertion, and nothing calls the fake
yet. Run the whole Vitest suite once after it: 1570 passed, as at the baseline. (`fireResize` must
wrap in `act` from `@testing-library/react`: the production callback sets state.)

## Task 2: The hook's contract (RED)

**Files:** `features/channels/useStickToBottom.test.tsx` (create)

**Interfaces** — produced for Task 5, in `features/channels/useStickToBottom.ts`:

```ts
export const STICK_THRESHOLD = 80
/** The gap below the viewport is under STICK_THRESHOLD: scrollHeight − scrollTop − clientHeight < 80. */
export function atLiveEnd(element: HTMLElement): boolean

export interface StickOptions {
  /** The component's own ref: read before a re-scroll, written by every measurement. */
  wasAtBottom: RefObject<boolean>
  /** Read on every callback: true holds Req 1 off (a jump, a detached window, a prepend in flight). */
  suspended: () => boolean
  /** Told each measurement — MessageList passes setAtBottom; ThreadPanel passes nothing. */
  onMeasured?: (atBottom: boolean) => void
}

export function useStickToBottom(
  scroller: RefObject<HTMLElement | null>,
  options: StickOptions,
): {
  /**
   * Called at the end of the component's own layout effect, after any scroll it made:
   * measures (wasAtBottom.current = atLiveEnd; onMeasured), and records
   * { scrollHeight, clientHeight } as the laid-out height.
   */
  settle: () => void
}
```

The hook's behaviour, for Task 5: a `useLayoutEffect` with no dependency list runs after every
commit. If `scroller.current` is not the element it observes, it disconnects the old observer and
creates one for the new element (none if `null`). It then observes the scroller and every element
in `scroller.current.children` it does not yet observe, and unobserves those no longer children.
The callback: read the scroller's `{ scrollHeight, clientHeight }`; return if it equals the
recorded pair; record it; return if `suspended()` or `!wasAtBottom.current`; else
`scrollTop = scrollHeight`, then `settle()`. (Recording before the guards is decision 10: a change
seen while held off is not acted on by a later notification that changed nothing.) A new scroller
element starts with no recorded pair. Unmounting disconnects.

Tests mount a small harness component that renders `<div role="log" aria-label="Rows">` with a
given list of `<p>` children and calls the hook; `wasAtBottom` and `suspended` come from the test.

| Test | Proves | Expected red |
|---|---|---|
| `atLiveEnd counts a 79px gap as the bottom and 80px as not` | the `<` boundary, both sides, and that it is the gap *below* the viewport (fixture: `scrollTop` 421 vs 420 with `clientHeight` 500, `scrollHeight` 1000 — a build using `scrollHeight − scrollTop` gets 579 and 580, both false) | load failure: `Failed to resolve import "./useStickToBottom"` — every test in the file needs the module |
| `observes the scroller and exactly its children, after rows are added and removed` | `resizeObserved()` equals `[scroller, ...children]` after mount, after a rerender with a fourth row, and after one without the first row (the removed `p` is gone) | same |
| `a remounted scroller is observed and the old one forgotten` | rerendering the harness with a new `key` on the scroller: `resizeObserved()` holds the new element and its rows and none of the old | same |
| `a callback with nothing changed since settle writes nothing; a changed height writes once` | `giveLayout(scroller, { 500, 1000, 500 })`, then a rerender so the harness's own layout effect calls `settle()` (which measures `wasAtBottom` true); `fireResize()` with the same geometry → `writes` is `[]`; `giveLayout` with `scrollHeight` +40 then `fireResize()` → `writes` is `[1040]` and `wasAtBottom.current` is true | same |
| `suspended() and a reader off the bottom each hold it off alone` | each input flipped alone, the others held as "would act", with a fresh +40 growth before each fire (the pair is recorded on every changed callback): suspended → `[]`; `wasAtBottom` false → `[]`; then both cleared, grow to 1120 → `[1120]` | same |
| `a height change seen while held off is not acted on by a later unchanged notification` | decision 10's recording on an early return: `wasAtBottom` false, grow to 1040, `fireResize()` → `[]`; set `wasAtBottom.current = true` with the geometry unchanged, `fireResize()` → still `[]`; positive: grow to 1080, `fireResize()` → `[1080]`. A build that records only in `settle()` writes `[1040]` at the second fire | same |

## Task 3: The message list (RED)

**Files:** `MessageList.growth.test.tsx` (create); `MessageList.jump.test.tsx`,
`MessageList.window.test.tsx`, `MessageList.reading.test.tsx` (modify — add tests only; change no
existing one)

`MessageList.growth.test.tsx` reuses `MessageList.test.tsx`'s setup (its `stubHistory`,
`renderList`, `scrollerElement`, `messageArrives`, copied — test helpers are per-file here), with
one difference: `renderList` passes `onOpenThread={vi.fn()}`, because `MessageItem.tsx:238` renders
the thread summary only when it is given. "At the
bottom" is `giveLayout(scroller, { clientHeight: 500, scrollHeight: 1000, scrollTop: 500 })` then
`fireEvent.scroll(scroller)`; "it grows" is `giveLayout` again with the same `scrollTop` and a larger
`scrollHeight`, then `fireResize()`. The expected reds below are for a build with no observer: the
fake exists (Task 1), so every file loads and every test runs.

| Test | Proves | Expected red |
|---|---|---|
| `a reader at the bottom is taken to the bottom when a row grows — <cause>` (`it.each` over: a reaction — `upsertMessage` the newest with `reactions: [{ emoji: 'tada', count: 1, reacted: false }]`; a thread summary — `replyCount: 1, lastReplyAt`; an edit — a longer `body`, `version` +1; an image — a message with `anAttachment({ fileName: 'diagram.png', contentType: 'image/png' })`, its download URL served as `AttachmentList.test.tsx:33-39` does, then `fireEvent.load` on the `img`) | Req 1, Req 2, the Paths rows for each cause, and the issue's assumption on the element: the `article` holding the new chip / "1 reply" / body / `img` (`closest('article')`) is in `resizeObserved()`; after growth to 1100, `scroller.scrollTop` is 1100 | `expect(resizeObserved()).toContain(article)` fails — the fake has observed nothing |
| `the unread divider appearing is observed` | Req 2's divider: render with `lastReadId` set to the older message and another author's newest (as `MessageList.divider.test.tsx` does); the separator named "New messages" is in `resizeObserved()`; growth → bottom | `toContain` fails |
| `a reader scrolled up is not moved, and is again once back at the bottom` | Req 3 with its positive: `scrollTop` 300 of 1200 → grow to 1300 → still 300; then `scrollTop` 800 and a scroll event → grow to 1400 → 1400 | the second half: 800, expected 1400 |
| `a scroll up after a growth is the reader's latest word` | the race, one order: at the bottom → grow → 1100; a scroll event at `scrollTop` 300 → grow to 1200 → still 300 | the first half: 500, expected 1100 |
| `a new message and the growth it causes make one scroll` | *Where the rules meet*: at the bottom, `messageArrives` → `writes` is `[1000]`; `fireResize()` at the same geometry → still `[1000]`; the new row then settles 40px taller (`giveLayout` 1040, `scrollTop` 1000) → `fireResize()` → that record is `[1040]`. Also asserts the new message's `article` is in `resizeObserved()` | the last step: `[]`, expected `[1040]` |
| `a prepend keeps its anchor, and growth after it still sticks` | Req 5 on a list the reader is both near the top of and at the bottom of: `clientHeight` 500, `scrollHeight` as `articles × 300 + extra` (a getter over a variable the test raises to "grow", as `ThreadPanel.test.tsx:198-201` defines one — 600 for two), `scrollTop` 50 (gap 50, under 120 from the top); a scroll loads the older page, held by a deferred MSW response; while held, grow (+40) and `fireResize()` → `scrollTop` still 50; release → the anchor writes `50 + gained`; `fireResize()` → unchanged; then +40 more and `fireResize()` → at the new `scrollHeight` | the last step: the anchored value, expected the bottom. A build without decision 11 or 10 fails an earlier step |
| `an older page cancelled before it lands does not leave Req 1 switched off` | decision 17(b) in the list: the same short-list fixture; the scroll loads the older page, held by a deferred MSW response that is never released before the cancel; `await act(() => queryClient.invalidateQueries({ queryKey: messageKeys.list(WORKSPACE_ID, CHANNEL) }))` — the default `cancelRefetch` cancels the page and the refetch answers the first page at once; wait until `queryClient.getQueryState(key)?.fetchStatus` is `'idle'` and "Loading older messages…" is gone; the rows are the same two. Then, **with no scroll event** — one at `scrollTop` 50 is also within `LOAD_THRESHOLD` of the top and would start a new older-page fetch, rightly suspending Req 1 again; `wasAtBottom` is still true from the first scroll (gap 50), and no layout effect reruns because the row count is unchanged — grow +40, `fireResize()` → at the new `scrollHeight`. Release the held response at the end | the last step: unchanged, expected the bottom — no observer. A build with the observer but without 17(b) fails it the same way: `heightBeforePrepend` is still set, so `suspended()` holds it off |

`MessageList.jump.test.tsx` — beside `does not pull to the bottom when a message arrives during the
highlight`, with its fixture (`layoutEveryElement`, `stubScrollIntoView`, `cachedLatest`, a target):

| Test | Proves | Expected red |
|---|---|---|
| `does not pull to the bottom when a row grows during the highlight, and does once it has ended` | Req 4 (jump) with its positive. The reader is at the bottom with a scroll event (`scrollTop` 700 of 1200), so only the jump guard can stop it; `giveLayout(scroller, { 500, 1300, 700 })`, `fireResize()` → 700, and the target still highlighted. Then the 2000 ms highlight ends (fake clock, as `holds reads off during the jump…` advances it); a scroll event at the bottom (`scrollTop` 800); grow to 1400; `fireResize()` → 1400 (decision 16: the end of the jump pulls nothing by itself) | the last step: 800, expected 1400 |

`MessageList.window.test.tsx` — with `renderWindow`, `serveHistory` and the file's `beforeEach`
layout:

| Test | Proves | Expected red |
|---|---|---|
| `a detached window is not pulled down by growth; after Jump to latest the new list is` | Req 4 (detached), the Paths row, and the remount path. A link opens the window with a jump running, so first let its 2000 ms highlight end (the file's `fakeClock` and `flush`) — otherwise the jump guard, not the detached one, is what holds it. The newer page asked for by `atBottom()` is held (`serveHistory`'s hold map, as the first test holds `newer:n14`) so the list stays detached with `wasAtBottom` true; grow the scroller to 1300, `fireResize()` → 700. Click Jump to latest; the list is reset and a **new scroller element** mounts (assert it is not the old one); it is in `resizeObserved()`, and the old one is not; grow the new one to 1300 with its `scrollTop` at 1200, `fireResize()` → 1300 | `resizeObserved()` does not contain the new scroller |
| `the page that reaches the present is not jumped past by a later growth` | decision 12, on the path where it matters — the list is attached afterwards, so no guard but the measurement stops it. After the highlight ends, give the scroller `clientHeight` 500 and `scrollHeight` as `articles × 100` (a getter); scroll to the bottom (`scrollTop = scrollHeight − 500`, a scroll event) until Jump to latest is gone. The last page landed below the reader: `scrollTop` is unchanged and the gap is now over 80. Grow (+40 through the getter), `fireResize()` → `scrollTop` unchanged. Then its positive: a scroll event at the new bottom, grow again, `fireResize()` → at the bottom | the positive step: unchanged, expected the bottom. (A build with the observer but without `settle()` in the layout effect fails the first half: `wasAtBottom` is still true from the scroll that asked for the page) |

`MessageList.reading.test.tsx` — with `renderList`, `connectedSocket`, `scrollerElement`,
`setPageAttention` visible and focused:

| Test | Proves | Expected red |
|---|---|---|
| `growth at the bottom keeps the channel read, with the reader at the new bottom` | *Where the rules meet* (read marking) and Req 6: `giveLayout(scroller, { 500, 1200, 700 })` (not frozen), scroll event, `readingChannelId` is the channel; grow to 1300, `fireResize()`: `scrollTop` 1300 and `readingChannelId` still the channel | `scrollTop` 700, expected 1300 |
| `a re-scroll that does not reach the bottom is measured, not assumed` | Req 6 told apart from "assumed": `BOTTOM` (frozen, so the write is ignored), being read; grow to 1300 (frozen), `fireResize()` → `readingChannelId` is `null` within a `vi.waitFor`; a positive first: it was the channel before the growth | `readingChannelId` stays the channel — nothing measured |

## Task 4: The thread panel (RED)

**Files:** `features/threads/ThreadPanel.test.tsx` (modify — add to `ThreadPanel — scrolling`; change
no existing test)

With the file's `renderPanel`, `scroller()`, `arrives`, `reply`:

| Test | Proves | Expected red |
|---|---|---|
| `at the bottom, a reaction on the last reply keeps it in view` — `it.each([false, true])` over `fullScreen` (render `panel()` with the prop; `renderPanel` gains an optional `fullScreen`) | the Paths rows "thread panel at the bottom; a reaction on its last reply" and "phone layout": a 79px gap (`500 / 1000 / 421`), scroll event; `arrives` the last reply with a reaction; its `article` is in `resizeObserved()`; grow to 1040, `fireResize()` → 1040 | `toContain` fails |
| `scrolled up, a reaction on the last reply moves nothing — and back at the bottom it does` | Req 3 at the 80px boundary (`500 / 1000 / 420`): grow, `fireResize()` → 420; then `scrollTop` 500 and a scroll event; grow to 1100, `fireResize()` → 1100 | the second half: 500, expected 1100 |
| `your own reply from far up, then its row settling taller, stays at the bottom` | *Where the rules meet* (own reply) and decision 12: `300 / 2000 / 0`, scroll event; `arrives` a reply by Ada → 2000 (as today); `giveLayout(log, { 300, 2040, 2000 })`, `fireResize()` → 2040 | 2000, expected 2040: no observer — and a build with the observer but without `settle()` in the layout effect also fails, because `wasAtBottom` is still false from the scroll at 0 |
| `a prepend keeps its anchor, and growth after it still sticks` | Req 5 in the panel: `clientHeight` 150, `scrollHeight` = `articles × 100` (getter), `scrollTop` 0 — two replies: gap 50, at the bottom and at the top; the scroll loads the older page; the anchor gives 100; `fireResize()` → 100; one more reply's worth of height (+40 through the getter), `fireResize()` → the new `scrollHeight` | the last step: 100, expected 340 |
| `a scroll to the top during a thread refetch does not switch growth off — and loads older replies after it` | decision 17(a), the reviewer's first path. Same fixture as the prepend test (`'older'` cursor on the first page); the no-cursor stub answers its first call at once and holds its second on a deferred promise (`messaging.get` takes a resolver that returns a promise — `test/api.ts:92`). `act(() => void queryClient.invalidateQueries({ queryKey: key }))` starts the held refetch; a scroll event at `scrollTop` 0 (near the top and at the bottom). Assert no `'older'` request was made while it was held (`requests()`, as the first scrolling test filters them). Release; wait until `getQueryState(key)?.fetchStatus` is `'idle'`. Grow +40, `fireResize()` → 240. Positive: `scrollTop` back to 0, a scroll event → "oldest" appears and the anchor holds (`scrollTop` grows by 100) | the growth step: 0, expected 240 — no observer. A build with the observer and today's unconditional `loadOlder` fails it too: the ref, set on the joined fetch, is never cleared |
| `a page fetch cancelled by a thread refetch does not switch growth off` | decision 17(b), the reviewer's second path: same fixture; the `'older'` request held on a deferred promise; a scroll event at 0 starts it ("Loading older replies…" shows); `await act(() => queryClient.invalidateQueries({ queryKey: key }))` cancels it and the refetch answers the first page at once; wait for `fetchStatus` `'idle'`; the two replies only. **No scroll event** (one at 0 would start a new `'older'` fetch and suspend Req 1 by design; `wasAtBottom` is still true from the first scroll, gap 50); grow +40, `fireResize()` → 240. Release the held request at the end | 0, expected 240 — no observer; with the observer but without 17(b), the ref is still set |

## Task 5: The hook and both components (GREEN)

**Files:** `useStickToBottom.ts` (create), `MessageList.tsx`, `ThreadPanel.tsx` (modify)

- [ ] `useStickToBottom.ts` to Task 2's interface and behaviour. Module docblock: the rule, why the
  rows and the scroller are observed (decisions 8–9), why a recorded height (decision 10).
- [ ] `MessageList.tsx`:
  - `export { STICK_THRESHOLD } from './useStickToBottom'`; delete the local constant and `measure`,
    and use `atLiveEnd` wherever `measure` was (lines 274, 312, 356, 416).
  - `const seeking = useRef(false); seeking.current = jump.jumping || detached` each render, and
    `useStickToBottom(scroller, { wasAtBottom, suspended: () => seeking.current ||
    heightBeforePrepend.current !== null, onMeasured: setAtBottom })`. The ref is read in the
    callback, so it sees this render's `jump.jumping`, not the one the observer was created under.
  - The layout effect's last line `setAtBottom(measure(element))` becomes `settle()`. Its early
    return for a missing scroller is unchanged; the hook notices the new element itself.
  - Decision 17(b): after that effect, `useLayoutEffect(() => { if (!isFetchingNextPage)
    heightBeforePrepend.current = null }, [isFetchingNextPage])`, with a comment saying why it
    comes second.
  - Docblock: extend **Sticking to the bottom** with growth (Req 1) and its three suspensions.
- [ ] `ThreadPanel.tsx`: drop `atLiveEnd` and the `STICK_THRESHOLD` import (keep `LOAD_THRESHOLD`);
  import `atLiveEnd` and `useStickToBottom`; `useStickToBottom(scroller, { wasAtBottom, suspended:
  () => heightBeforePrepend.current !== null })`; the layout effect ends with `settle()` on both
  branches (after the anchor, and after the stick). Decision 17: `loadOlder` returns first when
  `queryClient.isFetching({ queryKey: threadKeys.detail(workspaceId, channelId, rootId), exact: true }) > 0`
  (`useQueryClient`; the key memoised, since `loadOlder` is `useThreadJump`'s input); its docblock
  says so, as `MessageList`'s does; and the same clearing effect as `MessageList`, on
  `thread.isFetchingNextPage`, after the anchor effect. Docblock: the *replies scroll* paragraph
  gains growth. Decision 18: no jump suspension here.
- [ ] Run Tasks 2–4's files, then the whole Vitest suite and `typecheck`: 1570 + the new tests, or
  more, all passing. An existing test that now fails is not edited: it is a send-back to the
  test-writer, with the test and what it printed.
- [ ] Leave uncommitted.

## Task 6: The record

- [ ] Doc 06 §5.2 *Read state* — after "The bottom is measured …" (line 341-342), a bullet
  **Staying at the bottom (gh-59).** When the list's content or viewport height changes and the
  reader was within 80px of the bottom as last measured, the list goes to the bottom and measures
  again; never while a jump runs, the window is detached, or an older page is being anchored. Keyed
  on size (a `ResizeObserver` on the scroller and its rows), not on what grew. The end of every
  layout the list makes is measured too.
- [ ] Doc 06 thread *Scroll* rule (lines 550-552): "…measured before the render; and a reader at the
  bottom stays there when a reply, the root or the panel changes height, except while an older page
  is being anchored."
- [ ] Sweep: `grep -rn "STICK_THRESHOLD\|wasAtBottom\|sticks to the bottom" docs/design src/frontend/src`
  for text that says only a new message re-scrolls.
- [ ] Leave uncommitted.

## Task 7: Verification

- [ ] `scripts/test.sh lint unit`, then `scripts/test.sh e2e` — each once, the whole layer: every
  journey scrolls the changed list, and the phone journey drives the thread panel. No `integration`:
  no service code changes. Counts at or above the baseline.
- [ ] `python3 .claude/hooks/checks/conventions.py $(git diff --name-only HEAD)` and
  `.claude/hooks/security.sh`.
- [ ] **First real run**, on the Compose stack (`docker compose up -d --build`), two browsers at
  1280×800: the issue's acceptance 1 and 2 by hand, plus an image arriving at the bottom, and a
  reaction while scrolled up (nothing moves). Watch the console for "ResizeObserver loop". Expect
  this run to find something the tests didn't: fix it with a test, and record it below.
- [ ] Fill in *Found while building*. Leave the worktree dirty and report.

## Found while building

- No departure from the plan: the hook, both components and the doc 06 changes are built as
  written. No bug was found by the build; every Task 2–4 test passed on first green.
- `settle` is a stable `useCallback` and is a dependency of both components' layout effects (the
  lint rule requires it); it never changes identity, so the effects still run on their own keys.
- The first real run by hand (two browsers) is left for the human; the journeys (36) pass.

## Not in this plan

- Holding what a scrolled-up reader is looking at when content above it grows (the issue's *Not in
  this issue*; the browser's scroll anchoring may already do some of it).
- Changing `STICK_THRESHOLD` or when a channel counts as read.
- Virtualising the list.

## Self-review

- **Issue coverage:** Req 1 → Tasks 2–4 (growth tests), 5; Req 2 → Task 3's `it.each` over four
  causes and the divider; Req 3 → Task 3 scrolled-up, Task 4 at 80px; Req 4 → Task 3 jump and
  window; Req 5 → Task 3 and Task 4 prepend, and the suspension ending when no page lands → Task 3
  cancelled page, Task 4 refetch-join and cancelled page (decision 17); Req 6 → Task 3 reading (both), Task 2 `settle`; Req 7 →
  nothing added, by decision 1/7 (a shrink re-scrolls only if heights changed and the reader was at
  the bottom, which the browser's clamping already leaves at the bottom). *Where the rules meet*: one
  scroll → Task 3; read marking → Task 3 reading; the scroll race → Task 3 (both orders); own reply →
  Task 4. *Paths*: reaction, thread summary, image, edit → Task 3 `it.each`; scrolled up → Tasks 3,
  4; jump → Task 3 jump; detached → Task 3 window; older page → Task 3 prepend; thread at bottom /
  scrolled up → Task 4; phone → Task 4 `fullScreen` and the same `MessageList`. *Record in this
  slice* → Task 6.
- **Interfaces named by a test:** `installResizeObserver`/`resizeObserved`/`fireResize`/
  `resetResizeObservers` (used by every new test; reset by `setup.ts`), `giveLayout`'s `writes`
  (Tasks 2, 3), `atLiveEnd`, `useStickToBottom`, `settle`, `suspended`, `onMeasured` (Task 2, and
  through both components).
- **Paths through the real parent:** the scroller unmounts and remounts on a window reset (Task 3
  window test); `ThreadPanel` is keyed by `threadId` in `ChannelView.tsx:209`, so a new thread is a
  new mount and a new observer; `fullScreen` keeps the same element (Task 4).
- **Known ripple:** `setup.ts` and `layout.ts` are test helpers, so they are RED work (Task 1).
  `MessageList`'s layout effect now writes `wasAtBottom`; if an existing test depended on the old
  value, that is a send-back, not a GREEN edit. `ThreadPanel`'s `loadOlder` now skips while the
  thread is fetching: the existing `scrolling to the top loads older replies…` test scrolls only
  after the first page has settled, so it is unaffected.

## Review responses

Round 1 (`reviews/plan-reviewer-1.md`):

1. **Fixed.** Decision 17: `ThreadPanel`'s `loadOlder` records the anchor only when a page fetch
   will really start (as `MessageList`'s does), and both components clear `heightBeforePrepend`
   whenever `isFetchingNextPage` turns false, after the anchor effect — so a joined, cancelled or
   failed page fetch can't leave Req 1 off. Decision 11 points to it. Tests: Task 4 *a scroll to the
   top during a thread refetch…* (the first path, with the "older replies still load" positive) and
   *a page fetch cancelled by a thread refetch…* (the second), and Task 3 *an older page cancelled
   before it lands…* for the list; each expected red says it fails at RED for want of the observer,
   and names the observer-without-17 build it also fails. Task 5 carries the code.
2. **Fixed.** Decision 18 (**assumed**): the panel's reply-link jump does not hold Req 1 off, with
   the reason and the cost of changing it.
3. **Fixed.** Decision 10 and Task 2's behaviour: every callback that finds the pair changed records
   it before the guards. New Task 2 test *a height change seen while held off…*; the *each hold it
   off alone* test now grows before every fire.

Round 2 (`reviews/plan-reviewer-2.md`):

1. **Fixed.** Both cancelled-page tests (Task 3 *an older page cancelled before it lands…*, Task 4
   *a page fetch cancelled by a thread refetch…*) now grow with no scroll event after the cancel, and
   say why: a scroll there is near the top and would start a new older-page fetch, suspending Req 1
   by design. `wasAtBottom` stays true from the first scroll (gap 50) and the row count is unchanged,
   so nothing re-measures it. Expected reds unchanged. The Task 4 *refetch* test's positive step keeps
   its scroll, since there a new older fetch is what it proves.
