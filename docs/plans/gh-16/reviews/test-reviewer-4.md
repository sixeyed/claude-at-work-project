# Test review — gh-16, round 4: approved

This round gates the code-reviewer's send-back: a red test for `load_state` losing a concurrent fold's rows. The test was added, it fails against the current code for the reason the send-back gave, and the other eight tests in the file pass.

## Responses checked

| Send-back finding | Response | Outcome |
|---|---|---|
| 1. `load_state` reads the snapshot, then the log, in two statements. A fold that commits between them drops its rows. | `test_a_state_read_across_a_concurrent_fold_keeps_every_update` was added to `test_snapshots.py` beside the fold-and-append test. | **Resolved.** The test is as proposed. |

## What ran

- `uv run pytest ../../../src/services/canvas/tests/integration/test_snapshots.py` → 8 passed, 1 failed. The failure is the new test: `AssertionError: assert {} == {'a': 1, 'b': 1, 'c': 1}`. This is the red the send-back observed. It is the assertion on the behaviour, not a setup or import error.
- No sketch. The probe in the send-back already ran a log-first build, and that is the fix named.

## Findings

None.

## Reasoning on the test

- **The race is forced, not hoped for.** The folding session takes ACCESS EXCLUSIVE on `document_updates`. The reader starts and, in the current order, reads the snapshot (none yet) and then blocks on the log. The `assert not reader.done()` proves it is held mid-way. The fold commits and the reader's log read then sees an empty table, so the result is `{}`.
- **Wrong build it fails:** snapshot first, log second, as separate statements. It would also fail a build that reads the snapshot before taking a lock and then waits.
- **A log-first fix passes.** The reader blocks on the log and the fold commits. The log read returns no rows, and the snapshot read that follows sees the folded state, so the result is `{a, b, c}`. A single REPEATABLE READ transaction whose snapshot is taken before the lock wait also passes. A transaction whose snapshot is taken after the wait would not, and the send-back already says so.
- **Harness check.** `load_state` returns `(bytes | None, list[bytes])`, and `fold` returns a `Folded` with a `.state` field. The test uses both correctly. The 1 s sleep only makes sure the reader is already blocked, so a slow machine can't make it pass, and the 5 s `wait_for` only bounds a hang.

## Left for later stages

- Carried from round 1: the Compose ping override and the `.env.example` lines are untested config.
- Note for the code-writer: a build that reads the log first must keep the docstring and doc 03 §5 note the send-back asks for.

## Checked and sound

- Rounds 1 to 3 stand. The only test file changed since is `test_snapshots.py`, which gained this test, and no existing test in it was changed or loosened.
