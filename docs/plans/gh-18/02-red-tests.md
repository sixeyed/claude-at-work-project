# Red tests — gh-18, round 1

BDD outside-in, as the plan recommends: one journey, everything else lower down. Written: 49 unit
tests in a new `test_search_filters.py` plus the reworked route test; 25 integration tests; 3 Vitest
files (a new parser file, 10 SearchPage and 11 SearchBox tests); 1 BDD scenario. **Everything new
fails as planned except one, green by design (`test_ten_of_each_filter_is_accepted`)** (listed below). Ran: unit, integration (Docker up) and
Vitest; BDD binds but cannot run.

## Baseline
Before any change: `test_search_query.py` 12 passed (pytest, unit); `integration/test_search.py` 14
passed; `src/features/search` Vitest 23 passed (SearchPage 16, SearchBox 7).

After: `test_search_query.py` 11 pass (the existing ones) + the reworked route test red;
`integration/test_search.py` the 14 existing pass, 24 new red, 1 green by design;
`SearchPage.test.tsx` 16 existing pass + 10 red; `SearchBox.test.tsx` 7 existing pass + 11 red
(`it.each` counted as two of the seven); `searchSyntax.test.ts` does not load (all of it needs the
module).

## Tests
Observed red, first line of each failure (abbreviated where the line is long).

| File · test | Layer | Task | Proves | Observed red | Match |
|---|---|---|---|---|---|
| `test_search_filters.py` — all `parse_filters` tests (count, ids, offsets, instants, order, 10 + 11 boundaries; ~35 cases) | unit | 1 | the parser | `AttributeError: module 'messaging.search' has no attribute 'parse_filters'` (or `'FilterError'` for those that call `pytest.raises` first) | yes |
| `test_a_blank_query_with_any_one_filter_is_allowed` ×4 | unit | 1 | blank `q` + each filter alone | `no attribute 'SearchFilters'` | yes |
| `test_a_blank_query_with_no_filter_is_still_refused` | unit | 1 | guard's positive half | `no attribute 'NO_FILTERS'` | yes |
| `test_in_*`, `test_no_in_means…`, `test_other_filters_do_not_narrow…` | unit | 1 | `in` ∩ visible | `no attribute 'effective_channels'` / `'parse_filters'` | yes |
| `test_no_words_matches_everything…`, `test_words_and_a_filter…`, `test_from_filters…`, `test_after_is_gte…` ×4, `test_bounds_are_sent…`, `test_filters_leave_the_rest…` | unit | 1 | ES request | `no attribute 'parse_filters'` | yes |
| `test_search_query.py::test_the_route_caps_the_query_and_takes_the_filters` | unit | 1 | `q` optional, `from`/`in` arrays, `after`/`before` | `assert True is False` (`q` `required: True`) | yes |
| `test_from_keeps_one_authors_messages_and_several_mean_any` | integ | 2 | `from` | `['standup from grace', 'standup from ada'] == ['standup from grace']` | yes |
| `test_from_takes_any_user_id_and_checks_no_membership` | integ | 2 | no membership check | `['standup from grace'] == []` | yes |
| `test_in_keeps_one_channel_and_several_mean_any` | integ | 2 | `in` | charlie and bravo returned too | yes |
| `test_an_in_with_nothing_visible_never_asks_elasticsearch` | integ | 2 | no ES call | `503` (`in` ignored, ES asked) | yes |
| `test_from_in_and_after_together_need_all_three` | integ | 2 | combination | `400 … "q": ["Field required"]` | yes |
| `test_an_in_channel_you_cannot_see_is_an_empty_page` | integ | 2 | invisible `in` | `{'items': [...]} == {'items': [], …}` | yes |
| `test_a_dm_can_be_an_in_filter` | integ | 2 | DM as `in` | channel message returned too | yes |
| `test_after_is_inclusive_and_before_exclusive` | integ | 2 | bounds | `400 "q" Field required` | yes |
| `test_filters_without_words_return_visible_top_level_messages_newest_first` | integ | 2 | no words | `400 "q" Field required` | yes |
| `test_q_may_be_absent_or_blank_with_a_filter` ×2 | integ | 2 | `q` optional | `400` (`Field required` / `Enter something to search for.`) | yes |
| `test_no_words_and_no_filter_is_a_400` ×2 | integ | 2 | new message | `['Field required'] == ['Enter something to search for, or a filter.']`; blank: `['Enter something to search for.']` | yes |
| `test_a_filter_that_is_not_valid_is_a_400_on_its_field` ×7 | integ | 2 | each 400 | `assert 200 == 400` | yes |
| `test_ten_of_each_filter_is_accepted` | integ | 2 | boundary positive | **passes — green by design** (plan says so) | yes |
| `test_paging_a_date_range_without_words` | integ | 2 | paging | `400 "q" Field required` | yes |
| `test_a_filtered_page_can_be_short_and_still_have_more` | integ | 2 | short page | `400 "q" Field required` | yes |
| `test_leaving_a_private_channel_drops_it_from_an_in_search` | integ | 2 | leave | general's message returned too | yes |
| `test_a_cursor_reused_with_other_filters_pages_the_new_results` | integ | 2 | decision 4 | `['standup grace one', 'standup ada one']` | yes |
| `searchSyntax.test.ts` (21 tests) | Vitest | 3 | parser | `Failed to resolve import "./searchSyntax"` | yes |
| SearchPage: URL filters + chips | Vitest | 3 | | `expected [] to deeply equal ['user-grace']` (request has no `from`) | yes |
| SearchPage: filters, no words / no-match text | Vitest | 3 | | `Unable to find … something grace said` (intro text, no request) / `Unable to find role="status"` | yes |
| SearchPage: Unknown person; unseeable `in`; remove chip | Vitest | 3 | | `Unable to find role="list" and name "Search filters"` | yes |
| SearchPage: warnings | Vitest | 3 | | `Unable to find role="list" and name "Search warnings"` | yes |
| SearchPage: load more; cached return | Vitest | 3 | | `expected [ [], [] ] to deeply equal [ [ 'user-grace' ], … ]` | yes |
| SearchPage: workspace switch | Vitest | 3 | | `expected '?q=zeppelin&from=user-grace&in=channe…' to be '?q=zeppelin'` | yes |
| SearchBox: turns filters / keeps unknown / no words / on `/search` / blank with filters / resubmit | Vitest | 3 | | `'standup from:@"Grace Hopper" in:#gene…' to be 'standup'`; `[] to deeply equal ['user-grace']`; `'?q=from%3A%40%22Grace%20Hopper%22' to be '?from=user-grace'`; `'y in:#general' to be 'y'`; `'?q=x&from=user-grace' to be '?from=user-grace'`; `'?q=x%20from%3A%40%22Grace%20Hopper%22' to be '?q=x&from=user-grace'` | yes |
| SearchBox: waits for a directory; workspace changes mid-wait | Vitest | 3 | | `expected '/search' to be '/'` | yes |
| SearchBox: refetches once; channel list; failed refetch | Vitest | 3 | | `expected undefined to be defined` — see Departures 3 | differs |
| BDD scenario | BDD | 4 | | see BDD | — |

## Types
`npm --prefix src/frontend run typecheck`: 14 × `TS2322 … { accessToken: string; workspaceId: string }
is not assignable to … Props` in `SearchBox.test.tsx` (the new `accessToken` prop, Task 7), and 1 ×
`TS2307 Cannot find module './searchSyntax'`. Nothing else — `SearchPage.test.tsx` types cleanly.

## BDD
- `uv run pytest tests/bdd --collect-only -q`: parses, 32 items; both search scenarios collected.
- `--generate-missing --feature tests/bdd/features`: prints nothing — every step binds, including the
  two new phrases.
- **Expected red** for *Ada narrows a search to what Grace said in one channel*: at `When Ada searches
  for "from:@grace in:#general"` the box sends the text as words, `search` times out after ten seconds
  on `search-empty`; the first `Then` (`Ada sees "the zeppelin lands at dawn"`) fails. After the code:
  `search-filter` chips with `data-filter-label="from: grace"` and `"in: #general"` must exist, and the
  two other bodies must have no `search-result` row.

## Departures from the plan
1. **Added tests** (all small, all red): `test_the_parsed_values_are_what_was_given`,
   `test_checks_run_in_the_documented_order_and_stop_at_the_first`, `test_words_beside_a_filter_are_still_trimmed`,
   `test_other_filters_do_not_narrow_the_channels` (a filter alone must not empty the set — names the
   build where any filter narrows channels), `test_filters_leave_the_rest_of_the_request_alone`;
   `matches names after Unicode normalisation`, `localMidnight` ×2 and `names only what parsing left
   behind` in `searchSyntax.test.ts` (decision 19; the parser's two public helpers).
2. **`resubmitting a filtered search…` differs from the plan.** The plan's version (`Enter` on `x` at
   `/search?q=x&from=…`) already passes today — the old box compares `q` only and navigates nowhere — so
   it would not be red. It gets a second half: typing the already-applied `from:@"Grace Hopper"` after
   `x` and Enter must leave the URL as it was. Today that navigates to `?q=x%20from…`. Fails for that
   reason. Names the wrong build "compares the words alone".
3. **Decision 29's first-lookup tests fail one step earlier than the plan says.** `refetches once…`,
   `refetches the channel list…` and `still searches the words when the refetch fails` first wait for
   the directory and list to be in the cache (`getQueryData` on `directoryKeys.members` /
   `channelKeys.list`, both existing), so each fails at `expected undefined to be defined` — today's box
   reads nothing — rather than at "no `from` param" / "zero calls". The behaviours after the wait are
   written and will be what fails once the box reads the cache. The wait needs the box to fill those
   two cache entries (through `useWorkspaceMembers` / `useChannels`), as the plan says.
4. **`test_an_in_with_nothing_visible…`** sends a `q`, per the plan-review note, so only `in` decides.
5. **Workspace-switch SearchPage test** notes `hadChips` before the switch and asserts it last, so the
   test fails on the plan's `location().search` reason first, and "chips are gone" still means
   something. Chip dates use noon UTC; the zone was not pinned.
6. **Integration:** `DELETE /messages/{id}` answers 200 (not 204); the test asserts 200. Helpers added in
   `test_search.py` (file-local, TID251): `found_with`, `page_with`, `put`, `at`.

## Picked up from earlier reviews
- *`test_an_in_with_nothing_visible…` should send a `q`* — done (4).
- *Noon-UTC chip dates / pin the zone if convenient* — noon kept; no zone pin. The parser tests pass
  zones explicitly, so none depends on the machine's zone.
- *Detecting a miss; the directory tracker's departed set* — code-writer's. The SearchBox tests render
  no `nameFor`, so their members counts (1, 2, 3) are unaffected by the tracker.

## For the code-writer
- **Wire:** `from` and `in` repeated keys; `after`/`before` as ISO with offset; errors are
  `errors == {field: [message]}` and `detail == message` exactly for the filter 400s (texts in decisions
  10–11; `q`: "Enter something to search for, or a filter.").
- **Module names** on `messaging.search` are as the plan's Task 1; unit tests reach them as
  `search.<name>`. `SearchFilters(authors=, channels=, after=, before=)` is constructed directly.
- **Bounds** `{"range": {"createdAt": {"gte":…, "lt":…}}}`, truncated (not rounded): `.9999` → `.999`.
- **SearchBox** must read the directory and the list with `useWorkspaceMembers` / `useChannels` (the
  `cacheHolds` helper waits on `directoryKeys.members(ws)` and `channelKeys.list(ws)`), must navigate
  *nothing* while a lookup it needs is pending, and in the already-resolved case may navigate
  synchronously (the old tests' immediate checks still hold). A submit that finds nothing missing must
  not refetch (`members` stays at one call).
- **Chip markup:** `<ul aria-label="Search filters">`, buttons named `Remove filter <label>`;
  warnings `<ul aria-label="Search warnings">`; empty text `No messages match these filters.`;
  labels `from: <name>`, `from: Unknown person`, `in: #general`, `in: <partner>`, `in: #…`,
  `after: YYYY-MM-DD`.
- **URL canonical form:** the tests read params, not order — except `?from=user-grace` (no `q`) and
  `?q=zeppelin`, and `'/search?q=x'` from `searchPath('x', NO_FILTERS)`.
- **Resubmit:** compare the target with the *current* location string; `?q=x&from=user-grace` is what
  the tests expect to stay unchanged.
- BDD page object additions: `has_search_filter`, `lacks_search_result`; steps `Ada sees the search
  filter "…"`, `Ada does not see "…" in the search results`.
- From test-reviewer-1 *Left for later stages*: the box's `key` must follow `location.search`, not `q`, so it
  clears after a filter-only submit; adopt a new workspace only once the URL has lost its filters; decide a
  refetch from `unresolvedWarnings` minus date warnings.

## Round 3 — send-back from the code-reviewer (`reviews/code-reviewer-sendback-3.md`)
Code exists, and these tests were run against it. Each new test fails today for the reason the send-back gives.

| File · test | Observed red (against the built code) |
|---|---|
| `SearchPage.test.tsx` · `renders the page, and the server's 400, for an after the SPA did not write` ×2 (`soon`, `…00:00:00 01:00`) | `RangeError: Invalid time value` at `formatFilterDate searchSyntax.ts:89`, from `SearchFilterChips`; the test fails with `Unable to find … Use an ISO 8601 timestamp with an offset.` (empty body) |
| `SearchBox.test.tsx` · `a second Enter during the wait adds one history entry, not two` | `expected '/search' to be '/'` (Back left one `/search` entry behind) |
| `test_search_filters.py` · `test_a_timestamp_outside_years_1000_to_9999_is_a_400_on_its_field` ×6 (optional item) | `Failed: DID NOT RAISE FilterError` |
| `test_search_filters.py` · `test_the_first_and_last_accepted_years_still_pass` ×4 | green by design: the positive half, so a blanket refusal of dates fails |

Existing tests in the two Vitest files and in `test_search_filters.py` still pass (44 and 53). The Vitest `RangeError` is also reported as an unhandled error; that goes with the missing guard.

- **Wrong builds named:** the first fails any build whose chip formatter throws on a non-date. It asserts the `after` param still goes out, so a fix that drops the bad value fails too. The second fails a build that records the destination only after a commit. The third fails a build that range-checks nothing; the fourth fails one that refuses years too widely.
- **Assumed:** chip text for an unparseable date is not pinned (decision 23 covers valid dates only). The 400 message for an out-of-range year is not pinned, only the field.
- **Plan's *What no test covers*** line on decision 29's second Enter no longer holds: the history count is proven through Back in MemoryRouter.
- **For the code-writer:** `formatFilterDate` returns its input when `Number.isNaN(new Date(iso).getTime())`. In `SearchBox` `finish`, after `navigate(target)`, set `latest.current` to the destination at once. `_instant` refuses a UTC year outside 1000–9999 as a `FilterError` on the field.

## Review responses
1. Fixed: `collects repeated filters once each` now uses `from:@"Ada Lovelace"` (exact match); `@Grace`
   twice unchanged. The file still fails at import, as planned.
2. Fixed in wording: the comment now says the anchor is the request and the short sleep carries the answer.
