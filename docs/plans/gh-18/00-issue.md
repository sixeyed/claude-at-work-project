# Search filters: from, in, after and before, with or without words

## Summary

Search gains filters: who said it (`from`), where (`in`), and when (`after`, `before`). They work with or without search words, so "everything Grace said in #platform last week" is one request. The API takes them as query parameters. The SPA's search box also understands `from:@name`, `in:#channel`, `after:YYYY-MM-DD` and `before:YYYY-MM-DD`, and shows each recognised filter as a removable chip. This is groundwork for the CollabHub assistant (book chapter 10), which answers questions by calling this API as the signed-in user, but it is a user feature in its own right.

**Assumed, not grilled.** The person who asked for this chose not to be interviewed. Every decision below that the code doesn't settle is marked *(assumed)*. The plan may revisit one only by recording why.

## Services touched

**Messaging and the SPA.** Read `docs/design/02-messaging-service.md` §3.1 and §3.1.6, `docs/design/05-worker-service.md` §4 (the `messages` mapping), and `docs/design/06-frontend-spa.md` §5.4.

## What exists already

- `GET /api/v1/search/messages?q=&limit=&cursor=` (`messaging/routers/search.py`, rules in `messaging/search.py`). It requires `q`, which is validated by `validate_query` (`QueryRequiredError` → 400 `errors.q`). `MAX_QUERY_CHARS = 200`. Results are newest first, with the cursor `CURSOR = (uuid.UUID,)` (UUID v7 ids sort in time order) and `search_after`. Elasticsearch returns ids only, and the rows are hydrated from Postgres, so a deleted row is never shown. The channel filter is computed from the caller's visible channels on every request (a `terms` filter). A caller who can see no channels gets an empty page without Elasticsearch being asked. An Elasticsearch failure is a 503 "Search is unavailable."
- The `messages` mapping (`worker/index.py`) already has `authorId` and `channelId` as `keyword` and `createdAt` as `date`, so **no mapping change and no reindex is needed**. That matters because register **D29** (reindex path) is 🔴.
- Thread replies are not in search results: hydration keeps `thread_root_id IS NULL` (doc 02 §3.1.6). That stays as it is (see *Not in this issue*).
- SPA: `features/search/SearchPage.tsx` and `useSearch.ts` (with `refetchOnWindowFocus: false`), and `SearchResult.tsx`, which links each hit to `/c/<channel>?message=<id>`. Names come from `useWorkspaceMembers().nameFor`, and channel titles from `useChannelNames`.
- The ADR `docs/adr/260914-message-search-index-is-a-candidate-list.md` explains why Postgres, not Elasticsearch, is the source of truth for results.

## Requirements

1. **`from`.** `from=<userId>` keeps only messages that user wrote. It may be given more than once, up to 10 times, and then means any of them.
2. **`in`.** `in=<channelId>` keeps only messages in that channel, DMs included. It may be given up to 10 times, and then means any of them. It is intersected with the channels the caller can see, so a channel the caller can't see contributes nothing. The response for that is the same as for a visible channel with no hits: an empty page, never a 403 or 404.
3. **`after` and `before`.** ISO 8601 timestamps with an offset. `after` is inclusive and `before` is exclusive, both on `createdAt`. A malformed value is a 400 with `errors.after` or `errors.before`, and so is `after` ≥ `before`.
4. **Words become optional.** `q` may be empty or absent when at least one filter is given. With no `q` and no filter, the request is a 400 `errors.q` "Enter something to search for, or a filter." With no `q`, every visible top-level message matching the filters is returned, newest first.
5. **Same order and cursor.** Newest first, with the existing cursor. A cursor is valid only with the same `q` and filters it was issued with *(assumed: no check is made; a cursor reused with different filters just pages through the new results from that id)*.
6. **SPA syntax.** In the search box, `from:@Grace Hopper` or `from:@grace` (matched case-insensitively against display names in the directory, exact match only), `in:#platform` (matched against channel names the user can see, or a DM partner's name with `in:@name`), `after:2026-11-01` and `before:2026-11-08` are recognised anywhere in the text. A date means midnight in the user's own time zone. Each recognised filter becomes a chip with an ×, and the rest of the text is `q`. A token that doesn't resolve (an unknown name, a bad date) stays in the text as plain words and is shown with a warning, "No one called @gracy". It is never silently dropped.
7. **Names with spaces.** `from:@"Grace Hopper"` quotes a name that has spaces. Without quotes, `from:@` takes the longest display name that matches the following words.
8. **Shareable.** The filters are in the URL (`/search?q=…&from=…&in=…&after=…&before=…`), so a reload or a shared link reproduces the search.

## Where the rules meet

- **`in` and visibility (Req 2):** the effective channel set is `in` ∩ visible. If that is empty, the result is an empty page, and Elasticsearch is not asked, as today when nothing is visible.
- **`from` a user who left (Req 1):** their messages are still found in channels the caller can see. Names come from the directory as today.
- **Filters without words, and hydration (Req 4):** a page can still be short after hydration drops a deleted row. Only `nextCursor: null` means the end, as today.
- **Dates and the cursor (Req 3, Req 5):** the cursor is an id, and UUID v7 ids follow `createdAt`, so paging and the date range agree.
- **Chips and the URL (Req 6, Req 8):** loading a URL with `from=<id>` shows the chip with the directory's name. If the id is unknown, the chip shows "Unknown person", like elsewhere.

## Paths each rule holds on

| Path | What must be true |
|---|---|
| A filter on a private channel the caller then leaves | the next search returns nothing from it |
| Return to a cached search page | refetched on mount, not on focus (as `useSearch` today) |
| Workspace switch on `/search` | filters reset; nothing from the other workspace shows |
| A shared link opened by someone who can't see the `in` channel | an empty result, the same as no hits |
| The assistant calling the API (no SPA) | the same rules, from query parameters alone |

## What this assumes — check before building on it

- `createdAt` in the index is the message's creation time, the same value Postgres holds. The Worker writes it from `MessageIndexPayload`.
- Combining an Elasticsearch `bool.filter` (terms on `authorId` and `channelId`, a range on `createdAt`) with `match_all` when `q` is absent keeps the existing `search_after` sort on ids working.
- The directory holds every member's display name (issue 7 refreshes unknown ids), which Req 6's name matching relies on.

## Timing

There is no timing rule in this issue: filters change the query, not when it runs.

## Decided already

1. Scope is Req 1–8. Everything in *Not in this issue* stays out.
2. *(assumed)* Filters are query parameters on the existing route, not a new route or a query language on the server. The `from:`/`in:` syntax exists only in the SPA.
3. *(assumed)* At most 10 values each for `from` and `in`. More than 10 is a 400.
4. *(assumed)* An invisible `in` channel gives an empty page, not a 404, so search never confirms a channel exists.
5. No mapping change and no reindex. **D29** (🔴) is untouched. **D8c** (🟡, search in Messaging) stays as built.

Left to the plan, on purpose: the parser's shape, the chip component, and how the SPA picks a channel when two visible channels share a name (it can't today: public channel names are unique).

## Tests

- **Unit:** validating the parameters (counts, ISO parsing, `after` ≥ `before`, no `q` and no filter); building the Elasticsearch query for each combination; the SPA parser (quoted names, unknown names, dates in a non-UTC time zone, tokens anywhere).
- **Integration (Messaging, Elasticsearch from testkit):** each filter alone and combined; `in` on an invisible channel returns an empty page; no `q` with a filter; paging across a date range.
- **One BDD journey:** Ada searches `from:@grace in:#general` and sees only Grace's messages there.

## Record in this slice

- Doc 02 §3.1 (the route's parameters) and §3.1.6 (the filter rules and the empty-page rule for `in`).
- Doc 06 §5.4: the search syntax and chips.
- The register: a new entry for search filters, 🟢 once built, marked *assumed* where this issue assumed.

## Not in this issue

- Searching thread replies (hydration still keeps top-level messages only).
- `has:attachment`, file-name search, or anything needing a mapping change (D29).
- Free-text dates ("last week"), saved searches, sorting by relevance.

## Acceptance — on the branch's preview

With Ada and Grace. Each check fails on `main`, where `q` is required and no filter exists:

- Grace posts "filters-<timestamp> one" in #general and Ada posts "filters-<timestamp> two". Ada searches `filters-<timestamp> from:@grace` and sees only Grace's message, with a "from: Grace" chip.
- Ada searches `from:@grace` with no words and sees Grace's messages, newest first.
- Ada searches `in:#general after:<today>` and sees only today's #general messages. Reloading the page keeps the chips.
- Ada searches `from:@nobody-<timestamp>` and sees the warning, and the text is searched as words.

## References

- `docs/design/02-messaging-service.md` §3.1.6
- `docs/adr/260914-message-search-index-is-a-candidate-list.md`
- `messaging/search.py`, `worker/index.py`, `features/search/`
