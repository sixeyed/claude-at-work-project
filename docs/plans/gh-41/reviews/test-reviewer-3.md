# Test review — gh-41, round 3: approved

Rework pass after the code-reviewer's send-back. The three new or changed tests fail today against the built code for the
reasons the send-back gave, and go green against a sketch of the named fixes. A wrong build that subtracts the inset
unconditionally is red. No critical or major finding is open.

## Responses checked
| Send-back item | Writer's response | Outcome |
|---|---|---|
| 1. Chord-show with focus on Show drops focus to `<body>` | New `ChatLayout.panels` test `showing with focus on Show moves it to Hide, not to the page body`: Hide, wait for Show focus, chord on Show, expects shown and Hide focused. | **resolved.** Fails today with `Expected <button aria-label="Hide sidebar"> … Received <body>` (the report's own error). Green against the sketched fix. |
| 2. Hidden sidebar's 56px inset not counted | Plan decision 10 settled as (a). `…all but the Show inset` (1000 → 624px), and new `a hidden sidebar still keeps the pane at 20rem` (800 → 424px, `aria-valuemax` 424; then 1100 → 640px). | **resolved.** Both fail today with `expected '640px' to be '624px'` and `expected '480px' to be '424px'`, the values the report gives. Green against the sketched fix. |

## What ran
- `npm --prefix src/frontend test -- src/features/channels/ChatLayout.panels.test.tsx src/features/channels/ChannelView.panels.test.tsx`
  against the built code: 29 passed, 3 failed — exactly the three above, each on the new behaviour, not a setup error.
- Sketch, **correct** (`usePanelWidths` passes `windowWidth - (sidebarHidden ? 56 : 0)` into the `Fit`; chord-show with
  focus on Show sets `focusAfterToggle = 'hide'`), same two files: 32 passed.
- Sketch, **wrong build: inset subtracted whether or not the sidebar is hidden**, same two files: 3 failed (`a narrow
  window shrinks the right column first…`, `leaving the channel gives the sidebar its room back`, `an arrow at a reach the
  window set keeps the saved width`). The fit tests with the sidebar shown guard it; the new 1100px half guards the
  hidden case when the width already fits.
- `.claude/delivery/sketch.sh clean` run; `git status --short` is empty.

## Findings
None.

## Left for later stages
- The BDD journey is still unrun until the Compose stack exists (round 1's item); the code-writer runs it.
- The red report's body still says "round 1" and has no per-test row for the two changed tests; the Review responses
  sections cover them. Minor, not worth a round.

## Checked and sound
- Both new/changed tests assert the new behaviour and would fail the code as it stands, for the reason the send-back gives.
- Positive half present: the 1100px width shows the saved 640px, so a build that always subtracts the inset is red.
- Both tests pass against the plan's named fix, so neither can be unsatisfiable.
- No existing assertion removed or loosened; the changed `…all but the Show inset` test follows decision 10(a), which the
  plan records.
