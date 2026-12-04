# Code review — gh-41, round 1: send_back

The build is close: every plan task is there, Vitest (1399), typecheck, lint and build are clean, and the journey
passed. But two probes against the real code fail on the issue's own words, and neither has an approved test.
(1) After Hide, pressing Ctrl/Cmd+\ while focus sits on Show sends focus to `<body>`, which breaks Req 5 and decision 16.
(2) With the sidebar hidden, `<main>`'s 56px `pl-14` inset isn't counted in the fit, so the message pane drops to 264px (Req 2 says 20rem).
An approved test, `ChannelView.panels` · `a hidden sidebar leaves the right column its full width`, pins the second.
A correct build can't pass it as written, so both go to the test pair (D32: test-first), and the plan has to settle (2).

## Expectations

Written from the issue, the plan (its *Found while building* is inside the plan file, so it was read with
the plan — the only part of the writer's account seen before this section), the red report, both
test reviews, both plan reviews, `ChatLayout.panels.test.tsx` and `test/panels.ts` in full, and
`ChatLayout.tsx`, `ChannelView.tsx`, `ThreadPanel.tsx`, `MemberPanel.tsx`, `MessageList.tsx`,
the two composers and `useMentionCount` as they stood at `92baed4` (before the code-writer).

### Task 5 — rules, store, `usePanelWidths`
- **Not pinned:** `usePanelWidths` reading `window.innerWidth` through `useSyncExternalStore` with a
  `resize` subscription that is removed on unmount; the store having **no** `storage` listener (now
  pinned after test-review 2); `writeLayout` picking exactly the three saved fields.
- **Takes for granted:** 1rem = 16px; the grid width the user sees is `fitPanels(...)`, not the
  saved width — so `aria-valuenow`, the drag's start and the arrow's base must all be the *fitted
  shown* width, and the reach must use the *shown* other panel (0 when the sidebar is hidden, 0 when
  there is no right column).
- **Could go wrong:** too little — reach ignoring the live width of the other panel; too much — the
  fit writing back to the store (saved values must not change, *Where the rules meet*).
- **Wrong build:** `aria-valuenow` = saved width rather than fitted (caught by `an arrow at a reach
  the window set…`); fit sidebar-first (caught at unit).

### Task 6 — `ResizeHandle`, icon, CSS
- **Not pinned:** `touch-none`; `setPointerCapture?.()` really optional; the Escape listener in the
  **capture** phase with `stopPropagation`, so the drawer's, thread's or a dialog's own Escape does
  not also fire; every window listener removed when the drag ends *and* on unmount; `data-resizing`
  cleared on unmount; the drag compares the release with its **start**, not with `value` (which is
  the live width by then).
- **Takes for granted:** `pointermove`/`pointerup` reach the handle after the pointer leaves it —
  true only with pointer capture (real browser); else listeners must be on `window`.
- **Could go wrong:** a stale closure over `min`/`max`/`onChange` in a listener bound at
  `pointerdown` (reach changes during a drag when the window resizes); the unmount effect re-running on
  every render (pinned); a second `pointerdown` while one drag is live (multi-touch) restarting
  `start`; Escape when no drag is live being swallowed (must not be — the drawer's Escape needs it).
- **Wrong build:** Escape listener added on every render and never removed; `preventDefault` on
  every Escape. Only the second half is near a test (`ResizeHandle` Escape test dispatches mid-drag).

### Task 7 — shell and right column
- **Not pinned:** `relative` on the aside and `<main>`; the handle's `left-[calc(100%-2px)]` and
  the right handle's `right: right − 44` (jsdom has no layout — a wrong sign puts the right handle off
  its edge with every test green); `ThreadPanel`/`MemberPanel` keeping `shrink-0` once `w-80`/`w-64`
  go (else flex shrinks them below the width the handle reports); narrow classes unchanged; the
  chord listener removed when crossing to narrow and on unmount; `preventDefault` only for the chord.
- **Takes for granted:** focus moves via an effect *after* the render that mounts Show/Hide; on
  first load with a stored hidden sidebar, **nothing** must be focused — the effect must be asked for
  by a press, not fire on mount (else Show steals focus from `/search`'s field). `readingChannelId`
  is in `useChatStore` and cleared on leaving a channel. `useChannels`/`useMentionCount` called with
  the same arguments as the sidebar so the key is shared (pinned by the one-GET test).
- **Could go wrong:** the chord *showing* the sidebar while focus is on Show — Show unmounts and focus
  drops to `<body>`: decision 16 says the chord moves focus "when it would otherwise be lost", so this
  should land on Hide. The chord pressed while a sidebar dialog (Create channel, DM picker, workspace
  menu) is open: the aside goes `hidden` around an open modal. Hiding via the chord mid-drag of the
  *right* handle (must leave that drag running). `setRightColumn(false)` on unmount, `true` on a
  channel→channel navigation with no flicker.
- **Wrong build:** focus effect keyed on `sidebarHidden` alone (fires on mount / on the chord);
  `hasRight` computed after the early returns (hook order); handle slot unmounting when thread swaps
  for members (pinned).

### Task 8 — page keys
- **Not pinned:** `role="region"` naming; `data-focus-fallback` kept on both; docstrings;
  `scrollerRef` merged with the list's own ref so the history-reset path (`scroller.current` null)
  still works; Home/End from the list itself still taken while composer Home/End are not.
- **Takes for granted:** the scroller of `MessageList` exists only once history arrives
  (`MessageList.tsx:390`) — the composer's `pageScroller.current` may be `null`, and `pageList` must
  then return false and not `preventDefault`. The replies scroller likewise only while `showing`.
- **Could go wrong:** PageUp from a composer whose list is empty or loading → throws on `null`;
  `preventDefault` with nothing scrolled.
- **Wrong build:** `pageList` taking Home/End (pinned), ignoring the picker (pinned).

### Task 9 — the record
Register **D57** 🟢 with limits, right-first fit, `collabhub.layout` per browser no sync, Ctrl/Cmd+\,
wide only. Doc 06 §3 subsection (edges, limits and fit, saving, hiding and focus, dot, key and shape,
chord, page keys, decisions 20–22); Threads "20rem by default, resizable"; §4 narrowed to "no token or
secret" naming `collabhub.layout`. Doc 08: `ResizeHandle`, the dot's ring, `SidebarIcon`, the
`data-resizing` rule. Vocabulary §42. Sweep: no stale `w-80`/`16rem_1fr`/"20rem wide" in docs.
The departures (handle position, `fixed` Show, layout effect) must be in the docs as built, not as
planned.

## What ran
- `npm --prefix src/frontend test`: 126 files, **1399 passed**. `run typecheck`: clean. `run lint`: clean. `run build`: built
  (the usual chunk-size warning only).
- `python3 .claude/hooks/checks/conventions.py` over all 16 changed source files: no findings.
- `docs/test-report.md`: Lint passed and End-to-end **35 passed** at `92baed4445ce-dirty`. That is this tree's base plus the
  writer's changes, matching the report. The *Resizable, hideable panels* journey is listed as passed, and
  `build/test-results/e2e.xml` names it. Unit shows ❌ 1733/4 (pytest only; the frontend row is missing because the run
  stopped after pytest — the green report says so). `uv run pytest src/services/testkit/tests/unit/test_cloudflare_script.py`:
  **4 failed, 19 passed**. These are the same four, in a file this branch doesn't touch, so they were there before the work.
- **Probes** (sketch, real code, unmutated):
  - `ChatLayout.probe` · Hide by the button, wait for Show to have focus, then Ctrl+\ dispatched on Show → **failed**:
    `document.activeElement` is `<body>`. The neighbouring case passes: the chord from a page textarea keeps focus there.
  - `ChannelView.probe` · `openTab({ sidebarHidden: true, rightWidth: 640 })`, 800 wide, a channel with members. The pane
    is window − 56 (`pl-14`) − grid sidebar − member `style.width` → **failed: 264 < 320**. The neighbouring case passes:
    with the sidebar shown at 384/640, the pane is exactly 320.
- **Mutants**, one at a time, each reverted:

| File · change | Tests run | Result |
|---|---|---|
| `ChannelView` · right handle `right: widths.right` (drop the −44) | `ChannelView.panels` | **survived** 10/10 |
| `ThreadPanel` · drop `shrink-0` | `ChannelView.panels`, `features/threads` | **survived** 64/64 |
| `ChatLayout` · chord listener also while narrow | `ChatLayout.panels` | caught (`narrow ignores all of it…`) |
| `ResizeHandle` · Escape mid-drag without `preventDefault`/`stopPropagation` | `ResizeHandle`, both `*.panels` | caught (`Escape mid-drag…`) |
| `ChatLayout` · Show takes focus whenever hidden (not only on request) | both `*.panels`, `App.test` | caught (`keeps focus where it is…`) |

- `.claude/delivery/sketch.sh clean` run.

## Conformance
| Plan task or decision | Code | Outcome |
|---|---|---|
| 5 · `panels.ts`, `keys.ts` to the interfaces; `fitPanels` floors | `lib/layout/panels.ts`, `keys.ts` | as planned |
| 5 · store: module-load read, no `storage` listener, write only the saved fields | `stores/layout.ts` `saved()` | as planned |
| 5 · `usePanelWidths` via `useSyncExternalStore` on `resize` | `usePanelWidths.ts` | as planned; doesn't count the Show inset (finding 2) |
| 5 · `sidebarDot` / `showSidebarLabel` | `sidebarDot.ts` | as planned |
| 6 · `ResizeHandle` (ARIA, arrows, reset, drag, Escape capture, cancel, unmount, `setPointerCapture?.`) | `ResizeHandle.tsx` | as planned; unmount cleanup is stable (`cancelDrag` reads refs) |
| 6 · `SidebarIcon`, `:root[data-resizing] *` | `icons.tsx`, `index.css` | as planned |
| 7 · grid inline `gridTemplateColumns`, aside `relative`/`hidden` | `ChatLayout.tsx` | as planned |
| 7 · Hide in an always-rendered row with the switcher | `ChatLayout.tsx` | as planned |
| 7 · handle the aside's last child | between `<nav>` and `UserPanel` | departed, reason holds (`ChatLayout.sidebar.test.tsx:105`) |
| 7 · Show `absolute` in `<main>` | `fixed top-2 left-2 z-10` | departed, reason holds (scrolling `<main>`); same spot while hidden |
| 7 · focus: buttons swap; chord only when lost; narrow→wide to Show | `focusAfterToggle`, `drawerHeldFocus` | departed (flag), reason holds; **chord-show loss missing** (finding 1) |
| 7 · chord window listener, wide only, `preventDefault` | `ChatLayout.tsx` | as planned |
| 7 · `hasRight` before early returns; `setRightColumn` + cleanup | layout effect | departed (layout effect), recorded |
| 7 · one right handle slot, `right − 44`; panels take `width`, lose `w-80`/`w-64` | `ChannelView`, `ThreadPanel`, `MemberPanel` | as planned (`shrink-0` kept) |
| 8 · list region/`tabIndex 0`/`onListKeyDown`, merged `scrollerRef` | `MessageList.tsx` | as planned |
| 8 · composers `pageList(…, mentions.open)` after the picker | both composers | as planned |
| 8 · replies `tabIndex 0`, `pageScroller` | `ThreadPanel.tsx` | as planned |
| 8 · docstrings | `MessageList`, `ThreadPanel` | as planned |
| 9 · D57, doc 06 §3/§4/Threads, doc 08, vocabulary §42 | docs | as planned (finding 1 changes one sentence) |
| 10 · lint unit e2e, conventions | test report | done; no first run by hand (recorded) |

## Findings

### 1. The chord shows the sidebar and drops focus to `<body>` when focus was on Show — major
**Where:** `ChatLayout.tsx` `onChord` (≈ line 148) · **Checked:** probe (failed, `activeElement` is `<body>`).
Decision 16 says the chord moves focus "only when it would otherwise be lost". The code handles only hiding with focus
in the sidebar. Showing with focus on **Show sidebar** unmounts the focused button, and nothing catches it. This is the
common keyboard path: press Hide (focus moves to Show, as Req 5 requires), then Ctrl/Cmd+\ to bring the sidebar back. A
keyboard or screen-reader user ends up at the top of the document. No approved test covers it: `keeps focus where it is…`
starts the chord-show from the page's textarea. **Fix:** in `onChord`, when showing and
`showButton.current?.contains(document.activeElement)`, set `focusAfterToggle.current = 'hide'`. The existing effect then
focuses Hide. Doc 06 §3's "the chord moves it only when it would be lost (hiding with focus in the sidebar puts it on
Show)" should name both cases.

### 2. A hidden sidebar's `pl-14` isn't in the fit: the message pane can be 264px — major
**Where:** `usePanelWidths.ts:24-36`, `ChatLayout.tsx` `<main>` class · **Checked:** probe (failed, 264 < 320).
Req 2: "The message pane (or whatever `<main>` shows) is never narrower than 20rem". `fitPanels` and `reach` treat a hidden
sidebar as taking 0px. But `<main>` takes `pl-14` (56px, plan decision 15) for Show, so the right column's room is
overstated by 56px. At 800 wide with the right column at 640, the members get 480 and the pane gets 264. This happens in
any window under about 1016px with a wide right column and the sidebar hidden. The approved test
`ChannelView.panels` · `a hidden sidebar leaves the right column its full width` asserts 640px at 1000 wide. That leaves a
304px pane, so the test pins the violation, and a correct build can't pass it while the inset stays. The plan's
decisions 10 and 15 never meet here. **Settle in the plan:** either (a) count the inset as taken room when hidden — e.g.
`usePanelWidths` fits against `windowWidth − 56` while the sidebar is hidden, and the test becomes 624px at 1000, or 640 at
1016 or wider — or (b) drop the inset and let Show overlay `<main>`'s top-left (decision 15's recorded cost reversed).
(a) is the smaller change and keeps decision 15.

## Unpinned
- The right handle's `style.right = width − 44` (mutant survived). By arithmetic, the 44px target spans the column's left
  edge to 42px in, as decision 14 says. Only the acceptance run's pointer proves it.
- `shrink-0` on `ThreadPanel`/`MemberPanel` (mutant survived). Without it, flex shrinks the column below the width
  `aria-valuenow` reports. It is present in both.
- The handle's left offset, `touch-none`, `relative` on the aside and `<main>`, the stacking of the sidebar handle's
  `z-10` over `<main>`: read only, all as the plan says; the journey's real drag passing is the evidence for the first.
- Show not stealing focus on a load with the sidebar stored hidden: no test asserts it directly. The effect acts only when
  `focusAfterToggle` is set, and the mutant that ignored it was caught through the chord test.

## Left for the human
- **Minor, unverified:** Ctrl/Cmd+\ while a sidebar-owned `Dialog` (New channel) is open hides the sidebar behind it.
  The dialog is portalled, so it stays usable, but on close its focus return targets a trigger inside the hidden aside
  and drops to `<body>`. A rare path; worth a look on the preview.
- `docs/test-report.md`'s Unit row is pytest only and red on the four pre-existing `test_cloudflare_script.py` tests
  (rerun here: the same four fail). Vitest isn't in it this run. A full `scripts/test.sh unit` once those are fixed
  restores the frontend row.
- First real run (green report, *Left for the human*): scrollbars beside both handles, the 42px drag zones, the paper
  dot, the canvas following on `/d`, the chords free in Chrome, Firefox and Safari.

## Checked and sound
- Store: `writeLayout(saved(get()))` never serialises `live`; `commitWidth` ends only its own panel's drag; no `storage` listener.
- `readLayout`/`writeLayout`: every touch in `try/catch`, per-field repair.
- `ResizeHandle`: release compares with the drag's start, not `value`; Escape is taken only mid-drag; listeners are
  removed; `data-resizing` is cleared on every end; unmount cancels once.
- `fitPanels` right-first, floors; `reach('right')` uses the fitted sidebar; `aria-valuenow` is the fitted width.
- `pageList` returns false with no `preventDefault` when the scroller isn't mounted yet; `NOT_THE_LIST` keeps text
  fields, menus and dialogs out.
- `ShowSidebarButton` uses `useMentionCount`/`useChannels` with the sidebar's own arguments; the one-GET test holds.
- Server state stays in TanStack Query; the layout store holds client state only (D24). No breakpoint variant, outline,
  hex or 1px border added. Nothing outside the file map; no test, helper or fixture touched by the writer
  (`git diff 92baed4 HEAD --stat`).
- Docs: D57 🟢 with its assumptions, doc 06 §3/§4/Threads, doc 08, vocabulary §42 all match the code (finding 1 aside).
  *Found while building* lists every departure with its test or "no test".
- Mutants caught: chord while narrow, Escape not taken, Show focus on every hide.
