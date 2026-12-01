# Test review — gh-17, round 2: approved

Both critical findings from round 1 are fixed. Finding 3 was minor and is left for later stages. I raised nothing new. This was a rework pass, so I read the changes and ran what they touch. I didn't rerun the sketches, because nothing they cover changed.

## Responses checked
| Earlier finding | Writer's response | Outcome |
|---|---|---|
| 1. Two Canvas tests read `sid` after `close()` | Both build the `peer_left` expectation before `close()`. They also assert `connectionId` is non-empty. | **Resolved.** Read in `test_presence.py`: `left` is built at line 301 and `close()` is at 303. `gone` is built at line 339 and `close()` is at 341. `connectionId` is non-empty before the close, so the expectation is a real sid, and a correct build relaying the real sid matches it. A build that sent `None` or a forged id fails the equality. |
| 2. Seven-person header test read names before the directory loaded | It awaits `Person p2` first, then `2 more`, then the names. | **Resolved.** Read in `PresenceBar.test.tsx` lines 150-161. `Person p2` is the fifth entry shown, so awaiting it means the directory has landed. The remaining assertions are unchanged, so the cut-off is still pinned. |
| 3. Cursor colour not asserted (minor) | Left for the code-reviewer. | **Let go.** The plan leaves the cursor's DOM open. |

## What ran
- `uv run pytest src/services/canvas/tests/integration/test_presence.py -q -x`: the first test failed with `socketio.exceptions.TimeoutError` at its first positive read. This is the planned red and matches the report. I stopped at the first failure (`-x`), so it is one test, not all 18. The report and my round-1 runs say 18.
- I did not rerun the Vitest or unit runs. The only change there was the reordering of awaits in one test, and its file fails at import, as in round 1.
- No sketch this round. In round 1 a sketch of the correct build passed both fixed tests' logic except for the `sid` read, which is now corrected. The `.sid` fix is read-verified, not sketched, and is labelled so.
- `git status --short` is empty, so there are no leftovers.

## Findings
None new.

## Left for later stages
- **Cursor colour** (round-1 finding 3, minor): code-reviewer. Check that cursors use `colourFor(userId)`.
- **Departure 1** (shared BDD steps in `steps/conftest.py`): accepted in round 1. The code-writer must not move them back.
- **Held-ack editor test** asserts exactly one send after the ack, as decisions 28 and 32 say.
- **Touch and `pointercancel`**, **re-render cost** and **no `@acked`**: the code-reviewer's, as left by plan-reviewer-2.
- The assumed plan rows are built as recorded. They are for the human at the end.

## Checked and sound
Everything listed as sound in round 1 still stands. The only files changed in this round are the two fixed tests, and the report's Review responses match what I read.
