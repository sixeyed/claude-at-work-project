# Test report

Written by `scripts/test.sh` after every layer it runs, so an edit by hand is lost. Revision `6406e26b2f28-dirty`.

## Layers

| Layer | Result | Passed | Failed | Skipped | Revision |
|---|---|--:|--:|--:|---|
| Lint | ⚪ not run | | | | |
| Unit | ❌ failed | 3748 | 1 | 11 | `6406e26b2f28-dirty` |
| Integration | ⚪ not run | | | | |
| End-to-end | ⚪ not run | | | | |

## Failures

### Unit · frontend · `src/App.narrow.test.tsx::the drawer > creating a channel from + closes the dialog and the drawer, opens the channel, focus on ☰`

```text
expected '/' to be '/c/0199a000-0000-7000-8000-00000000c0…' // Object.is equality
```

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
| testkit | ✅ 235 passed | — |
| worker | ✅ 19 passed | — |
| frontend | ❌ 1 of 1628 failed | — |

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
