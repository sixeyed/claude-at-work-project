# Code review — gh-41, round 2: approved

Both round-1 findings are fixed in the code. Each is now pinned by a red-then-green test that the test pair wrote and the
test-reviewer gated (round 3). The plan, doc 06 and D57 say what the code does. Vitest (1401), typecheck, lint and build
are clean, and the e2e layer passed at this tree's revision. No critical or major finding is open.

## Responses checked
| Earlier finding | Writer's response | Outcome |
|---|---|---|
| 1 · chord from Show drops focus to `<body>` | `onChord` sets `focusAfterToggle = 'hide'` when showing with focus on Show; doc 06 *Hiding* names both cases | **resolved.** `ChatLayout.tsx:156-157`. The existing effect (`:141`) focuses Hide once `!sidebarHidden`. Pinned by `ChatLayout.panels` · `showing with focus on Show moves it to Hide…`. Decision 16 and Task 7 were updated to match |
| 2 · hidden sidebar's `pl-14` not counted in the fit | `usePanelWidths` fits and reaches against `innerWidth − 56` while hidden (`SHOW_INSET`, commented); doc 06 *Fit* and D57 say so | **resolved.** Option (a), as the revised decision 10 and Task 5 give it. Both `fitPanels` and `reach` get the same reduced `Fit`, so `aria-valuemax` follows. Pinned by the two round-3 `ChannelView.panels` rows (624px at 1000; 424px / `aria-valuemax` 424 at 800; 640px at 1100) |

## What ran
- `npm --prefix src/frontend test`: 126 files, **1401 passed** (round 1's 1399 plus the two new rows). `run typecheck`: clean.
  `run lint`: clean. `run build`: built (the usual chunk-size warning only).
- `python3 .claude/hooks/checks/conventions.py` on `ChatLayout.tsx` and `usePanelWidths.ts`: no findings.
- `git diff --name-only de45fc0 HEAD`: two source files (`ChatLayout.tsx`, `usePanelWidths.ts`), two docs, the green
  report, the test report and `run/`. `docs/test-report.md` shows Lint ✅, Unit ❌ 1732/5 and End-to-end ✅ **35 passed**,
  all at `de45fc0934c3-dirty`. That is the base with exactly these changes, so every layer the plan's Task 10 names
  (`lint unit`, `e2e`) ran on this tree's inputs, and the *Resizable, hideable panels* journey is among the 35.
- The Unit failures: `git diff --name-only 92baed4 HEAD -- scripts src/services` is empty, so the branch can't reach them.
  `uv run pytest …/test_preview_script.py …/test_cloudflare_script.py`: **4 failed, 76 passed**. These are the same
  four `test_cloudflare_script.py` sweep tests as round 1. The new fifth, `test_preview_script.py::test_a_tunnel_that_prints_no_url…`,
  **passed** on rerun here, so it is flaky.
- No sketch or mutant. This is a rework pass, and both changes are pinned by gated red tests. I checked the one wrong
  build that matters for finding 2 by reading: subtracting the inset while the sidebar **shows** is caught by
  `a narrow window shrinks the right column first…`. At 384/640 and 1000 wide it expects 296px, and an always-on inset
  gives 240.

## Findings
None.

## Unpinned
- Narrow: `usePanelWidths` subtracts the inset whenever `sidebarHidden`, narrow included. Narrow uses neither width nor
  handle (`ChatLayout.tsx:433` adds `pl-14` only on the wide branch), so this changes nothing a user sees. I checked it by
  reading only.
- Round 1's unpinned items still stand, since nothing touched them: the right handle's `right − 44`, `shrink-0` on both
  panels, the handle offsets, `touch-none`, and Show not taking focus on a load where the sidebar was stored hidden.

## Left for the human
- `docs/test-report.md`'s Unit row is red on five Python script tests that this branch doesn't touch. Four
  (`test_cloudflare_script.py`) fail on every run. The fifth (`test_preview_script.py`) passed on rerun, so it is flaky.
  The Vitest figure isn't in that row: the run stops after pytest.
- Round 1's minor, still unverified: Ctrl/Cmd+\ while a sidebar-owned `Dialog` is open hides the aside behind it, and
  focus return on close drops to `<body>`. Worth a look on the preview.
- First real run, as the green report lists: drag zones and scrollbars, the paper dot, `/d` following a hidden sidebar,
  the chords in Chrome, Firefox and Safari. Also new this round: hide the sidebar at about 800–1000 wide with a channel's
  members open, and check that the pane keeps 20rem beside the Show button.

## Checked and sound
- Chord focus branch: only when showing, and only when Show holds focus. A chord from a textarea still keeps focus there
  (`keeps focus where it is…`, green).
- `SHOW_INSET` changes only the `windowWidth` given to `Fit`. Saved widths are untouched, so a wider window restores
  640px (round-3 positive half).
- Decision 10, decision 16, Task 3/5/7/9 rows, doc 06 *Fit* and *Hiding*, and D57 all match the code.
- No test, helper or fixture was touched by the writer. Nothing outside the plan's file map changed.
