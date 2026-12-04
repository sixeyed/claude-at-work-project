# Green — gh-41, round 1

Built every GREEN task (5–8) and the record (Task 9). The whole Vitest suite passes (1399), typecheck, lint and build
are clean, and the e2e layer passes (35, the new `panels` journey included). The one red anywhere is four
`test_cloudflare_script.py` tests in the Python unit layer, which this branch doesn't touch.

## Baseline
Before any change the 16 runnable new tests failed as `02-red-tests.md` says and the 7 files failed to load on their
missing modules; the 1299 existing tests passed. Typecheck showed the ten `TS2307` errors the report lists. No
difference.

## Built
| Task | Files | Tests now | Notes |
|---|---|---|---|
| 5 | `lib/layout/panels.ts`, `keys.ts`, `usePanelWidths.ts`, `stores/layout.ts`, `features/channels/sidebarDot.ts` | Task 1's four files pass | `fitPanels` floors; `reach('right')` uses the fitted sidebar |
| 6 | `components/ResizeHandle.tsx`, `icons.tsx` (`SidebarIcon`), `index.css` | `ResizeHandle.test`, `designSystem.test` pass | drag state in refs; unmount cleanup runs once (the `[cancelDrag]` dep is a stable `useCallback`) |
| 7 | `ChatLayout.tsx`, `ChannelView.tsx`, `ShowSidebarButton.tsx`, `ThreadPanel.tsx`, `MemberPanel.tsx` | both `*.panels` files and `ChatLayout.sidebar` pass | see Departures |
| 8 | `MessageList.tsx`, `MessageComposer.tsx`, `ThreadComposer.tsx`, `ThreadPanel.tsx` | the three `*.keys` files pass | `scrollerRef`/`pageScroller` as planned |
| 9 | docs 06 (§3, Threads, §4), 07 (D57), 08, `00-scenario-vocabulary.md` §42 | — | sweep: no stale `w-80`, `16rem_1fr`, `20rem wide` left |

## What ran
- `npm --prefix src/frontend test` (whole): 126 files, **1399 passed**, 0 failed (baseline 1299 + the new tests).
- `npm --prefix src/frontend run typecheck`: clean. `run lint`: clean. `run build`: built.
- `scripts/test.sh lint unit`: lint passed; Python unit **1733 passed, 4 failed** — `testkit/tests/unit/test_cloudflare_script.py`
  (`test_the_sweep_…`). Rerun alone: the same 4 fail. Not touched by this branch; date-dependent fixtures (today is 2026-12-04).
  The run stopped after pytest, so the report's Unit row has the pytest counts only; the Vitest figure above is from the direct run.
- `scripts/test.sh e2e` (whole layer, once): **35 passed**, 0 failed — `panels.feature` green first time.
- `python3 .claude/hooks/checks/conventions.py` over every changed source file: no findings. `.claude/hooks/security.sh`: clean.
- Not rerun after the last edit: nothing — the last code change preceded the e2e run; only Markdown changed since.

## Beyond the tests
- Doc-comments on `MessageList.tsx`, `ThreadPanel.tsx` (page keys and focus), `ResizeHandle.tsx`, `stores/layout.ts`.
- Decision 12a: `ChatLayout` unmounts the sidebar handle while hidden; `ChannelView` mounts one handle slot for thread and members.
- Decision 14: the sidebar handle `absolute inset-y-0 left-[calc(100%-2px)]`; the right one `style={{ right: width − 44 }}`.
- Decision 16: the chord sets `focusAfterToggle` only when hiding with focus in the aside.
- Decision 18: `ShowSidebarButton` reads `useMentionCount`, `useChannels`, `readingChannelId`.
- Decision 22: `pageList(…, mentions.open)` in both composers.

## Departures from the plan
Also in the plan's *Found while building*.
1. The sidebar handle sits between `<nav>` and `<UserPanel>`, because `ChatLayout.sidebar.test.tsx:105` (unchanged) requires the user panel last.
2. Narrow→wide focus uses an `onFocus`/`onBlur` flag, not `contains(activeElement)` (Close is already gone in that commit).
3. Show sidebar is `fixed`, not `absolute` in `<main>`, so scrolling pages keep it visible.
4. `setRightColumn` in a layout effect.

## Picked up from earlier reviews
- plan-reviewer-2: unmount-cancel effect runs only on unmount — done and tested by two tests; Show button in view in a scrolling main — `fixed` (departure 3).
- test-reviewer-2 *Left for later*: handle placement and the focus flag — departures 1 and 2; unmount-cancel — as above; Alt/`repeat` pinned in `keys.test` only — built in `isSidebarChord`; BDD drag unrun until now — ran green.

## Review responses (round 2)
1. Fixed — `onChord` sets `focusAfterToggle = 'hide'` when showing with focus on Show (`ChatLayout.tsx`); doc 06 *Hiding* names both cases. Test: `ChatLayout.panels` chord-from-Show.
2. Fixed — `usePanelWidths` fits against `innerWidth − 56` while hidden (`SHOW_INSET`, commented); doc 06 *Fit* and D57 say so. Tests: the two round-3 `ChannelView.panels` rows.

Rerun after the fixes: whole Vitest **1401 passed**, typecheck, lint clean; `scripts/test.sh lint unit`: lint passed, Python unit 1732 passed, **5 failed** (cloudflare/preview script tests, untouched by this branch — one more than before, `test_preview_script.py`, same date/environment class); `scripts/test.sh e2e`: passed. Conventions check: no findings.

## Left for the human
- A first real run by hand (nothing in jsdom draws a scrollbar or a ring): at 1280 drag both edges, hide with the button and Ctrl+\, reload; at 1000 and at 600 and back; where scrollbars are drawn, drag the sidebar `<nav>`'s and the message list's scrollbars and click Channels `+` — none should start a resize (decision 14); a press in the first 42px of `<main>` or the right column starts a drag (recorded cost); the Show button's paper dot on the paper button; the canvas following a hidden sidebar on `/d`; that Chrome, Firefox and Safari bind neither chord.
- The four `test_cloudflare_script.py` failures.
