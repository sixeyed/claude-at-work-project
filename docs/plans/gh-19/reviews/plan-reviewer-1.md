# Plan review — gh-19, round 1: changes_requested

The plan is thorough and settles almost every expectation I wrote before opening it, in recorded
decision rows. It goes back for one critical defect. The window mechanism (decisions 14–15) misreads
how the installed TanStack picks the first page of a refetch. As written, a list that has reached the
present — or attached history opened with a link — would re-anchor or detach itself on the next
join-ack refetch, which breaks Req 5's "behaves exactly as today". There are also three majors: an
unanswered race, a reader of the history cache that the plan's new meaning breaks, and expected reds
that would pass.

## Expectations

Written before the plan was opened, from the issue, doc 02 §3.1/§3.1.1, doc 06 §5.2/§5.4,
Conventions §4.1, the register (D31, D8a, D47) and the code the issue names.

**Decisions**

- E1. The window's cache key: does the window live in the history key
  `['messages', ws, channelId]` (so every existing writer — `upsertMessage`, `replaceMessage`,
  `refetchHistory`, the join-ack refetch, the thread panel's `settle` — reaches it), or under a
  key of its own (and then which of those writers must learn the new key)?
- E2. Where the anchor comes from and how long it lives: today the jump *removes* `?message=`
  with `replace` once found. If the window is keyed by the param, removing it re-keys the list
  to the present and the window vanishes. Is the param kept, or the anchor captured — and then
  what does a reload, Back, or a second link (Paths: "the second replaces the first window") do?
- E3. "about half older, half newer, and the message itself" — exact split for odd/even
  `limit`; is `limit` the total including the anchor; what at the oldest / newest message
  (does the short side get refilled from the other, or is the window just short)?
- E4. `prevCursor` — present only on `around` and `direction=newer` responses, or on every
  history page (`null` on a plain first page)? Is `prevCursor` on a `direction=newer` page the
  next-newer cursor, and what does `nextCursor` hold on a newer page?
- E5. Cursor semantics for `direction=newer`: is the cursor `> id` exclusive; does a newer page
  come back newest-first "like every history page" (Req 3 says it) even though it is fetched
  ascending? A plain cursor with `direction=newer` but no `prevCursor` — what is it?
- E6. `around` combined with `cursor` or `direction` — 400, or one ignored?
- E7. "Copy link" on a tombstone and a pending row: doc 06 §5.2 / D47 and `offeredActions` say a
  deleted or pending message offers **no** actions and shows no "⋯". Req 2 says tombstones have
  Copy link. A pending (`temp:`) row has no real id — "every message"?
- E8. Where Copy link sits in the fixed order "react, reply, edit, delete".
- E9. "Link copied" for 2 s — where does it show, given the menu closes on a choice? What if
  `clipboard.writeText` rejects?
- E10. Req 6's not-found: what tells "channel invisible" from "message not found" — channel
  detail 404 vs `around` 404? Does the `around` error reach `MessageList`'s `if (error)` branch
  (which replaces the whole list), and how does the list then open "at the present"?
- E11. Req 9's "The unread count … show[s] that there is more below": which unread count — the
  sidebar pill (hidden for the channel being read), or a new one on Jump to latest? Counted how?
- E12. Reply links (Req 7): which consumer owns `message` when `thread` is also present — the
  channel must window around the **root**, not 404 on the reply (`around` a reply is a 404 by
  Req 3). Who removes `message`, and does the root need a window at all if it is in the first page?
- E13. A reply link whose `message` is not a reply of `thread` (or the root is unknown): what does
  the panel show after paging to the end?
- E14. Read marker in a detached window (Req 5/D31): "the present is in view" — what is the
  condition, given `beingRead` today is attending && atBottom && !jumping and the read target is
  the newest loaded message?
- E15. The "New messages" divider in a window that does not reach the present / the marker.
- E16. Sending your own message while detached: the optimistic `upsertMessage` puts it at the
  head of `pages[0]` — the window's newest page, which isn't the present. Jump to latest first?
- E17. Search links: they now use the window too (§5.4); is "That message is too far back to
  show." removed, and is the doc's 10-page text replaced?
- E18. Is `prevCursor` (a new field on a list response) an addition to Conventions §4.1 that has
  to be recorded there, or a messaging-only extension recorded in doc 02?

**Conflicts**

- C1. Req 2 (tombstones have Copy link) against D47 / doc 06 §5.2 ("none for a pending or deleted
  message") and `actionRules.ts` — a recorded rule the issue doesn't mention.
- C2. Req 3 "newest first like every history page" against `direction=newer` fetching ascending.
- C3. Req 5 ("at the present, the list behaves exactly as today") and the existing jump removing
  `?message=` against "Back after a jump returns to the previous URL; history is cached".
- C4. Req 3 ("`around` a reply → 404 'No such message.'") against the existing 404 wording rule
  (doc 02 §3.1.1: "the *message* 404 uses the same wording [as the channel's], so an id cannot be
  probed" — "No such channel."). Does an invisible **channel** in `around` say "No such channel."
  or "No such message."?

**Tests**

- T1. Integration: around centred (odd and even split), at oldest, at newest (prevCursor null),
  a reply → 404, another channel → 404, invisible channel → 404 with `detail` asserted, a tombstone
  inside a window, `direction=newer` paging to `prevCursor: null`, `direction` without cursor.
- T2. Unit: link building root and reply (absolute + relative); jump rules with no cap; detached
  rules for `message_received` (not inserted, positive: inserted at the present) and read marker
  (not moved, positive: moves at the present).
- T3. Vitest: Copy link with clipboard mocked, the confirmation's 2 s both sides; Jump to latest
  shows when detached and not at the present; scrolling down loads newer; reply link opens thread
  and pages back with no cap (more than 10 pages); not-found notice; second link replaces window.
- T4. BDD: Ada's journey ends on a server-proved state (a reload or Grace's window).

**Risks**

- R1. Every writer of the history key against a window: `upsertMessage` adds at the head of
  `pages[0]` (Req 9 breaks); the join-ack `refetchHistory` refetches all pages from the first
  `pageParam` — with a bidirectional infinite query, does a refetch re-anchor or refetch the window?
  `refetchHistory` checks `fetchMore.direction === 'forward'` only — a `backward` page in flight.
- R2. TanStack's installed `getPreviousPageParam`/`fetchPreviousPage` behaviour, and `select`
  ordering when pages are prepended.
- R3. The anchor captured once (E2): a second link while the first is still loading; a link to
  the message already in the current page (Paths: "no extra request beyond the window").
- R4. Error branch amplification: an `around` 404 hitting `MessageList`'s whole-list error.
- R5. Reaching the present: when the newest page's `prevCursor` turns `null`, events that arrived
  while detached must be there (refetch or re-apply), and the window then behaves as history.
- R6. Thread panel paging with no cap: an unbounded loop if the reply is never found.

## Coverage

| Issue item or expectation | Plan | Outcome |
|---|---|---|
| Req 1 link format, root and reply | D1, `messageLink.test.ts` | covered |
| Req 2 Copy link on every message, tombstones too, absolute URL, "Link copied" 2 s | D23, `MessageItem`/`MessageActions`/`actionRules` tests, 1999/1 ms | covered (pending excluded — assumed, recorded) |
| Req 3 `around`: centred, newest first, `nextCursor`/`prevCursor`, 404s | D9, D11, D13, Task 2 | covered |
| Req 4 `direction=newer` to `prevCursor: null`; default older | Task 2 walk tests | covered |
| Req 5 window, scroll, highlight, no paging from newest, cap gone, Jump to latest, newer on scroll, "exactly as today" at the present | D14–16, `.jump`/`.window` tests | **misread** in one clause: "at the present … exactly as today" (Finding 1) |
| Req 6 invisible channel vs missing message | D6, D19, `.jump` 404 test, `ChannelView.link` guard | covered (Finding 5 minor) |
| Req 7 reply links, no cap | D7, D20–22, `ChannelView.link` | covered |
| Req 8 tombstone highlighted | Task 2, `.jump` | covered |
| Req 9 live not inserted, unread count + button | D16, D24, `.window` | covered, but the count can be zeroed by a receipt (Finding 3) |
| *Rules meet*: detached + live; edit/delete; read marker; search; thread+message params | D16, `.window`, D21, D27 | covered (race in Finding 2) |
| *Paths*: months ago; current page; signed out; other workspace; two links; Back; mobile | `.jump`, `App.links`, Task 2, D17 | covered — current page breaks under Finding 1 |
| *Decided* 1–5 | D1, D3, D7, register note | covered |
| *Tests* section | Tasks 1–4 | covered |
| *Record* | Task 10 (doc 02, doc 06, D53, ADR) | covered (Finding 6 minor) |
| *Not in this issue* | *Not in this plan* | covered |
| E1 cache key | D14 | settled |
| E2 anchor lifetime | D15, D17, D21 | settled — but see Finding 1 |
| E3 split | D9 assumed | settled |
| E4/E5 `prevCursor`, newer semantics | D11, Task 2 contract | settled (Finding 7 minor) |
| E6 combinations | D12 assumed | settled |
| E7/E8/E9 tombstone, pending, order, notice, rejected clipboard | D23, D25, Corrections | settled |
| E10 not-found and the error branch | D19 | settled (Finding 5 minor) |
| E11 which unread count | D24 assumed | settled |
| E12/E13 reply-link routing, wrong root | D20–22, `linkTargets` | settled |
| E14 read marker | Task 7 `beingRead && reachesPresent` | settled |
| E15 divider | D26 | settled |
| E16 send while detached | D18 assumed | settled (race: Finding 2) |
| E17 search's cap text | Task 10 sweep | settled |
| E18 Conventions §4.1 | not addressed | Finding 6 (minor) |
| C1 Req 2 vs D47 | Corrections, D23, D25, Task 10 | settled |
| C2 newer fetched ascending, served newest first | Task 2 contract | settled |
| C3 param removal vs Back | D17, D21 | settled |
| C4 404 wording | D13, Corrections | settled — the issue's correction holds (Req 3 is about the message) |
| R1 writers of the history key | D14, D16, `refetchHistory` both ways | **missing** for refetch (Finding 1) and for `applyReadReceipt` (Finding 3) |
| R2 TanStack previous pages | D15, Corrections | partly verified — line 66 misread (Finding 1) |
| R3 anchor captured once | D15, `.jump` tests | **missing** (Finding 1) |
| R4 error branch | D19 | Finding 5 |
| R5 reaching the present | `.window` | race unanswered (Finding 2) |
| R6 no-cap loop | `nextReplyJumpStep` ends at `hasNextPage` false | settled |

## Findings

### 1. A refetch re-reads the window from its anchor: the list re-anchors and detaches itself — critical
**Where:** Decisions 14–15, Task 7 (`anchor` state "initial: `linkTargets(params).channel`"), Task 3
`useMessages` interface · **Checked:** installed `@tanstack/query-core` 5.101.4,
`build/modern/infiniteQueryBehavior.js:64-72`; `useChannelSocket.ts:161-166,293-299` (join-ack
`refetchHistory` on every mount and every connect); `useMessages.ts:108-126`.

A refetch's first page is `oldPageParams[0] ?? options.initialPageParam` (line 66). Decision 15 cites
this line, but two consequences of it are not answered:

- **The latest page's param is `undefined`, so `??` falls through to the *current*
  `initialPageParam`.** `MessageList` starts with `anchor` set from the URL, and it keeps that state
  after the jump. So any cached, attached history that is refetched while `anchor` is set — the mount
  refetch, or the join-ack `refetchHistory` that follows every mount — fetches page 0 as
  `around=<anchor>` and the rest as older pages from there. *Paths*' "link to a message in the
  current page" then sends an `around` request the plan's own `.jump` guard test forbids. If that
  test only looks before `found`, the cache quietly becomes a window, and it can be a detached one.
- **A window that has reached the present still refetches from `{newer: X}` or `{around: A}`.**
  Live messages are added once it is attached (D16). With more than `limit` of them, the next
  reconnect's refetch reads `limit` rows newer than X, gets `prevCursor` set, and the list detaches:
  the newest rows disappear and Jump to latest comes back. Req 5 says the list at the present
  "behaves exactly as today", and today a refetch reads the latest page.

What would settle it: an attached list — however it got there — always refetches its newest page as
the latest page (for example a non-nullish "latest" param, or the page params normalised once
`prevCursor` is null), and the anchor never reaches `initialPageParam` for a cache whose first param
is the latest page. Two tests should pin it. First, a link found in already-loaded history, followed
by a join-ack refetch: the refetch's first request is the plain latest page, with no `around`.
Second, a window that reaches the present, then more than `limit` live messages, then
`refetchHistory`: still at the present, the newest message still shown, and no Jump to latest.

### 2. Races with the detached rule are unanswered — major
**Where:** Decisions 16 and 18; `.window` tests · **Checked:** `useChannelSocket.ts:183-215`
(`applyAndReapply` re-applies after a fetch in flight on the exact key); `useMessages.ts:375-378`
(the send's `onSuccess` upserts once, with no re-apply).

Neither ordering is stated or tested:

- **(a)** A `message_received` arrives while the newer-page fetch that reaches the present is in
  flight, and the server's read predates it. The event is dropped because the cache is still
  detached. It survives only because `applyAndReapply` happens to re-run it once the fetch lands.
  The `.window` test has the server page already holding the message, so it never exercises this.
- **(b)** Decision 18's reset fetch is in flight, and the send's ack lands on an empty cache. The
  `upsertMessage` is a no-op, so the confirmed message shows only if the echo arrives.

Write each answer down — "harmless because …" is enough — and add a held-fetch test for (a) and for
(b) with the latest fetch held past the ack. Without them, a later refactor of the re-apply path
would lose messages silently.

### 3. `applyReadReceipt` treats a detached window's newest row as the channel's newest — major
**Where:** File map ("deliberately unchanged: `useChannelSocket.ts` … its writers go through
`upsertMessage`/`replaceMessage`") · **Checked:** `readCache.ts:106-126`.

`applyReadReceipt` reads the history cache's newest message. When the receipt is at or past it, it
writes `unreadCount: 0`, because "the count for that channel is zero". In a detached window that
message is old. So a receipt from the user's other tab, for any message above the window, zeroes the
badge, and D24 makes that badge Req 9's signal that "there is more below". The badge stays wrong until
the next poll. `readCache.ts` is not in the file map. It is a reader whose assumption the plan changes,
as `upsertMessage` was. Answer it: refetch the list when the history is detached, plus a test.

### 4. Expected reds that are green — major
**Where:** Task 3 pure tests · **Checked:** `jump.ts:37-50` against the new input shape.

- **`nextJumpStep`.** The row's expected red is "assertions — … answers `give-up`". With the new
  input (`failure`, with no `failed`, `loadedPages` or `hasNextPage`), the old function still
  returns `'wait'` when `fetching` and `'found'` when the target is loaded. So the `wait` case and
  the `found`/tombstone cases pass at red.
- **`hasPreviousPage is false at the present`.** It is false today, because no
  `getPreviousPageParam` is set. It is a guard with no positive half in the same test.

Mark the first as passing at red for carried-over behaviour. Give the second the positive (`true`
on a page with `prevCursor`) in the same test, or name the test that does.

### 5. A not-found window flashes the list's whole error branch — minor
**Where:** D19, Task 7 · **Checked:** `MessageList.tsx:277-283`; `main.tsx:18-24` (no retry on 4xx).
The `around` 404 puts the query in error. Until `returnToPresent`'s reset runs in an effect, the list
renders `role="alert"` "No such message." in place of everything. State whether a not-found failure
skips the error branch, so the test pair pins the notice without an alert.

### 6. Conventions §4.1 is not told about `prevCursor` / `direction` — minor
**Where:** Task 10 · **Checked:** `00-platform-conventions.md:104-120`. The shared pagination
contract is `{items, nextCursor}`, and this is the first bidirectional list. A line in §4.1 that names
the extension and points to doc 02 keeps the next service from inventing a different one.

### 7. `prevCursor` on an empty older page — minor
**Where:** D11 ("older: the cursor of its newest item") — an empty older page, such as after a
retention purge, has no newest item. Say `null`, or the request cursor.

### 8. References — minor
`ThreadPanel` has no `loadOlder`: it calls `thread.fetchNextPage()` inline in `onScroll`
(`ThreadPanel.tsx:118-121`), so Task 8 extracts one. `App.settings.test.tsx:253` — the assertion
is at `:263`.

## Left for later stages

- D9, D12, D18, D20, D22–D24 are **assumed** and defensible, and the human reads them at the end: no
  refill of a short window side, 400 on mixed parameters, send returns to the present, the root
  highlighted on a reply link, the panel notice, Copy link's order and the tombstone menu, and no
  count on Jump to latest.
- D17 drops a detached window on unmount, so "Back after a jump" returns to the present, not the
  window. This is a reading of *Paths*' "history is cached", and acceptance should check it.

## Checked and sound

- Base commit `c7b0bd6` is `main` and the parent of HEAD; there are no sibling branches in flight.
- Decision 10: search answers `MessageListResponse` (`routers/search.py:40`), and four search tests
  compare exact bodies — confirmed.
- `test_pagination.py:135`'s exact body is the only history test the new field breaks, and it is RED
  work.
- Task 2's window arithmetic (m19…m10, m05…m01, m30…m25, the newer walk, page 2 back to page 1)
  matches D9 and D11.
- user-event attaches a clipboard stub on `setup()` (`setup.js:56`, called from `render.tsx:92`).
- `resetQueries` resets, then refetches active queries (`queryClient.js:126-138`).
- `getPreviousPageParam` and `hasPreviousPage` behave as stated.
- `main.tsx` does not retry 4xx, so a 404 surfaces at once.
- `App.tsx:106` keeps `pathname + search`.
- The BDD steps exist: `filler`/`Grace has sent…` at `test_phone_layout_steps.py:58-78`,
  `highlighted` at `test_search_steps.py:55`, `_open_actions` and `_holds` in `chat_page.py`, and
  `grace` in `tests/bdd/conftest.py`.
- The journey's last step reads a page the server served.
- `MessageActions.tsx:224-280` indexes `items[action].testId`, so the expected `TypeError` is right.
- Workflow rules: the exemplar's sections and header are present, the plan is 562 lines, every RED
  task comes before any GREEN one with the test-reviewer gate, *Found while building* is empty, and
  no task commits. Nothing is built on a 🔴 (D16 is only noted), D53 is the next free number, and the
  record covers doc 02, doc 06, the register and an ADR.
- Verification names `lint unit integration` and `e2e`. Every file-map row sits in its stage's
  write scope, and existing tests the change breaks are RED work.
- No ingress, env-var or migration change is needed: the route is unchanged and the index serves
  both directions.
