# Search filters: from, in, after and before — implementation plan

> **For agentic workers:** this plan is executed by `scripts/deliver.sh`: the test-writer does every
> RED task, the code-writer every GREEN one. Three project rules override the superpowers skills.
> **Never commit** — every task ends with the worktree dirty. **Red first** — no production code
> until the test-reviewer has approved the failing tests. **Plans live in `docs/plans/`.**

**Goal:** Search takes `from`, `in`, `after` and `before`, with or without words, over the API; the
SPA's search box turns `from:@name`, `in:#channel`, `in:@name`, `after:YYYY-MM-DD` and
`before:YYYY-MM-DD` into those parameters, shows each as a removable chip, and keeps them in the URL.

**Architecture:** Messaging parses the four filters in one pure function (`search.parse_filters`)
into a `SearchFilters` value; `in` is intersected with the caller's visible channels before
Elasticsearch is asked; `candidate_query` adds a `terms` on `authorId`, the narrowed `terms` on
`channelId` and a `range` on `createdAt`, and uses `match_all` when there are no words. Hydration
and the cursor are unchanged. The SPA resolves the syntax in `SearchBox` against the directory and
the channel list it already caches, navigates to `/search?q=…&from=<id>…`, and `SearchPage` reads
everything from the URL.

**Tech Stack:** Python 3.12, FastAPI, Elasticsearch 8 client, pytest + testcontainers · React 19,
React Router, TanStack Query, openapi-fetch, Vitest + MSW · pytest-bdd + Playwright.

**Issue:** `docs/plans/gh-18/00-issue.md` — read it first. This plan argues from it and does not
repeat it.

**Worktree:** `/home/runner/work/claude-at-work-project/caw-gh-18`, branch `feature/gh-18`, from
`main` at `26f5153`.

## Decisions

Decided by the issue:

| # | Question | Answer |
|---|---|---|
| 1 | Filters | `from`, `in` (DMs included), `after` (inclusive), `before` (exclusive) on `createdAt`; each list at most 10 values, any-of |
| 2 | `in` and visibility | `in` ∩ visible; empty → an empty page, Elasticsearch not asked; never 403/404 |
| 3 | Words | `q` optional when a filter is given; no `q` and no filter → 400 `errors.q` "Enter something to search for, or a filter." |
| 4 | Order and cursor | Unchanged; a cursor is not tied to its filters *(assumed by the issue)* |
| 5 | Where the syntax lives | Query parameters on the existing route; the `from:`/`in:` syntax exists only in the SPA *(assumed by the issue)* |
| 6 | Names | Display names, case-insensitive, exact match only; quotes for spaces; unquoted takes the longest name that matches |
| 7 | Unresolved tokens | Stay in the text as words, with a warning; never dropped |
| 8 | Mapping | No mapping change, no reindex. D29 🔴 untouched; D8c 🟡 stays as built |

Taken in this plan — each needs the plan-reviewer's yes or no:

| # | Question | Answer | Why, and the alternative |
|---|---|---|---|
| 9 | How the route takes the filters | `from`/`in` as `list[str]` and `after`/`before` as `str \| None`, validated by `search.parse_filters` | Typing them `list[uuid.UUID]` would report a bad id as `errors["from.0"]` (`shared/problems.py:177-180` joins the location) and let pydantic accept a bare epoch number as a datetime. One pure function keeps the field names the issue gives and is unit tested (D32) |
| 10 | The messages — **assumed** | `errors.from` "At most 10 people." / "Not a user id."; `errors.in` "At most 10 channels." / "Not a channel id."; `errors.after`/`errors.before` "Use an ISO 8601 timestamp with an offset."; `detail` is the same text | The issue names the fields only. Changing a text later is one string and the test that pins it |
| 11 | `after` ≥ `before` — **assumed** | Reported on `errors.before`: "Must be later than after." | The issue allows either field. One field keeps the response to one error. Moving it is one line |
| 12 | Counting to 10 — **assumed** | Raw values counted (`from=a` eleven times is a 400); duplicates are then collapsed | "Given up to 10 times" counts what was given. Counting distinct values instead is one line |
| 13 | Time precision — **assumed** | Bounds are converted to UTC and truncated to the millisecond (`2026-10-31T23:00:00.123Z`) before they reach Elasticsearch | The `messages` mapping stores `createdAt` as `date` (`worker/index.py:35`), which holds milliseconds. Sending the truncation ourselves makes the bound deterministic instead of whatever ES does with microseconds. The SPA sends midnights, so whole days are exact |
| 14 | No words | `must: [{"match_all": {}}]` | The issue's own assumption; the filter clauses and `sort` are unchanged, so `search_after` still works |
| 15 | Hydration | Filtered by the **effective** channel set (`in` ∩ visible), not all visible channels; author and date are not re-checked in Postgres | A row's author, channel and `created_at` never change, so the index cannot be stale about them (ADR 260914 is about bodies and deletion). Re-checking dates in Postgres would also be at a different precision from #13 |
| 16 | Who resolves names | `SearchBox`, on submit, against `useWorkspaceMembers` and `useChannels` — both already cached by the sidebar (`DirectMessageList.tsx:42-43`) | Resolving on `/search` would need a `q`-to-ids rewrite of the URL after the first fetch had gone out with the raw text. `SearchBox` gains an `accessToken` prop |
| 17 | Where the chips show — **assumed** | On the results page, above the results, as a list "Search filters"; the box keeps showing only `q` on `/search` | The box is a single `<input>` in the sidebar. Chips inside it would need a custom editable control; moving them later touches `SearchFilterChips` only |
| 18 | Submitting from the box on `/search` — **assumed** | Keeps the filters already in the URL and adds the new ones (`from`/`in` unioned, a typed `after`/`before` replaces); from any other route it starts fresh. A blank box is a submit when filters remain | Otherwise editing the words would silently drop every chip. Removing a filter is the chip's ×. Changing to "replace" is one call in `SearchBox` |
| 19 | Matching details — **assumed** | Prefixes `from:` `in:` `after:` `before:` are case-insensitive; names compare after `normalize('NFC').toLowerCase()` | Auth compares names case-folded (`auth/names.py:96-98`), and display names are unique per that key, so at most one member matches |
| 20 | `in:#name` — **assumed** | Matched against the channel list's first page (`useChannels`), non-DM channels by `name`; `in:@name` against the DMs in that list by partner | The same list the sidebar shows. A channel beyond the first page stays as words with a warning; widening it means paging the list |
| 21 | Warnings — **assumed** | Derived by `SearchPage` from the syntax tokens still in `q`: `No one called @gracy` (from), `No channel called #plat` (in:#), `No direct message with @gracy` (in:@), `Not a date: 2026-02-30` (after/before) | Context-free, so a reload or a shared link shows the same warnings. The first is the issue's own text |
| 22 | Dates — **assumed** | `after:D` is local midnight starting D; `before:D` is local midnight starting D, so `before:2026-11-08` excludes the 8th. The zone is the browser's (`Intl.DateTimeFormat().resolvedOptions().timeZone`), passed to the parser so it is testable in any zone | Req 3 and Req 6 read literally. "Through the 8th" would be `before:2026-11-09`, a one-line change |
| 23 | Chip labels — **assumed** | `from: <display name>` or `from: Unknown person`; `in: #general`, `in: <partner>` for a DM, `in: #…` while unknown or unseeable; `after: YYYY-MM-DD` / `before: YYYY-MM-DD`, the instant's date in the browser's zone | See *Corrections* for "Unknown person". `#…` is what a search result already shows for a channel it can't name (doc 06 §5.4) |
| 24 | Workspace switch — **assumed** | All four filters are dropped (URL replaced with `/search?q=<q>`); `q` stays, as today | User and channel ids belong to the old workspace; "filters reset" names no exception for dates |
| 25 | Empty `q` in URLs and requests — **assumed** | Omitted (`/search?from=…`, no `q` on the request) | Both forms are valid on the server; one canonical URL keeps resubmit detection a string compare |
| 26 | Too many filters in the SPA — **assumed** | No client cap: the server's 400 shows through `ProblemBanner` | A cap in the parser would be a second copy of the server's rule |
| 27 | Empty result without words — **assumed** | `No messages match these filters.`; with words, unchanged `No messages match "q".` | — |
| 28 | The record | Register **D52**, 🟢 once built, its assumed parts marked; no ADR | The issue's *Record* list asks for the register and docs 02/06 only. ADR 260914 still holds unchanged |
| 29 | Resolving against a directory or list that is pending or stale — **assumed** | On submit, `SearchBox` parses against the cache. If every `from:`/`in:` token resolves, it navigates at once (as today). If one misses — the query has no data yet, or the name is newer than the cache — it refetches **both** the directory and the channel list once (`queryClient.refetchQueries({ queryKey, exact: true }, { cancelRefetch: false })`, which joins a fetch already in flight and swallows a failure: `query-core/build/modern/queryClient.js:165-174`, `query.js:188-192`), then parses again against the cache; only what still misses stays as words with its warning. A failed refetch resolves against what is cached. If the workspace changed while it waited, the submit goes nowhere. After the wait the target is compared with the location as it is then (a ref), so a second Enter that joined the same wait is a resubmit, not a second history entry | Holding every submit until both queries settle would make a plain-words search wait on two fetches it doesn't need; accepting the false warning would bake "No one called @grace" into a URL. One refetch per submit bounds the wait to a fetch plus the app's single retry (`main.tsx:21-24`). The same `refetchQueries` call is how `useChannelListRefresh` already refetches the list. Changing to "hold until settled" is the same function minus the miss check |

Nothing here touches a 🔴 entry. **D29** (reindex) is the nearest: no mapping field is added, so no
reindex is needed (`authorId`, `channelId`, `createdAt` exist at `worker/index.py:31-35`). **D8c** 🟡
stays: the filters are parameters on the thin proxy.

## Corrections to the issue

1. **"Unknown person, like elsewhere"** — nowhere in the SPA says that. An unknown id renders as
   a shortened id (`useWorkspaceMembers.ts:14-18`, `shortId`). The plan follows the issue's words
   for the chip only (decision 23); the rest of the SPA is unchanged.
2. **`from:@grace` and "exact match only"** agree only because the test stack's Grace is called
   `grace` (`tests/bdd/steps/conftest.py:32`). `from:@grace` does not match a member called
   "Grace Hopper"; `from:@"Grace Hopper"` or `from:@Grace Hopper` does.
3. **Assumptions checked:** `createdAt` in the index is the row's `created_at`
   (`messaging/indexing.py:65`, `testkit/search.py:54`); the directory pages to exhaustion
   (`lib/auth/api.ts:162-184`).

## Test approach — recommendation to the test pair

**BDD outside-in, with one scenario,** because this changes a journey the suite already has
(`search.feature`) and the issue asks for exactly one. Everything else goes down the pyramid.

| Behaviour | Layer | File |
|---|---|---|
| Ada searches `from:@grace in:#general` and sees only Grace's message there, with both chips | **BDD** | `tests/bdd/features/search.feature` |
| Parsing, counting, ISO offsets, `after` < `before`, blank `q` with/without filters, `in` ∩ visible, the ES request | unit | `messaging/tests/unit/test_search_filters.py`, `test_search_query.py` |
| Each filter against real ES and Postgres; empty page for an unseeable `in`; no words; paging a date range; short pages; leaving a private channel; 400s | integration | `messaging/tests/integration/test_search.py` |
| The syntax parser, dates in non-UTC zones, warnings, URL round trip | Vitest | `features/search/searchSyntax.test.ts` |
| Chips from the URL, ×, warnings, no-words search, Load more, cache return, workspace switch | Vitest | `features/search/SearchPage.test.tsx` |
| Box → URL, merge on `/search`, blank-with-filters, resubmit | Vitest | `features/search/SearchBox.test.tsx` |

**What no test covers:** how Elasticsearch rounds a bound finer than a millisecond — decision 13
removes the case rather than testing it; the browser's real zone in the journey (the stack runs
in one zone; the parser is proven in three); and decision 29's second Enter joining a wait (MemoryRouter
exposes no history length to count entries by).

**Baseline**, from `docs/test-report.md` at `e35b47b6fb07`: Unit 2524 passed (pytest and Vitest
together), Integration 703, End-to-end 31. Expected counts are "N or more".

## Global constraints

- Workspace from the `wsp` claim only (CH001); `in` narrows the visible set and can never add to it.
  An unseeable `in` channel is a 200 empty page, never 403/404 (issue, *Decided already* 4).
- Plain `require_user` — a read, outside the fail-closed set (Conventions §5.2).
- Problem Details for every 400 (Conventions §4.2); keyset paging only, never `OFFSET` (CH005).
- TanStack Query owns the results; nothing goes in Zustand (D24). The workspace id leads the key.
- No new env var, no migration, no mapping change. No chart change: `/api/v1/search` is already in
  `charts/collabhub/templates/ingress.yaml:62` (checked).
- Vitest queries by role, label or text; `data-testid` only for the BDD page object.

## File map

| File | Change | Responsibility | Task |
|---|---|---|---|
| `messaging/tests/unit/test_search_filters.py` | create | parse, validate, narrow, request | 1 |
| `messaging/tests/unit/test_search_query.py` | modify | `q` no longer required (an existing test the change breaks) | 1 |
| `messaging/tests/integration/test_search.py` | modify | filters against ES + Postgres | 2 |
| `frontend/src/features/search/searchSyntax.test.ts` | create | the parser | 3 |
| `frontend/src/features/search/SearchPage.test.tsx` | modify | chips, warnings, paths | 3 |
| `frontend/src/features/search/SearchBox.test.tsx` | modify | box → URL; existing renders gain `accessToken` and side-lookup stubs | 3 |
| `tests/bdd/features/search.feature` · `steps/test_search_steps.py` · `pages/chat_page.py` | modify ×3 | the journey | 4 |
| `messaging/messaging/search.py` | modify | `SearchFilters`, `parse_filters`, `effective_channels`, `validate_query`, `candidate_query`, `search_messages` | 5 |
| `messaging/messaging/routers/search.py` | modify | the four parameters, the 400s | 5 |
| `frontend/openapi/messaging.json` · `frontend/src/types/messaging.ts` | regenerate | the contract | 6 |
| `frontend/src/lib/api/messaging.ts` | modify | `SearchFilters`, `searchMessages(…, filters, cursor)` | 6 |
| `frontend/src/features/search/searchSyntax.ts` | create | parser, URL, dates, warnings | 7 |
| `frontend/src/features/search/useSearch.ts` | modify | filters in key and request | 7 |
| `frontend/src/features/search/SearchFilterChips.tsx` | create | chips and × | 7 |
| `frontend/src/features/search/SearchPage.tsx` · `SearchBox.tsx` | modify | URL → filters, warnings, switch reset; submit → URL | 7 |
| `frontend/src/features/channels/ChatLayout.tsx` | modify | pass `accessToken` to `SearchBox` (`:251`) | 7 |
| `docs/design/02-messaging-service.md` · `06-frontend-spa.md` · `07-open-decisions-register.md` · `docs/plans/ch06/gherkin/00-scenario-vocabulary.md` | modify | the record | 8 |

Paths shortened from `src/services/` and `src/`. Deliberately unchanged: `worker/index.py` (mapping
has the fields); `testkit/search.py` (a test overrides `createdAt` in the dict it passes,
`search.py:54`); `ChatLayout.test.tsx` and `App.*.test.tsx` (the sidebar already stubs the channel
list and the directory, and `SearchBox` reads the same query keys, so no new request); `useChannelNames.ts`
(reused for `in` chips); `tests/bdd/conftest.py` (truncation unchanged, no table added).

## How this plan runs

| Phase | Tasks | Who | Ends with |
|---|---|---|---|
| **RED** | 1–4 | test-writer | failing unit, integration, Vitest and BDD steps, each for the reason given — **test-reviewer gate** |
| GREEN — backend | 5–6 | code-writer | Tasks 1–2 pass; contract regenerated, API client takes filters |
| GREEN — SPA | 7 | code-writer | Task 3 passes; `tsc` clean |
| Finish | 8–9 | code-writer | the record, then verification (the journey's first run) |

One red phase: the SPA's tests stub `GET /api/v1/search/messages` by path and read the request's
query string, so they need no new generated type. `tsc` is red until Task 6–7 (the new
`SearchBox` prop, `searchSyntax` imports), for the same reason as the tests.

---

## Task 1: The rules (RED)

**Files:** `src/services/messaging/tests/unit/test_search_filters.py` (create),
`test_search_query.py` (modify)

**Interfaces** — in `messaging.search`, for Task 5:

```python
MAX_FILTER_VALUES = 10

@dataclass(frozen=True)
class SearchFilters:
    authors: tuple[uuid.UUID, ...] = ()
    channels: tuple[uuid.UUID, ...] = ()
    after: datetime | None = None          # aware
    before: datetime | None = None         # aware
    @property
    def given(self) -> bool: ...           # any of the four set

NO_FILTERS = SearchFilters()

class FilterError(Exception):              # .field: "from" | "in" | "after" | "before"; .message: str
    def __init__(self, field: str, message: str) -> None: ...

def parse_filters(*, authors: Sequence[str] = (), channels: Sequence[str] = (),
                  after: str | None = None, before: str | None = None) -> SearchFilters
def validate_query(raw: str, filters: SearchFilters = NO_FILTERS) -> str   # "" allowed iff filters.given
def effective_channels(visible: Sequence[uuid.UUID], filters: SearchFilters) -> list[uuid.UUID]
def candidate_query(workspace_id, channel_ids, query: str, page, filters: SearchFilters = NO_FILTERS) -> dict
```

`parse_filters` checks in this order and raises on the first failure: `from` count, `from` ids,
`in` count, `in` ids, `after`, `before`, then `after < before`. Duplicates are collapsed keeping
first-seen order. A timestamp is `datetime.fromisoformat` and must carry `tzinfo`. `after` and
`before` compare as instants. ES bounds: `{"range": {"createdAt": {"gte": A, "lt": B}}}`, only the
keys given, each `dt.astimezone(UTC)` formatted `%Y-%m-%dT%H:%M:%S.mmmZ` (truncated).

Reference every name as `search.<name>` on the module already imported (`from messaging import
search`), never `from messaging.search import …`: an import of a missing name is a collection error
that would hide the tests below that run.

| Test (`test_search_filters.py`) | Proves | Expected red |
|---|---|---|
| `test_no_filters_is_no_filters` | all empty → `== search.NO_FILTERS`, `.given is False` | `AttributeError: … has no attribute 'parse_filters'` |
| `test_each_filter_alone_is_a_filter` (param: one author / one channel / after / before) | `.given is True` for each input alone | same |
| `test_ten_authors_pass_and_eleven_are_refused` | boundary both sides; `FilterError.field == "from"`, message "At most 10 people." | same |
| `test_ten_channels_pass_and_eleven_are_refused` | same for `in`, "At most 10 channels." | same |
| `test_eleven_copies_of_one_id_are_refused` | raw count, decision 12 | same |
| `test_a_repeated_id_is_kept_once_in_order` | `(b, a)` from `[b, a, b]` | same |
| `test_an_id_that_is_not_a_uuid_is_refused` (param: `from`/`in` × `"grace"`, `""`) | field and "Not a user id." / "Not a channel id." | same |
| `test_timestamps_with_an_offset_are_accepted` (param: `…+01:00`, `…Z`) | equal to the expected aware instant | same |
| `test_a_timestamp_without_an_offset_is_refused` (param: `after`/`before` × `2026-11-01T00:00:00`, `2026-11-01`, `yesterday`, `1700000000`) | field, "Use an ISO 8601 timestamp with an offset." | same |
| `test_after_must_be_earlier_than_before` | equal → `before` error; 1 µs earlier → passes; later → error | same |
| `test_after_and_before_compare_as_instants` | `after=01:00+01:00`, `before=00:30Z` passes (00:00Z < 00:30Z); swapped offsets fail. A string compare gets both wrong | same |
| `test_a_blank_query_with_any_one_filter_is_allowed` (param: four filters) | `validate_query("  ", f) == ""` | same |
| `test_a_blank_query_with_no_filter_is_still_refused` | `QueryRequiredError` with `search.NO_FILTERS` passed explicitly | `AttributeError: … 'NO_FILTERS'` |
| `test_in_narrows_to_the_visible_channels_it_names` | visible `[a,b,c]`, in `[b,x]` → `[b]` | `AttributeError` |
| `test_no_in_means_every_visible_channel` | `[a,b,c]` unchanged | same |
| `test_in_naming_only_unseeable_channels_leaves_none` | → `[]` | same |
| `test_no_words_matches_everything_still_inside_the_tenancy_filters` | `must == [{"match_all": {}}]` **and** workspace + channel terms still in `filter` | same |
| `test_words_and_a_filter_together` | `must` is the `match`; `authorId` terms present | same |
| `test_from_filters_on_author_ids_and_only_when_given` | terms present with authors; no `authorId` clause without | same |
| `test_after_is_gte_and_before_is_lt` (param: after only / before only / both / neither) | exact `range` dict, or no range clause | same |
| `test_bounds_are_sent_in_utc_to_the_millisecond` | `2026-11-01T00:00:00.123987+01:00` → `"2026-10-31T23:00:00.123Z"` | same |

Modify in `test_search_query.py`: `test_the_route_caps_the_query_at_200_characters` becomes
`test_the_route_caps_the_query_and_takes_the_filters` — `q` is not required and keeps
`maxLength` 200; `from` and `in` are `array` query parameters; `after`, `before` exist. **Red:**
`q["required"] is True` today, and there is no `from` parameter.

- [ ] Write; run `uv run pytest src/services/messaging/tests/unit/test_search_filters.py
  src/services/messaging/tests/unit/test_search_query.py`; record each failure. Leave uncommitted.

## Task 2: Filters against Elasticsearch and Postgres (RED)

**Files:** `src/services/messaging/tests/integration/test_search.py` (modify — its helpers can't
be imported from a second file, TID251)

**Interface** — the wire contract Tasks 3, 5, 6 depend on:

```
GET /api/v1/search/messages?q=&from=<uuid>&from=…&in=<uuid>&…&after=<iso8601+offset>&before=…&limit=&cursor=
  → 200 MessageListResponse {items, nextCursor}     (unchanged shape)
  → 400 validation-error, errors.{q|from|in|after|before|cursor}: [message]
```

Add a helper `found_with(client, headers, params: dict) -> list[str]` (bodies) beside `found` —
`from`/`in` are Python keywords, so params go as a dict; httpx sends a list as repeated keys. Seed
dates by indexing `{**sent, "createdAt": "2026-11-01T09:00:00+00:00"}`, sending in the same order
as the timestamps so ids and dates agree (issue, *Where the rules meet*: dates and the cursor).

| Test | What it proves | Expected red |
|---|---|---|
| `test_from_keeps_one_authors_messages_and_several_mean_any` | Ada and Grace both post "standup …" in one channel; `from=GRACE` → Grace's only; `from=[ADA, GRACE]` → both | Ada's message returned: `from` ignored |
| `test_from_takes_any_user_id_and_checks_no_membership` | `from=<never-seen uuid>` → `200 []`; `from=GRACE` beside it finds hers (a user who left is just an id: Messaging holds no workspace membership) | the random id returns every match |
| `test_in_keeps_one_channel_and_several_mean_any` | three channels; `in=[a]`; `in=[a,b]` excludes c | c's message returned |
| `test_an_in_with_nothing_visible_never_asks_elasticsearch` | under `client_for(elasticsearch_url="http://127.0.0.1:1")` (the 503 test's pattern, `:234`), Ada has a visible channel; `in=<random uuid>` → `200 {"items": [], "nextCursor": None}`; the same client with `in=<her channel>` → 503, so Elasticsearch really is asked when the set isn't empty | 503: `in` ignored, ES asked |
| `test_from_in_and_after_together_need_all_three` | target: Grace in A at 10:00Z; Ada in A at 10:00 (fails `from`), Grace in B at 10:00 (fails `in`), Grace in A at 08:00 (fails `after`); `from=GRACE&in=A&after=09:00Z`, no `q` → the target only. Each extra is let in by dropping its one filter | 400 (`q` required) |
| `test_an_in_channel_you_cannot_see_is_an_empty_page` | Grace, with a matching message in `general` she can see, searches `in=<Ada's private>` → exactly `{"items": [], "nextCursor": None}`, the same JSON as `in=<visible channel with no hits>`; Ada (a member) finds the private one | general's message returned |
| `test_a_dm_can_be_an_in_filter` | `in=<dm>` finds the DM message for a member, not a channel message with the same word | the channel message returned too |
| `test_after_is_inclusive_and_before_exclusive` | 09:00/10:00/11:00Z; `after=10:00Z` → 10, 11; `before=10:00Z` → 09; both → 09, 10; `after=11:00+01:00` → 10, 11 (offset honoured) | all three returned |
| `test_filters_without_words_return_visible_top_level_messages_newest_first` | `from=GRACE`, no `q`: Grace's two messages newest first; not her reply, not her deleted message, not her message in a private channel Ada isn't in | 400 (`q` required) |
| `test_q_may_be_absent_or_blank_with_a_filter` (param: no `q` key / `q=""`) | 200 | 400 |
| `test_no_words_and_no_filter_is_a_400` (param: no `q` / `q="  "`) | `errors.q == ["Enter something to search for, or a filter."]`, same `detail` | "Field required" / "Enter something to search for." |
| `test_a_filter_that_is_not_valid_is_a_400_on_its_field` (param: 11 `from`; 11 `in`; `from=grace`; `in=x`; `after=2026-11-01`; `before=soon`; `after==before`) | 400 problem+json, the field and message of decisions 10–11; a visible channel exists so nothing returns early | 200 |
| `test_ten_of_each_filter_is_accepted` | 10 `from` + 10 `in` → 200 | 200 already — **passes at red**; it is the boundary's positive half, kept beside the 400 above |
| `test_paging_a_date_range_without_words` | 3 messages in range + 1 before it; `limit=2`: page 1 newest two with a cursor, page 2 the third and `null`; the out-of-range one never | 400 |
| `test_a_filtered_page_can_be_short_and_still_have_more` | 3 of Grace's indexed, the newest deleted; `from=GRACE`, `limit=2` → page 1 one item and a cursor; page 2 the oldest, `null` | 400 |
| `test_leaving_a_private_channel_drops_it_from_an_in_search` | Ada adds Grace to "leadership" (`POST /channels/{id}/members {"userId"}`), both "leadership" and "general" hold a match; Grace `in=leadership` → only leadership's; Ada removes her; same request → `[]` | general's returned too |
| `test_a_cursor_reused_with_other_filters_pages_the_new_results` | cursor from `q=standup` page 1, reused with `from=GRACE` → Grace's older than the cursor only (decision 4) | Ada's returned |

- [ ] Write; run `uv run pytest src/services/messaging/tests/integration/test_search.py`; existing
  tests still pass. Docker down is a stop, not a red. Leave uncommitted.

## Task 3: The SPA (RED)

**Files:** `src/frontend/src/features/search/searchSyntax.test.ts` (create),
`SearchPage.test.tsx`, `SearchBox.test.tsx` (modify)

**Interfaces** — Task 7 implements; `SearchFilters` lives in `lib/api/messaging.ts` (Task 6):

```ts
export interface SearchFilters { from: string[]; in: string[]; after: string | null; before: string | null }
// features/search/searchSyntax.ts
export const NO_FILTERS: SearchFilters
export function hasFilters(f: SearchFilters): boolean
export interface SyntaxContext { members: readonly WorkspaceMember[]; channels: readonly Channel[]; timeZone: string }
export function parseSearchText(text: string, ctx: SyntaxContext): { q: string; filters: SearchFilters }
export function mergeFilters(kept: SearchFilters, added: SearchFilters): SearchFilters
export function unresolvedWarnings(q: string): string[]
export function filtersFromParams(params: URLSearchParams): SearchFilters
export function searchPath(q: string, filters: SearchFilters): string  // '/search?q=…&from=…&in=…&after=…&before=…', empty q omitted
export function localMidnight(date: string, timeZone: string): string | null  // 'YYYY-MM-DD' → ISO UTC with ms and Z; null if not a calendar date
export function formatFilterDate(iso: string, timeZone: string): string       // 'YYYY-MM-DD'
// SearchBox props gain accessToken: string; useSearch(accessToken, workspaceId, q, filters)
```

`q` is the words left, single-spaced and trimmed. Instants are `toISOString()` form, so no `+`
reaches a query string.

**`searchSyntax.test.ts`** — expected red for the file: `Failed to resolve import "./searchSyntax"`
(every test needs it). Members `grace`, `Grace`… use two that share a prefix where it matters.

| Test | Proves |
|---|---|
| `recognises from:@name case-insensitively, anywhere in the text` | `standup FROM:@GRACE notes` → from `[grace]`, q `standup notes` |
| `takes a quoted name with spaces` | `from:@"Grace Hopper" x` → Grace Hopper, q `x` |
| `takes the longest display name an unquoted name matches` | members "Grace" and "Grace Hopper": `from:@Grace Hopper standup` → Hopper; `from:@Grace standup` → Grace |
| `resolves two filter tokens side by side` | `from:@Grace in:#general` → both filters, q `""` |
| `matches names exactly, never by prefix` | `from:@gra` with "grace" → no filter, q `from:@gra` |
| `resolves in:#name to a channel, not a DM's stored name` | `in:#General` → general's id; `in:#dm:…` stays |
| `resolves in:@name to the direct message with that person` | DM listed → its id; member with no DM listed → stays in q |
| `leaves an unknown channel in the words` | `in:#plat` → q `in:#plat` |
| `reads a date as local midnight in the given zone` | `America/New_York`: `after:2026-11-01` → `2026-11-01T04:00:00.000Z`, `before:2026-11-08` → `2026-11-08T05:00:00.000Z` (DST ends between); `Asia/Kolkata`: `after:2026-11-01` → `2026-10-31T18:30:00.000Z`; `UTC` → `…T00:00:00.000Z` |
| `leaves a date that is not a calendar date in the words` | `after:2026-02-30`, `after:2026-13-01`, `before:soon` stay |
| `collects repeated filters once each` | two `from:` tokens → both ids; the same twice → once |
| `turns from:@grace in:#general into filters and no words` | q `""` |
| `warns once for each unresolved token` | `unresolvedWarnings('from:@gracy in:#plat in:@bob after:2026-02-30 standup')` → the four texts of decision 21, in order; `'standup notes'` → `[]` |
| `warns with a quoted name as typed` | `from:@"Gracy H"` → `No one called @Gracy H` |
| `round-trips filters through the URL` | `filtersFromParams(new URL(searchPath(q, f), 'http://x').searchParams)` equals `f`; empty q omitted; repeated `from` |
| `merges kept and added filters` | union in order without duplicates; added `after` replaces kept, an absent one keeps it |
| `knows when any filter is set` | `hasFilters(NO_FILTERS)` false; each of the four alone true |
| `formats a filter date in the given zone` | `2026-11-01T04:00:00.000Z` in New York → `2026-11-01`; in UTC → `2026-11-01`; `2026-10-31T18:30:00.000Z` in Kolkata → `2026-11-01` |

**`SearchPage.test.tsx`** (add; existing tests unchanged). Stub the directory with
`Grace Hopper` (`GRACE`) and the list with `general`; `after` instants at **noon UTC** so the
chip's date reads `2026-11-01` in every zone a dev machine is in. Requests are read from
`searchRequests()`'s `url.searchParams`. The file imports nothing new, so each test fails on its
own assertion.

| Test | Proves | Expected red |
|---|---|---|
| `searches with the URL’s filters and shows each as a chip, as a reload or shared link would` | `/search?q=standup&from=GRACE&in=GENERAL&after=…` → request has `q`, `getAll('from')==[GRACE]`, `in`, `after`; chips `from: Grace Hopper`, `in: #general`, `after: 2026-11-01` in list "Search filters"; a second render with `in=<DM with Grace>` → `in: Grace Hopper`, no `#` | request has no `from` |
| `searches with filters and no words` | `/search?from=GRACE` → one request, no `q` param; results listed | no request ("Type in the search box…") |
| `says no messages match these filters when there are no words` | the empty text of decision 27 | intro text instead |
| `names an id the directory does not know Unknown person` | `from=GRACE&from=STRANGER` → `from: Grace Hopper` **and** `from: Unknown person` | no chips |
| `shows a placeholder chip and an empty page for an in channel the reader cannot see` | detail 404 → `in: #…`; empty page → the "match" text | no chip |
| `removing a chip searches again without it and keeps the rest` | click "Remove filter from: Grace Hopper" → `location().search` has no `from`, still `in`; a new request without `from` | no button |
| `warns about a token that did not resolve and searches it as words` | `q=from:@gracy standup` → `No one called @gracy` in list "Search warnings"; request `q` is the whole text; `q=standup` alone shows no warning list | no warning |
| `load more keeps the filters` | page 2 request carries `from` and `cursor` | first request has no `from` |
| `a return to a filtered search shows the cached list, then refetches` | as the existing cache test, under `?q=x&from=GRACE`, and both requests carry `from` | requests lack `from` |
| `on a workspace switch drops the filters and searches the words in the new workspace` | rerender A→B as the existing switch test (`App.tsx:138-147`: `SearchRoute` passes the session's props and is not keyed, so a rerender is the real path); B's held request has `q` and no `from`/`in`/`after`/`before`; `location().search === '?q=zeppelin'`; A's results and chips gone | `location().search` keeps `&from=` |

**`SearchBox.test.tsx`** — existing renders gain `accessToken="token"`, and a `beforeEach`
stubs `/api/v1/channels` (general, a DM with Grace) and `auth.members` (Grace Hopper): the box now
reads both, and an unstubbed request fails the test (`test/setup.ts:41`). Existing tests must still
pass at red.

| Test | Proves | Expected red |
|---|---|---|
| `turns recognised filters into URL parameters and the rest into q` | `standup from:@"Grace Hopper" in:#general{Enter}` → `q=standup`, `from=GRACE`, `in=GENERAL` | `q` is the whole text, no `from` |
| `keeps an unknown name in the words beside one it resolves` | `from:@gracy from:@"Grace Hopper" standup{Enter}` → `from=GRACE` only, and `q` is `from:@gracy standup` | no `from` param |
| `submits filters with no words` | `from:@"Grace Hopper"{Enter}` → `/search?from=GRACE` | `q=from:@…` |
| `on /search keeps the filters already applied and adds the new ones` | at `/search?q=x&from=GRACE`, type `y in:#general` → `q=y&from=GRACE&in=GENERAL`; the same text from `/` gives no `from` | `from` dropped |
| `a blank box on /search with filters searches the filters alone` | clear, Enter → `?from=GRACE`; blank on `/` still submits nothing (existing) | nothing submitted |
| `resubmitting a filtered search refetches without a new history entry` | at `/search?q=x&from=GRACE`, Enter → second request; URL unchanged | navigates to `?q=x` |

Decision 29's tests replace the `beforeEach` stubs with per-call ones: `auth.membersBy((ws, call) => …)`
(`test/api.ts:439`, a promise reply holds the fetch) and `messaging.get('/api/v1/channels', () => …)`
with a counter in the closure. Calls are counted from `requests()` by path.

| Test | Proves | Expected red |
|---|---|---|
| `waits for a directory still loading before it resolves a name` | members held on call 1; channels answered; type `from:@"Grace Hopper" standup{Enter}`; once the members request is recorded, `location().pathname` is still `/`; release → `vi.waitFor` the URL `?q=standup&from=GRACE`. A build that parses the empty cache navigates at once with the token in `q` | navigates at once, whole text as `q` |
| `refetches once for a name it does not know, and finds someone who joined since` | members call 1 `[Grace Hopper]`, later calls add `Linus` (`LINUS`). `from:@"Grace Hopper"{Enter}` → `from=GRACE`, still **one** members call (a hit asks nothing); then on `/search` `from:@Linus{Enter}` → two calls, URL has `from=LINUS` and `from=GRACE`; then `from:@nobody{Enter}` → exactly three calls, `q` is `from:@nobody` | no `from` param |
| `refetches the channel list for a channel created since it loaded` | channels call 1 `[general]`, later `[general, launch]`; `in:#launch{Enter}` → `in=LAUNCH`, two channel calls | no `in` param |
| `still searches the words when the refetch fails` | members call 2 answers 500 (`server.use(http.get(AUTH_URL + '/api/v1/workspaces/:workspaceId/members', …))` after the first load, as `api.ts:443` registers it); `from:@Linus standup{Enter}` → navigates with `q` `from:@Linus standup` | today's box passes the URL check but reads no directory: zero members calls, not two |
| `a submit waiting when the workspace changes goes nowhere` | members held; `from:@Linus{Enter}`; rerender with workspace B; release A's fetch; `sleep(20)` after the release (anchor: A's members request recorded and answered); `location().pathname` is `/`. Then, as the positive, B's box submits `zeppelin` → `/search?q=zeppelin` | today's box navigates at once to `/search?q=from%3A%40Linus`: `pathname` is `/search` |

- [ ] `npm --prefix src/frontend ci` if needed; run `npm --prefix src/frontend test --
  src/features/search`; record each failure. Leave uncommitted.

## Task 4: The journey (RED)

**Files:** `tests/bdd/features/search.feature`, `steps/test_search_steps.py`, `pages/chat_page.py`

Add to `search.feature`, after the existing scenario:

```gherkin
  # Filters are resolved in the browser and applied by Messaging. Grace's message in
  # #general is sent last: seeing it means the Worker has indexed the two before it,
  # so their absence is the filters at work, not index lag.
  Scenario: Ada narrows a search to what Grace said in one channel
    Given Ada has created a public channel named "general"
    And Ada has created a public channel named "random"
    And Ada has sent "the zeppelin is late" in "general"
    And Grace has sent "the zeppelin is in the hangar" in "random"
    And Grace has sent "the zeppelin lands at dawn" in "general"
    When Ada searches for "from:@grace in:#general"
    Then Ada sees "the zeppelin lands at dawn" in the search results
    And Ada sees the search filter "from: grace"
    And Ada sees the search filter "in: #general"
    And Ada does not see "the zeppelin is late" in the search results
    And Ada does not see "the zeppelin is in the hangar" in the search results
```

- Reused verbatim: `Ada has created a public channel named`, `Ada has sent "{body}" in "{name}"`,
  `Grace has sent "{body}" in "{channel}"`, `Ada searches for`, `Ada sees "{body}" in the search
  results`. New, in `test_search_steps.py`: `Then Ada sees the search filter "(?P<label>[^"]*)"`
  and `Then Ada does not see "(?P<body>[^"]*)" in the search results`.
- `ChatPage.has_search_filter(label)` — `search-filter` with `data-filter-label="<label>"`, through
  `_holds(expect(…).to_be_visible())`; `ChatPage.lacks_search_result(body)` —
  `expect(self._result(body)).to_have_count(0)`. Both are asked after the positive `Then`.
- Markup they match (Task 7): `<li data-testid="search-filter" data-filter-label="from: grace">`.
- **Red:** the scenario can't run before the code-writer. `uv run pytest tests/bdd --collect-only
  -q` parses; `--generate-missing --feature tests/bdd/features` prints stubs for the two new
  phrases until the step functions exist, and nothing once they do. Against today's code the
  scenario would fail at `Then Ada sees "the zeppelin lands at dawn" in the search results`: the
  box sends `from:@grace in:#general` as words, `search` waits out its ten seconds on
  `search-empty`, and no row matches.

- [ ] Write; run the two commands; leave uncommitted.

## Task 5: Messaging (GREEN)

**Files:** `messaging/search.py`, `messaging/routers/search.py`

- [ ] `search.py` to Task 1's interface. `search_messages(…, query, page, filters=NO_FILTERS)`:
  `visible = channels.visible_ids(…)`; `channel_ids = effective_channels(visible, filters)`; empty →
  `Page([], None)` before Elasticsearch (unchanged rule); `_candidate_ids` and `_hydrate` get
  `channel_ids` (decision 15). Update the module docstring's three steps.
- [ ] Route signature (the aliases are the point — `from` and `in` are Python keywords):

  ```python
  q: Annotated[str, Query(max_length=search.MAX_QUERY_CHARS)] = "",
  from_: Annotated[list[str], Query(alias="from")] = [],   # noqa: B006 — FastAPI copies defaults
  in_: Annotated[list[str], Query(alias="in")] = [],
  after: str | None = None,
  before: str | None = None,
  ```

  `parse_filters` first, `FilterError` → `ProblemException.validation_error(e.message,
  errors={e.field: [e.message]})`; then `validate_query(q, filters)`, `QueryRequiredError` → the new
  `q` message. Everything after is unchanged.
- [ ] Task 1: all pass. Task 2: all pass, existing search tests too. Leave uncommitted.

## Task 6: The contract and the API client (GREEN)

- [ ] `uv run python -m messaging.openapi > src/frontend/openapi/messaging.json`, then `npm
  --prefix src/frontend run generate:api`.
- [ ] `lib/api/messaging.ts`: export `SearchFilters`; `searchMessages(accessToken, q, filters,
  cursor?)` passes `{ q: q || undefined, from: filters.from, in: filters.in, after: filters.after ??
  undefined, before: filters.before ?? undefined, cursor }`. openapi-fetch drops `undefined` and
  empty arrays and sends an array as repeated `from=…` keys, each `encodeURIComponent`ed
  (`node_modules/openapi-fetch/dist/index.mjs:399-419`, `364-397`). Leave uncommitted.

## Task 7: The SPA (GREEN)

- [ ] `searchSyntax.ts` to Task 3's interface. `localMidnight`: check the date is real
  (`Date.UTC` round trip), guess `Date.UTC(y, m-1, d)`, find the zone's offset at the guess with
  `Intl.DateTimeFormat(…, { timeZone, hourCycle: 'h23', … }).formatToParts`, subtract, and recheck
  the offset at the result (the DST case in Task 3).
- [ ] `useSearch(accessToken, workspaceId, q, filters)`: key `['search', workspaceId, q,
  filters]`; `enabled: q !== '' || hasFilters(filters)`; the rest unchanged.
- [ ] `SearchFilterChips` — `<ul aria-label="Search filters">`, each `<li data-testid="search-filter"
  data-filter-label={label}><span>{label}</span><button aria-label={`Remove filter ${label}`}>×</button></li>`.
  Labels per decision 23: names from `directory.members`, and an id not there is passed through
  `nameFor` (so the directory's once-refresh for unknown ids runs) and labelled "Unknown person";
  channel titles from `useChannelNames` called once with the results' ids **and** `filters.in`.
  × navigates (push) to `searchPath(q, filters without that value)`.
- [ ] `SearchPage`: `filters = filtersFromParams(params)`; blank only when `q === ''` and no
  filters. Warnings list `<ul aria-label="Search warnings">` with `data-testid="search-warning"`
  items from `unresolvedWarnings(q)`. **Workspace switch:** keep the workspace the filters were read
  under in state; while it differs from the prop, use `NO_FILTERS` in render (so no request with old
  ids goes out) and, in an effect, `navigate(searchPath(q, NO_FILTERS), { replace: true })` and
  adopt the new workspace.
- [ ] `SearchBox({ accessToken, workspaceId, onNavigate })`: on submit `parseSearchText(text, {
  members, channels: list ?? [], timeZone })`. If any `from:`/`in:` token missed (decision 29 —
  `parseSearchText` can report this, or reparse and compare `q` before and after a refetch), `await
  Promise.all` of `refetchQueries` on `directoryKeys.members(ws)` and `channelKeys.list(ws)`, both
  `exact: true, cancelRefetch: false`, then parse again from `queryClient.getQueryData` (the
  directory caches `WorkspaceMember[]`; the list caches the page, so `.items` — `select` runs only in
  the observer). Drop the submit if a ref of the current `workspaceId` changed meanwhile. On
  `/search`, `mergeFilters(current, parsed)`, with `current` read from a location ref at that
  moment; nothing when q and filters are both empty; `target = searchPath(…)`; invalidate
  `searchKeys.results(workspaceId, q, filters)`; navigate unless `target` equals the current
  location's `searchPath`. A text with no missing token stays synchronous, so the existing tests'
  immediate `location()` checks hold. `ChatLayout.tsx:251` passes `current.accessToken`.
- [ ] Task 3 passes; `npm --prefix src/frontend run typecheck` clean. Leave uncommitted.

## Task 8: The record

- [ ] Doc 02: §3.1 table row → `/search/messages?q=&from=&in=&after=&before=`; §3.1.6 — `q`
  optional with a filter, the four parameters and their 400s, `in` ∩ visible with the empty-page
  rule, `match_all`, millisecond bounds, hydration by the effective set — and that a `+` in an
  offset must be percent-encoded (`%2B`), or it arrives as a space and is the 400 on its field.
- [ ] Doc 06 §5.4: "unchanged" goes; the syntax, resolution in the box (with decision 29's one
  refetch on a miss), chips, warnings, the URL,
  merge-on-`/search`, the switch reset, the key `['search', workspaceId, q, filters]`.
- [ ] Register: **D52** "Search filters", 🟢 built 2026-12, listing decisions 10–13, 17–27 and 29 as
  *assumed*; and a *Built against it* note on D8c.
- [ ] Scenario vocabulary: §40 "Search filters — two phrases, one journey (issue gh-18)".
- [ ] Sweep `docs/design`, `src/services/messaging` and `src/frontend/src` for "`q` is required"
  and "Enter something to search for." — docstrings in `routers/search.py`, `search.py`,
  `SearchPage.tsx`, `SearchBox.tsx`, `useSearch.ts` describe a `q`-only search. Leave uncommitted.

## Task 9: Verification

- [ ] `scripts/test.sh lint unit integration`, then `scripts/test.sh e2e` — each layer once; the
  whole e2e layer is the journey's first run (`-- -k search` only to iterate on a failure). Counts at
  or above the baseline.
- [ ] `python3 .claude/hooks/checks/conventions.py $(git diff --name-only HEAD)` and
  `.claude/hooks/security.sh`.
- [ ] **First real run**, on the Compose stack: `from:@<you>` with no words; `in:#general after:<today>`
  and reload; `from:@nobody` (warning, searched as words); × on a chip; switch workspace on
  `/search`. Expect it to find something the tests didn't: fix it with a test, record it below.
- [ ] If `main` moved, merge it and rerun the above. Fill in *Found while building*. Leave the
  worktree dirty.

## Found while building

Code-writer, round 1. No test failed after the build was written; nothing here is pinned by a new
test because no test was written (that is not this stage's to do).

- **`openapi/messaging.json` was edited, not regenerated by redirect.** The shell refuses `>` here, so
  the search path's parameters were written into the file by hand, copied from `python -m
  messaging.openapi` output (read through a pipe), and `npm run generate:api` then produced
  `types/messaging.ts`. The JSON is the output's, key for key. No test: `tsc` and the SearchPage tests
  type-check against it.
- **Detecting a miss (decision 29)** uses a pre-refetch signal, as plan-reviewer-2 asked:
  `hasUnresolvedLookups(q)` in `searchSyntax.ts` — `from:`/`in:` tokens still in `q`; a bad date never
  triggers a refetch. Pinned by the decision-29 SearchBox tests.
- **Date warnings** fire only for a value that is not a calendar date (checked with
  `localMidnight(…, 'UTC')`); a valid `after:2026-11-01` typed straight into a URL's `q` is words
  and gives no "Not a date" warning, since it is a date. No test.
- **Chip while the directory loads** shows `from: …`, not "Unknown person", until the directory has
  members (`SearchFilterChips` `directoryLoaded`): a slow directory is not a stranger. Pinned by
  `names an id the directory does not know Unknown person` (which waits on the real label).
- **Workspace switch order** follows test-reviewer-1's note: the new workspace is adopted only once the
  URL has lost its filters (`SearchPage`). Pinned by `on a workspace switch…`.
- **The box's `key`** follows `location.search`, not `q`, so it clears after a filter-only submit
  (test-reviewer-1). Pinned by `refetches once for a name it does not know…`.
- The Skill `superpowers:test-driven-development` was not installed in this environment; the
  discipline (one task, rerun after each change) was followed by hand.

## Not in this issue

- Thread replies in results; `has:attachment` or anything needing a mapping change (D29); free-text
  dates, saved searches, relevance sorting.
- A client-side cap on filter counts (decision 26); channels beyond the list's first page in
  `in:#name` (decision 20).

## Self-review

- **Requirements:** 1 `from` → Tasks 1, 2, 5 (`test_from_*`, counts); 2 `in` → Tasks 1, 2, 5
  (`test_in_*`, `test_a_dm_can_be_an_in_filter`, empty page); 3 dates → Tasks 1, 2
  (`test_after_*`, offsets, 400s); 4 optional words → Tasks 1, 2, 3 (`test_q_may_be_absent…`,
  `test_no_words_and_no_filter_is_a_400`, `searches with filters and no words`); 5 order/cursor →
  `test_paging_a_date_range_without_words`, `test_a_cursor_reused…`; 6 syntax → `searchSyntax.test.ts`,
  SearchBox tests, warnings; 7 names with spaces → quoted and longest-match tests; 8 shareable →
  `searches with the URL’s filters…`, the round trip, the journey.
- **Where the rules meet:** `in` ∩ visible → `test_in_narrows…`, `test_an_in_channel_you_cannot_see…`;
  `from` a user who left → `test_from_takes_any_user_id…`; no words and hydration →
  `test_a_filtered_page_can_be_short…`; dates and cursor → `test_paging_a_date_range…`; chips and
  URL → `names an id … Unknown person`, first SearchPage test.
- **Paths:** leave a private channel → `test_leaving_a_private_channel…`; cached return → `a return
  to a filtered search…`; workspace switch → `on a workspace switch…`; shared link to an unseeable
  `in` → integration empty page + `shows a placeholder chip…`; the assistant → every Task 2 test is
  query parameters alone. Resolving while the directory or list is pending or stale (decision 29) →
  the five SearchBox tests under it.
- **`in` ∩ visible empty, Elasticsearch not asked** → `test_an_in_with_nothing_visible_never_asks_elasticsearch`;
  each filter combined → `test_from_in_and_after_together_need_all_three`.
- **Decided already:** 1 → *Not in this issue*; 2 → decision 5, Task 5; 3 → count tests; 4 → empty
  page tests; 5 → no mapping change, D29 untouched.
- **Names:** `from`/`in`/`after`/`before` everywhere on the wire; `SearchFilters` (Python fields
  `authors`/`channels`, TS fields `from`/`in`); `search-filter`, `data-filter-label`.
- **Known ripple:** `test_search_query.py`'s route test and `SearchBox.test.tsx`'s renders change
  in RED (Tasks 1, 3); no GREEN task writes a test.

## Review responses

Round 1 (`reviews/plan-reviewer-1.md`):

1. **Fixed.** New decision 29 (**assumed**): parse against the cache, and on a `from:`/`in:` miss
   refetch the directory and the list once (joining a fetch in flight), parse again, then fall back
   to words with the warning; a failed refetch falls back the same way; a workspace switch during the
   wait drops the submit. Five SearchBox tests in Task 3 pin it — a held directory, a newcomer found on
   refetch with the call count on hit and miss, a new channel, a failed refetch, a switch mid-wait.
   Task 7's SearchBox bullet and Task 8's doc 06 line carry it.
2. **Fixed.** `test_an_in_with_nothing_visible_never_asks_elasticsearch` in Task 2, under the
   unreachable-Elasticsearch client, with the 503 on a visible `in` as its positive.
3. **Fixed.** The test is now `keeps an unknown name in the words beside one it resolves`, red until
   parsing exists.
4. **Fixed.** `test_from_in_and_after_together_need_all_three` in Task 2, each extra message excluded
   by exactly one filter.
5. **Fixed.** Task 8's doc 02 bullet adds the `%2B` sentence.

The review's *Left for later stages* note on the noon-UTC chip dates stands: CI runs in UTC, and the
test pair may pin the zone if they choose.
