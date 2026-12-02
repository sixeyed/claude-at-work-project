# Test review — gh-19, round 4: approved

This is a rework pass gating the code-reviewer's send-back. The two new tests fail against the current code for the reason the send-back gives, and both go green against the one-line fix. Nothing else in the two files changed.

## Responses checked
| Send-back item | Test as written | Outcome |
|---|---|---|
| `.window`: sending from the middle of a window must land on the newest message | `sending from the middle of a window returns to the present with the newest message in view` (`MessageList.window.test.tsx:407`). The reader is at 300 and the present is held 300 ms. It asserts "sent from the window" is shown and **Jump to latest** is gone, then `scrollTop` 1200 on the new scroller. | resolved |
| `.jump`: a missing link followed on a scrolled list must open at the newest | `a missing link followed on a scrolled list opens at the present, at the newest` (`MessageList.jump.test.tsx:341`). The reader is at 300, `around` answers 404, the present is held. It asserts the `status` notice (positive half), then `scrollTop` 1200 on the new scroller. | resolved |

## What ran
- `npm --prefix src/frontend test -- …MessageList.jump.test.tsx …MessageList.window.test.tsx` against the current code: 2 failed, 28 passed.
  - Both new tests fail with `expected +0 to be 1200`, matching the red report and the send-back.
  - The other 28 existing tests in the two files pass, so no existing assertion was weakened.
- Sketch, correct build: `.claude/delivery/sketch.sh frontend`, then `wasAtBottom.current = true` as the first line of `returnToPresent`. The same two files gave 30 of 30 passed.
- Sketch, wrong build: the current code sets the flag only in `onJumpToLatest`. This is the red run above, so both tests catch it.
- `sketch.sh clean` was run.

## Coverage
Both tests the send-back asked for are present. The positive half sits in each: the notice, and the confirmed message with the jump button gone. The held present makes the scroller remount, which is what the fault needs.

## Findings
None.

## Left for later stages
- Minor, for the code-writer: once `returnToPresent` sets `wasAtBottom.current = true`, the same line in `onJumpToLatest` is redundant and may go.

## Checked and sound
- Red for the right reason: the assertion on the new behaviour fails, not a load or setup error.
- The new tests hold a 300 ms deferred present, as the send-back probes did. A build that reads the scroll position before the remount cannot pass.
- The report (`02-red-tests.md` lines 200–201) matches the observed red.
- Only the two test files and the report changed since the send-back.
