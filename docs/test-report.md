# Test report

Written by `scripts/test.sh` after every layer it runs, so an edit by hand is lost. Revision `0abe774ba9b1-dirty`.

## Layers

| Layer | Result | Passed | Failed | Skipped | Revision |
|---|---|--:|--:|--:|---|
| Lint | ⚪ not run | | | | |
| Unit | ✅ passed | 3787 | 0 | 11 | `0abe774ba9b1-dirty` |
| Integration | ⚪ not run | | | | |
| End-to-end | ⚪ not run | | | | |

## Failures

None.

## Journeys

No journeys recorded.

## By service

| Service | Unit | Integration |
|---|---|---|
| asset | ✅ 41 passed | — |
| auth | ✅ 125 passed | — |
| canvas | ✅ 74 passed | — |
| messaging | ✅ 232 passed | — |
| other | ✅ 1277 passed, 11 skipped | — |
| shared | ✅ 118 passed | — |
| testkit | ✅ 273 passed | — |
| worker | ✅ 19 passed | — |
| frontend | ✅ 1628 passed | — |

## Coverage

Unit tests only.

| Package | Lines | Branches |
|---|---|---|
| asset | `██████░░░░` 66% | `█████░░░░░` 54% |
| auth | `██████░░░░` 62% | `██░░░░░░░░` 24% |
| canvas | `██████░░░░` 62% | `███░░░░░░░` 38% |
| contracts | `██████████` 100% | — |
| messaging | `█████░░░░░` 57% | `███░░░░░░░` 36% |
| shared | `█████████░` 92% | `████████░░` 82% |
| worker | `██████░░░░` 65% | `███░░░░░░░` 30% |
| frontend | `█████████░` 95% | `████████░░` 89% |
