# Code review — gh-19, round 1: send_back

The build follows the plan closely. Every suite is green, the record is written, and the journey passed.
One major fault remains, and no approved test covers it. When the list goes back to the present
for any reason other than **Jump to latest**, the new list opens at the *oldest* row of the latest
page, not the newest. That happens after a send from a detached window, and after a link to a
missing message followed on a list the reader had scrolled up. A probe shows it, so the
fix goes test-first through the test pair (`code-writer-sendback-4.md`).

## Expectations                 (round 1 — written before the code was opened)

Read first: the issue, the plan (decisions 9–31, Tasks 5–11), the red report and its *For the
code-writer*, the earlier reviews (plan 1–3, test 1–3, the code-writer's send-back), and the code
as it stood before the writer (`d0bf79d`): `MessageList.tsx`, `useMessages.ts`, `useMessageJump.ts`,
`useChannelSocket.ts`, `messages.history_page`, `routers/messages.list_messages`.

**Task 5 — the route.**
- *Unpinned:* `HistoryResponse` docstring "history only"; the page-wide aggregates (reactions,
  thread counts, attachments) run over the window's items too — a build that only serves `items`
  bare still passes the body-id tests; a `newer` page's `nextCursor = cursor(items[-1])` (the SPA
  never reads it: newer pages are prepended); `around`'s two reads keep `thread_root_id IS NULL`
  and no `deleted_at` filter on **both** sides; the router maps `HistoryParamsError` to
  `validation_error(errors={field: [...]})`.
- *Takes for granted:* `page_request_for(HISTORY_CURSOR)` parses `cursor` and `limit` before the
  route, so `around` has `page.limit` and `page.cursor is None`; `_visible_channel` is the
  tenancy guard (the anchor is then compared to the **path** channel, never fetched by workspace).
- *Could go wrong:* `nextCursor`/`prevCursor` taken from the extra (over-fetched) row instead of
  the edge item — a row skipped or repeated on the walk; the older side served ascending; the
  `>=` anchor bound made `>` (anchor lost); `limit=1` → `(0, 1)` still needs one older probe row
  for `nextCursor`; the `around` lookup done before visibility (an oracle).
- *Plausible wrong build:* cursors from the extra row — caught by the walk test (each once).

**Task 7 — `useMessages`.**
- *Unpinned:* the docstring (a window is the same query started elsewhere; why `LATEST`);
  `refetchHistory` waiting for `backward` (pinned by a hook test); `reapplyAfterFetch` moved, not
  copied (one function); `useSendMessage`'s `mutationKey`.
- *Takes for granted:* `structuralSharing`'s output is what TanStack stores (query `setData` →
  `replaceData`), on every fetch and every `setQueryData` — so a pin can't be undone by a later
  writer; a refetch's first param is `pageParams[0] ?? initialPageParam`.
- *Could go wrong:* `pinToPresent` mutating `next` in place (shared with the fetch result);
  `windowAnchor` still answering the old anchor after pinning (pageParams `[LATEST, {around:A}]`)
  — harmless only if `found` precedes `load-window`; `upsertMessage`'s detached rule applied to
  `replaceMessage` too (edits would stop) — too much; or only in the socket path — too little.
- *Wrong build:* a `pinToPresent` without `isHistory` — pinned by the select test.

**Task 7 — `MessageList` / `useMessageJump`.**
- *Unpinned:* the reset effect declared **after** `useMessages` (order of effects is the premise
  of decision 15); the "wanted" ref for `loadNewer` when a refetch is running; unmount removal only
  when detached (an attached list removed too would pass every test that checks the detached
  case — a refetch-from-scratch on every channel switch); the 404 skip of the error branch only
  for an `around` 404 during a jump/return — a broader skip would leave any 404 (a channel deleted
  under the reader) on "Loading messages…" forever; the stick-to-bottom ref read before growth.
- *Takes for granted:* the jump decides only when idle; `returnToPresent` and `openWindow` both
  reset **even when the anchor value doesn't change** (Jump to latest after a not-found: null →
  null) — hence the request counter; the reset clears `error` so the not-found notice path doesn't
  re-trigger; `removeQueries` in the unmount cleanup reads the cache **at unmount**, not a value
  captured at mount.
- *Could go wrong:* a loop — `missing` → returnToPresent → the step re-run on the new (present)
  data with the same target → `load-window` again. The target must be cleared on every end.
  Jump to latest while a newer page is in flight; a send while detached triggering
  `returnToPresent` on every render while `isMutating > 0` (a reset loop) — the trigger must be
  edge- or state-guarded; the read target taken from a detached window's newest row (too much
  reading); the badge hidden while detached (too little signal).
- *Wrong build:* reads gated on `!jump.jumping` only, not on `reachesPresent` — pinned by `.window`.

**Task 7 — `readCache`.** Zero only when `reachesPresent`; else refetch the list. Pinned both ways.

**Task 8 — Copy link, thread jump, search.**
- *Unpinned:* the copy timer cleared on unmount (a `setState` after unmount); `testId`s
  `message-copy-link`, `link-copied`, `jump-to-latest`, `jump-notice` exist (BDD only); the
  thread jump never touches the URL; `loadOlder` extracted and used by both `onScroll` and the jump;
  the highlight timer cleared on unmount and on a new target.
- *Takes for granted:* `ThreadPanel` mounts while `?message=` is still in the URL (the channel
  jump removes it when it ends) — the thread jump captures at mount; if the panel mounted after
  the channel jump ended, nothing would highlight. Pinned by `ChannelView.link` both orders.
- *Could go wrong:* the thread jump re-capturing after the channel jump removes `message` and
  abandoning; paging with a cap; the decision-22 notice shown while pages are still loading.

**Decisions 17–19, 23–25** are visible behaviour: D18 (no optimistic row while detached) and D17
(Back returns to the present) are *assumed* and for acceptance.

**The record** must say: doc 02 §3.1/§3.1.1/§3.1.3 `around`, `direction`, `prevCursor`,
`HistoryResponse`, 404 order, 400s; conventions §4.1 one line on two-way lists; messaging README
— `history` has no `deleted_at` clause; doc 06 §5.2 (detached window, Jump to latest, reads, send
returns, unmount drops, refetch from latest, receipts; Copy link incl. tombstones; live-delete
focus) and §5.4 (any age, no 10-page cap, reply links); register D53 🟢 with assumed rows, D47
note; the ADR; sweep for `JUMP_PAGE_CAP`, "too far back", `loadedPageCount`.

## What ran

- `npm --prefix src/frontend test` → 86 files, **1057 passed**. `run typecheck`, `run lint`: clean.
  `run build`: built (only the usual chunk-size warning).
- `uv run pytest src/services/messaging/tests/unit` → **206 passed**;
  `uv run ruff check src/services/messaging` → all checks passed;
  `python3 .claude/hooks/checks/conventions.py` on the three changed Messaging files → no findings.
- **`scripts/test.sh` evidence:** `docs/test-report.md` shows lint and unit at `0162f5c` (2696
  passed), and integration (747) and e2e (33) at `d0bf79d-dirty`. That is the code-writer's first
  pass, committed as `a803671`. `git diff --name-only a803671 HEAD` shows only plan-dir files,
  the test report and `MessageList.jump.test.tsx`. None of them is an input to integration or
  e2e, so both results stand for this tree. `build/test-results/e2e.xml` has
  `test_ada_opens_a_link_to_a_message_sixty_messages_back` with 0 failures, and the report lists
  *Message links 1 of 1 passed*.
- Sweep: `JUMP_PAGE_CAP|too far back|10 loaded pages|loadedPageCount|tooFarBack` outside the
  plan dir finds only `docs/issues/002.md` (history) and the ADR's own context sentence.
- **Mutants and probes** (sketch of the SPA; each reverted before the next):

| # | File · change | Tests run | Result |
|---|---|---|---|
| M1 | `MessageList` unmount: remove history always, attached too | `.jump`, `.window`, `MessageList`, `ChannelView`, `ChannelView.thread` | **caught** — `captures today's marker only after both refetches` ×2 |
| M2 | `windowNotFound = failure === 'not-found'` (any 404, not only during a jump/return) | all of `features/channels` | **survived** — read, see *Unpinned* |
| M3 | drop the `newerWanted` replay after a refetch | `.window`, `.jump`, `MessageList` | **survived** — probe P3 passes on the real code |
| M4 | stick to the bottom without `reachedPresent` | `.window`, `.jump` | **caught** — `a newer page keeps the reader where they were` |
| M5 | `if (sending) returnToPresent()` (attached too) | `features`, `lib` | **caught** — `sending while detached…` and both ack orders |
| P1 | send from a detached window, reader at 300 of 1200 (mid-window), the present's page held 300 ms | probe in `.window` | **failed** — new scroller `scrollTop` **0**, expected 1200. Its positive (reader at the window's bottom, 700) passes |
| P2 | open list scrolled to 300, then follow `?message=<unknown>` (around → 404), present held 300 ms | probe in `.jump` | **failed** — `scrollTop` **0**, expected 1200. From the bottom (700) passes |
| P1/P2 fix | `wasAtBottom.current = true` inside `returnToPresent` | `.jump`, `.window`, `MessageList`, `ChannelView.link` + P1/P2 | **all 46 pass** |
| P3 | window open, `refetchHistory` held, scroll to the bottom during it, release | probe in `.window` | **passed** — one `direction=newer` request after the refetch lands, none before |
| P4 | committed `openapi/messaging.json` vs `messaging.openapi.document()` (Python sketch) | probe | same content once the history route's parameters are sorted by name; **not byte-identical** (finding 2) |

## Conformance

| Plan task or decision | Code | Outcome |
|---|---|---|
| T5 rules, `HistoryWindow`, `history()`, `__all__` | `messages.py:201-362` | as planned |
| T5 `HistoryResponse`; route params, guard order, 400/404 mapping | `schemas.py:277`, `routers/messages.py:230-283` | as planned |
| T6 contract | `openapi/messaging.json` hand-edited, `types/messaging.ts` generated | departed (recorded: redirect refused); content equal, bytes not — finding 2 |
| T7 `HistoryPage`, `listMessages(…, extra)`; `messageLink.ts` | as given | as planned |
| T7 `useMessages`: `LATEST`, `historyQuery`, `reachesPresent`, `pinToPresent`, `isHistory`, `windowAnchor`, `structuralSharing`, `getPreviousPageParam`, detached `upsertMessage`, `refetchHistory` both directions, `reapplyAfterFetch` moved, `sendKeys` + `mutationKey`, onSuccess re-apply, docstring, `loadedPageCount` gone | `useMessages.ts` | as planned (`startOf()` recorded) |
| T7 `readCache` decision 31 | `readCache.ts:121-127` | as planned |
| T7 `jump.ts` / `useMessageJump` | `JumpHistory`/`Jump` as given; `missing` → `returnToPresent` + notice + param removed | as planned |
| T7 `MessageList`: anchor + counter, reset effect after `useMessages`, Jump to latest, `loadNewer` + wanted ref, stick rule, `beingRead && !detached`, unmount drop, send → present, notice, 404 skip | `MessageList.tsx` | as planned; swallow narrower (recorded). **Return to the present doesn't open at the newest message** — finding 1 |
| D17, D18 (assumed) | unmount cleanup `:192-200`; `useIsMutating` effect `:205-208` | as planned |
| T8 `actionRules`, `MessageActions`, `MessageItem` copy + notice + timers | as given | as planned |
| T8 `useThreadJump` + `loadOlder` extracted, notice (D22) | `useThreadJump.ts`, `ThreadPanel.tsx` | as planned (+`missing`, recorded) |
| T8 `SearchResult` via `messageLink` | `SearchResult.tsx:29` | as planned |
| T9 testids `message-copy-link`, `link-copied`, `jump-to-latest`, `jump-notice` | present | as planned |
| T10 the record | doc 00 §4.1, doc 02, doc 06 §5.2/§5.4, register D53 + D47, ADR, README | as planned |
| T11 verification | test report, e2e.xml | as planned. First real run left for the human |

## Findings

### 1. A return to the present opens the latest page at its oldest row — major

**Where:** `MessageList.tsx:182-186` (`returnToPresent`), and the layout effect at `:355-389`.
**Checked:** probes P1 and P2 fail, and their positives pass; the one-line fix turns both green
and all list tests stay green.

Only **Jump to latest** sets `wasAtBottom.current = true` before it calls `returnToPresent`
(`:349-353`). The other two callers don't: decision 18's send effect (`:206-208`) and the jump's
`missing` step (`useMessageJump.ts:135-140`). The reset swaps the scroller for "Loading
messages…". The new scroller mounts at `scrollTop` 0, and the layout effect sticks it to the
bottom only when `wasAtBottom.current` is true. So a reader who was anywhere but the very bottom
gets the present opened at its top:
- **Sending from a window** (D18). Ada is mid-window and sends. The list returns to the present,
  and her confirmed message is the newest row, a page below the viewport. This is the "looks
  like it was lost" outcome decision 18 exists to prevent.
- **A missing link on an open, scrolled list** (Req 6, "the channel opens at the present").
  Ada is scrolled up in `#general` and follows a search hit or link to a deleted-and-purged
  message there. She gets the notice and the 50th-newest message in view. The old give-up path
  set `scrollTop = scrollHeight` explicitly (`d0bf79d:useMessageJump.ts`, `case 'give-up'`), so
  this is a regression.

Doc 06 §5.2 says each fresh list "starts at its newest message". The approved tests reach these
paths only from a fresh mount, where `wasAtBottom` starts out true, or from the window's bottom.
In P1, without the held request, jsdom skips the loading render entirely and the same fault shows
as `scrollTop` staying at 300. **Fix:** set `wasAtBottom.current = true` inside `returnToPresent`.
Verified green. Because no approved test covers this, it goes test-first: see the send-back.

### 2. `openapi/messaging.json` is not what the generator writes — minor

**Where:** `src/frontend/openapi/messaging.json`, the `GET /channels/{id}/messages` parameters and
the `HistoryResponse` description. **Checked:** probe P4.

The file was hand-edited (recorded in *Found while building*). Parsed, it equals
`messaging.openapi.document()` once the history route's parameters are sorted by name. As bytes,
it differs in two ways: the parameter order (the generator puts `around` and `direction` before
`limit` and `cursor`), and a literal "—" where `json.dumps` writes `—`. The generated
`types/messaging.ts` is unaffected. The next person to run the documented command will see this
churn as a diff. A person should rerun
`uv run python -m messaging.openapi > src/frontend/openapi/messaging.json && npm --prefix src/frontend run generate:api`
before merging. The agents can't do it, because the sandbox refuses the redirect.

## Unpinned

- **M2: the 404 skip is narrow.** No test fails a build that treats *every* 404 as "loading".
  Read: `windowNotFound` needs `jump.jumping || returning`, and `returning` clears on the render
  after the reset clears the error (`:187`). An ordinary refetch 404 on an attached list (a
  channel made private under the reader) therefore reaches the error branch, as before.
- **M3: the newer-page replay after a refetch.** No approved test holds it. Probe P3 shows the
  real code loads the newer page once the refetch lands.
- **The reset effect's order** (decision 15). The effect at `:172-176` is declared after
  `useMessages`, and TanStack copies the options to the query in a `useEffect`
  (`useBaseQuery.js`). Nothing pins the order beyond the tests that would fail if the reset read
  the old `initialPageParam`.
- **The anchor outlives its jump.** `anchor` stays at the link's id after a jump that found the
  message in attached history. That is harmless only because a refetch reads `pageParams[0]`
  (`LATEST`), and because nothing outside `MessageList` resets or removes the history query
  (grep: only `MessageList.tsx:175,196`). A future `resetQueries` on that key elsewhere would load
  a window around a stale anchor.
- **The copy timer's cleanup** (`MessageItem.tsx:91-97`) and the `mounted` guard. Read, not mutated.
- **`windowAnchor` after pinning.** It still returns `A` for `[LATEST, …, {around: A}]`. That is
  harmless, because `found` is checked before `load-window` and a refetch rebuilds the params.

## Left for the human

- Finding 2: regenerate the OpenAPI JSON with the documented command before merging.
- D17 and D18 are *assumed* and visible: Back after a jump returns to the present, and a send
  from a window shows no optimistic row ("Loading messages…" first). Acceptance should look at
  both, and at Copy link at phone width.
- A narrow race with no test: a send still in flight when a link opens a window in the same
  channel returns that window to the present at once (`sending && detached`), losing the
  highlight. This needs the ack to be slower than the window's load. Look for it on a slow
  network in the first real run.
- The first real run (Task 11) is still to do: 600 messages, a link to the first, a reply link,
  a made-up id, and Back after a jump.

## Checked and sound

- Backend: the window split, both keyset reads (`<` desc and `>=` asc, one extra row each), and
  cursors taken from the edge items (never from the extra row). An empty older page points back
  at its own cursor. The channel is checked before the anchor. A reply, another channel's or a
  foreign workspace's message is "No such message.", with no `deleted_at` filter. Page-wide
  aggregates cover every item. No `OFFSET`; CH-checks clean.
- `upsertMessage` adds nothing to a detached cache and still replaces; `replaceMessage` is
  untouched, so edits and deletes still apply in a window.
- `pinToPresent` copies and never mutates; `isHistory` guards `select`'s array.
- `refetchHistory` waits in both directions; `reapplyAfterFetch` exists once, in `useMessages`.
- Reads: `beingRead` needs `!detached`; `applyReadReceipt` needs `reachesPresent`.
- The `missing` step ends the phase, so there is no reload loop. Jump to latest after a not-found
  still resets, because of the counter.
- At phone width the column stays mounted under the thread panel (`ChannelView.tsx:47-50`), so a
  reply link's channel jump runs there too. The composer is keyed per channel, so `sendKeys`
  names the right channel.
- Copy link: absolute URL, reply via `?thread=`, the tombstone's menu offers only Copy link, a
  pending message offers nothing, and a refusal shows "Couldn't copy the link."
- The record: doc 02, doc 06, conventions §4.1, README, D53 (assumed rows named), the D47 note
  and the ADR all match the code. The sweep is clean.
- Nothing outside the file map changed. The one test edit since red is the test pair's own fix
  for the send-back.
