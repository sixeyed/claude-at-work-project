# Test report

Written by `scripts/test.sh` after every layer it runs, so an edit by hand is lost. Revision `b8a1ebb9dce3-dirty`.

## Layers

| Layer | Result | Passed | Failed | Skipped | Revision |
|---|---|--:|--:|--:|---|
| Lint | ✅ passed | | | | `b8a1ebb9dce3-dirty` |
| Unit | ✅ passed | 2985 | 0 | 0 | `b8a1ebb9dce3-dirty` |
| Integration | ⚪ not run | | | | |
| End-to-end | ⚪ not run | | | | |

## Failures

None.

## Journeys

No journeys recorded.

## By service

| Service | Unit | Integration |
|---|---|---|
| asset | ✅ 39 passed | — |
| auth | ✅ 116 passed | — |
| canvas | ✅ 72 passed | — |
| messaging | ✅ 230 passed | — |
| other | ✅ 971 passed | — |
| shared | ✅ 107 passed | — |
| testkit | ✅ 183 passed | — |
| worker | ✅ 19 passed | — |
| frontend | ✅ 1248 passed | — |

## Coverage

Unit tests only.

| Package | Lines | Branches |
|---|---|---|
| asset | `██████░░░░` 66% | `█████░░░░░` 54% |
| auth | `██████░░░░` 62% | `██░░░░░░░░` 23% |
| canvas | `██████░░░░` 62% | `████░░░░░░` 40% |
| contracts | `██████████` 100% | — |
| messaging | `█████░░░░░` 57% | `███░░░░░░░` 36% |
| shared | `█████████░` 90% | `███████░░░` 76% |
| worker | `██████░░░░` 65% | `███░░░░░░░` 30% |
| frontend | `█████████░` 95% | `████████░░` 88% |
