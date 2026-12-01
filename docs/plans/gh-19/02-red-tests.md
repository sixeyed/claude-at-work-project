# Red tests — gh-19, round 1

BDD outside-in as the plan says: one journey (`message_links.feature`), and everything under it
written down the pyramid — 20 Python unit/integration tests, about 70 new or changed Vitest tests
and the journey. Python: the unit file fails at collection (every test needs the new names) and all
19 integration tests fail on the route's current behaviour; Vitest: 104 tests in 13 files fail, 4
new ones are *green by design* and 3 carried-over `jump.test.ts` cases stay green (below). BDD
cannot run here: it parses and every step binds.

## Baseline

Taken after install, **but I edited some files before running them** (the runner gave no chance to
run first); counts at `HEAD` are `it(` occurrences from `git grep`. `git status` shows no other
test file touched, and the whole Vitest suite (`npm --prefix src/frontend test`) after my work is
**948 passed, 104 failed** — every failure is in a file listed below, so no unrelated test broke.

| File | At HEAD | Now | Note |
|---|---|---|---|
| `messaging/tests/integration/test_pagination.py` | 13 (ran: 12 passed + the edited one) | 12 pass, 1 fails (`prevCursor` absent) | the one the plan names (`:135`) |
| `MessageActions.test.tsx` | 21 `it` (23 tests) | the same 23, all fail but 2 | `ALL` contains `'link'`, so every render dies — see departures |
| `MessageItem.test.tsx` | 14 | 14 + 6 new | |
| `MessageList.actions.test.tsx` | 4 | 4 | 2 now fail (below) |
| `MessageList.jump.test.tsx` | 16 | rewritten, 14 | |
| `actionRules.test.ts` | 7 | 7, all fail but none green | each equality gained `'link'` |
| `jump.test.ts` | 7 | rewritten, 14 | |
| `readCache.test.ts` | 14 | 15 | |
| `useMessages.test.ts` | 29 | 29 − 1 (`loadedPageCount`) + 20 | |
| `ThreadPanel.test.tsx` | 16 | 16 | 3 fail |
| `useChannelSocket.test.tsx` | 21 | 23 | |

## Tests

Observed red is the first line of the failure (Vitest's own wording shortened to the line that
matters). "Plan" is the red the plan gives; **match** says whether it is the same reason.

| File · test | Layer | Task | Proves | Observed red | Match |
|---|---|---|---|---|---|
| `unit/test_history_window.py` · 7 tests (window sizes ×5 params, one-row window, modes, three refusals, anchor rule) | unit | 1 | the five rules | `ImportError: cannot import name 'HistoryParamsError' from 'messaging.messages'` | yes — collection error, every test needs the names |
| `integration/test_history_window.py` · `test_around_centres_on_the_message`, `…oldest…`, `…newest…` | integration | 2 | window split and both ends | `assert ['m30','m29'…] == ['m19','m18'…]` (newest page returned) | yes |
| `…newer_pages_walk…` · `…older_pages_continue_below_a_window` | integration | 2 | the walk, `direction=newer` | `assert ['m30','m29','m28','m27'] == ['m06','m05','m04','m03']` / `['m26'…] == ['m02','m01']` | yes (bodies, not the plan's `KeyError` — the first assert fails earlier) |
| `…older_page_points_back…`, `…empty_older_page…` | integration | 2 | `prevCursor` on older pages (decision 11) | `KeyError: 'prevCursor'` | yes |
| `…latest_page_has_a_null_prev_cursor` | integration | 2 | the key is present and null | `assert 'prevCursor' in {…}` | yes (plan: `KeyError`; same fact) |
| `…tombstone_is_in_a_window…` | integration | 2 | Req 8 | `ValueError: not enough values to unpack (expected 1, got 0)` (m15 absent from the newest page) | yes |
| `…around_a_reply_is_404`, `…another_channel…`, `…cannot_see…`, `…another_workspace…` | integration | 2 | anchor 404s, CH004, tenancy | `assert 200 == 404` ×4 | yes |
| `…invisible_channel_is_no_such_channel…` | integration | 2 | guard order, with the positive | `assert 'prevCursor' in {…}` on the positive half (Ada); Grace's half is today's guard | yes |
| `…parameters_that_do_not_combine_are_400[…]` ×5 | integration | 2 | decision 12 | `AssertionError: {"items":[…` (status 200) ×5 | yes |
| `test_pagination.py::test_an_empty_channel_pages_to_nothing` | integration | 2 | empty page carries `prevCursor: None` | `assert {'items': [], 'nextCursor': None} == {…, 'prevCursor': None}` | yes |
| `messageLink.test.ts` · 3 | Vitest | 3 | link format | `Failed to resolve import "./messageLink"` | yes — whole file needs it |
| `jump.test.ts` · `linkTargets` ×3, `nextReplyJumpStep` ×5 | Vitest | 3 | param routing; reply step, no cap | `TypeError: linkTargets is not a function` / `nextReplyJumpStep is not a function` | yes |
| `jump.test.ts` · `nextJumpStep` failure precedence, `load-window`, `missing` | Vitest | 3 | precedence | `expected 'wait' to be 'missing'`, `expected 'give-up' to be 'load-window'`, `expected 'give-up' to be 'missing'` | yes |
| `jump.test.ts` · `nextJumpStep` wait; found when loaded; tombstone | Vitest | 3 | carried-over precedence | **green at red** — the old function answers the same | yes, as planned (the "found when loaded" test is one I split out: it flips `windowAnchor` against a loaded target) |
| `useMessages.test.ts` · `historyQuery`, `reachesPresent` ×2, `windowAnchor`, `pinToPresent` ×3, `isHistory` | Vitest | 3 | pure helpers | `TypeError: historyQuery is not a function` (and the like) | yes |
| `useMessages.test.ts` · `upsertMessage against a window` | Vitest | 3 | decision 16, both sides | `expected ['live','edited'] to deeply equal ['edited']` | yes |
| `useMessages.test.ts` · `starts from the window…` | Vitest | 3 | the query | `expected [ {} ] to deeply equal [ { around } ]` | yes |
| `…fetchPreviousPage asks for…`, `…hasPreviousPage follows…`, `…stays there across a refetch`, `…waits for a newer-page fetch…` | Vitest | 3 | newer direction, pinning, refetch | `expected false to be true` (`hasPreviousPage`; no `getPreviousPageParam`) — the plan's "waiting for the `direction=newer` request times out" | yes |
| `…a window that reaches the present on its first load is pinned, and still selects a flat list` | Vitest | 3 | decision 29b + `select` pass-through | `expected [ {} ] to deeply equal [ { around } ]` (anchor ignored) | yes |
| `…an anchor given to a list that started at the latest page…` | Vitest | 3 | decision 29a | first half **green**; fails on the second: `expected {} to deeply equal { around }` | yes |
| `readCache.test.ts` · receipt past a window | Vitest | 3 | decision 31 | `expected false to be true` (list not invalidated: a zero count was written) | yes |
| `useChannelSocket.test.tsx` · race (a), both orders | Vitest | 3 | decision 30a | `vi.waitFor` timeout on the `around` request (the window never loads) | yes |
| `actionRules.test.ts` · 7 | Vitest | 3 | `link` everywhere; tombstone `['link']` | `expected [ 'react','reply','edit','delete' ] to deeply equal [ …'link'… ]` | yes |
| `MessageActions.test.tsx` · whole file | Vitest | 3 | `Copy link` in the menu, `onCopyLink` | `TypeError: Cannot read properties of undefined (reading 'testId')` | yes — as the plan says; but see departures |
| `MessageItem.test.tsx` · 4 order/offer tests + 5 Copy link tests | Vitest | 3 | menu offer; copy; 2 s notice; reply link; refusal | `expected [ 'React','Reply in thread' ] to deeply equal [ …'Copy link' ]`; the copy tests: `Unable to find role="menuitem" and name "Copy link"` | yes |
| `MessageList.actions.test.tsx` · live delete; live reaction | Vitest | 3 | decision 25 | `Unable to find … "Message actions"` on the tombstone; the reaction test fails because `{ArrowDown}{ArrowDown}` no longer lands on Delete | yes / see departures |
| `ThreadPanel.test.tsx` · 3 | Vitest | 3 | same, in the panel | `Unable to find role="menuitem" and name "Copy link"` (×2); `Unable to find … "Message actions"` on the tombstone | yes |
| `App.links.test.tsx` · 1 | Vitest | 3 | signed-out reply link keeps its query | **green by design** | yes — fails a build that drops `location.search` |
| `MessageList.jump.test.tsx` · `opens a link with one request…`, notice, failed load, tombstone, fade, second link, latest target, refetch in flight, divider, unmount, navigation | Vitest | 3 | opening a link | `expected [ {}, { cursor: 'o59' }, … ] to deeply equal [ { around } ]` (paging from the newest), `Unable to find role="status"`, `Unable to find role="alert"`, `data-highlighted` missing (page cap) | yes |
| `MessageList.jump.test.tsx` · `a link to a message already loaded…` | Vitest | 3 | no window for a loaded message; join-ack refetch reads the latest page | **green at red**, as planned. Fails a build whose latest param is `undefined` while the anchor is held (the first param of the seed *is* `undefined`) | yes |
| `MessageList.jump.test.tsx` · `holds reads off…` | Vitest | 3 | reads held; one read at the end | `expected [ {}, { cursor: 'o59' } ] to deeply equal [ { around } ]` | yes — see For the code-writer |
| `MessageList.jump.test.tsx` · `Back after a jump…` | Vitest | 3 | decision 17 | `Unable to find role="button" and name "Jump to latest"` | **no** — the plan's red is the remount refetching paged-back pages; this test checks the window is detached first, so it fails at that check |
| `MessageList.window.test.tsx` · 13 | Vitest | 3 | the detached window | `TestingLibraryElementError: Unable to find role="button" and name "Jump to latest"` ×12; the edit/delete test the same | yes — the plan's "first `findByRole` times out" |
| `ChannelView.link.test.tsx` · reply link, no cap, both orders, notice | Vitest | 3 | Req 7, decisions 20–22 | `expect(element).toHaveAttribute("data-highlighted","true")` ×4; `Unable to find role="status"` | yes |
| `ChannelView.link.test.tsx` · invisible channel | Vitest | 3 | Req 6, first clause | **green by design** (guard on `ChannelView.tsx:100`) | yes |
| `message_links.feature` · 1 scenario | BDD | 4 | the journey | cannot run — see below | — |

## Types

`npm --prefix src/frontend run typecheck` fails, as the plan says it must until Task 6. Every error
is a missing name my tests import or assert:

- `HistoryPage` not exported from `lib/api/messaging` (`factories.ts`, `useMessages.test.ts`,
  `MessageList.jump.test.tsx`, `MessageList.window.test.tsx`) — Task 7, from the regenerated types.
- `linkTargets`, `nextReplyJumpStep`, and `Input`'s `failure`/`windowAnchor` (`jump.test.ts`, 13
  errors) — Task 7's `jump.ts`.
- `./messageLink` (`messageLink.test.ts`).
- `historyQuery`, `isHistory`, `pinToPresent`, `reachesPresent`, `windowAnchor`, and `useMessages`
  taking four arguments (`useMessages.test.ts` ×2, `useChannelSocket.test.tsx`) — Task 7.
- `'link'` not a `MessageAction` (`MessageActions.test.tsx:28`) — Task 8.

No other error. Lint (`npm run lint`, `ruff check` on the BDD and Messaging tests) is clean.

## BDD

`uv run pytest tests/bdd --collect-only -q` → 33 tests collected (32 before + the new scenario);
`uv run pytest tests/bdd --generate-missing --feature tests/bdd/features` prints no stubs.

Expected red for *Ada opens a link to a message sixty messages back*, on `main`: the step
`Ada has copied the link to "the zeppelin lands at dawn"` stops first — `copy_link_to` waits for
`[data-testid=message-copy-link]`, which does not exist (`expect(...).to_be_visible()` times out).
With Copy link built, the next stop is `Ada can jump to the latest message`: nothing renders
`jump-to-latest`. The three new testids — `message-copy-link`, `link-copied`, `jump-to-latest` —
appear in `chat_page.py` only. `Ada sees … highlighted` needs `data-highlighted='true'` (exists).

## Departures from the plan

- **`MessageList.actions.test.tsx` — a second test changed.** The plan names the live-delete test.
  `a live reaction, then a live edit…` walks the menu with one `{ArrowDown}` from React to Delete; with
  Copy link between them it needs two. An existing test the change breaks, so it is RED work; fixed
  and listed.
- **`ThreadPanel.test.tsx` — two more tests changed**, beside `:134`: the root's menu is 4 items not
  3, and a reply's menus gained `Copy link` (`:89`, `:107`). Same reason.
- **`MessageActions.test.tsx` fails whole-file** at red (`ALL` holds `'link'`, so every render reads
  `items['link'].testId`). The plan says so; it means no test in that file proves anything until
  Task 8, then all of them do.
- **Notice wording** is the plan's, with straight apostrophes: `That message isn't here any more.`
  and `Couldn't copy the link.`
- **`jump.test.ts` — one test split in two**: `finds the target when it is loaded, before it asks
  for a window` flips `windowAnchor` against a loaded target, which the plan's "found" row implied.
- **`MessageList.jump.test.tsx`** drops the carried-over `keeps a page fetched across a reconnect
  (Timing 2)` (built on paging back through pages and the cap; the refetch-in-flight rule is in
  `useMessages.test.ts`). The other two carried-over tests are back, rewritten for the new
  fixtures (round 2): `does not pull to the bottom when a message arrives during the highlight` and
  `holds reads off when a link is followed on the open channel, after flushing a held read`.
- **`follows only the latest target`** holds A's window and releases it after the navigation. The
  plan says "both orders"; whether B's request is issued while A's is still held is the
  implementation's to choose (a reset cancels A, or the jump waits for it), so the other order cannot
  be pinned without fixing that. The outcome is pinned either way: B highlighted, A never scrolled to,
  requests `[around=A, around=B]`.
- **`MessageList.window.test.tsx` — test count.** The plan's table has 10 rows; the send-ack race is
  two tests, and `never loads a newer page while another fetch is running` is split out of the
  scrolling row. Thirteen in all.
- **No new helper file**: the history server stub is written out in each of `MessageList.jump`,
  `MessageList.window` and `ChannelView.link` (the plan's file map names no shared file). The only
  shared-helper change is `factories.ts`'s `aMessagePage(items, nextCursor = null, prevCursor?)`,
  which the plan names; its return type is now `HistoryPage`.
- **BDD**: moved steps `Grace has sent {count} messages` + `filler`, and `Ada sees … highlighted`,
  to `steps/conftest.py` verbatim; the phone-layout and search modules keep a one-line pointer.

## Picked up from earlier reviews

- Plan review 3, *Left for later stages* to the test pair: **keep the `a window that reaches the
  present on its first load is pinned…` hook test on the real `useMessages` and its real `select`.**
  Done — it renders `useMessages('token', WORKSPACE, CHANNEL, ANCHOR)` and asserts
  `Array.isArray(data)`, `isError` false and `pageParams[0]` equal to `{ latest: true }`.
- Decisions 17 and 18 (assumed): D17 has `Back after a jump…`; D18 has `sending while detached…`
  and the two ack-ordering tests.

## For the code-writer

- **Wire shape the stubs answer**: `{ items, nextCursor, prevCursor }` for history; `prevCursor` is
  absent on a plain `aMessagePage(items)` — `reachesPresent` must read absent as "reaches the present".
- **A hand-seeded cache** (`pageParams: [{ latest: true }]`, `MessageList.jump`'s `cachedLatest`) must
  refetch the **latest** page while the list holds an anchor: decision 29 as written. (Round 2: the
  seed was `[undefined]`, which the plan's design doesn't read as the latest page.)
- Round 2: the new `MessageList.jump` tests need the list to keep the plan's rules that a live
  message during the highlight doesn't stick the reader, and a link followed on the open channel
  flushes a held read — both on an attached list.
- **Jump to latest** is a button named exactly "Jump to latest"; the notice is `role="status"` with
  the text above; a 404 on `around` must not render `role="alert"` (decision 19). The panel's notice
  for a missing reply is `role="status"` inside the "Thread" complementary.
- **Scroll geometry the window tests assume** (`layoutEveryElement` 500/1200, `scrollTop = 700` and a
  `scroll` event is "at the bottom"): a scroll within `STICK_THRESHOLD` of the bottom loads one newer
  page when none is fetching; the newer page must not stick the reader to the bottom
  (`a newer page keeps the reader where they were`); after Jump to latest the **new** scroller sits at
  `scrollHeight` (`Jump to latest loads the newest page and sits at the bottom`).
- **The window around a message that reaches the present** (`holds reads off…` around message 58 of
  60) must be pinned to `LATEST` and attach: reads resume after the highlight, one mark for the newest.
- **A single `a message that isn't there…` request order**: `[around, plain]`, the plain one held
  while the notice shows.
- Fake clocks: only `setTimeout`/`clearTimeout`, flushed with `advanceTimersByTimeAsync(0)`; the copy
  tests click with `fireEvent` for that reason (user-event waits on `setTimeout`).
- Clipboard: `navigator.clipboard` is user-event's stub from `renderWithProviders`; the copy tests
  `readText()` it back and spy `writeText` for the refusal.
- Integration tests assert 400s by `errors.around` / `errors.direction` (decision 12) and the 404
  `detail`s `"No such message."` / `"No such channel."`.
- `test_history_window.py` posts `m01…m30` through the API; `test_newer_pages_walk…` expects 6 newer
  pages of 4 from `around=m05&limit=4` (window `m06…m03`).

## Review responses (round 2, to `test-reviewer-1.md`)

All changed tests rerun; each still fails at red (`useMessages`, `useChannelSocket`, `MessageList.jump/window`, `ChannelView.link`, Python `test_history_window.py`). Typecheck errors are still only the missing names. The green side was not rerun by me (no build exists); each fix applies the reviewer's own verified adjustment.

1. **Fixed.** The 404 comparison drops `traceId`; status and `detail == "No such message."` stay.
2. **Fixed.** Post-`act` reads are `vi.waitFor(hasPreviousPage === false)` in the hook tests and both socket tests, which no longer wait on `isFetching`.
3. **Fixed.** `target = replyAt(1)`, on page 12; a ten-page cap now fails the highlight.
4. **Fixed.** `cachedLatest()` seeds `pageParams: [{ latest: true }]`; the claim about an `undefined` latest param is dropped from the file and the report.
5. **Fixed.** A second `atBottom()` before the second-request wait.
6. **Fixed.** `sending while detached…` acks after 50 ms, so it fails a build whose send-return trigger can't see a settled mutation.
7. **Fixed.** `a newer page keeps the reader…` sleeps 2100 ms past the highlight first; it fails a build that sticks to the bottom on a newer page.
8. **Fixed.** Both carried-over tests are restored in `MessageList.jump.test.tsx` on `cachedLatest()` with the target loaded (59 of 60): a live message during the highlight doesn't scroll; a link followed on the open channel flushes the held read, then nothing is read until the highlight ends. Both fail at red.
9. **Fixed.** A `MutationObserver` on `document.body`, attached before render, records any `role="alert"` node ever added; asserted false at the end.

## Review responses (round 3, to `code-writer-sendback-3.md`)

Fixed. `does not pull to the bottom when a message arrives during the highlight` now calls `serveHistory()` before `renderList`, as its siblings do, so the mount refetch succeeds and the jump is not ended by a failed query. Rerun against the built code: `MessageList.jump.test.tsx` 16 of 16 pass. The test still fails a build that pulls the reader to the bottom (scrollTop would be 1200, not 700).

## Review responses (round 4, to `code-reviewer-sendback-4.md`)

Fixed, test-first. Two tests added, each on the approved file's own helpers, with the present's plain request held (released after 300 ms) so the loading state renders:

- `MessageList.window.test.tsx` · `sending from the middle of a window returns to the present with the newest message in view` — reader at `scrollTop` 300, send acks after 50 ms; afterwards "sent from the window" is shown, **Jump to latest** is gone (positive half), and the new scroller's `scrollTop` is 1200. Observed red (code exists): `AssertionError: expected +0 to be 1200`.
- `MessageList.jump.test.tsx` · `a missing link followed on a scrolled list opens at the present, at the newest` — reader at 300 on the plain latest page, `around` answers 404, plain held; the `status` notice shows (positive half), then `scrollTop` must be 1200. Observed red: `AssertionError: expected +0 to be 1200`.

Both fail a build that doesn't stick the reader to the bottom in `returnToPresent` (the reviewer's fix: `wasAtBottom.current = true` first). Ran both files: 28 passed, 2 failed (exactly these). Existing tests unchanged and passing.
