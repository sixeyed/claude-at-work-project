# Test review — gh-18, round 1: changes_requested

The red is real and well aimed: 50/50 unit, 24/24 integration (plus the one green-by-design), 21/21 Vitest
and the BDD binds all fail for the reasons the report gives. But one parser test can never pass against a
correct build — `collects repeated filters once each` expects `from:@Ada` to resolve to "Ada Lovelace",
which the plan's exact-match rule forbids — so it would send the code-writer chasing a wrong feature.
One critical, no other open critical or major finding.

## Expectations

Written after reading the issue, the plan, plan-reviewer-2, `messaging/search.py`, `routers/search.py`,
and today's `SearchBox.tsx`, `SearchPage.tsx`, `useSearch.ts`; the tests were not open.

**Unit, Messaging (`test_search_filters.py`, `test_search_query.py`).**
- Fails today with `AttributeError: module 'messaging.search' has no attribute 'parse_filters'` (names
  referenced as `search.<name>`, so each test fails alone, not at collection). The route test fails on
  `q` being `required`.
- Vacuous: count boundary pinned at 11 only (10 must pass too); an `after`/`before` compare done on
  strings; `after == before` not pinned; "no `authorId` clause without `from`" without the positive;
  `match_all` test that doesn't also assert the tenancy filters are still there; bounds tested only in UTC.
- Clauses: "up to 10", "inclusive"/"exclusive", `after` ≥ `before` is a 400, offset required.
- Wrong builds: `lte` for `before`; `gt` for `after`; counting distinct values; accepting naive timestamps;
  dropping `workspaceId`/`channelId` terms when there are no words.

**Integration (`test_search.py`).**
- Fails today with 400 (`q` required) for no-words tests, and with unfiltered results for the others.
- Vacuous: `in` on an invisible channel passing because the caller sees nothing at all; the
  "ES not asked" test passing because ES is down for everyone; date boundary with one instant;
  no-words tests that don't include a reply / deleted / invisible-channel exclusion; short-page test
  where nothing was dropped.
- Wrong builds: `in` that unions with visible (leaks a private channel); 403/404 for an invisible `in`;
  hydrate still by all visible channels (so ES-filtered but hydrate-visible — hard to tell apart);
  `from` ANDed rather than any-of; before inclusive.

**SPA parser (`searchSyntax.test.ts`).**
- Fails at import (`Failed to resolve import "./searchSyntax"`), right for every test in the file.
- Vacuous: a date test in UTC only (a UTC-only build passes); longest-match with one candidate;
  case-insensitivity on the name but not the prefix; exact match tested without a prefix-sharing member.
- Wrong builds: first-match instead of longest; prefix match; `Date` local-zone midnight (machine zone,
  not the passed one); dropping unresolved tokens.

**SearchPage / SearchBox (Vitest).**
- SearchPage tests fail on their own assertions (no new imports); SearchBox tests fail on URL
  assertions. Vacuous: a "workspace switch" test where the stale request is never held; "no request
  with old ids" asserted synchronously; a resubmit test that doesn't show a refetch; decision 29 tests
  that pass because today's box navigates at once (need an anchor on the request being recorded).
- Wrong builds: parse against an empty cache (navigate at once); hold every submit on both queries;
  refetch on a hit; more than one refetch per submit; navigating after the workspace changed.

**BDD.** Feature parses; two new steps bind; negative `Then`s come after the positive; `@bdd` on the
Feature line only; phrases per the vocabulary.

## What ran

- `uv run pytest …/unit/test_search_filters.py …/unit/test_search_query.py` → 50 failed, 11 passed. Every
  failure is `AttributeError: module 'messaging.search' has no attribute …` (each test fails alone, none at
  collection) except the route test, `assert True is False` on `q.required`. Matches the report.
- `uv run pytest …/integration/test_search.py` (Docker up) → 24 failed, 15 passed (14 existing + 
  `test_ten_of_each_filter_is_accepted`, green by design). Failures: unfiltered results, `400 q Field required`,
  `503` for the invisible `in`, `200` where a 400 is expected — behaviour missing, as reported.
- `npm --prefix src/frontend test -- src/features/search` → 21 failed, 23 passed; `searchSyntax.test.ts` fails
  at import (every test needs the module); SearchPage/SearchBox fail on their own assertions.
- `npm --prefix src/frontend run typecheck` → 14 × TS2322 (`accessToken` prop, `SearchBox.test.tsx`) + 1 × TS2307
  (`./searchSyntax`). Matches *Types*.
- `uv run pytest tests/bdd --collect-only -q` → 32 collected; `--generate-missing` prints nothing: every step binds.
- `git diff 26f5153 HEAD`: the changed test files are exactly the plan's file map; no production code, config
  or docs. No existing assertion removed or loosened (SearchBox's removed lines are only the added `accessToken`
  prop and the import list).
- **Sketches** (`sketch.sh frontend`, `build/sketch/frontend/`; cleaned):
  - Correct sketch of `searchSyntax.ts`, `SearchBox`, `SearchPage`, `useSearch`, `searchMessages`: 67 of 68
    search tests green; the one red is `collects repeated filters once each` (finding 1). With the box
    keyed on `q` alone (as today), `refetches once for a name…` also fails — see *Left for later stages*.
  - Wrong parser builds: no `normalize('NFC')` → `matches names after Unicode normalisation` red (the test
    holds); prefix match → `matches names exactly, never by prefix` red; shortest-match-first →
    `takes the longest display name…` red.
  - Wrong SearchBox builds: ignore a workspace change during the wait → `a submit waiting when the workspace
    changes…` red; never refetch on a miss → 5 decision-29 tests red; refetch on every submit (hit too) →
    `refetches once…` red (hit asks nothing).
  - Plan-literal SearchPage (adopt the new workspace in the same effect that navigates) → `on a workspace
    switch…` red: a render with the old URL's ids goes out under B's token. Fixed by adopting only once the URL
    has lost its filters, then green. The test is passable and rightly strict — noted for the code-writer.

## Coverage

| Plan test or expectation | Test as written | Outcome |
|---|---|---|
| Task 1 — every row of the parse/count/offset/instant/order/blank/narrow/request table | `test_search_filters.py`, all present, plus 5 small additions | present |
| Task 1 — route test (`q` optional, `from`/`in` arrays, `after`/`before`) | `test_the_route_caps_the_query_and_takes_the_filters` | present |
| Task 2 — all 15 integration rows | all present; `q` sent in the ES-not-asked test per plan-review | present |
| Task 3 — `searchSyntax.test.ts` rows | present; one cannot pass (finding 1) | present, **broken** |
| Task 3 — SearchPage 10 rows | present, all green against a correct sketch | present |
| Task 3 — SearchBox 6 + 5 decision-29 rows | present, green against a correct sketch; each wrong build above red | present; departure 2 sound |
| Task 4 — scenario, two steps, two page-object methods | positive `Then` first, negatives last, binds | present |

## Findings

### 1. `collects repeated filters once each` can never pass — critical
**Where:** `searchSyntax.test.ts`, `parseSearchText > collects repeated filters once each`, line 167 ·
**Checked:** ran it against a correct sketch (exact match, longest-first): `expected ['user-grace'] to deeply
equal ['user-grace','user-ada']`. The only Ada in `members` is `displayName: 'Ada Lovelace'`, and the plan
(decision 6, *Corrections* 2) says matching is exact, so `from:@Ada` does not resolve — the very rule
`matches names exactly, never by prefix` pins. A build that makes this test green (prefix or first-word match)
fails that test; a correct build fails this one. Fix: `from:@"Ada Lovelace"` in the first assertion; the second
(`@Grace` twice) is fine.

### 2. The workspace-switch SearchBox test's anchor is the request, not its answer — minor
**Where:** `SearchBox.test.tsx`, `a submit waiting when the workspace changes goes nowhere`, ~line 405 ·
**Checked:** read; the wrong build (no drop) is caught in the sketch run. The comment says A's directory was
"asked for and answered", but `membersRequests(...)` only records the request; `sleep(20)` carries the rest.
Optional: wait on A's members query reaching `success`.

## Left for later stages

- **Box must clear after a filter-only submit (code-writer).** `SearchBox`'s `key` is `search:${q}`. With only
  filters changing on `/search` (q stays `''`), the input is not remounted and keeps the typed text, so the next
  typing appends (`from:@Linusfrom:@nobody`). `refetches once…` fails on a build keyed on `q` alone; keying on
  `location.search` passes. Decision 17 ("the box keeps showing only `q`") already implies it.
- **Workspace switch order (code-writer).** Task 7's "navigate and adopt the new workspace in an effect" goes red
  on `on a workspace switch…`: `navigate` lands later than the state update, so one render reads the old URL's
  filters under the new workspace and sends them. Adopt the new workspace only after the URL no longer carries
  the filters (the probe passed that way).
- **Detecting a miss (code-writer):** as plan-reviewer-2 said — decide a refetch from `unresolvedWarnings`
  minus date warnings, before refetching.

## Checked and sound

- Red is the missing behaviour everywhere; no typo/path/selector/fixture failure; the one green-at-red is the plan's own.
- Unit boundaries: 10/11 both sides for `from` and `in`, raw count, order of checks, `after == before` / 1 µs apart / reversed, instants vs strings, `gte`/`lt`, ms truncation in a non-UTC offset, `match_all` with tenancy terms kept, authorId clause both ways.
- Integration: `in` can't add to visible, empty page equals the no-hits JSON, ES-not-asked has its positive 503, each filter dropped alone in the combination, date boundary on an exact instant plus an offset case, short page with a real deleted newest, cursor reuse.
- Existing tests: all baseline tests in the changed files still pass; none loosened.
- Report matches the tree (files, counts, observed reds, departures reasoned); `sketch.sh clean` run.
