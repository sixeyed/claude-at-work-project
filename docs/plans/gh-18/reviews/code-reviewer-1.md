# Code review — gh-18, round 1: send_back

**Verdict: send_back.** The build matches the plan closely, the record is written, and every
suite is green: Vitest 1000, typecheck, lint and build; Messaging unit 185 and search
integration 39; the journey passed in the e2e evidence. Two probes against the real code still
fail, and each is a major behaviour that no approved test covers:

- a date in the URL that the SPA did not write (`?after=soon`) blanks the whole app;
- a second Enter during decision 29's wait adds a second history entry, which the plan said
  must not happen.

Both go to the test pair to write red tests first (D32), in `code-reviewer-sendback-3.md`. The
code-writer fixes them after that, and also reads the minor findings below.

## Expectations

Written after reading the issue, the plan, the red report, plan-reviewer-1/2, test-reviewer-1/2, the
approved `searchSyntax.test.ts` and `SearchBox.test.tsx`, and the pre-writer `messaging/search.py`,
`routers/search.py`, `SearchBox.tsx`, `SearchPage.tsx` and `useSearch.ts` (`git show 3681ad7:…`).
One disclosure: the plan file already carried the code-writer's *Found while building* when I read
it whole, so I have seen those seven bullets (hand-edited OpenAPI JSON, `hasUnresolvedLookups`,
date warnings, the `from: …` loading chip, the switch order, the box key). No production file the
writer touched was opened before this section was written.

### Task 5 — Messaging
- **No test pins:** decision 15, hydration by the *effective* set rather than all visible (ES has
  already narrowed, so a build hydrating by `visible` passes every test); the module docstring's
  three steps updated; the route's docstring no longer "every word of `q`"; `from` → 400 before
  `in` before dates (unit-pinned in `parse_filters`, but the route could call `validate_query`
  first: `q` blank and a bad `from` → which error? plan says filters first); `detail == message`.
- **Takes for granted:** `datetime.fromisoformat` on 3.12 accepts `Z` and returns naive for a date
  alone (`2026-11-01`) — so the tz check is what refuses it; `1700000000` raises. FastAPI `list[str]`
  query with `alias="from"` gives `[]` when absent. `page_request_for` cursor parsing unchanged.
- **Could go wrong:** `in` adding to visible (union rather than intersection); empty effective set
  still asking ES; `q=""` with filters still hitting `match` with an empty string (ES returns
  nothing — "too little"); `match_all` dropping the tenancy terms ("too much"); bounds rounded
  rather than truncated; `lte` for `before`; a `# noqa: B006` suppression — CLAUDE.md allows a
  waiver only with its reason, and B006 may not even be enabled (`ruff.toml`), making it noise.
- **Wrong build a test would miss:** hydration by `visible`; route checking `q` before filters.

### Task 6 — contract
- **No test pins:** `openapi/messaging.json` being exactly the generator's output (a generated
  file edited by hand is a CLAUDE.md breach unless identical); `types/messaging.ts` regenerated, not
  edited; `searchMessages` omitting empty `q`.

### Task 7 — SPA
- **No test pins:** decision 19's NFC on the prefix side; a second Enter joining a wait not adding
  a history entry (plan says untested); unmount during a wait; the box `onNavigate` firing after an
  awaited submit; `invalidateQueries` key including filters; Kolkata/NY chip dates only in UTC CI.
- **Takes for granted:** `SearchBox`'s `useWorkspaceMembers`/`useChannels` share keys with the
  sidebar so no extra request in `ChatLayout` (the plan says the layout tests are unchanged);
  `useChannels` has no side effect (socket subscription, refresh) that a second observer would
  double; `getQueryData(channelKeys.list)` is the page (`.items`); the directory tracker treats a
  SearchBox refetch as "other" (plan-reviewer-2) — bounded.
- **Could go wrong:** too little — a token left out of `q` and not a filter (silently dropped,
  Req 6's "never silently dropped"); a quoted name unterminated (`from:@"Grace`) swallowing the
  rest of the text; `in:#name` matching a DM's stored name; a date token in `q` from an
  unresolvable date never warned. Too much — refetch on every submit; refetch on a bad date;
  stale filters going out under the new workspace (one render); chip × leaving the other values
  of the same field; merge on `/search` when the location ref is stale after the wait.
- **Wrong builds a test would miss:** comparing the target against the location captured before
  the wait (a second Enter adds an entry); `localMidnight` in a zone where midnight is skipped
  (DST at 00:00, e.g. America/Santiago, Asia/Beirut) returning an instant on the previous day or
  null; `formatFilterDate` of an `after` from a URL with a `+01:00` offset (filtersFromParams takes
  any string).

### Task 8 — the record
- Doc 02 §3.1 row and §3.1.6: `q` optional with a filter, four params with their 400 texts, `in` ∩
  visible empty-page, `match_all`, ms truncation, hydration by effective set, the `%2B` note.
- Doc 06 §5.4: syntax, resolution in the box with decision 29, chips, warnings, URL, merge, switch
  reset, key `['search', workspaceId, q, filters]`.
- Register D52 🟢 with 10–13, 17–27, 29 assumed; a *Built against it* on D8c. Vocabulary §40.
- Sweep: no "`q` is required" / "Enter something to search for." left in the touched docstrings.

## What ran

**Suites and checks**
- `npm --prefix src/frontend test`: 82 files, 1000 passed.
- `npm --prefix src/frontend run typecheck` and `run lint`: clean.
- `npm --prefix src/frontend run build`: built, with only the existing chunk-size warning.
- `uv run pytest src/services/messaging/tests/unit`: 185 passed.
- `uv run ruff check src/services/messaging`: clean.
- `uv run pytest src/services/messaging/tests/integration/test_search.py`: 39 passed, with Docker up.
- `python3 .claude/hooks/checks/conventions.py` over the 9 changed source files: no findings.

**Evidence for the layers only `scripts/test.sh` runs**
- `docs/test-report.md` shows Lint, Unit 2618, Integration 728 and E2E 32 all passed, at
  `3681ad70a561-dirty`. That is the tree the runner then committed as `504768f`; nothing has
  changed since except the reports.
- `build/test-results/e2e.xml` lists "Ada narrows a search to what Grace said in one channel"
  among the passed.
- These counts match the green report.

**Generated contract.** `uv run python -m messaging.openapi` with a pipe was refused by the
sandbox. Instead, a probe in the service sketch compared `openapi.document()` with the committed
`openapi/messaging.json`. They are equal as JSON. Byte for byte they differ only at line 498:
`—` where the generator writes `—`, in the `OpenDm` description. That line is the same at
`3681ad7`, so the drift predates this work. The search path the writer copied in by hand is
byte-identical to the generator's output.

**Probes against the real code**
| Probe | Path driven | Result |
|---|---|---|
| P1 (Vitest, ×2) | `SearchPage` at `?q=x&after=soon` and `?after=2026-11-01T00:00:00 01:00` (a `+` that arrived as a space), with the server's 400 stubbed | **failed**: `RangeError: Invalid time value` in `formatFilterDate`, thrown in render (finding 1) |
| P2 (Vitest) | Two Enters on `from:@"Grace Hopper" standup` while the directory is held, then Back | **failed**: Back lands on `/search`, so there were two entries (finding 2) |
| P3 (Vitest) | `?in=<general>` with an empty page | passed: the chip reads `in: #general` |
| P4 (pytest) | `parse_filters(after=…)` then `_bound`, for `0001-…+01:00`, `9999-…-01:00` and `0100-…Z` | **failed**: `OverflowError` for the first two; `100-01-01…` (no padding) for the third (finding 3) |

**Fixes checked in the sketch.** With the two one-line fixes named in the send-back, all 72 tests
passed: 68 approved and 4 probes.

**Mutants** (each one reverted before the next)
| # | File: change | Tests run | Outcome |
|---|---|---|---|
| M1 | `SearchBox`: dropped the workspace check after the wait | SearchBox | caught (`a submit waiting when the workspace changes…`) |
| M2 | `searchSyntax`: a bad date counts as a lookup, so it triggers a refetch | search/* | **survived** |
| M3 | `SearchPage`: `useChannelNames` without `filters.in` | SearchPage + P3 | **survived** |
| M4 | `SearchFilterChips`: "Unknown person" shown at once, before the directory loads | SearchPage | **survived** |
| M5 | `SearchBox`: never merges the URL's filters on `/search` | SearchBox | caught (4 tests) |
| M9 | `search._ids`: counts distinct values instead of raw ones | `test_search_filters.py` | caught (`test_eleven_copies…`) |

**Mutants not run, with the reason**
- The plan-literal workspace adoption, the box keyed on `q`, and refetching on every submit:
  test-reviewer-1 already ran these against the same tests, and they were caught.
- Hydration by `visible` rather than by the effective set: I settled it by reading (*Unpinned*).

## Conformance

| Plan task or decision | Code | Outcome |
|---|---|---|
| T5 `SearchFilters`, `NO_FILTERS`, `FilterError`, `parse_filters` (check order, raw count, dedupe in order, aware datetimes, instant compare) | `search.py:80-150` | as planned |
| T5 `effective_channels`, empty → `Page([], None)` before ES; `_hydrate` by effective set (dec. 15) | `search.py:153-187` | as planned |
| T5 `candidate_query`: `match_all`, `authorId` terms, `range gte/lt`, ms truncation in UTC (dec. 13, 14) | `search.py:203-247`, `_bound` | as planned (finding 3 at the extremes) |
| T5 route: aliases, `q=""` default, filters parsed before `q`, 400 texts (dec. 9–11), new `q` message | `routers/search.py:40-73` | as planned; the `noqa: B006` carries its reason and B is selected in `ruff.toml` |
| T5 docstrings updated | module and route | as planned |
| T6 contract regenerated, `searchMessages(token, q, filters, cursor)` | `messaging.json`, `types/messaging.ts`, `lib/api/messaging.ts` | departed (JSON edited by hand, because the shell refuses `>`); the result is identical to the generator's (*What ran*) |
| T7 `searchSyntax.ts` interface, `localMidnight` double-check | `searchSyntax.ts` | as planned; adds `hasUnresolvedLookups` (departure 2, sound) |
| T7 `useSearch` key and `enabled` | `useSearch.ts` | as planned |
| T7 `SearchFilterChips` markup, labels (dec. 23), × pushes | `SearchFilterChips.tsx` | as planned; `from: …` while the directory is loading (departure 3) |
| T7 `SearchPage`: URL → filters, warnings, decision 27 text, switch reset (dec. 24) | `SearchPage.tsx` | as planned, with test-reviewer-1's adoption order; **finding 1** |
| T7 `SearchBox`: parse, one refetch on a miss, workspace drop, merge on `/search`, resubmit by location ref (dec. 18, 29) | `SearchBox.tsx` | built; **finding 2**: the ref is stale for a second resume |
| T7 `ChatLayout` passes `accessToken` | `ChatLayout.tsx:251` | as planned |
| T8 doc 02 §3.1, §3.1.6 (including `%2B`), doc 06 §5.4, D52 with 10–13, 17–27, 29 assumed, D8c note, vocabulary §40, sweep | docs | as planned |
| T9 verification, conventions, security | report and evidence | done; the first real run on Compose is left for the human |

## Findings

### 1. A date in the URL that the SPA did not write blanks the app — major
**Where:** `searchSyntax.ts:83-92`, called in render from `SearchFilterChips.tsx:59,68` ·
**Checked:** probe P1 failed with `RangeError: Invalid time value`. I grepped for an error
boundary in `src/frontend/src` and found none.

`filtersFromParams` takes any string. `formatFilterDate` passes it to `new Date` and then to
`Intl.DateTimeFormat#formatToParts`, which throws. Two inputs reach this:

- a shared or hand-edited link, `?after=soon`;
- an offset whose `+` was not encoded, `after=…T00:00:00+01:00`, which arrives as a space. This is
  the exact case doc 02 warns about.

In both cases, Req 3 and Req 8 expect the server's 400 on the page. Instead the root unmounts and
the page is blank. No approved test covers this, so it is a **send-back**. The fix is one line,
checked in the sketch.

### 2. A second Enter during decision 29's wait adds a second history entry — major
**Where:** `SearchBox.tsx:71-74` (the ref is refreshed only in an effect) and `:92-96` ·
**Checked:** probe P2 failed: `expected '/search' to be '/'` after Back.

Both waiting submits resume before any commit. Each compares its target with the location from
before the first navigate, so each one navigates. Decision 29 and doc 06 §5.4 both say a resubmit
adds no entry. The plan named this gap as untestable, but Back counts the entries. This is a
**send-back**. The fix: set the ref to the target when navigating. I checked that in the sketch.

### 3. An `after` or `before` outside years 1000–9999 is a 500 or a malformed bound, not a 400 — minor
**Where:** `search.py:117-127` and `_bound` at `:161-164` · **Checked:** probe P4. What
Elasticsearch does with `"100-01-01T…"` is **unverified**; it most likely refuses the request,
which becomes a 503.

`0001-01-01T00:00:00+01:00` and `9999-12-31T23:59:59-01:00` pass `parse_filters`. Then
`astimezone(UTC)` raises `OverflowError`, and the request fails with a 500. Years below 1000 pass
and are formatted without padding. The SPA's `localMidnight` can emit year `0100` from a typed
`after:0100-01-01`. The fix is to range-check the UTC year in `_instant` and report it on the
field. It needs a unit test first. It is in the send-back as optional.

### 4. `localMidnight` on a day whose midnight is skipped by daylight saving — minor
**Where:** `searchSyntax.ts:77-79` · **Checked:** reading only, **unverified** by a run.

In a zone that springs forward at 00:00, such as America/Santiago on 2026-09-06, the second
offset is taken at the transition instant. The result is 03:00Z, which is 23:00 on the previous
day local time. The first instant of the 6th is 04:00Z, so `after:` takes one extra hour of the
5th. A fix: if the second result's local date is still the day before, use `first`.

## Unpinned

- **M2:** a bad date triggering a refetch survives, so only reading holds decision 29's "a
  `from:`/`in:` token". `hasUnresolvedLookups` marks dates `lookup: false`, which is correct.
- **M3:** `filters.in` passed to `useChannelNames` only drives the detail fetch for a channel
  outside the list. A listed channel is named from the list (P3 passed under the mutant). A chip
  for a visible channel beyond the list's first page relies on that argument, and no test holds it.
- **M4:** the `from: …` label while the directory loads is the writer's own addition (departure
  3). It is harmless, and no test holds it.
- **Hydration by the effective set** (decision 15): Elasticsearch has already narrowed by
  `channelId`, so hydrating by `visible` would give the same results. I read
  `search_messages`/`_hydrate` and they pass `channel_ids`, as the plan says.
- **Route order:** filters are validated before `q` (`routers/search.py:62-73`), so a blank `q`
  with a bad `from` is a 400 on `from`. Checked by reading.

## Left for the human

- Finding 3 and finding 4, unless the test pair takes them in this pass.
- Doc 06 §5.4 lists `from: <name>` or `from: Unknown person`, but not the `from: …` shown while
  the directory loads. Add three words when this is next touched.
- `openapi/messaging.json:498` has drifted from the generator (`—` vs `—`). This predates
  gh-18. The next regeneration will fix it.
- The plan's first real run on the Compose stack has not happened. Do these: `from:@<you>` with
  no words; `in:#general after:<today>` and reload; `from:@nobody`; × on a chip; switch workspace
  on `/search`. Also paste a link with `after=` holding a raw `+`, which is finding 1's case.
- The assumed decisions in D52, including that a chip's date is shown in the viewer's zone.

## Checked and sound

- Tenancy: `in` only narrows `visible`, the workspace comes from the token, and an invisible `in`
  is a 200 empty page with no Elasticsearch call. No 403 or 404, no `OFFSET`, Problem Details on
  every 400, camelCase on the wire. Nothing new goes in Zustand, and the search key leads with
  the workspace id.
- No test, helper or fixture was touched (`git diff --stat 3681ad7 HEAD`). Every changed file is
  in the file map or the report's departures. Nothing under `.github/` or `CLAUDE.md` changed.
- `SearchBox`'s `useChannels` and `useWorkspaceMembers` share the sidebar's keys and options, so
  they add no request in `ChatLayout`.
- M1, M5 and M9 were caught. Test-reviewer-1's parser and box mutants still stand against
  unchanged tests.
- Every *Left for later stages* item from the plan and test reviews is answered: the box key is
  `location.search`, the new workspace is adopted only after the URL loses its filters, and the
  refetch is decided before refetching, with dates excluded.
