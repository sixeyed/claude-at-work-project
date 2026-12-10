# Test review — gh-59, round 2: approved

The one open finding from round 1 (the unread-divider test unstable against a correct build) is fixed at its cause. The divider test now reaches its assertion on the new behaviour and fails there. Nothing else changed, so round 1's coverage and sketch results stand.

## Responses checked
| Earlier finding | Writer's response | Outcome |
|---|---|---|
| 1. Divider test failed against a correct build in full-file runs | `aMessage` ids are random and the divider picks the first message after the marker by id order, so "unread" sometimes sorted before "read" and no divider drew. The test now gives the two messages `messageIdAt(1)` and `messageIdAt(2)`, as `MessageList.divider.test.tsx` does | **Resolved.** The cause fits my round-1 symptoms: the test passed when run alone and in some runs, and failed in others. A 50 ms delay didn't help and attention changes didn't help. I read the test: `read` has id `messageIdAt(1)` and `unread` has `messageIdAt(2)`, so the order is fixed. `renderList(read.id)` sets the marker. `messageIdAt` exists in `test/factories.ts` and returns ordered UUIDs. I did not re-sketch a correct build. Against it the test is deterministic by construction, and the earlier green was the unlucky-order case. |

## What ran
- `npm --prefix src/frontend test -- src/features/channels/MessageList.growth.test.tsx`: 10 failed, 0 passed. The divider test now fails at line 206, `expect(resizeObserved()).toContain(divider)` with `expected [] to include <div role="separator" …>`. So `findByRole('separator', { name: 'New messages' })` at line 202 found the divider and the test reached the observer assertion, which is the plan's expected red. The other nine fail as in round 1 (`expected [] to include <article>`, `800 to be 1400`, `500 to be 1100`, `[] to equal [1040]`, `390 to be 980`, `50 to be 640`).
- Not rerun: the other five files and the typecheck. The response says the fix touched only this test, and the round-1 results cover the rest. I did not re-sketch.

## Findings
None new.

## Left for later stages
- The window test *a detached window…* uses real timers (`sleep(2100)`). That is about 2.2 s of wall time and could be flaky if the suite is loaded. Minor.
- `ThreadPanel` drops a scroll to the top that arrives during a refetch (plan-reviewer 3). Only a later scroll loads. The code-writer may mirror `olderWanted`.
- Plan decisions 9, 16 and 18 are **assumed** and accepted as recorded.
- The writer ran the growth file once after the fix and did not repeat it. The cause is deterministic, so I treat that as sufficient. The code-writer should still watch that test on its first green runs.

## Checked and sound
- Red for the right reason: the divider test fails on the new behaviour, not on setup.
- Round 1's sketch results (87 of 87 green against a correct build, and each wrong build caught) are unaffected by this change.
- No production code, no existing assertion changed, and the report's Review responses section matches the tree.
