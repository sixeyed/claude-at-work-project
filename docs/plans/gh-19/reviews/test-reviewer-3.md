# Test review — gh-19, round 3: approved

The send-back's one fault is fixed: `does not pull to the bottom when a message arrives during the highlight` now calls `serveHistory()` before `renderList`, so the mount refetch succeeds and the jump is no longer ended by a failed query. Nothing else changed in the test file, and the fix matches the send-back's own proposal.

## Responses checked
| Earlier finding | Writer's response | Outcome |
|---|---|---|
| code-writer-sendback-3: test never serves history, mount refetch fails, jump ends | `serveHistory()` added at line 480, before `cachedLatest()`/`renderList` | resolved |

## What ran
- `npm --prefix src/frontend test -- src/features/channels/MessageList.jump.test.tsx` → 1 file, 16 of 16 passed against the built code (the test was failing before the fix, per the send-back).
- No sketch: the code is built, and the change only adds the same setup call that the sibling tests (`a link to a message already loaded…`, `waits for a refetch in flight…`) use.

## Findings
None.

## Left for later stages
None new.

## Checked and sound
- The test still pins its behaviour. A build that pulled the reader to the bottom on a new message during the highlight would write `scrollTop` 1200, not 700, and would fail the assertion. It also asserts `scrolledTo(spy)` equals `[target]`, so only the one jump scroll is allowed.
- The fix changes no assertion and weakens no existing test. The diff is one added line.
- The report's *Review responses (round 3)* matches the tree.
