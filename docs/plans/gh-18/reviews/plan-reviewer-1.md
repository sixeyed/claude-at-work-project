# Plan review — gh-18, round 1: changes_requested

A careful plan. Every requirement, *Decided already* item and path is covered, the hard
calls are made in decision rows, and every claim I checked held. **One major finding
stays open:** the plan never says what the box does when the directory or the channel
list is pending or out of date at submit. A real person gets a false "No one called
@grace" warning, and the plan gives no decision and no test for it. Five minors are
listed for the writer to take or leave.

## Expectations

Written before the plan was opened, from the issue, doc 02 §3.1/§3.1.6, doc 06 §5.4 and
§4 (workspace switching), register D8c/D29/D24/D46, `messaging/search.py`,
`routers/search.py`, `worker/index.py`, `models.py`, `shared/problems.py`, and
`features/search/*`, `useChannels.ts`, `useWorkspaceMembers.ts`.

### Decisions any plan must make

- E1. `after`/`before` parsing: is a timestamp **without** an offset a 400? Is a bare date
  (`2026-11-01`) accepted? Pydantic `datetime` also accepts epoch numbers — does the plan
  accept "1700000000" as a timestamp, and is that "malformed" or not?
- E2. `from`/`in` values that are not UUIDs — 400 on `errors.from`/`errors.in`, or treated
  as matching nothing? Do duplicates count towards the 10? `in` is a Python keyword: how is
  the query parameter named on the wire?
- E3. `after == before` — 400 (the issue says `after ≥ before`), and does the error land on
  `errors.after`, `errors.before`, or both?
- E4. What does `q` mean when blank *and* filters are given — is a whitespace-only `q`
  "absent"? Does the 200-char cap still apply only to `q`?
- E5. The no-`q` query: `match_all` (or `bool` with only `filter`) — same sort, same
  `search_after`; is `deleted: false` and the workspace term still there?
- E6. What goes in the URL (Req 8): resolved ids and ISO timestamps, or the typed tokens
  (`from:@grace`, `after:2026-11-01`)? A shared link opened in another time zone — is the
  date re-interpreted in the opener's zone, or fixed at the sharer's instant?
- E7. What `q` in the URL holds: the leftover words only, or the raw text with tokens?
  What the search box shows on `/search` once filters are chips (today it shows `q`).
- E8. Removing a chip (×): navigation with `replace` or push? Does it refetch?
- E9. `from:@` longest-match without quotes (Req 7): matched against what — the directory's
  `members`; case-insensitive how (D46's `casefold`/NFC, or `toLowerCase`)? What ends a
  name — end of text, next token? `from:@grace` when names "Grace" and "Grace Hopper" both
  exist?
- E10. `in:#platform` resolution: the SPA's channel list is **only the first page**
  (`listChannels`, `useChannels`), and an empty DM is not listed. A visible channel outside
  the first page — unresolved (warning) or found some other way? `in:@name` resolves to a
  DM through which data?
- E11. A date means midnight in the user's own zone — whose offset at **that date** (DST),
  not today's? `before:2026-11-08` excludes all of 8 November — stated?
- E12. Unknown token warning text and what is searched: the token stays in `q` as words —
  e.g. `from:@gracy` → `q` includes "from:@gracy"? Does `match` with `operator: and` on
  that text effectively find nothing, and is that what the issue's acceptance means by
  "the text is searched as words"?
- E13. Cache key: `['search', workspaceId, q]` today — the filters must be in it (D24,
  doc 06 §5.4). Re-submitting the same search invalidates which key?
- E14. Chip label for an unknown `from` id in a URL: "Unknown person" (issue) — and an
  unknown `in` id (not in the list, detail 404s)?
- E15. Record: a new register entry (number? D52 is next after D51), 🟢 with *assumed*
  marks; doc 02 §3.1 table and §3.1.6; doc 06 §5.4 — "Over … unchanged" stops being true.
  An ADR? The issue doesn't ask one.

### Conflicts

- C1. Req 4 "with no `q` … every visible **top-level** message" vs hydration's
  `thread_root_id IS NULL`: consistent, but a page of filters-only results can be very
  short or empty with a cursor (replies stay in the index) — the SPA must keep "Load more".
- C2. Req 5 *(assumed: no check)* vs Req 8 shareable: fine, but a cursor is never in the URL?
- C3. Issue's *What exists* says `q` is required and `test_the_route_caps_the_query_at_200_characters`
  asserts `required is True`; `test_a_blank_query_is_a_400` and SearchPage's
  "fetches nothing for a blank query" pin the old rule — which of these change, and is each
  change RED work (an existing test the change breaks)?
- C4. Req 6 "anywhere in the text" vs doc 06 §5.4 "Enter submits the trimmed text (at most
  200 characters)" — the box's 200-char cap on raw text including tokens vs the server's
  cap on `q` only.
- C5. Issue's "UUID v7 ids follow `createdAt`": `id` is application-generated, `created_at`
  is `server_default=now()` (transaction start) — they can disagree by milliseconds at a
  boundary. Is that accepted, recorded?

### Tests that must exist

- T1. Unit: validation — 10 vs 11 values for each of `from` and `in`; malformed `after`,
  malformed `before`, offset-less timestamp; `after == before` and `after > before` and
  `after < before` (the positive); no `q` and no filter → 400 with the new message; blank
  `q` with one filter → OK.
- T2. Unit: `candidate_query` for each filter alone and combined, and with/without `q`;
  workspace/deleted/visible-channel filters still present in every combination; `in` ∩
  visible computed and the empty-intersection short-circuit (ES not asked — proven how?).
- T3. Integration: `from` alone with two authors; `in` alone with two channels; `in` on an
  invisible channel returns the same page as a visible empty one; no `q` with a filter;
  `after` inclusive and `before` exclusive with messages on both sides of each bound
  (needs controlled `createdAt` — how does the fixture set it?); paging across a date range
  with `limit` smaller than the matches.
- T4. Unit (Vitest): parser — quoted names, unquoted longest match, case-insensitive,
  unknown names kept as text with a warning, tokens at start/middle/end, dates in a
  non-UTC zone (and how the zone is set in Vitest), bad dates, `in:#` and `in:@`.
- T5. Vitest: chips render, × removes a filter and updates the URL; loading a URL with
  `from=<id>` shows the directory name; unknown id → "Unknown person"; the request sends
  the filter params; filters-only request is made (today `enabled: q !== ''`).
- T6. Workspace switch on `/search` resets filters — tested where?
- T7. BDD: Ada searches `from:@grace in:#general`, sees only Grace's messages there; the
  last step shows the server's answer (a reload keeps the chips and results?).

### Risks

- R1. Pydantic/FastAPI parsing of `datetime` and `list[str]` query params in the installed
  versions — what is accepted and what is a 400; the alias for `in`.
- R2. Elasticsearch `range` on `date` with an offset string: precision (ES ms vs Postgres µs)
  at the inclusive/exclusive bounds.
- R3. Generated OpenAPI types (D23): `q` becomes optional; `searchMessages` signature changes;
  every caller and the MSW stubs typed from it.
- R4. The workspace switch: filters live in the URL — "filters reset" needs something to
  clear them; ids from the old workspace in the URL must not leak.
- R5. Debounce/race: the SPA resolves names from directory and channel list that may still
  be loading at submit time — a token submitted before the directory loads is "unknown"?
  Loading a URL before the directory arrives shows what chip?
- R6. Existing tests that pin the old behaviour (C3) are RED-stage work.
- R7. Large `in` intersections are tiny; fine. `from` of a user who left (issue) — no
  directory entry, chip "Unknown person"?

## Coverage

| Issue item or expectation | Plan | Outcome |
|---|---|---|
| Req 1 `from`, up to 10, any-of | D1, D12; Task 1 counts/ids; Task 2 `test_from_*` | covered |
| Req 2 `in`, DMs, ∩ visible, empty page not 403/404 | D2, D15; `test_in_*`, `test_a_dm_can_be_an_in_filter`, `test_an_in_channel_you_cannot_see…` (same JSON as a visible empty) | covered. Only "Elasticsearch is not asked" lacks a test (finding 2) |
| Req 3 `after` inclusive, `before` exclusive, malformed → 400, `after ≥ before` → 400 | D9–11, D13; unit offsets/instants/equality; integration 09/10/11 with an offset | covered |
| Req 4 words optional; no `q` + no filter → 400 with the new text; top-level only, newest first | D3, D14; `test_q_may_be_absent_or_blank…`, `test_no_words_and_no_filter_is_a_400`, `test_filters_without_words…` (reply, deleted, private excluded) | covered |
| Req 5 order and cursor; no check on reuse *(assumed)* | D4; `test_paging_a_date_range…`, `test_a_cursor_reused…` | covered |
| Req 6 syntax anywhere, case-insensitive exact, `in:#`/`in:@`, local midnight, chips, unresolved kept + warned | D16–23; `searchSyntax.test.ts`, SearchBox and SearchPage tests | covered, except resolution against data that is pending or stale (finding 1) |
| Req 7 quoted names; unquoted longest match | `takes a quoted name…`, `takes the longest display name…` (two names sharing a prefix) | covered |
| Req 8 filters in the URL; reload/share reproduces | D25; URL round trip; `searches with the URL's filters…` | covered |
| Rules meet: `in` ∩ visible empty → ES not asked | Task 5 reuses the existing early return | misread by omission: no test pins it (finding 2, minor) |
| Rules meet: `from` a user who left | `test_from_takes_any_user_id…`; chip "Unknown person" | covered |
| Rules meet: short pages after hydration | `test_a_filtered_page_can_be_short…` | covered |
| Rules meet: dates and the cursor | seeds sent in timestamp order; D15 | covered |
| Rules meet: chips and URL, unknown id → "Unknown person" | D23, Correction 1 (checked: no "Unknown person" anywhere in `src/frontend/src`) | covered |
| Path: leave a private channel | `test_leaving_a_private_channel…` | covered |
| Path: cached return refetched on mount, not focus | `a return to a filtered search…` | covered |
| Path: workspace switch resets filters | D24; Vitest rerender test (checked: the switch doesn't navigate, `session.ts:252`, so a rerender is the real path) | covered |
| Path: shared link, unseeable `in` | integration empty page + placeholder chip | covered |
| Path: the assistant, query parameters only | every Task 2 test | covered |
| Decided 1 scope; 2 params on the existing route; 3 ≤10 → 400; 4 empty page; 5 no mapping change, D29/D8c | D5, D8, *Not in this issue*; count tests; D28 | covered |
| Tests: unit / integration / one BDD journey | Tasks 1–4 | covered. Integration combinations are thin (finding 4) |
| Record: doc 02 §3.1/§3.1.6, doc 06 §5.4, register entry | Task 8, D52 (checked: free, D51 is the last) | covered |
| Not in this issue | mirrored | covered |
| E1 offset-less/date-only/epoch | D9, Task 1 param list | settled |
| E2 non-UUID ids, duplicates, `in` alias | D10, D12, Task 5 aliases | settled |
| E3 `after == before`, which field | D11 | settled |
| E4 blank `q` means absent; cap on `q` only | `validate_query` strips; `maxLength` kept | settled |
| E5 `match_all`, tenancy filters kept | D14; `test_no_words_matches_everything_still_inside…` | settled |
| E6 / E11 URL holds instants; DST; the opener's zone for chip dates | D22, D23; NY across the DST change, Kolkata | settled |
| E7 URL `q` = leftover words; the box shows `q` only | D17, D25 | settled |
| E8 chip × → push | Task 7 | settled |
| E9 matching rules | D6, D19 (`toLowerCase` vs Auth's `casefold`: still one match at most under D46) | settled |
| E10 first page only; empty DM not listed | D20 | settled (assumed) |
| E12 unresolved token searched as words | D7, D21 | settled |
| E13 cache key carries filters | Task 7 `['search', workspaceId, q, filters]` | settled |
| E14 unknown `from`/`in` chip labels | D23 | settled |
| E15 record, no ADR | D28 | settled |
| C1 short filter-only pages | Load more unchanged | settled |
| C2 cursor not in URL | implied by `searchPath` | settled |
| C3 existing tests pinning `q` required | Task 1 modifies the route test; the blank-`q` 400 and SearchPage blank tests still hold (checked) | settled |
| C4 box's 200-char cap on raw text | not addressed. Harmless: the leftover `q` is never longer | settled by construction |
| C5 `id` (app) vs `created_at` (DB `now()`) | rests on the issue's assumption; D15 re-checks no date in Postgres | settled |
| R5 resolving before the directory or list has loaded, or against stale data | — | **missing** (finding 1) |

## Findings

### 1. Resolution against a directory or channel list that is pending or stale has no answer — major
**Where:** D16, D20, D21; Task 7's `SearchBox` bullet; Task 3's SearchBox table.
**Checked:** `useWorkspaceMembers.ts:53-64` (`staleTime` 5 min; the refresh tracker runs
for unknown *ids*, never for unknown names), `useChannels.ts:39-51` (30 s poll), and
`DirectMessageList.tsx:42-43` (both are shared with the sidebar).
`SearchBox` resolves at submit against `members` and `list ?? []`. In three cases the data
isn't there yet:
- a submit while either fetch is still pending;
- a member who joined since the directory loaded;
- a channel created since the last poll — Grace makes `#launch`, and Ada types
  `in:#launch` within 30 s.

In each case the token stays in `q` as words. The warning then claims
"No one called @grace" / "No channel called #launch" — false, and on screen. Under D21 it
is also baked into the URL, so a reload or a shared link repeats it. This is the
"fetch already in flight" race the checklist names, and the plan doesn't answer it.
**What would settle it:** a decision row. Options include:
- resolve only once both queries have settled, holding the submit until then;
- on a miss, refetch the directory or the list once before giving up;
- accept the false warning and record why it's tolerable (**assumed**).

Whichever option, add a SearchBox test that pins it: submit while the directory stub is
held, and assert what happens.

### 2. "Elasticsearch is not asked" for an empty `in` ∩ visible is untested — minor
**Where:** *Where the rules meet*, bullet 1; Task 2.
**Checked:** `search.py:71-73`. `terms: []` matches nothing, so a build that does ask
Elasticsearch passes every planned test.
**What would settle it:** add an integration test that uses `client_for(elasticsearch_url="http://127.0.0.1:1")`,
the existing 503 test's pattern at `test_search.py:235`. An unseeable `in` gives
`200 []` there, not 503.

### 3. `keeps an unknown name in the words` is green at the red gate — minor
**Where:** Task 3, SearchBox table.
**Checked:** today's `SearchBox` sends the whole text as `q`, so this test passes before
any code exists. The plan acknowledges that, but the positive half sits in a different
test.
**What would settle it:** fold the positive into the same test, e.g.
`from:@gracy from:@"Grace Hopper" standup` → `from=GRACE`, and `q` keeps `from:@gracy`.
Then the test is red until parsing exists.
`test_ten_of_each_filter_is_accepted` is fine as it stands: it is a boundary's positive
half, and its 11-value partner fails at red.

### 4. No integration test combines filters across fields — minor
**Where:** Task 2.
**Checked:** the Task 2 table. The only combinations are `after` + `before`, and `q` + `from`.
The issue's Tests section asks for "each filter alone and combined". The journey covers
`from` + `in`, and unit tests cover the request shape.
**What would settle it:** add one integration case with `from` + `in` + `after`, where
each of the three alone would admit a different extra message.

### 5. Doc 02 should warn that `+` in an offset must be percent-encoded — minor
**Where:** Task 8, the doc 02 bullet.
**Checked:** the SPA sends `…Z` (Task 3 note), so it never hits this. An unencoded
`after=…+01:00` from another client (the assistant) arrives as a space and gets the 400
"Use an ISO 8601 timestamp with an offset." That is correct, but confusing.
**What would settle it:** one sentence in §3.1.6.

## Left for later stages

- Finding 2–5 if the writer declines them: the test pair can add 2–4 cheaply.
- SearchPage chip tests put `after` at noon UTC so the date reads `2026-11-01`. On a
  machine at UTC+12 to +14 it reads the 2nd. CI is UTC; a test that pins the zone would
  be safer.
- D23: a link shared from Kolkata (`after:2026-11-01` = `2026-10-31T18:30Z`) shows
  `after: 2026-10-31` in New York. That is correct for a fixed instant, and the human
  should know it.
- D19's `toLowerCase` vs Auth's `casefold`: `strasse` won't find `Straße`. Harmless under
  "exact match".

## Checked and sound

- Base commit `26f5153`: matches `main` and the merge-base (`git log`, `git worktree list`).
- Length: 520 lines, within 250–600. Sections and header follow the exemplar, and
  *Found while building* is empty.
- All RED work (Tasks 1–4) comes before GREEN, behind the test-reviewer gate. No GREEN
  task writes a test, and no task commits.
- Write scope: every file in the map belongs to a stage that may write it. The vocabulary
  doc is outside the code-writer's `write_denied` (`deliver-rules.json:208`).
- No 🔴 entry is touched; D29 is named and avoided. `authorId`, `channelId` and
  `createdAt` are already in the mapping (`worker/index.py:31-35`).
- D9's reasoning holds: `_field_name` joins the location (`shared/problems.py:177-180`),
  so `list[uuid.UUID]` would report a bad id as `from.0`.
- openapi-fetch drops `undefined` and empty arrays, and sends an array as repeated keys
  (primary checkout `openapi-fetch/dist/index.mjs:364-419`). No custom serializer is set
  (`lib/api/messaging.ts:33`).
- `testkit/search.py:54` takes `createdAt` from the dict it is given, so dated seeding
  works without changing testkit.
- Expected reds: Task 1 references names through `search.` (`AttributeError`, not a
  collection error). `searchSyntax.test.ts` fails to load, which is right because every
  test in it needs the module. SearchPage and SearchBox tests fail on their own
  assertions. Task 2's reds are what today's route returns.
- The BDD scenario flips each input alone: Ada in #general is ruled out by `from`, Grace
  in #random by `in`. The negative steps come after the positive one. The Worker runs one
  consumer per stream (`worker/main.py:108-136`), so "sent last, seen last" holds.
  `grace` is the stack's display name (`steps/conftest.py:32`). The reused phrases exist
  verbatim, and §40 is the next vocabulary section.
- Ripple: `searchKeys`, `useSearch`, `searchMessages` and `SearchBox` have one caller each
  (`ChatLayout.tsx:251`), all in the map. The Ingress already routes `/api/v1/search`
  (`ingress.yaml:62`). No env var, no migration, no truncation change.
- Corrections checked: no "Unknown person" in the SPA; the directory pages to exhaustion
  (`lib/auth/api.ts:162-184`); `createdAt` comes from the row (`indexing.py:65`).
- Verification names `lint unit integration` and then `e2e`, and has a first real run.
