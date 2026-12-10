# Plan review — gh-59, round 1: changes_requested

A careful plan: every requirement, path and *Where the rules meet* row has a named Vitest test
with a correct expected red, the fixtures it cites exist, and the hard calls (observe the rows, not a
wrapper; `settle()` measuring after every layout; one write per new message) are recorded as
decisions. One major hole: decision 11 suspends Req 1 in the thread panel on `heightBeforePrepend`,
a ref that `ThreadPanel` can leave set after no prepend happens — and nothing then clears it.

## Expectations

Written from the issue, doc 06 §5.2 (*Read state*, *History windows*, *Jumps*, *Threads → Scroll*),
register D31, `MessageList.tsx`, `ThreadPanel.tsx`, `useMessageJump.ts`, `CanvasStage.tsx`,
`src/test/layout.ts` and `src/test/setup.ts` — before the plan was opened.

### Decisions any plan must make

- **E1 — What is "the scrolled content"?** Today neither scroller has an inner wrapper: rows,
  the "Loading older messages…" line, the divider and `ProblemBanner` are direct children of
  the scroller. Does the plan add a wrapper and observe it, or observe rows? Which children
  does it put inside (the loading-older line? the `ProblemBanner`?), and does the wrapper
  change any test's role/label queries or the BDD page objects?
- **E2 — Observer lifetime.** Both scrollers mount late and are replaced: `MessageList`'s
  only exists after `isPending` ends and is unmounted by a window reset, `windowNotFound` and
  an error; `ThreadPanel`'s only while `showing`. Is the observer attached per element
  (callback ref, or an effect keyed on the element's presence), and disconnected when it goes?
  An effect with `[]` deps attaches to nothing.
- **E3 — How the callback reads the guards.** Req 4's `jump.jumping` and `detached` are render
  values; the callback outlives the render. Refs, or re-subscription per render? Which value
  does a growth see in the render where a jump starts?
- **E4 — "as last measured before the change" (Req 1, *Where rules meet* 3).** `wasAtBottom`
  is written by `onScroll`/`onScrolled` only; the layout effect's programmatic scroll writes
  `atBottom` but not `wasAtBottom`. Does Req 6 mean the plan now writes `wasAtBottom` after
  every programmatic scroll (the layout effect's, the new re-scroll's), and is that a change to
  existing behaviour it records?
- **E5 — "one scroll to the bottom, not two" (*Where rules meet* 1).** With a new message the
  layout effect scrolls, and the observer then fires for the same growth. Is a second
  `scrollTop = scrollHeight` (a no-op in place) acceptable as "one scroll", or must the
  callback skip? Which reading, in a decision row?
- **E6 — Thread panel scope of Req 4/6.** Req 4 names the message list only; the thread panel
  has its own reply-link jump (`useThreadJump`) and `wasAtBottom` starts `true`. Does growth
  during a thread jump pull the panel to the bottom, away from the highlighted reply? The panel
  has no `atBottom` — what does Req 6 mean there?
- **E7 — Prepend vs Req 1 (Req 5).** The callback cannot tell a prepend from other growth. When
  a reader is at both the top and the bottom (short list) a prepend fires the observer with
  `wasAtBottom` true; and the "Loading older…" line appearing is itself growth at the top. How
  does the plan guarantee "never scrolls to the bottom because of a prepend"?
- **E8 — Same frame (*Timing*).** Re-scroll in the observer callback itself (before paint), or
  deferred to `requestAnimationFrame`/`useEffect` (a frame painted cut off)?
- **E9 — Initial observation.** `ResizeObserver` fires once on `observe()`. On a fresh mount
  under a `?message=` link, or a remounted window, what does that first callback do?

### Conflicts

- **C1 — Issue "What exists already": "Vitest tests of one stub it [ResizeObserver]".** I find
  no stub anywhere in `src/frontend/src`: `setup.ts` replaces `CanvasStage` wholesale. Does the
  plan correct the issue, and where does the stub live (test-writer's helper)?
- **C2 — Req 6 vs `wasAtBottom` semantics today** (E4) — re-measuring `wasAtBottom` after a
  programmatic scroll changes what the new-message rule sees.
- **C3 — Req 3 "never moved" vs the thread own-reply rule** — the own-reply scroll still moves
  a scrolled-up reader; *Where rules meet* 4 says it stays. The plan should say Req 3 is about
  Req 1 only.

### Tests that must exist

- MessageList: at bottom + growth → scrolled to bottom (fails at red because no observer is
  constructed); scrolled up >80px + growth → `scrollTop` unchanged, with the positive in the
  same test; boundary 79/80 (`<`, not `≤`) both sides; jump running → no pull, then pulls after
  the jump ends (positive); detached → no pull, then pulls once attached; prepend anchors and no
  bottom-scroll; `atBottom` re-measured after the re-scroll — observable through
  `readingChannel`/`mark_read`, with a fixture where re-measuring changes the answer; a scroll
  event after which growth no longer pulls (*Where rules meet* 3).
- ThreadPanel: at bottom + growth → re-scrolls; scrolled up → unchanged (with positive); own
  reply then growth stays at bottom.
- Observer re-attached after the scroller remounts (window reset) and disconnected on unmount.
- Every existing test that renders `MessageList`/`ThreadPanel` (ChannelView*, App*, keys,
  reading…) keeps working with no `ResizeObserver` in jsdom — global stub or a guard?
- The assumption "a reaction and an image" — jsdom can't prove a real `ResizeObserver` sees
  either. Is there a real-browser proof (BDD in `reactions.feature`, or the acceptance smoke
  pack), or is it declared under *what no test covers*?

### Risks

- **R1 —** A missing `ResizeObserver` in jsdom throws in every component test that mounts either
  list unless stubbed globally or guarded (ripple across many test files).
- **R2 —** Observer captured once on a replaced scroller (E2).
- **R3 —** Stale guards in the callback (E3); `wasAtBottom` starting `true` in both components.
- **R4 —** Loop: scrolling must not resize the observed element; the wrapper must not take the
  scroller's height (e.g. `min-h-full`/`flex-1`), or a viewport resize becomes "growth".
- **R5 —** Read marking: Req 1 makes `atBottom` true more often only if the reader really is at
  the bottom — any path that sets `atBottom` true without scrolling would amplify D31's read
  marking.
- **R6 —** Recording in doc 06 §5.2 both rules (*Read state* neighbourhood and *Threads → Scroll*).

## Coverage

| Issue item or expectation | Plan | Outcome |
|---|---|---|
| Req 1 — at the bottom, content height changes → scrolled to the bottom, both lists | Tasks 2–4, 5; growth tests in both components | covered |
| Req 2 — any cause | Task 3 `it.each` (reaction, summary, edit, image) + divider; rows observed | covered |
| Req 3 — scrolled up never moved | Task 3 and Task 4 (80px boundary), each with its positive | covered |
| Req 4 — no pull while a jump runs / detached (message list) | Task 3 jump and window tests, positives after | covered |
| Req 5 — prepend keeps its anchor | decision 11; Task 3/4 prepend tests | covered in the list; **thread panel: Finding 1** |
| Req 6 — `atBottom` and `wasAtBottom` re-measured | `settle()`; Task 2, Task 3 reading (frozen case tells measured from assumed) | covered |
| Req 7 — shrinking adds nothing | decision 7; self-review | covered |
| *Where rules meet* 1 — one scroll, not two | decision 10; Task 3 one-write test | settled |
| *Where rules meet* 2 — read marking | Task 3 reading | covered |
| *Where rules meet* 3 — a scroll is the latest word | Task 3 race test | covered |
| *Where rules meet* 4 — own reply then settles | decision 12; Task 4 | covered |
| Paths table (11 rows) incl. phone layout | Tasks 3–4, `fullScreen` `it.each` | covered |
| Assumption: observe "the content", not the scroller | Correction 2, decisions 8–9 (assumed) | settled |
| Assumption: no loop | *What no test covers*, Task 7 console check | settled |
| *Timing* — same frame | re-scroll inside the callback; *What no test covers* | settled |
| *Decided already* — key on size; 80px shared; scrolled-up shifting out | decisions 1–3, *Not in this plan* | covered |
| *Tests* — Vitest with `giveLayout` and a fireable stub; BDD only if needed | Task 1 fake; no scenario, reason given | covered |
| *Record* — doc 06 §5.2 both rules | Task 6 | covered |
| *Not in this issue* | *Not in this plan* | covered |
| E1 content element | decision 8 (rows directly; 13 files rely on `article.parentElement` — checked) | settled |
| E2 observer lifetime | hook layout effect per commit; Task 2 and window remount test | settled |
| E3 guards read in callback | `seeking` ref, `suspended()` | settled |
| E4 / C2 `wasAtBottom` after programmatic scroll | decision 12, Correction 3 | settled |
| E5 one scroll | decision 10 | settled |
| E6 thread panel's own jump | not addressed | minor — *Left for later stages* |
| E7 prepend vs Req 1 | decision 11 | settled, but Finding 1 |
| E8 same frame | in callback | settled |
| E9 initial observation | fake never fires on `observe`; the recorded pair absorbs a real one | settled |
| C1 no `ResizeObserver` stub exists | Correction 1, Task 1 global fake | settled |
| C3 own reply vs Req 3 | issue's own *Where rules meet* 4; kept | settled |
| R1 jsdom has no `ResizeObserver` | Task 1 installs it in `setup.ts` | settled |
| R4 loop / wrapper sizing | no wrapper; scroller's height change is decision 9 | settled |
| R5 read marking amplified | Task 3 frozen-scroll reading test | settled |

## Findings

### 1. The thread panel's prepend suspension can stick on, switching Req 1 off — major

**Where:** Decision 11; Task 5 (`ThreadPanel`: `suspended: () => heightBeforePrepend.current !== null`);
Task 4's prepend test. **Checked:** `ThreadPanel.tsx:136-141, 158-166, 116-127`;
`useChannelSocket.ts:289-290`; `useThread.ts` (no `refetchOnWindowFocus: false`, so TanStack's
default refetch on focus applies); installed `@tanstack/query-core/build/modern/query.js:183-193`
in the primary checkout.

Decision 11 makes `heightBeforePrepend` load-bearing: while it is non-null the panel does nothing
for any growth. In `MessageList` that is safe — `loadOlder` sets it only when no fetch is running
(`MessageList.tsx:256`), and `refetchHistory` never cancels a page fetch. `ThreadPanel`'s `loadOlder`
sets it **unconditionally**, and the only thing that clears it is the layout effect, which runs on
`replies.length`. Two ordinary paths leave it set with no prepend coming:

- the reader nears the top while a thread refetch is in flight (window focus, or the join ack's
  `invalidateQueries(threadKeys.all…)`): `fetchNextPage({ cancelRefetch: false })` joins the
  running fetch (`query.js:190-192`) and adds no page;
- a page fetch in flight when the join ack's `invalidateQueries` runs — that call cancels it
  (`cancelRefetch` defaults to true; `refetchHistory`'s docblock describes exactly this for history)
  and the refetch returns the same pages.

Either way `replies.length` doesn't change, the ref stays set, and Req 1 is off in the panel until
the next reply arrives (which the existing effect would then mis-take for a prepend). The reader
who scrolls back to the bottom afterwards loses Req 1 without a sign.

**What would settle it:** the plan says how the suspension ends when no page lands — e.g. the
panel's `loadOlder` records the anchor only when a page fetch will really start (as `MessageList`'s
does), or the suspension keys on the page fetch itself (`isFetchingNextPage`) rather than the ref —
with a decision row, and a Task 4 test: a refetch held in flight, a scroll near the top, the refetch
released, then the reader at the bottom and a growth → at the bottom. The test fails today's ref
for the right reason only if the build has the observer; its expected red should say so.

### 2. The thread panel's own reply-link jump is not discussed — minor

**Where:** Decisions 4/11; Task 5's `ThreadPanel` options. **Checked:** `useThreadJump.ts:60-97`.
Req 4 names the message list only, so not suspending during `useThreadJump` is a defensible
reading of the issue — but it is a silent one. A target within 80px of the bottom of a short
thread, with an image loading under it, would be pulled down during its highlight. A one-line
decision row ("the panel's jump does not hold Req 1 off, because Req 4 is the list's") would do.

### 3. Recorded pair not refreshed on an early return — minor

**Where:** Task 2's behaviour paragraph. The callback returns early on `suspended()` or
`!wasAtBottom` without recording the pair, so decision 10's "a width-only change writes nothing"
holds only after a layout effect has settled since. Harmless (the reader is within 80px), noted
for the code pair.

## Left for later stages

- Finding 2 and Finding 3 if not taken up.
- Decision 9 (**assumed**) extends Req 1 to the scroller's own height (composer growth, the
  root's box). Defensible and recorded; the human should see it.
- Decision 16 (**assumed**): a growth during a jump's highlight is not caught up when it ends.
- Decision 12 changes when `wasAtBottom` is written in both components; an existing test that
  depended on the old value is a send-back to the test-writer, as Task 5 says.

## Checked and sound

- Header and base commit: `8f894b0` is HEAD~1 (the plan-writer's commit is HEAD).
- Correction 1: no `ResizeObserver` stub anywhere in `src/frontend/src`; `setup.ts:36-39` mocks `CanvasStage`.
- Decision 8: `MessageList.test.tsx:51`, `App.narrow.test.tsx:709-722` find the scroller as `article.parentElement`.
- `MessageItem.tsx:238` renders the summary only with `onOpenThread`; `ChannelView.tsx:208-209` keys `ThreadPanel` by `threadId`.
- Fixtures cited: `ThreadPanel.test.tsx:197-201` getter, `MessageList.reading.test.tsx:99` `BOTTOM` (frozen), window test's `serveHistory` hold map, `fakeClock`, `atBottom()`, jump test at `:511`, `AttachmentList.test.tsx:33-39`.
- `STICK_THRESHOLD` imported only by `ThreadPanel.tsx:37`; `measure` call sites 274, 312, 356, 416.
- Baseline: `docs/test-report.md` at `db4a549c54a0`, Unit 3675, frontend 1570, e2e 36 at `ed847674e56a-dirty`.
- Expected reds: Task 2 a whole-file load failure where every test needs the module; Tasks 3–4 run against the Task 1 fake, so each fails on its own assertion. Every guard test carries its positive.
- Shape: exemplar sections, 400 lines, RED 1–4 before GREEN 5 with the test-reviewer gate, *Found while building* empty, no commits, record task, verification names `lint unit` and `e2e`; test helpers in RED.
- No 🔴 touched; D31/D53 built on, not changed; no register entry needed.
- Unverified: "no unmerged sibling branch" (`git branch --no-merged` not run here).
