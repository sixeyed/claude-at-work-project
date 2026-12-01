# Test review — gh-17, round 4: approved

This round gates the code-reviewer's send-back: `clean_awareness` raises `OverflowError` on a cursor coordinate that is an integer too large for a float, where decision 9 says it drops. The writer added two red cases and one positive guard. They fail for the reason the send-back gives, and they would pass against the fix it names.

## Responses checked
| Earlier finding | Writer's response | Outcome |
|---|---|---|
| Send-back: no test for a huge-int coordinate | Added `x` = 10**400 and `y` = -(10**400) cases to `test_a_payload_of_the_wrong_shape_is_dropped`, each with the other input valid. Added `test_a_huge_integer_that_fits_a_float_is_kept` (10**300). | **Resolved.** |

## What ran
- `uv run pytest src/services/canvas/tests/unit/test_presence.py -q`: 2 failed, 33 passed.
  - Both failures are the new cases, `[x an int too large for a float]` and `[y an int too large for a float]`. Each fails with `OverflowError: int too large to convert to float` at `presence.py:39`. That is the behaviour missing, not a setup fault.
  - The 10**300 test passes today, as the report says. It is a positive guard that was never red by design.
- `git status --short`: empty, so there are no leftovers.
- No sketch. The fix is one `try/except OverflowError` in a pure function. Reading the cases against it:
  - 10**400 and -(10**400): `_is_coordinate` returns False, so the payload is dropped.
  - 10**300: no exception, `isfinite` is True, so the state is kept with the exact int.
  - Each input is flipped alone, and the wrong build "drops every big int" fails the 10**300 test.

## Findings
None.

## Left for later stages
- Everything from rounds 2 and 3 still stands.

## Checked and sound
- Both signs and both axes are covered.
- The positive half is in place.
- No existing assertion changed. The diff only adds.
