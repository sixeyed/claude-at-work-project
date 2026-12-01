# Green — gh-18, round 1

Search takes `from`, `in`, `after` and `before` over the API (`q` optional with a filter), and the SPA's
box turns `from:@name`, `in:#channel`, `in:@name`, `after:` and `before:` into URL parameters, shows
chips and warnings, and keeps the filters in the URL. Every test and check is green, including the
journey's first run.

## Baseline
Not run before building: the red state was read from the red report and the two test reviews (their runs
agreed with it: 50 failed/11 passed unit, 24 failed integration, 21 failed + 23 passed Vitest). The tree
needed no repair. After the build the counts below are at or above the plan's baseline (Unit 2524,
Integration 703, E2E 31).

## Built
| Task | Files | Tests now | Notes |
|---|---|---|---|
| 5 Messaging | `messaging/search.py`, `routers/search.py` | unit 61 pass (`test_search_filters`, `test_search_query`); integration `test_search.py` 39 pass | `parse_filters`, `effective_channels`, `validate_query`, `candidate_query`, `FilterError`, `SearchFilters`; route aliases `from`/`in` |
| 6 Contract | `openapi/messaging.json`, `types/messaging.ts`, `lib/api/messaging.ts` | typecheck clean | `SearchFilters`, `searchMessages(token, q, filters, cursor?)` |
| 7 SPA | `searchSyntax.ts` (new), `SearchFilterChips.tsx` (new), `SearchPage.tsx`, `SearchBox.tsx`, `useSearch.ts`, `ChatLayout.tsx` | `src/features/search` 68 pass | |
| 8 Record | docs 02 §3.1/§3.1.6, 06 §5.4, register D52 + D8c note, vocabulary §40 | — | sweep for "q is required" / old message: no hits left |

## What ran
- `uv run pytest` messaging unit (2 files): 61 passed. Integration `test_search.py`: 39 passed.
- `npm --prefix src/frontend test`: **82 files, 1000 passed**. `typecheck`: clean. `lint`: clean. `build`: ok.
- `scripts/test.sh lint unit`: passed — pytest 1618 passed, Vitest 1000 passed.
- `scripts/test.sh e2e` (whole layer): **32 passed** (31 baseline + the new journey, first run, green).
- `scripts/test.sh integration` (run once; the plan names it): **728 passed**.
- `python3 .claude/hooks/checks/conventions.py` on the two changed Python files: no findings.
  `.claude/hooks/security.sh`: "Security pass clean". (It printed two `mktemp` messages from the
  sandbox; the summary was clean.)
- `docs/test-report.md` last written by the integration run, which carries the e2e result of the run before it.

## Beyond the tests
- Doc-comments on `search.py` (module docstring's three steps), the route, `SearchBox`, `SearchPage`,
  `useSearch`, `SearchFilterChips`, `searchSyntax`.
- Decision 29: `SearchBox.lookUpAgain` (one `refetchQueries` per key, `exact`, `cancelRefetch: false`; workspace
  checked after the wait via a ref). Miss signal: `hasUnresolvedLookups` (no date).
- Decision 24 (switch): `SearchPage` `filtersWorkspace` state, adopted only after the URL loses its filters.
- Decisions 17, 21, 23, 27: chips above results; `Search warnings`; labels; the no-words empty text.
- Decision 13: `_bound` truncates to the millisecond in UTC. Decision 12: count before dedupe.

## Departures from the plan
Also in the plan's *Found while building*.
1. `openapi/messaging.json` was written by editing the search path in place (the sandbox refuses `>`),
   from the module's own output; `generate:api` then ran normally.
2. Miss detection is `hasUnresolvedLookups(q)` (plan-reviewer-2's note), not a reparse.
3. Chip for a person reads `from: …` while the directory has no members, "Unknown person" after.
4. Date warning only for a non-calendar date.
5. `superpowers:test-driven-development` is not installed; followed by hand.

## Picked up from earlier reviews
- test-reviewer-1/2: box `key` follows `location.search` — done. New workspace adopted only after the URL
  loses its filters — done. Refetch decided from unresolved lookups minus dates — done.
- plan-reviewer-2: directory tracker clearing the departed set on a SearchBox refetch — no change needed (bounded).
  Noon-UTC chip dates — nothing to do in code.

## Left for the human
- The plan's **first real run on the Compose stack**: `from:@<you>` with no words; `in:#general after:<today>` and
  reload; `from:@nobody` (warning, searched as words); × on a chip; switch workspace on `/search`. Not run here.
- Confirm the **assumed** decisions listed in register D52 (error texts, date semantics: `before:D` excludes D,
  labels, etc.), and that a date shown on a chip is in the browser's zone (a Kolkata→New York viewer sees a date shift for a fixed instant).
- Nothing under `.github/` or `CLAUDE.md` needed changing.
