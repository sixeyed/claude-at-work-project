# Test review — gh-18, round 3: approved

The round answers the code-reviewer's send-back with three new red tests, all failing for the reason the send-back gives. The positive half passes by design. No production code or existing assertion changed. No finding is open.

## Responses checked
| Send-back item | Test added | Outcome |
|---|---|---|
| 1. Non-date `after` crashes the chips (major) | `SearchPage.test.tsx` · `renders the page, and the server's 400, for an after the SPA did not write` ×2 | resolved: red with `RangeError: Invalid time value` at `formatFilterDate searchSyntax.ts:89`, and an empty body |
| 2. Second Enter adds a second history entry (major) | `SearchBox.test.tsx` · `a second Enter during the wait adds one history entry, not two` | resolved: red with `expected '/search' to be '/'` |
| Optional: years outside 1000–9999 | `test_search_filters.py` · six cases refused on the field, four accepted at the edges | resolved: six red with `DID NOT RAISE FilterError`, and the four positive cases green |

## What ran
- `git diff dde03e4 HEAD -- src/frontend src/services` shows only the three test files. Nothing else outside the plan dir changed.
- `npm --prefix src/frontend test -- src/features/search/SearchBox.test.tsx src/features/search/SearchPage.test.tsx` → 3 failed, 44 passed. The failures are the three tests above. The `RangeError` is also reported as an unhandled error, which goes with the missing guard.
- `uv run pytest src/services/messaging/tests/unit/test_search_filters.py -q` → 6 failed, 53 passed.
- No new sketch. The two Vitest tests are the send-back's own probes, which the code-reviewer ran green against its small fixes together with the 68 approved search tests. The Python test is a pure function of the parse and needs no sketch.

## Findings
None open.

## Left for later stages
- The chip text for an unparseable date is unpinned. The test asserts the 400 message and that the `after` param still goes out, so a fix that drops the value fails it.
- The 400 message for an out-of-range year is unpinned, only the field is. The code-writer chooses the wording.
- The year check is on the UTC year (`9999-12-31T23:59:59-01:00` is year 10000 in UTC), and `0001-01-01T00:00:00+01:00` must be refused before `_bound`'s conversion raises `OverflowError`. Both cases are in the test.

## Checked and sound
- A guard has its positive half: the `1000-01-01T00:00:00Z` and `9999-12-31T23:59:59Z` cases are accepted, so a blanket refusal fails.
- The history test fails any build that records its destination only after a commit. It is anchored on the location settling and a 30 ms sleep, then Back.
- Existing tests in the three files are untouched, and all still pass.
