# Plan review — gh-41, round 1: changes_requested

A careful plan. It covers every requirement, and nearly every reading the issue leaves open has a
decision row. Three major findings stop approval. A live drag width shares the fields that every
other commit saves. The handles' 44px targets sit over two existing scrollbars. One test's fixture
gives a value that no correct build can produce. Each is a small fix.

## Expectations

Written from the issue, doc 06 §3 / *Layout below 768px* / §4, doc 08, the register (D48,
D55, no D56/D57 yet), `ChatLayout.tsx`, `ChannelView.tsx`, `ThreadPanel.tsx`,
`MessageList.tsx`, `useMentionPicker.ts`, `ChannelList`/`DirectMessageList`, `useMentions.ts`,
`DesignEditor.tsx` and `designSystem.test.ts` — before the plan was opened.

**Decisions**
- D-1 Req 2 "the panels shrink toward their minimums first": in what order — together,
  proportionally, the right column first, the sidebar first? And at exactly 768px (12+16+20rem
  = 768px) and with only one panel present (search, designs, a DM with no members)?
- D-2 The window clamp: what is measured (window width, `<main>`'s width, a ResizeObserver),
  and is it CSS or JS? When the window is narrower than the saved widths, is `aria-valuenow`
  the saved value or the shown one, and does an arrow press step from the shown or the saved?
- D-3 Req 3 "its current value" — in px or rem, with `aria-valuemin/max`, `aria-valuetext`?
- D-4 Req 4 "saved when the pointer is released": when is a keyboard step or an Enter/
  double-click reset saved — at once? A `pointercancel` / lost capture mid-drag — save, or
  back to W0?
- D-5 Req 5 "Hiding moves focus to Show": also when hiding by Ctrl+\ from a composer (taking
  focus out of the text)? Ctrl/Cmd+\ while narrow — does it do anything (Req 9 says no hide
  button)? Ctrl+\ with a dialog open? Mac detection — `metaKey` on Mac only, or either key
  anywhere? Is the "no default action" assumption checked?
- D-6 Req 6 "any channel or DM has unread messages": the channel being read — counted, or
  excluded as the sidebar rows exclude it (`readingChannelId`)? Paper dot on a paper button
  — how is it visible?
- D-7 Req 7: one storage key or three; whole-object writes or per-field? Validation of a
  stored value that is out of range, non-numeric or from an older shape — clamped or dropped?
  Is the stored width the requested one (unclamped by window)?
- D-8 Req 10 with the picker open: PageUp/PageDown aren't picker keys today
  (`useMentionPicker.onKeyDown` takes arrows, Enter, Tab, Escape). "The picker keeps its
  keys" vs *Where the rules meet* "closed, PageUp/PageDown scroll the list" — open, do page
  keys scroll the list or not?
- D-9 Req 10: are the page keys the browser's native scroll on a focused `tabIndex=0`
  scroller, or handled in JS? How far does PageUp from a composer move (a page = clientHeight?)
  Home/End in a list: to the loaded top/bottom, or do they load older / jump to the present
  in a detached window (D53)? Is the edit box (`MessageEditor`) a "composer"?
- D-10 Where layout state lives (Zustand + own key, or a hook) — left to the plan, but the
  choice must keep D24 (no server state in the store).

**Conflicts**
- C-1 Req 7 (`localStorage`) against doc 06 §4 "a signed-in page holds nothing in
  `localStorage` or `sessionStorage` at all" (written about tokens). Does the record
  reconcile it?
- C-2 Req 1/2 "right column default 20rem, shared" against today's `MemberPanel` `w-64`
  (16rem): the member panel grows by default. Acknowledged?
- C-3 Req 3/4 "Enter resets" and "Escape during a drag" against the existing Escape handlers
  (drawer, "⋯" menu, the canvas's document-level `cancel-draw`).
- C-4 D48's "element tree is the same at every width" against adding handles / wrappers
  around `ThreadPanel` and `MessageList`: a wrapper that exists only when wide remounts the
  thread on a rotation (Req 9, Paths: "an open thread stays open").

**Tests**
- Clamp: each of the four limits on both sides, the 20rem rule with both panels, one panel,
  and the order of shrinking; saved values unchanged after a narrow window and shown again
  after it widens.
- Keyboard: Left/Right 16px each, at each bound; Enter reset; double-click reset; Tab order;
  role/orientation/name/value attributes.
- Drag: follows pointer; nothing saved mid-drag and saved on pointerup (a guard that also
  proves the save); Escape restores W0 and saves nothing; no text selection; cursor held.
- Hide: button and Ctrl+\ and Cmd+\, focus moves both ways, width kept, no handle while
  hidden.
- Dot: three states and both names, each input flipped alone (mentions > 0 with unread both
  ways).
- Storage: reads on open, refused read, refused write (throws), and no cross-tab movement
  (a `storage` event changes nothing).
- Narrow: no handles/hide, stored values ignored but kept, return applies them, hidden +
  narrow drawer.
- Page keys: each key in each list, PageUp/Down from each composer, Home/End staying in the
  text, the picker open and closed; jsdom has no layout, so scroll geometry must be stubbed.
- BDD: widen, hide, reload, hidden — show, width kept; last step after a reload.

**Risks**
- R-1 Two tabs: tab B writes its stale values over tab A's on its next change (whole-object
  write) — harmless or clobbering?
- R-2 Window resize listener / ResizeObserver added: re-render frequency; canvas follows
  `<main>` via its own ResizeObserver during a live drag.
- R-3 Global Ctrl+\ keydown listener: in a text field, in the canvas, with modifiers.
- R-4 Library/browser behaviour relied on: pointer capture in jsdom (not implemented —
  tests must stub), Zustand `persist` (cross-tab and error handling in the installed
  version), native page-key scroll.
- R-5 The focus fallback (`data-focus-fallback`) on the thread `<aside>` (tabIndex −1): page
  keys there don't reach the replies.
- R-6 Ripple: `designSystem.test.ts` (no `md:`, no outline, no glyph icons, no default
  colours), existing ChatLayout/ChannelView/ThreadPanel tests that pin `w-80`, `w-64`,
  `tabIndex=-1` or the grid class.

## Coverage

| Issue item or expectation | Plan | Outcome |
|---|---|---|
| Req 1 two edges, shared right width | Tasks 2, 3 (`thread and members share one width`), 7 | covered |
| Req 2 limits, defaults, `<main>` ≥ 20rem, panels shrink first | dec. 8, 10, 11; `panels.test.ts`, `ChannelView.panels` window tests | covered (dec. 10 assumed) |
| Req 3 separator, Tab order, name, value, ±16px, Enter/double-click, 44px, 2px ink | Task 2 table; dec. 14 | covered; see finding 2 on the 44px target |
| Req 4 live, saved on release, no selection, cursor holds, Escape → W0 | Task 2, `designSystem` rule | covered; see finding 1 |
| Req 5 Hide/Show, Ctrl/Cmd+\, focus both ways, width kept | Task 3 shell tests; dec. 15–17 | settled (dec. 16 narrows focus for the chord, recorded) |
| Req 6 dot lime / paper / none, names | `sidebarDot.test.ts`, shell dot tests; dec. 18 | covered; finding 5 on drawing |
| Req 7 localStorage, read on open, no cross-tab move, refused → defaults | dec. 9; `stores/layout.test.ts`, `panels.test.ts`, shell `refused storage` | covered |
| Req 8 every ChatLayout page; right handle only with a right column | `it.each` `/search`, `/mentions`, `/d`; dec. 19 | covered |
| Req 9 narrow: no handles/hide, kept, back again | shell and ChannelView narrow tests; dec. 24 | covered |
| Req 10 page keys in both lists, Tab order, ring, composers, Home/End in text, picker | `keys.test.ts`, `*.keys` files; dec. 20–23 | covered; finding 3 on a fixture; ring → acceptance (declared) |
| Rules meet: limits × window | `the issue's window…`, `a narrow window shrinks…` | covered |
| Rules meet: hide × resize, hide × narrow, thread × members | shell and ChannelView tests | covered |
| Rules meet: picker; focus fallback | `with the picker open…` ×2; `…still the focus fallback` ×2 | covered |
| Paths table (8 rows) | Self-review *Paths* | covered; canvas following → acceptance (declared) |
| Assumptions: chord free; queries shared; replies scroller; pointer capture | dec. 17 (acceptance); `the button reads the sidebar's own queries`; `ThreadPanel.keys`; `?.()` | settled |
| Decided 1–4 | dec. 1–6 | covered |
| Tests: Vitest list; one BDD journey | Tasks 1–4 | covered |
| Record: D57, doc 06 §3 and Threads, doc 08 | Task 9 | covered |
| Not in this issue | plan's own section | covered |
| D-1/D-2 shrink order, measure, valuenow | dec. 10, 11; `usePanelWidths` on `innerWidth` | settled |
| D-3 units | dec. 8 (px) | settled |
| D-4 keyboard/reset save, pointercancel | dec. 12 | settled |
| D-5 chord focus, narrow, Mac | dec. 16, 17, 24 | settled |
| D-6 reading channel in dot; paper dot visibility | dec. 18; markup | settled; finding 5 |
| D-7 key, shape, validation | dec. 9 | settled |
| D-8 picker open vs page keys | dec. 22 | settled |
| D-9 native vs JS, step, edit box | dec. 20, 21 | settled |
| D-10 store and D24 | dec. 7; constraints | settled |
| C-1 doc 06 §4 "nothing in localStorage" | *Corrections*, Task 9 | settled |
| C-2 member panel 16→20rem | dec. 5 + issue default | settled |
| C-3 Escape handlers | Task 2: window capture, stopPropagation during drag only | settled |
| C-4 element tree at every width | constraints; slots; width only when not covering | settled |
| R-1 two tabs last-write-wins | dec. 9 assumed | settled |
| R-2 resize listener, canvas | `usePanelWidths`; acceptance | settled |
| R-3 chord listener | dec. 17 | settled |
| R-4 jsdom pointer capture, persist | constraints (checked); dec. 7 no `persist` | settled |
| R-5 focus fallback on the thread aside | aside keeps `tabIndex -1` | settled (page keys there do nothing — acceptable) |
| R-6 ripple | *Deliberately unchanged* | covered; finding 4 |
| Races with the live width | — | **missing** — finding 1 |

## Findings

### 1. A live drag width is in the fields every other commit saves — major
**Where:** Task 1 *Interfaces* (`setWidth` "memory only", `commitWidth`/`setSidebarHidden` →
`writeLayout`), Task 5 ("call `writeLayout` with the whole state"), Task 2 ("unmounting mid-drag
clears it") · **Checked:** read the plan's store and handle contracts against Req 4 and the
issue's *Timing*.
`onChange` → `setWidth` puts the dragged width into `sidebarWidth`/`rightWidth`, the same fields
`writeLayout` saves. So:
- (a) Ctrl/Cmd+\ during a drag (a key while the mouse is held) calls `setSidebarHidden`. That
  saves the unreleased drag width, which breaks "saved when released".
- (b) The handle unmounting mid-drag clears `data-resizing` and nothing else. This happens when
  the chord hides the sidebar, when the thread closes under the right handle (a live delete, the
  browser's Back), or when a touch drag crosses 768px. The dragged width is left in memory. It is
  neither put back nor saved, and the next unrelated commit (a hide, the other panel's arrow)
  saves it.
- (c) A drag on one panel while the other panel commits has the same leak.

The plan gives none of these an answer. To settle it: say what an unmount or another commit
mid-drag does. Either restore the start width, as Escape does, or keep the live width out of what
`writeLayout` serialises. Add a test that pins it: for example, a drag moved, then Ctrl+\, then
`storedLayout()` still holds the start width.

### 2. The 44px targets sit over the sidebar's and the message list's scrollbars — major
**Where:** dec. 14; Task 7 (`-right-[22px] z-10` on the aside; the right handle at
`right − 22px` in `ChannelView`'s row) · **Checked:** `ChatLayout.tsx:273` (the sidebar `<nav>`
is `flex-1 overflow-y-auto` and fills the aside's width); `MessageList.tsx:435-439` (the scroller
is `overflow-y-auto` and ends at the right column's edge); `index.css:111` (native scrollbars are
drawn, and no `scrollbar-*` rule exists).
A handle centred on the edge puts a 22px `z-10` strip over the right edge of the sidebar's `<nav>`
and over the right edge of the message list. Those are where their vertical scrollbars are drawn
wherever scrollbars are classic (Windows, most Linux). The strip takes the clicks, so dragging
either scrollbar turns into resizing a panel. That breaks something that works today, and the
plan doesn't mention it. On the sidebar the strip also covers the right edge of the Channels and
DMs `+` buttons. To settle it: say where the target lies relative to the neighbouring scrollers
(for example, outside them, or the scrollers given a gutter), and check it at the first real run
(Task 10).

### 3. `ChannelView.keys` expects scrollTop 1000, but the list writes 2000 when it mounts — major
**Where:** Task 3, `ChannelView.keys.test.tsx` ("`layoutEveryElement`, since the list mounts in
the test"; "PageUp → 1000 − 350") · **Checked:** `test/layout.ts:61-75` (the per-element
`scrollTop` remembers writes and doesn't clamp); `MessageList.tsx:375-384` (a fresh list's first
load sets `scrollTop = scrollHeight`).
The fixture is applied before mount with `frozen` unset. On mount the list writes 2000, so PageUp
lands at 1650, not 650. The red gate wouldn't catch it: the test fails today too. At green no
correct build passes it, which costs a send-back. `ThreadPanel.tsx:113-114` does the same on its
first replies, so `ThreadPanel.keys` gives no numbers but would meet the same thing. To settle it:
the plan should say the scroller's position is set after the first load (`giveLayout` on the
mounted list, or set `scrollTop` directly), with the start value pinned there.

### 4. Where the Hide button and the handle go in the aside — minor
**Where:** dec. 15, Task 7 · **Checked:** `WorkspaceSwitcher.tsx:105-116`. The wordmark row is
`WorkspaceSwitcher`'s root `div`. `ChatLayout.sidebar.test.tsx:68` takes `aside.firstElementChild`.
"At the right end of the wordmark row" either changes `WorkspaceSwitcher` (missing from the file
map) or wraps it in `ChatLayout`. Say which. Also say that the sidebar's `ResizeHandle` must not
become the aside's first element child, or the order test the plan keeps unchanged fails.

### 5. A paper dot on a paper button — minor
**Where:** Task 3 markup (`bg-surface-sunken`), dec. 15 (`tone="paper"`) · **Checked:**
`IconButton.tsx:15`. The paper tone is `bg-surface-sunken`, so the "unread" dot is the button's
own colour. Unless it has an ink outline it can't be seen, and Req 6's dot is invisible. Say how it
is drawn (Task 9's doc 08 entry is the place).

### 6. An arrow press at the reach overwrites a larger saved width — minor
**Where:** dec. 11, 12 · **Checked:** worked through the plan's own numbers: saved 384, 900px
window with a right column gives a shown sidebar of 324 and a reach of 324. Right then commits
324, and the saved 384 is lost although nothing moved. *Where the rules meet* says a narrow window
leaves the saved values alone. Committing only when the value changes would keep that. Defensible
either way, but say which.

### 7. A stale citation — minor
**Where:** *What no test here covers* · `setup.ts:36` is the `CanvasStage` mock, not a
`ResizeObserver` stub. The point stands: the canvas's observer never runs in Vitest.

## Left for later stages

- Assumed, for the human: dec. 9 (two tabs, last write wins), 10 (right column gives way first),
  11 (saved = shown), 12 (`pointercancel` is an Escape), 15 (`pl-14` inset), 16 (the chord moves
  focus only out of the sidebar), 17 (the chord on every platform; browser defaults unchecked),
  21 (a button in a list pages it), 22 (the picker open → no page keys).
- Acceptance: the focus ring on the message list may be clipped on its left edge by `<main>`'s
  `overflow-y-auto` (the list's left edge is `<main>`'s). The plan already leaves the ring to the
  preview. Check that side.
- Code-writer: the Show button sits absolutely in a `<main>` that scrolls on `/d` and `/search`.
  Check it stays in view.

## Checked and sound

- Base `477aeea` is the parent of the plan commit `4def4de` (`git log`); 583 lines, in range.
- Exemplar shape, header, RED 1–4 before GREEN with the test-reviewer gate, no committing task,
  *Found while building* empty, record task (D57, doc 06 §3/§4/Threads `:442`, doc 08,
  vocabulary §42 after §41 at `:800`), verification names `lint unit` and `e2e` only.
- No 🔴 built on; D22 conflict reconciled in *Corrections* (`06-frontend-spa.md:153-154`
  verified); D56/D57 unused in `docs/design`.
- jsdom: `PointerEvent` at `interfaces.js:178`, no `setPointerCapture` anywhere in `jsdom/lib`
  (primary checkout).
- `index.css` sets no root `font-size`; `declarations()` takes a regex and appends `\s*\{`.
- `useChannels` is one list for channels and DMs; `readingChannelId` rule is
  `ChannelList.tsx:67`/`DirectMessageList.tsx:117`; `mentions_changed` handled in
  `useChannelSocket.ts:261`; `requests()`, `latestSocket().serverEmit` exist.
- `setViewportWidth` sets `innerWidth` and fires `resize` (`test/viewport.ts:83-96`).
- BDD: `Ada is signed in` (`steps/conftest.py:38`), `Ada reloads CollabHub` (`:131`),
  `ada_own_context` override as `test_session_steps.py:44-49`; journey ends after a reload.
- Expected reds: Task 1–3 load failures cover files whose every test needs the module; the
  `*.keys` files import nothing new and fail on assertions; guards carry their positives.
- Portalled "⋯" menu keys (Home/End in `MessageActions.test.tsx:125-132`) are protected by
  dec. 21's `[role="menu"]` exclusion; no existing test counts separators where a handle renders.
- Vitest isolates files by default (`vite.config.ts` sets no `isolate`), so the store's module
  state doesn't cross files.
