# Test review — gh-41, round 1: changes_requested

The red is real: all 16 runnable new tests fail for the planned reason, and the 7 files that fail to
load go green against a correct sketch (about 100 tests, plus the 16 and every existing test in
`features/` and `components/`). But two wrong builds the issue exists to
exclude pass the tests as written: a sidebar that shows its handle and Hide button below 768px (Req 9)
and a store that follows another tab's storage event (Req 7). Both are small fixes to a test the writer
owns. One plan fault the code-writer will hit is recorded under *Left for later stages*.

## Expectations

Formed from the issue, the plan and its two reviews, and `ChatLayout.tsx` as it stands (grid
`grid-cols-[16rem_1fr]`, no handle, no hide, no store, no `lib/layout`, no `stores/layout`). The
tests were not opened.

**What fails today, for every new Vitest file:** a load failure — `Failed to resolve import` for
`./panels`, `./keys`, `./layout`, `./sidebarDot`, `./ResizeHandle`, or `../../test/panels`
(which imports the store). `ChatLayout.panels`, `ChannelView.panels` and `ResizeHandle` import the
helper or component, so every test in them needs the missing module: right. The three `*.keys`
files import nothing new (they render `MessageList`, `ChannelView`, `ThreadPanel`), so they
**run**, and fail on the assertion (`tabIndex` -1, no region, `scrollTop` stays 1000). The
`designSystem` test fails on `undefined` declarations. The journey only collects.

**Vacuous versions to look for**
1. Clamp/fit/reach: boundary pinned on one side (191 but not 192; 1343 but not 1344); the issue's
   1000px case passing for a build that shrinks both panels in proportion, or the sidebar first.
2. Store: "saves only on release" passing because `setLive` writes nothing *and* nothing ever writes;
   a commit during a drag saving the dragged width (decision 12a).
3. Storage parsing: one corrupt field resetting all; `writeLayout` not tested with both access and
   `setItem` throwing; "no cross-tab sync" tested with no positive (value really readable).
4. Handle: arrow at the reach committing a clamped, unchanged value; Escape test with no positive
   second drag; "unmount at rest doesn't cancel" missing; `data-resizing` never cleared; keydown
   Escape listened on the handle instead of window (test dispatches on the handle and so can't tell).
5. Shell: widths read from the wrong element; "focus follows" checked without the effect having
   committed; the chord "keeps focus" test with focus already on body; narrow test with no wide
   positive after; the dot's "no dot" half with queries not yet loaded (passes before answer);
   "one GET channels" counted before the answer.
6. Page keys: `scrollTop` start of 1000 clobbered by the first-load pin; jsdom reads 0 for
   `clientHeight` unless stubbed (PageDown = 0 movement → passes "does nothing" halves vacuously);
   "picker open keeps its keys" test passing because the picker never opened; "Home stays in text"
   with `defaultPrevented` unchecked; events not wrapped so React hasn't run.
7. Journey: width asserted in the optimistic/local state not after reload; "hidden after reload"
   with storage not actually written; the step bound to existing phrases.

**Clauses to pin:** "12–24rem / 16–40rem" both sides; "`<main>` never narrower than 20rem … panels
shrink toward minimums first … saved values don't change; a wider window shows them again";
"saved when the pointer is released" (not before); "Escape puts the width back… nothing saved";
"hiding moves focus to Show; showing moves it to Hide"; "width kept while hidden"; "lime if
mentions > 0, otherwise paper if unread, otherwise none" with exact names; "a change in one tab
doesn't move another open tab"; "storage refused → defaults, nothing breaks"; "ignored but kept"
narrow; "right column's handle only where there is a right column"; "Home and End stay in the
text; picker keeps its keys".

**Wrong builds a code-writer might plausibly write (each must have a test that fails it)**
A. `persist` middleware / writing on every `setLive`. B. Dragged width kept in `sidebarWidth`.
C. Fit shrinks the sidebar first, or proportionally. D. Fit mutates the stored values.
E. Clamp inclusive/exclusive off by one. F. A hidden sidebar still reserves room in the fit.
G. Chord ignores Meta or ignores Shift/Alt. H. Chord always moves focus to Show.
I. Narrow still shows handles / drops the stored hidden state. J. Dot ignores `readingChannelId`;
mention lower priority than unread. K. Dot fires its own fetch. L. Storage listener syncs tabs.
M. Page keys on Home/End also from the composer. N. Page keys fire while the picker is open or
with Shift. O. Right-column width per panel (thread vs members). P. Handle without `unmount` cancel.
Q. Effect cleanup that cancels on every re-render (plan-reviewer-2's note; only the shell test
catches it).

## What ran

- `npm --prefix src/frontend test -- <the 10 new/changed files>`: 16 failed, 19 passed (the 19 are
  `designSystem.test.ts`' existing tests, plus none new); 7 files failed to load with `Failed to resolve import`
  (`./panels`, `./keys`, `./layout`, `./sidebarDot`, `./ResizeHandle`, and `test/panels` → `stores/layout` for
  both `*.panels` files). The 16: `designSystem` (`expected undefined to be 'col-resize !important'`),
  `MessageList.keys` ×5, `ChannelView.keys` ×4, `ThreadPanel.keys` ×4 — `region` not found, `tabindex` null, or
  `expected 1000 to be 1350/650`. Matches the report's *Observed red* line for line.
- `npm --prefix src/frontend run typecheck`: ten `TS2307 Cannot find module`, nothing else — matches *Types*.
- `uv run pytest tests/bdd --collect-only -q`: 35 collected, including the panels scenario.
- `git diff --stat HEAD~1 HEAD`: the tree is the 20 files the report lists plus run state; nothing production,
  config or docs; `setup.ts` +2 lines (the `localStorage.clear()`), `designSystem.test.ts` +8, no assertion removed.
- **Sketch, correct build** (`sketch.sh frontend`; `panels.ts`, `keys.ts`, `stores/layout.ts`, `sidebarDot.ts`,
  `ResizeHandle.tsx`, the `ChatLayout`/`ChannelView`/panels/composers/list edits and the CSS rule, to the plan's
  interfaces): the four pure files + `ResizeHandle` 57/57; then `features/` + `components/` + `lib/layout` + `stores`
  + `designSystem`: every new test green. Three red, none a test fault: `designSystem` "nothing asks Google for
  fonts" (the sketch copy has no `index.html`), `ChatLayout.sidebar` "user panel as the aside's last element
  child" (see *Left for later stages* 1 — the plan's decision 15 breaks it) and the drawer-into-wide focus test, which
  went green once the layout effect treated "focus on `body`" as "was in the drawer" (the drawer's Close button
  unmounts in the same commit, so `contains(activeElement)` is already false — a code-writer trap, see below).
  After moving the handle ahead of `UserPanel` and that fix: `features/` + `threads/` 573/573, and `features/` +
  `App*.test.tsx` 1110/1110.
- **Sketch, wrong builds** (each: one edit, the files that should catch it, then reverted):

| Wrong build | Files run | Result |
|---|---|---|
| A. save writes the dragged `live` width | `stores/layout`, both `*.panels` | red (store + shell mid-drag) |
| A2. `setLive` writes storage | same | red ×3 |
| C. fit shrinks the sidebar first | `panels.test`, `ChannelView.panels` | red ×7 |
| F. hidden sidebar still reserves its width | same | red ×2 |
| G. chord ignores Meta / ignores Alt / ignores `repeat` | `keys.test`, `ChatLayout.panels` | red (Meta: unit + shell; Alt, repeat: unit only) |
| H. chord always moves focus to Show / never does | `ChatLayout.panels` | red, red |
| J. dot ignores `readingChannelId` / unread beats mention | `sidebarDot`, `ChatLayout.panels` | red, red |
| **L. store listens to `storage` and re-reads `localStorage`** | `stores/layout` | **green — finding 2** |
| Q. unmount-cancel effect with no deps (cancels every render) | `ResizeHandle`, both shells | red ×5 |
| Handle commits a clamped, unchanged value | `ResizeHandle`, `ChannelView.panels` | red ×4 |
| Escape listened on the handle, not the window | `ResizeHandle`, `ChatLayout.panels` | red ×2 |
| M. composer pages on Home/End, ignores the picker | `keys.test`, `*.keys` | red, red |
| N. list pages inside a menu / with Shift | `keys.test`, `MessageList.keys` | red, red |
| O. thread panel keeps its own 320 | `ChannelView.panels` | red ×4 |
| `setRightColumn(false)` on leaving is missing | `ChannelView.panels` | red (`leaving the channel…`) |
| **I. sidebar handle and Hide shown below 768px** (sidebar not hidden) | `ChatLayout.panels`; then all of `features/` + `App*.test.tsx` | **green — finding 1** |

  With finding 2's fix applied to the sketch's copy of the test (`localStorage.setItem` before the event), build L goes
  red, and the correct build stays green.

## Coverage

| Plan test or expectation | Test as written | Outcome |
|---|---|---|
| `panels.test`: 14 rows (limits, clamp both sides, 7 fits, reach, 4 read, write) + `returns integers` | all present, literals not constants | present (+1 added, reason given) |
| `keys.test`: 6 rows | present, each guard has its positive half | present |
| `stores/layout.test`: 8 rows | present +1 (`the other panel keeps…`) | present — but see finding 2 |
| `sidebarDot.test`: 5 rows | present | present |
| `ResizeHandle.test`: 13 rows | present +4 added (right-column sign, both reach bounds, re-render, name) | present |
| `designSystem` data-resizing rule | present | present |
| `ChatLayout.panels`: 16 rows | all present; the dot is one test as planned | present — narrow row too weak (finding 1) |
| `ChannelView.panels`: 10 rows | all present | present |
| `MessageList.keys` 5, `ChannelView.keys` 4, `ThreadPanel.keys` 4 | present, +2 added | present |
| BDD journey | `panels.feature`, 5 new phrases, binds | present; cannot run (stack) |
| Req 9 "no handles and no hide button" below 768px | right handle yes; sidebar handle/Hide only with a hidden sidebar | **partial** |
| Req 7 "a change in one tab doesn't move another open tab" | storage-event test whose value lives only in the event | **partial** |

## Findings

### 1. Narrow is only tested with the sidebar hidden, so a sidebar that shows its handle and Hide below 768px passes — major
**Where:** `ChatLayout.panels.test.tsx` · `narrow ignores all of it, and wide brings it back` · **Checked:** sketch build I —
the handle and Hide render when `!sidebarHidden`, whatever the width. `ChatLayout.panels` 19/19 green; all of
`features/` and `App*.test.tsx` (1110 tests) green too.
The test seeds `{ sidebarWidth: 320, sidebarHidden: true }`, so "no Resize sidebar, no Hide sidebar" is true at 600px
for the wrong reason: a hidden sidebar has neither. Req 9 says: below 768px there are no handles and no hide button.
The usual case is a person who has never hidden the sidebar, and the plan's *Known ripple* relies on
`App.narrow.test.tsx` not rendering a new control, which it does not check. The right column's narrow test is sound
(`ChannelView.panels` narrow: `panelHandleAnywhere()` with nothing hidden).
**Fix:** a narrow test with defaults (`openTab()`, `setViewportWidth(600)`): `handleAnywhere()` and `hideAnywhere()`
are null, with the drawer closed and then open; the positive half (wide, same tab: both present) can be the
existing `first visit` test or one `setViewportWidth(1024)` at the end.

### 2. "Another tab moves nothing here" passes a build that follows the other tab — major
**Where:** `stores/layout.test.ts` · `a change in another tab moves nothing here` · **Checked:** sketch build L, a
`storage` listener that does `setState(readLayout())`: 9/9 green. With `localStorage.setItem(key, newValue)` added before
the dispatch, build L goes red and the correct build stays green.
The test puts the other tab's value only in the event (`newValue`), never in `localStorage`, so a listener that re-reads
storage — the obvious way to write one — reads nothing and sets the defaults, which is what the assertion expects. A
real browser has written the key before it fires `storage`. Req 7 and the paths table ("a change in one tab doesn't move
another open tab") name this as behaviour; the issue's *Not in this issue* says no syncing. Only a listener that parses
`event.newValue` is caught today.
**Fix:** in that test, write `newValue` to `window.localStorage` before dispatching the event, then assert the state is
unchanged; the positive half after it already shows the value is a real layout.

## Left for later stages

1. **Code-writer — plan decision 15 breaks an existing test; the fix is the handle's position, not a send-back.**
   The plan makes the sidebar's `ResizeHandle` the aside's **last** child, "so it never becomes the first".
   `ChatLayout.sidebar.test.tsx:100-106` (`has the user panel as the aside's last element child`) passes at baseline and
   asserts `aside.lastElementChild` is the "Your account" region. With the handle last it fails (sketch:
   `expected <div role="separator"> to be <section>`). The plan's *Deliberately unchanged* says that is a send-back; it
   isn't needed. The handle is `absolute`, so its DOM position is free: put it **between `<nav>` and `<UserPanel>`**
   (neither first nor last). Both order tests then pass (verified in the sketch, 573/573). No test edit.
2. **Code-writer — the narrow→wide focus move needs a flag, not `contains(activeElement)`.** In
   `a hidden sidebar's drawer closing into wide hands focus to Show`, crossing to wide unmounts the drawer's Close button
   in the same commit, so by the layout effect focus is already on `body`. A check of `sidebar.contains(activeElement)`
   fails the test (sketch: red); treating `body` as "the drawer held it" (it is modal) or remembering that the drawer was
   open passes it.
3. **Code-writer — the unmount-cancel effect must run only on unmount** (plan-reviewer-2). `a re-render mid-drag…`
   and `a drag moves the grid live…` (second move) now catch it: both red against a no-deps effect.
4. Minor, test-writer if a round happens anyway: the chord's Alt exclusion and `repeat` are pinned only by `keys.test`,
   not through the shell (both red at unit level, so a build that drops either is caught). `composerPageKey` pins no
   modifier rule (Shift+PageUp in a composer would be taken); the issue does not say, so nothing to add unless wanted.
5. Minor: the BDD journey cannot run before the code-writer; the drag starts at the centre of the 44px handle, 20px into
   `<main>` — the code-writer's first real run settles the stacking (the sidebar aside is `relative` without a z-index, so
   the handle's `z-10` should win over `<main>`).

## Checked and sound

- Red for the right reason: each load failure is a missing module that every test in its file needs; the three `*.keys`
  files import nothing new and fail on the behaviour (`region` not found, `tabindex` null, `1000 → 1350/650`).
- No production code, config or docs written; no existing assertion changed; `setup.ts` is the plan's one line.
- Every `*.keys` start position (1000) holds on the harness: correct sketch gives 1350/650/0/1600 exactly.
- Guards carry their positive half: picker open vs closed, unmount mid-drag vs at rest, arrow at reach vs the other way,
  Escape then a second drag, text field vs plain button, each modifier alone.
- Both sides of boundaries: clamp 191/192/384/385, fit at 1343/1344, reach by window, the 20rem main rule at 1000/900/768.
- Unit-versus-shell: A/A2 (live width saved), C (sidebar-first fit), F (hidden reserves room), H, J, M, N, O all go red.
- The report matches the tree and the runs; every departure is listed with its wrong build.

