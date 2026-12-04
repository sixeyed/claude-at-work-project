# Test review — gh-40, round 2: approved

Both round-1 majors are fixed in `DesignView.share.test.tsx` and nothing else changed. All 25 tests in the file still fail at red for the planned reason. The checks for the earlier sketch-verified claims were read, not re-sketched, because the change can't reach the other files.

## Responses checked
| Earlier finding | Writer's response | Outcome |
|---|---|---|
| 1. Five-second ack unreachable with `useMutation` | Extra `await advance(10)` after the `advance(1)` that crosses 5000, with a comment; the 4999 side is unchanged | Resolved. The added line is in the diff. It is the same fix I showed in round 1 to turn the `useMutation` sketch green; the 4999 half still pins nothing shows early. |
| 2. Reopen after a rename not pinned | New test: open, choose `#general`, edit the text, Close, `setQueryData` rename, reopen. It expects `Renamed <link>` and no radio checked. | Resolved. A name captured at first open fails the value; a kept draft fails the value; a kept channel fails the `not.toBeChecked` pair (`#general` and `Grace Hopper`). It uses the same helpers as the existing rename test, and `radioNamed` awaits the list. |
| Minor: Close during flight | The in-flight test clicks Close and expects the dialog to stay | Resolved. A build that guards only Escape now fails. Backdrop is still uncovered, which is minor. |

## What ran
- `npm --prefix src/frontend test -- src/features/canvas/DesignView.share.test.tsx`: 25 of 25 fail, each with `Unable to find role="button" and name "Share"` or `"Copy link"`. That matches the report. The count is up from 24 by the one new test.
- `git show 9824707 --stat`: round 2 touched only that test file, the red report and run state. No other test or production file changed.
- No sketch this round. The change is two additions to one file. The round-1 sketches already showed the ack fix mechanism (a build with `useMutation` passed once 10 ms more were advanced). The reopen test's wrong builds are reasoned above from its assertions.

## Findings
None new.

## Left for later stages
- Minor, tests: backdrop click during a send is not covered. It shares `onClose` with Close and Escape, which are both pinned.
- Carried from round 1 for the code-writer: `initialFocus` on **Find a channel**; a same-tick ref guard, not `isPending` alone; the `connected` check before `emitSend`; the form mounted only while open, so a reopen starts afresh.
- Unverified until the code-writer: the new reopen test and the 10 ms advance have not run against a real build. The `useMutation` path is the one I saw in round 1.

## Checked and sound
- The earlier round-1 checks stand, because no other file changed. All the new Vitest tests that can run fail on the missing behaviour, and the four pure files fail at import by design. Typecheck is unchanged: the four TS2307 errors.
- Existing assertions are not weakened. Round 2 only adds lines.
