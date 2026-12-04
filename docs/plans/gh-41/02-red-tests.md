# Red tests — gh-41, round 1

BDD outside-in, as the plan recommends: one journey (`panels.feature`) and everything under it in Vitest — 10 new
test files, one new helper, two edited test files, one page-object edit. No Python layer. **Of 16 runnable new
tests, all 16 fail for the planned reason; the other 7 files (about 100 tests) fail to load** because
`./panels`, `./keys`, `./layout`, `./sidebarDot`, `./ResizeHandle` and `test/panels` → `stores/layout` don't exist, which is
right: every test in each needs the missing module. **Those 7 files have therefore never run**, so their harness
assumptions (below) are checked only where I probed them; the test-reviewer's sketch is their first run.

## Baseline
| File | Before | After |
|---|---|---|
| Whole Vitest suite (`setup.ts` touched, so every file) | 1299 passed (plan's baseline, `docs/test-report.md`) | 1299 passed, 16 failed (new), 7 files fail to load |
| `designSystem.test.ts` | 16 tests passing | 16 passing + 1 new failing |
| `tests/bdd` collect | 34 scenarios | 35 collected; `--generate-missing` prints nothing |

No existing test changed behaviour. `setup.ts` gained `window.localStorage.clear()` in the `afterEach`.

## Tests
Observed red is the first line of the failure. "Load" = `Failed to resolve import "<module>"`.

| File · test | Layer | Plan task | Proves | Expected red (plan) | Observed red | Match |
|---|---|---|---|---|---|---|
| `lib/layout/panels.test.ts` · 16 tests (limits, `clampWidth`, 8 `fitPanels`, `reach`, 4 `readLayout`, `writeLayout`) | unit | 1 | the rules | load `./panels` | `Failed to resolve import "./panels"` | yes |
| `lib/layout/keys.test.ts` · 6 | unit | 1 | page target, focus rules, composer, chord | load `./keys` | `Failed to resolve import "./keys"` | yes |
| `stores/layout.test.ts` · 9 | unit | 1 | load, `live`, commit, hide, refused write, other tab | load `./layout` | `Failed to resolve import "./layout"` | yes |
| `features/channels/sidebarDot.test.ts` · 5 | unit | 1 | dot and names | load `./sidebarDot` | `Failed to resolve import "./sidebarDot"` | yes |
| `components/ResizeHandle.test.tsx` · 18 | Vitest | 2 | ARIA, arrows, reset, drag, Escape, cancel, unmount, `data-resizing`, capture | load `./ResizeHandle` | `Failed to resolve import "./ResizeHandle"` | yes |
| `designSystem.test.ts` · `a drag holds the resize cursor…` | Vitest (source) | 2 | `:root[data-resizing] *` | both `undefined` | `expected undefined to be 'col-resize !important'` | yes |
| `features/channels/ChatLayout.panels.test.tsx` · 19 (the `it.each` is 3) | Vitest | 3 | shell | load `../../test/panels` | `Failed to resolve import "../stores/layout"` via `test/panels` (suite fails to load) | yes |
| `features/channels/ChannelView.panels.test.tsx` · 10 | Vitest | 3 | right column, window fit, drag cut short | same | same load failure | yes |
| `MessageList.keys.test.tsx` · `is in the Tab order, named…` | Vitest | 3 | region, tabindex 0, fallback | no region | `Unable to find an accessible element with the role "region" and name "Messages"` | yes |
| · `PageDown, PageUp, Home and End scroll…` · `a page key with Shift held…` · `…not left to the browser` · `Home in an edit box…` | Vitest | 3 | page keys | scrollTop stays / no region | same `region` error (all four reach `region()` first) | yes |
| · `a page key from a row's ⋯ pages…` | Vitest | 3 | from the button | scrollTop stays 1000 | `expected 1000 to be 1350` | yes |
| `ChannelView.keys.test.tsx` · `PageUp and PageDown in the composer…`, `Home and End…stay in the text`, `after switching channel…` | Vitest | 3 | composer pages list | stays 1000 | `expected 1000 to be 650` | yes |
| · `with the picker open its keys win; closed, the list pages` | Vitest | 3 | picker wins, then pages | second half | `expected 1000 to be 1350` (the picker half passed first) | yes |
| `ThreadPanel.keys.test.tsx` · `the replies are in the Tab order…` | Vitest | 3 | log `tabIndex` 0 | no `tabindex` | `expect(element).toHaveAttribute("tabindex", "0")` … Received `null` | yes |
| · `page keys scroll the focused replies`, `a page key with a modifier…`, `…picker open in the thread composer` | Vitest | 3 | replies take keys | stays 1000 | `expected 1000 to be 1350` | yes |
| · `PageUp in the thread composer…` | Vitest | 3 | composer pages replies | stays 1000 | `expected 1000 to be 650` | yes |
| `tests/bdd/features/panels.feature` · 1 scenario | BDD | 4 | drag, hide, reload, show | collect only | collects; every step binds | see BDD |

Every `*.keys` start position was confirmed by the red: scrollTop reads exactly 1000 when the key is pressed, so the
plan's numbers (1350, 650, 0, 1600) hold on this harness.

## Types
`npm --prefix src/frontend run typecheck` — ten errors, all `TS2307 Cannot find module`, none else:
`./ResizeHandle` (1), `./sidebarDot` (1), `./keys` (1), `./panels` (1), `./layout` (3, in `stores/layout.test.ts`),
`../lib/layout/panels` ×2 and `../stores/layout` in `test/panels.ts`. Every other import and every name destructured
from the existing helpers type-checks.

## BDD
`uv run pytest tests/bdd --collect-only -q` lists
`test_panel_steps.py::test_adas_wider_sidebar_stays_hidden_across_a_reload_and_comes_back_at_its_width` (35 tests).
`uv run pytest tests/bdd --generate-missing --feature tests/bdd/features` prints nothing — every step binds
(`Given Ada is signed in` and `When Ada reloads CollabHub` reused from `steps/conftest.py`).
Expected red when the stack runs: `When Ada drags the sidebar's edge 64 pixels to the right` times out on
`sidebar-resize` (`handle.bounding_box()` is `None` → my assertion "the sidebar has no resize handle to drag").
The later steps need `sidebar`, `sidebar-hide` and `sidebar-show`. The module overrides `ada` with `ada_own_context`, so
the stored layout never reaches another feature.

## Departures from the plan
- **Added** (each names the wrong build it fails):
  - `ResizeHandle` · `a right-column edge grows as the pointer moves left` — a build with the sign wrong for `grows="left"`; the plan's tests only drag the sidebar.
  - · `is held to the reach` also moves −600 → 192; a build that clamps only the upper bound.
  - · `a re-render mid-drag does not cancel it` — a build whose unmount-cancel effect depends on a per-render `onCancel` (plan-reviewer round 2, *Left for later stages*; the handle's other tests pass a stable `vi.fn()` and would miss it).
  - · `is named what it is given` — a build that hard-codes the sidebar's name.
  - `stores/layout` · `the other panel keeps its saved width while one is dragged` — a build whose `shownWidth` returns the live px for either panel.
  - `panels` · `returns integers` — a `fitPanels` that doesn't floor (1000.5 window).
  - `MessageList.keys` · `a page key the list takes is not left to the browser` — a handler that scrolls but forgets `preventDefault` (the plan names `preventDefault`, no listed test asserts it for the list).
  - `ThreadPanel.keys` · `a page key with a modifier is left alone` — the Replies log's own modifier rule (plan lists only the message list's).
  - `ChatLayout.panels` · `a drag moves the grid live…` takes a second move (306px) — fails a build whose cancel-on-unmount effect re-runs on every re-render (the same finding, through the real shell).
- **Naming** the `ChatLayout.panels` dot tests: the three states are one test, `is lime for a mention, paper for unread, none for nothing`, as the plan says; the mention-arriving test is `turns lime when a mention arrives while hidden`. `the button reads the sidebar's own queries` asserts exactly one GET of each path and waits 25 ms after both answer, so a second fetch has time to appear.
- **`openTab` also clears `live`**, not only `rightColumn` — a superset of the plan's helper: a drag left in the store by a failed test can't reach the next. Handled in `test/panels.ts`.
- **`ChatLayout.panels` finds the sidebar with `findByRole('complementary', { hidden: true })`**, not by test id (Vitest reads none), so it works in both the shown and hidden states.
- The plan's `ChannelView.panels` uses `ChatLayout` around `ChannelView` under a route; I put the `Routes` *inside* `ChatLayout`'s children so navigating to `/search` doesn't unmount the shell (the `leaving the channel` test needs it to persist). The shell is the real one.
- No test dropped; none changed layer. The plan's expected red held everywhere it could be observed.

## Picked up from earlier reviews
- plan-reviewer-2, *Code-writer — the unmount cancel effect*: the code-writer's trap, caught by two tests I added (`a re-render mid-drag…`, and the second move in `a drag moves the grid live…`).
- *Acceptance — decision 14's cost*, *For the human — assumptions*, *Show button in view in a scrolling main*: not test-writer items; no test here can see them (no layout in jsdom).
- Plan-reviewer round 1's items are answered in the plan, so nothing further.

## For the code-writer
- **Markup the tests read.** Grid = the parent of `<main>`: `style.gridTemplateColumns` is exactly `"<n>px minmax(0, 1fr)"` wide-shown and `"minmax(0, 1fr)"` wide-hidden (jsdom reads back what React sets; probed). The sidebar is the shell's only `complementary` landmark with no name (`hidden` attribute when hidden, `role="dialog"` name "Sidebar" when the drawer is open); "Hide sidebar" is inside it, "Show sidebar…" inside `<main>`; the dot is a `<span data-dot="mention|unread" class="… border-ink bg-you|bg-surface-sunken">` inside the Show button. Thread panel: `style.width` is `"<n>px"` wide and `""` when covering. Member panel: the `<aside>` containing the "Members" heading.
- **Events.** Handle events are dispatched **on the handle** with `fireEvent` (`pointerdown/move/up/cancel` with `clientX`, `pointerId`; `keydown`; `dblclick`); they bubble, so listening on the handle or `window` both work. Escape is dispatched on `document.body` and expected to be taken (`preventDefault`) only mid-drag. The chord is dispatched on `document.body` or the focused element and must be a window `keydown` listener.
- **Unmount-cancel** must run only on unmount (see above); `onCancel` is a new function on every render in two tests.
- **Focus.** Tests wait with `waitFor` for focus to land on Show / Hide; the chord moves focus to Show only when focus was inside the aside; the narrow→wide crossing moves it to Show when the drawer held it.
- **jsdom `setPointerCapture`** is absent: call it as `setPointerCapture?.(id)` (one test asserts both the call and its absence).
- **`test/panels.ts`** (new helper): `openTab`, `refuseStorage({ read, write })`, `storedLayout()`. `openTab` writes the key without the fields a test doesn't mention, so `storedLayout()` can be a partial object (e.g. `{ sidebarWidth: 384, rightWidth: 640 }`).
- **Store.** `commitWidth`/`setSidebarHidden` always write all three saved fields; `live` is never written; `setRightColumn` writes nothing.
- **The page keys** need `MessageList` to expose `role="region" aria-label="Messages"`, `tabIndex 0`, still `data-focus-fallback`; the Replies `log` `tabIndex 0`; the composers take the list through the plan's props (`scrollerRef`, `pageScroller`).

## Review responses (round 3, to `code-reviewer-sendback-3.md`)
1. **Fixed — added** `ChatLayout.panels.test.tsx` · `showing with focus on Show moves it to Hide, not to the page body`: Hide, wait for Show to hold focus, chord on Show, expect shown and Hide focused. Run against the built code, the other 20 tests in the file pass and this one fails: `expect(element).toHaveFocus()` — Expected `<button aria-label="Hide sidebar">`, Received `<body>`. It fails a build whose chord-show doesn't move focus off the unmounting Show button.
2. **Sent back to the plan-writer** (`reviews/test-writer-sendback-3.md`): it needs decision 10/15 settled. `ChannelView.panels.test.tsx` · `a hidden sidebar leaves the right column its full width` is left as it is until then; under (a) it changes to 624px and gains an 800px case (424px, `aria-valuemax` 424).

## Review responses (round 3, continued — decision 10 settled as option (a))
2. **Done** — `ChannelView.panels.test.tsx`: `a hidden sidebar leaves the right column its full width` is now `…all but the Show inset` (1000 wide → `624px`), and `a hidden sidebar still keeps the pane at 20rem` is added (800 wide → `424px`, "Resize panel" `aria-valuemax` 424; then 1100 wide → `640px`). Both fail a build that ignores the inset (480 / 640) and the second fails one that subtracts it while the sidebar shows or when the width already fits. Against the round-1 build the first would read 640px and the second 480px, per the plan. These files fail to load at red (`../stores/layout` missing) or were not rerun here — this pass had no shell to run them in; the code-writer's build exists, so the test-reviewer's run is their first.

## Not run, and why
The seven load-failing files, and the whole BDD journey. They can't run at red. Open risks the reviewer's sketch will show: (1) `ChannelView.panels` and `ChatLayout.panels` depend on the shell's real queries all settling — I wait for the headings and the 25 ms settles, not on fixed counts; (2) `refuseStorage` spies on `Storage.prototype`, which `sessionStorage` shares — nothing in these shells reads it; (3) the Escape-mid-drag test dispatches on `document.body`; a build listening on `window` in the capture phase is reached either way.
