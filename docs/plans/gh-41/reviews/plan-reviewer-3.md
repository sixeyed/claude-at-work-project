# Plan review — gh-41, round 3: approved

This is a rework pass after the code-reviewer's send-back, passed on by the test-writer. The
plan now settles both points. Decision 10 counts the hidden sidebar's 56px Show inset (option
(a)). Decision 16 adds the chord pressed from Show. Each change has a row in Task 3 that a
wrong build fails, a GREEN step and a record line. I checked the numbers against the real
`fitPanels`/`reach`. Nothing beside the change is broken, and no critical or major finding is open.

## Responses checked

| Earlier finding | Writer's response | Outcome |
|---|---|---|
| Send-back 2: a hidden sidebar's `pl-14` inset isn't counted, so the pane falls to 264px (major) | Decision 10, **assumed**: while the sidebar is hidden, `usePanelWidths` passes `windowWidth − 56` (`SHOW_INSET`) to both `fitPanels` and `reach`, and those two are unchanged. The alternative and the reason are recorded (dropping the inset reverses decision 15). Task 5 has the hook change. Task 3 renames `…its full width` to `…all but the Show inset` and expects 624px, and adds `a hidden sidebar still keeps the pane at 20rem`: 424px with `aria-valuemax` 424 at 800 wide, and 640px at 1100 wide as the positive case. Task 9 adds the line to doc 06 *Fit* and D57 | **resolved.** I checked `lib/layout/panels.ts:57-81`. `reach` computes `room = floor(windowWidth) − 320`, and the right column's max is `room` minus the shown sidebar, which is 0 when hidden. So 944−320 gives **624**, 744−320 gives **424**, and 1044−320 gives 724, which is ≥ 640, so **640**. The positive case proves the new test is not a blanket cap. `usePanelWidths.ts:21-29` is the one place that builds the `Fit`, so the change has one site. The old test at `ChannelView.panels.test.tsx:175` expects 640px and is red against the round-1 build, as the plan says |
| Send-back 1: the chord pressed from Show drops focus to `<body>` (major, handled by the test pair) | Decision 16 now names it: showing while focus is on Show puts focus on Hide. The Task 3 table carries the test the test-writer already wrote. Task 7's focus step adds the branch. Task 9 adds the line to doc 06 *Hiding* | **resolved.** The test is at `ChatLayout.panels.test.tsx:251-262` and matches the row. The existing `focusAfterToggle === 'hide'` effect (`ChatLayout.tsx:140-143`) is what the branch needs to set, as the send-back says |

## Findings

### 1. One test's claim leans on a neighbouring test — minor
**Where:** Task 3, the row for `a hidden sidebar still keeps the pane at 20rem` · **Checked:** Task 3's row table.
The row says it "fails a build that … subtracts it while shown". The test itself only runs with
the sidebar hidden. The case where the sidebar shows is caught by the existing `a narrow window
shrinks the right column first…`: sidebar 384, window 1000, member panel 296. A build that
always subtracts 56 would give 240 there. Taken together the tests pin the claim, so this only
affects the wording.

### 2. Over length — minor (carried)
**Where:** whole plan · **Checked:** `wc -l` gives 667 lines. *Review responses* starts at line 648,
so the plan itself is 647 lines, against the workflow's limit of 600. This round's 30 lines
all answer the send-back.

## Left for later stages

- **Test-writer:** change `ChannelView.panels.test.tsx:175` to expect 624px, under its new name. Add
  the 800/1100 case with `aria-valuemax` read from "Resize panel". Both are red against the
  current build: 640px, then 480px and 480.
- **Code-writer:** comment `SHOW_INSET` as `<main>`'s `pl-14` in `ChatLayout.tsx:430`, so the two
  can't drift apart. Then rerun `lint unit` and `e2e`, as the round-3 note in *How this plan runs* says.
- **For the human — assumptions:** decision 10 now also assumes that the Show inset counts as
  taken room. Decision 16 now also assumes the chord-from-Show case. Everything earlier is carried
  over from rounds 1 and 2.
- Carried from round 2: the cost of decision 14's target for acceptance, and the code-writer's
  note on the unmount-only cancel effect.

## Checked and sound

- The only plan diff since the send-back (`git diff 462eae7 484a3e1`) is decisions 10 and 16,
  the round-3 note, two Task 3 rows plus one renamed row, Task 5, Task 7, Task 9 and the
  responses. Untouched sections were not reviewed again.
- RED comes before GREEN for round 3: the test-writer, then the test-reviewer gate, then the
  code-writer. The plan has no commit step, and every file it names is in its stage's scope
  (`ChannelView.panels.test.tsx` for the test pair; `usePanelWidths.ts`, `ChatLayout.tsx` and the
  docs for the code-writer).
- Narrow layouts are not affected. The inset applies only to the inline widths when wide. Narrow
  keeps the full-screen right column, which has no inline width.
