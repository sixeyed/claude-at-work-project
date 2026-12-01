# A link to every message, at any age — implementation plan

> **For agentic workers:** this plan is executed by `scripts/deliver.sh`: the test-writer does every
> RED task, the code-writer every GREEN one. Three project rules override the superpowers skills.
> **Never commit** — every task ends with the worktree dirty. **Red first** — no production code
> until the test-reviewer has approved the failing tests. **Plans live in `docs/plans/`.**

**Goal:** Every message has a link, copied from its "⋯" menu; opening it loads the channel's history
*around* the message — however old — highlights it, and (for a reply) opens its thread on it.

**Architecture:** Messaging's history route gains `?around=` (two keyset queries either side of the
anchor) and `?direction=newer`, and its response a `prevCursor`. The SPA keeps **one** history
infinite query per channel; a window is that query started from `{ around }` instead of the
present, so every existing cache writer still finds it. `pages[0].prevCursor !== null` *is* "the
window doesn't reach the present": live inserts stop, reads stop, **Jump to latest** shows, and a
scroll to the bottom pages newer with `fetchPreviousPage`. The 10-page jump cap goes.

**Tech Stack:** Python 3.12, FastAPI, SQLAlchemy 2 async, pytest + testcontainers · React 19,
TanStack Query 5.101.4, Vitest + MSW · pytest-bdd + Playwright.

**Issue:** `docs/plans/gh-19/00-issue.md` — read it first. This plan argues from it and does not
repeat it.

**Worktree:** `../caw-gh-19`, branch `feature/gh-19`, from `main` at `c7b0bd6`.

## Decisions

Decided by the issue:

| # | Question | Answer |
|---|---|---|
| 1 | Link format (Req 1, *Decided* 2) | `/c/{channelId}?message={id}`; a reply `/c/{channelId}?thread={rootId}&message={replyId}`; relative, no workspace (*assumed* by the issue) |
| 2 | Copy link (Req 2) | Every message incl. tombstones; absolute URL; "Link copied" for 2 s |
| 3 | History around (Req 3, *Decided* 3) | `?around=&limit=` on the existing route; newest first; `nextCursor` + new `prevCursor`; a reply, another channel's or an unseeable message → 404 "No such message." |
| 4 | Newer pages (Req 4) | `?cursor={prevCursor}&direction=newer`; no `direction` pages older as today |
| 5 | Opening (Req 5, 8) | Window, scroll, highlight `HIGHLIGHT_MS`; no paging from the newest; `JUMP_PAGE_CAP` removed; a tombstone is highlighted like any message |
| 6 | Not found (Req 6) | Invisible channel → the channel's existing not-found state; visible channel, missing message → present + "That message isn't here any more." |
| 7 | Reply links (Req 7, *Decided* 4) | Channel around the **root**, thread panel paged back with no cap to the reply (*assumed* by the issue) |
| 8 | Live while detached (Req 9, *rules meet*) | `message_received` not inserted; edits/deletes apply; marker never moves back |

Taken in this plan — each needs the plan-reviewer's yes or no:

| # | Question | Answer | Why, and the alternative |
|---|---|---|---|
| 9 | The window's split — **assumed** | `window_sizes(limit) = (limit // 2, limit - limit // 2)`: older rows, then the anchor and newer. 50 → 25 older, anchor, 24 newer. A short side is **not** filled from the other | "About half older, half newer, and the message itself". Filling would show more rows at either end of a channel; changing it later is one function and two integration tests |
| 10 | Where `prevCursor` lives | A new `HistoryResponse(MessageListResponse)` with `prev_cursor`, used by history only | Search also answers `MessageListResponse` (`routers/search.py:40`); adding the field there gives search a cursor it can't honour and breaks four exact-body search tests |
| 11 | `prevCursor` on every kind of page | `latest`: `null`. `older` (plain cursor): the cursor of its newest item (the cursor row is newer, so there is always something). `around`/`newer`: over-fetch by one on the newer side. A `newer` page's `nextCursor` is the cursor of its oldest item | One meaning everywhere: "rows newer than `items[0]` exist". The SPA reads it only on `pages[0]`, but the wire must not lie |
| 12 | Parameters that don't combine — **assumed** | 400 `validation-error`: `around` with `cursor` (`errors.around`), `around` with `direction=newer` (`errors.direction`), `direction=newer` without `cursor` (`errors.direction`). An unknown `direction` or malformed `around` is FastAPI's own 400 | The issue names no combination. Ignoring one silently would serve a page the caller didn't ask for. Relaxing later is deleting a branch |
| 13 | Guard order on `around` | Channel visibility first (`"No such channel."`, as today), then the anchor (`"No such message."`) | Visibility decides the 404 before anything about the message (doc 02 §3.1.1); an anchor in an invisible channel can only be "not in this channel", which is the same "No such message." as unknown |
| 14 | The window's cache key | The existing `['messages', ws, channelId]`. The page param becomes `HistoryParam = string \| { around } \| { newer } \| undefined` (a string is an older cursor, as today) | A key per anchor would leave every writer — socket events, sends, edits, reactions, thread summaries, refetch on join — writing one key while the screen reads another. Left to the plan by the issue |
| 15 | How a window replaces history | `initialPageParam` is `{ around: anchor }` or `undefined`; changing the anchor `resetQueries({ queryKey, exact: true })` **after the render that set it**. Checked: the observer copies its options to the query in a `useEffect` (`@tanstack/react-query/build/modern/useBaseQuery.js:69-70` → `query-core/build/modern/queryObserver.js:94`), a reset refetches active queries (`queryClient.js:126-138`), and the first page of a (re)fetch is `oldPageParams[0] ?? options.initialPageParam` (`infiniteQueryBehavior.js:66`) — so a refetch of a window re-reads the window | Setting data by hand would race the mount fetch. The reset effect is declared after `useMessages` in `MessageList`, so React runs it after TanStack's own |
| 16 | "Detached" | `reachesPresent(data) = !data \|\| pages.length === 0 \|\| pages[0].prevCursor == null`. `upsertMessage` adds nothing to a detached cache (it still replaces) — one function, so every inserting path obeys: socket, own send, ack | The rule lives where the insert lives; a check in each handler would miss one |
| 17 | Leaving a channel while detached | `MessageList`'s unmount removes the detached history (`removeQueries` exact); an attached one is kept as today | Doc 06 §5.2: each channel mount "starts at its newest message". Back after a jump then returns to the present |
| 18 | Sending while detached — **assumed** | A send for the channel returns the list to the present first (Jump to latest), via `useIsMutating({ mutationKey: sendKeys.channel(ws, channelId) })` | The literal reading of Req 9 would hide your own message until you scroll down. Undoing it is one effect |
| 19 | A 404 on `around` vs other failures | 404 → return to the present + the notice; any other failure ends the jump with the list's own error, as today | Req 6; doc 06 §5.4 "a failed fetch ends it with the list's own error" |
| 20 | Reply link in the channel — **assumed** | The channel jump targets the root and highlights it as well as the reply | Same code path as a top-level link; a "centre, don't highlight" flag is one prop if a person prefers it |
| 21 | Who removes `?message=` on a reply link | The **channel** jump, as today, when it ends. The thread jump captures its target when the param appears and is not abandoned by its removal | Neither jump can then race the other off the URL |
| 22 | A reply not found after the thread's last page — **assumed** | The panel shows "That message isn't here any more." (`role="status"`) above the replies | Mirrors Req 6; the issue is silent |
| 23 | Copy link's place and wording — **assumed** | Menu order react, reply, **Copy link**, edit, delete; a tombstone's menu is Copy link alone; a pending (`temp:`) message has no menu. "Link copied" is a `role="status"` beside "⋯" for 2 s; a rejected clipboard write shows "Couldn't copy the link." for 2 s | Left to the plan by the issue. Order is one array |
| 24 | Jump to latest — **assumed** | A button "Jump to latest" under the list while detached, no count. The sidebar badge carries the count (the open channel isn't "being read" while detached, so its badge shows) | Req 9 names both; a count on the button would be a second unread rule |
| 25 | Focus on a live delete | The tombstone keeps "⋯" (Copy link), so a live delete is "a change to the offered actions": the menu closes and focus returns to "⋯", not the fallback | Follows from Req 2 and doc 06 §5.2's existing rule for an actions change |
| 26 | The divider in a window | Unchanged: captured once from what is loaded | `findDivider` already handles a boundary off-screen |
| 27 | Search's link | `SearchResult` builds its href with `messageLink` — one place computes the format | Same string for top-level hits; search excludes replies (`search.py:297`) |
| 28 | Register | New **D53** "Message links and history windows", 🟢 once built, rows 9, 12, 18, 20, 22–24 marked *assumed*; D47's row notes Copy link | No entry covers links |

Nothing here touches a 🔴 entry. **D16** (tombstone retention) is nearest: a link to a tombstone
lands on it (Req 8); once retention purges the row the link reads as "isn't here any more" — that is
the not-found path, and decides nothing about when a purge happens. D31 (marker forward-only) and
D8a (threads) are unchanged.

## Corrections to the issue

- **"One infinite query keyed by its anchor"** (*What this assumes*): the anchor lives in the page
  params, not the key (decision 14). `getPreviousPageParam` is confirmed
  (`infiniteQueryBehavior.js:55-56,104-113`).
- **Req 3's 404 wording** holds for the anchor; an `around` on a channel the caller can't see is
  still `"No such channel."` — the existing first guard (decision 13). Doc 02 records both.
- **Doc 06 §5.2 "none for a pending or deleted message"** and the live-delete focus rule change with
  Req 2 (decisions 23, 25); Task 10 rewrites them.

## Test approach — recommendation to the test pair

**BDD outside-in, one journey.** A new capability a user sees, and the only proof that the clipboard,
a fresh page load on the link and Messaging's `around` meet is a real browser. Write the journey
first; everything under it goes down the pyramid.

| Behaviour | Layer | File |
|---|---|---|
| Ada copies a link, sixty messages land after it, she opens it: highlighted, Jump to latest, then the newest | **BDD** | `tests/bdd/features/message_links.feature` |
| Window split, parameter modes, anchor validity | unit (py) | `messaging/tests/unit/test_history_window.py` |
| `around`, `direction=newer`, `prevCursor`, 404s and 400s, tombstones, tenancy | integration | `messaging/tests/integration/test_history_window.py` |
| Link building; jump steps; param mapping; detached cache rules | Vitest unit | `messageLink.test.ts`, `jump.test.ts`, `useMessages.test.ts`, `actionRules.test.ts` |
| Copy link in the menu, the notice, tombstones | Vitest | `MessageActions.test.tsx`, `MessageItem.test.tsx` |
| Opening a link in the list; detached window behaviour | Vitest | `MessageList.jump.test.tsx` (rewritten), `MessageList.window.test.tsx` |
| Reply links through the real `ChannelView`; thread paging | Vitest | `ChannelView.link.test.tsx` |
| Signed-out link keeps its query | Vitest | `App.links.test.tsx` |

**What no test here covers:** that both `around` queries use `ix_messages_channel_time` — read from
the SQL (same predicates as history); no timing test. Mobile width (gh-9): the menu and panel are
the same components at every width, already covered by `ChannelView.narrow.test.tsx`; no new test.

**Baseline**, `docs/test-report.md` at `98c6de95a1bf-dirty` (integration at `3681ad70a561-dirty`):
unit 2631 passed, integration 728, end-to-end 32. Expected counts are "N or more".

## Global constraints

- Workspace from the `wsp` claim only (CH001): the anchor must be in the **path's** channel, which
  `_visible_channel` has already proven is the caller's (CH004: 404, never 403).
- `require_user`; history is not in the fail-closed set (Conventions §5.2).
- Keyset only, never `OFFSET` (CH005). `Message` is exempt from CH009 (tombstones are history;
  `.claude/hooks/checks/conventions.py:46`).
- No new env var, no migration (the existing index serves both directions), no chart change:
  `/api/v1/channels` is already in `charts/collabhub/templates/ingress.yaml`'s allow-list (the route
  is unchanged).
- TanStack owns history (D24): the anchor is component state in `MessageList`, never a copy of
  messages in Zustand.
- Vitest queries by role, label or text — no `data-testid` (CLAUDE.md); BDD selectors live only in
  `pages/chat_page.py`.

## File map

Paths shortened: `messaging/` = `src/services/messaging/`, SPA paths under `src/frontend/src/`.

| File | Change | Responsibility | Task |
|---|---|---|---|
| `messaging/tests/unit/test_history_window.py` | create | split, modes, anchor rule | 1 |
| `messaging/tests/integration/test_history_window.py` | create | the route | 2 |
| `messaging/tests/integration/test_pagination.py:135` | modify | empty page now carries `prevCursor: None` — an existing test the change breaks | 2 |
| `features/channels/messageLink.test.ts` | create | link building | 3 |
| `features/channels/jump.test.ts` | rewrite | new steps, `linkTargets`, reply steps; cap tests go | 3 |
| `features/channels/useMessages.test.ts` | modify | detached rules, params, `refetchHistory` both ways; `loadedPageCount` describe and import removed | 3 |
| `features/channels/actionRules.test.ts` | modify | `link` everywhere | 3 |
| `features/channels/MessageActions.test.tsx` | modify | `ALL`, item names, `onCopyLink` in `ui()` | 3 |
| `features/channels/MessageItem.test.tsx` | modify | `:113` order, `:135` tombstone, copy tests | 3 |
| `features/channels/MessageList.actions.test.tsx:68` | modify | live delete keeps "⋯" | 3 |
| `features/threads/ThreadPanel.test.tsx:134` | modify | same for a reply | 3 |
| `features/channels/MessageList.jump.test.tsx` | rewrite | opening a link | 3 |
| `features/channels/MessageList.window.test.tsx` | create | detached window | 3 |
| `features/channels/ChannelView.link.test.tsx` | create | reply links, thread paging | 3 |
| `App.links.test.tsx` | create | signed-out link | 3 |
| `test/factories.ts` | modify | `aMessagePage(items, nextCursor = null, prevCursor?)` — the key only when passed, so search stubs built with it are unchanged | 3 |
| `tests/bdd/features/message_links.feature` · `steps/test_message_link_steps.py` | create | the journey | 4 |
| `tests/bdd/steps/conftest.py` · `test_phone_layout_steps.py` · `test_search_steps.py` | modify | move `Grace has sent {count:d} messages in "{channel}"` (+ `filler`) and `Ada sees "{body}" highlighted` to the shared conftest | 4 |
| `tests/bdd/pages/chat_page.py` | modify | copy, open link, Jump to latest | 4 |
| `messaging/messaging/messages.py` | modify | rules, `HistoryWindow`, `history()`, `__all__` | 5 |
| `messaging/messaging/schemas.py` · `routers/messages.py` | modify | `HistoryResponse`; route params | 5 |
| `src/frontend/openapi/messaging.json` · `types/messaging.ts` | regenerate | contract | 6 |
| `lib/api/messaging.ts` | modify | `HistoryPage` type, `listMessages` params | 7 |
| `features/channels/messageLink.ts` | create | `messageLink`, `absoluteMessageLink`, `COPY_NOTICE_MS` | 7 |
| `features/channels/jump.ts` · `useMessageJump.ts` | modify | windowed jump | 7 |
| `features/channels/useMessages.ts` | modify | params, detached rules, `sendKeys`, `refetchHistory` | 7 |
| `features/channels/MessageList.tsx` | modify | anchor, Jump to latest, newer paging, reads, notice | 7 |
| `features/channels/actionRules.ts` · `MessageActions.tsx` · `MessageItem.tsx` | modify | Copy link | 8 |
| `features/threads/useThreadJump.ts` · `ThreadPanel.tsx` | create · modify | reply highlight | 8 |
| `features/search/SearchResult.tsx` | modify | href via `messageLink` | 8 |
| `docs/design/02-messaging-service.md` · `06-frontend-spa.md` · `07-open-decisions-register.md` · `docs/adr/261201-message-links-and-history-windows.md` · `messaging/README.md` | modify ×4 · create | the record | 10 |

Deliberately unchanged: `ChannelView.tsx` (it already renders the not-found state before
`MessageList` mounts, and both children read the URL themselves); `useChannelSocket.ts` (its
writers go through `upsertMessage`/`replaceMessage`, which carry the rule); `App.tsx:106` (already
keeps `pathname + search`); `tests/bdd/conftest.py` (the truncation covers `messages`);
`docs/test-report.md` until Task 11.

## How this plan runs

| Phase | Tasks | Who | Ends with |
|---|---|---|---|
| **RED** | 1–4 | test-writer | failing Python, Vitest and BDD tests, each failing for the reason given — **test-reviewer gate** |
| GREEN — backend | 5–6 | code-writer | Tasks 1–2 pass; contract regenerated |
| GREEN — SPA | 7–9 | code-writer | Task 3 passes; `tsc` clean |
| Finish | 10–11 | code-writer | the record, then verification and the journey |

Task 3's stubs return `prevCursor`, which the generated `MessageListResponse` type lacks until Task 6
— so `npm run typecheck` is red for that reason too, as Vitest doesn't typecheck.

---

## Task 1: The history rules (RED)

**Files:** `messaging/tests/unit/test_history_window.py` (create)

**Interfaces** — in `messaging.messages`, Task 5 implements:

```python
HistoryMode = Literal["latest", "older", "newer", "around"]

class HistoryParamsError(ValueError):
    def __init__(self, field: str, message: str) -> None: ...   # .field, .message

def history_mode(*, has_cursor: bool, around: uuid.UUID | None,
                 direction: Literal["older", "newer"]) -> HistoryMode: ...
def window_sizes(limit: int) -> tuple[int, int]: ...  # (older, anchor_and_newer)
def is_anchor(message: Message | None, *, channel_id: uuid.UUID) -> bool: ...
```

| Test | Proves | Expected red |
|---|---|---|
| `test_window_is_half_older_and_the_rest_from_the_anchor` | 50→(25,25), 10→(5,5), 3→(1,2) — odd limits give the extra row to the newer side | `ImportError: cannot import name 'history_mode'` — collection error, every test here needs the module's new names |
| `test_a_window_of_one_is_the_anchor_alone` | 1→(0,1) | same |
| `test_modes` | no cursor → `latest`; cursor → `older`; cursor + `newer` → `newer`; `around` → `around` | same |
| `test_around_with_a_cursor_is_refused` | `HistoryParamsError`, `field == "around"` | same |
| `test_around_with_newer_is_refused` | `field == "direction"` | same |
| `test_newer_without_a_cursor_is_refused` | `field == "direction"`; and `older` without a cursor is `latest` (the positive) | same |
| `test_an_anchor_is_a_top_level_message_in_this_channel` | `None` → False; another channel → False; a reply → False; a tombstone in this channel → **True**; a live one → True — each input flipped alone | same |

House docstrings, one line each on what breaks. Rows from the unit conftest's `a_message` factory;
never a session.

## Task 2: The route (RED)

**Files:** `messaging/tests/integration/test_history_window.py` (create), `test_pagination.py:135`
(modify to `{"items": [], "nextCursor": None, "prevCursor": None}`).

**Interfaces** — the wire contract Tasks 3–7 depend on:

```
GET /api/v1/channels/{channelId}/messages
    ?limit=1..200 (50)  &cursor=  &around=<uuid>  &direction=older|newer (older)
→ 200 HistoryResponse = { items: Message[] (newest first), nextCursor: str|null, prevCursor: str|null }
   latest: prevCursor null.  older: prevCursor = cursor(items[0]).
   around: up to limit // 2 rows id < anchor, then the anchor and up to limit - limit // 2 - 1 newer.
           nextCursor iff an older row exists beyond; prevCursor iff a newer one does.
   newer:  rows id > cursor, ascending limit+1, served newest first; prevCursor iff the extra row;
           nextCursor = cursor(items[-1]) (null if empty).
→ 404 "No such channel."  the path channel isn't visible (first)
→ 404 "No such message."  around: unknown, another channel/workspace, a reply
→ 400 validation-error    decision 12
```

Fixture: one channel, 30 top-level messages `m01…m30` posted in order through `client` (as
`test_pagination.fill` does), plus whatever a test adds. Every red below is real: today the route
**ignores** `around` and `direction` and answers the newest page.

| Test | Proves | Expected red |
|---|---|---|
| `test_around_centres_on_the_message` | `around=m15&limit=10` → `m19…m10` (anchor + 4 newer, 5 older); both cursors non-null | `assert` on bodies: got `m30…m21` |
| `test_around_the_oldest_has_nothing_older` | `around=m01&limit=10` → `m05…m01`; `nextCursor is None`, `prevCursor` set | bodies |
| `test_around_the_newest_reaches_the_present` | `around=m30&limit=10` → `m30…m25`; `prevCursor is None`, `nextCursor` set — both sides of the boundary with the test above | bodies |
| `test_newer_pages_walk_from_a_window_to_the_present` | from `around=m05&limit=4` follow `prevCursor` with `direction=newer&limit=4` until null: window ∪ pages is `m03…m30`, each once; every page newest first; the last page's `prevCursor is None` | `KeyError: 'prevCursor'` |
| `test_older_pages_continue_below_a_window` | the window's `nextCursor` with no `direction` → `m02, m01` | bodies |
| `test_an_older_page_points_back_to_the_page_before_it` | plain walk at `limit=10`: page 2's `prevCursor` + `direction=newer&limit=10` returns page 1's ids exactly, `prevCursor is None` | `KeyError` |
| `test_the_latest_page_has_a_null_prev_cursor` | `"prevCursor" in body` and it is `None`, on a non-empty channel | `KeyError` |
| `test_a_tombstone_is_in_a_window_and_can_anchor_one` | Ada deletes m15; `around=m15` → 200, m15 present with `body == ""`, `deletedAt` set | bodies (newest page returned) |
| `test_around_a_reply_is_404` | reply to m10; detail `"No such message."` | `200 != 404` |
| `test_around_a_message_in_another_channel_is_404` | both channels Ada's and visible; detail `"No such message."` | `200 != 404` |
| `test_around_a_message_you_cannot_see_answers_as_an_unknown_one` | Ada's private-channel message, asked by Grace in a public channel she sees: status and body equal to `around=<fresh uuid7>`'s | `200 != 404` |
| `test_around_a_message_from_another_workspace_is_404` | `tokens.header(workspace_id=tokens.OTHER_WORKSPACE)` user's channel + Ada's message id → `"No such message."` | `200 != 404` |
| `test_an_invisible_channel_is_no_such_channel_before_the_anchor_is_looked_at` | Grace, Ada's private channel, `around=` a real message in it → `"No such channel."`; **and** Ada, same request → 200 with `prevCursor` in the body (the positive) | `KeyError: 'prevCursor'` on the positive half; the first half is today's guard |
| `test_parameters_that_do_not_combine_are_400` | parametrized: `around+cursor` → `errors.around`; `around+direction=newer`, `direction=newer` alone → `errors.direction`; `direction=sideways`; `around=not-a-uuid` | `200 != 400` |

## Task 3: The SPA's red (RED)

**Interfaces** — Task 7–8 implement:

```ts
// features/channels/messageLink.ts
export const COPY_NOTICE_MS = 2000
export function messageLink(m: Pick<Message, 'id' | 'channelId' | 'threadRootId'>): string
export function absoluteMessageLink(m: …same…, origin = window.location.origin): string

// features/channels/jump.ts            (JUMP_PARAM, HIGHLIGHT_MS stay; JUMP_PAGE_CAP removed)
export function linkTargets(params: URLSearchParams): { channel: string | null; thread: string | null }
  // message+thread → { channel: thread, thread: message }; message only → { channel: message, thread: null }; else nulls
export type JumpStep = 'wait' | 'found' | 'load-window' | 'missing' | 'failed'
export function nextJumpStep(i: { target: string; messages: readonly Message[];
  windowAnchor: string | null; fetching: boolean; failure: 'not-found' | 'other' | null }): JumpStep
  // precedence: failure (not-found → 'missing', other → 'failed'); fetching → 'wait';
  // target loaded → 'found'; windowAnchor !== target → 'load-window'; else 'missing'
export type ReplyStep = 'wait' | 'found' | 'fetch' | 'missing' | 'failed'
export function nextReplyJumpStep(i: { target: string; rootId: string; replies: readonly Message[];
  hasNextPage: boolean; fetching: boolean; failed: boolean }): ReplyStep
  // failed; fetching; target === rootId or in replies → 'found'; hasNextPage → 'fetch'; else 'missing'

// features/channels/useMessages.ts
export type HistoryParam = string | { around: string } | { newer: string } | undefined
export function historyQuery(p: HistoryParam): { cursor?: string; around?: string; direction?: 'newer' }
export function reachesPresent(data: { pages: HistoryPage[] } | undefined): boolean
export function windowAnchor(data: { pageParams: unknown[] } | undefined): string | null
export const sendKeys = { channel: (ws: string | null, channelId: string) => ['send', ws, channelId] as const }
export function useMessages(token, ws, channelId, anchor: string | null = null)
  // initialPageParam anchor ? { around: anchor } : undefined
  // getPreviousPageParam: first.prevCursor ? { newer: first.prevCursor } : undefined
// removed: loadedPageCount

// lib/api/messaging.ts
export type HistoryPage = components['schemas']['HistoryResponse']
export function listMessages(token, channelId, cursor?: string,
  extra?: { around?: string; direction?: 'newer' }): Promise<HistoryPage>

// actionRules.ts: MessageAction = 'react' | 'reply' | 'link' | 'edit' | 'delete'
// MessageActions props: + onCopyLink: () => void      item label "Copy link"
```

Pure tests (each red as given):

| File · test | Proves | Expected red |
|---|---|---|
| `messageLink.test.ts` · `a top-level message links to its channel` / `a reply links through its root` / `the absolute link is the origin and the path, nothing else` | Req 1 exactly, both shapes; origin passed explicitly | `Failed to resolve import "./messageLink"` — every test needs it |
| `jump.test.ts` · `linkTargets` ×3 (message only, message+thread, thread only/none) | Req 7 routing of the params | `linkTargets is not a function` |
| `jump.test.ts` · `nextJumpStep`: failure precedence (not-found vs other, even with target loaded and fetching); `wait`; `found` incl. a tombstone; `load-window` when no window or another anchor; `missing` when the window around the target lacks it | each input flipped alone | assertions — the old function reads `loadedPages`/`hasNextPage`, gets `undefined`, answers `give-up` |
| `jump.test.ts` · `nextReplyJumpStep`: the root is found; an older reply fetches with **no cap** (`replies` from page 30 still `fetch`); out of pages → `missing`; failed/fetching | Req 7, no cap | `nextReplyJumpStep is not a function` |
| `useMessages.test.ts` · `historyQuery` maps each of the four params | the wire | not a function |
| `useMessages.test.ts` · `reachesPresent` (no data, `prevCursor` null, a string, absent key) · `windowAnchor` (no window, `{around}` at the end of `pageParams`, after newer pages) | detached and anchor | not a function |
| `useMessages.test.ts` · `upsertMessage adds nothing to a window short of the present, still replaces in it, and adds once it reaches it` | decision 16, both sides in one test | assertion: the message is inserted at the head |
| `useMessages.test.ts` · `starts from the window when given an anchor` (hook; MSW `requests` shows `around=<id>`, no `cursor`) · `fetchPreviousPage asks for cursor=<prevCursor>&direction=newer and prepends` · `hasPreviousPage is false at the present` | the query | assertion: no `around` in the URL; `hasPreviousPage` false |
| `useMessages.test.ts` · `refetchHistory waits for a newer-page fetch too, and keeps it` (held `direction=newer` page, then `refetchHistory`: no new request until it lands; the newer page is kept, then one refetch) | "a refetch never cancels a page fetch", both directions | assertion: the refetch fires at once and the held page is lost |
| `actionRules.test.ts` · every existing equality gains `'link'` after reply; `a tombstone offers Copy link and nothing else, even to its admin author` (`['link']`); `a pending message offers nothing` (`[]`, kept) | decision 23 | assertions |

Component tests — all through the real component, real time unless a clock is pinned
(`vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })`, `advanceTimersByTimeAsync` in
`act`, never `vi.waitFor` near the boundary). The clipboard is user-event's stub, which
`renderWithProviders`' `userEvent.setup()` (`test/render.tsx:92`) attaches to `navigator`
(`@testing-library/user-event/dist/esm/setup/setup.js:56`): read it back with
`navigator.clipboard.readText()`; refuse with `vi.spyOn(navigator.clipboard, 'writeText').mockRejectedValue(…)`.

| File · test | Proves | Expected red |
|---|---|---|
| `MessageActions.test.tsx` · `ALL` and item names gain `Copy link` (order react, reply, Copy link, edit, delete); `choosing Copy link calls onCopyLink, closes, returns focus to "⋯"` | the menu | `TypeError: … reading 'testId'` rendering the `link` item |
| `MessageItem.test.tsx` · `:113` order; `Copy link writes the absolute link and says "Link copied" for two seconds` (1999 ms still shown, 1 ms more gone); `a reply's link names its thread`; `a refused copy says "Couldn't copy the link."`; `:135` becomes `a tombstone's "⋯" offers Copy link alone` | Req 2, decision 23 | `Unable to find role "menuitem" name "Copy link"` / no "⋯" on the tombstone |
| `MessageList.actions.test.tsx:68` · `Grace's delete lands while Ada's menu is open: the menu closes, the tombstone keeps "⋯", focus is on "⋯"` | decision 25 | assertion: no "⋯" on the tombstone |
| `ThreadPanel.test.tsx:134` · same for a reply in the panel | decision 25 | same |
| `App.links.test.tsx` · `a signed-out visit to a reply link is remembered with its query` (`RETURN_KEY` = `/c/G?thread=R&message=M`, as `App.settings.test.tsx:253` does) | *Paths*: signed out | **green at red** — a guard on `App.tsx:106`; the wrong build it fails drops `location.search` |

`MessageList.jump.test.tsx` — rewritten. Server: 30 pages of 2, the stub answering `around=`
with the two messages either side of the anchor and the anchor (prevCursor set unless it reaches
24), `cursor=` as today, `direction=newer` forward; `requests` records each query string. Keep its
helpers (`flush`, `scrolledTo`, `highlighted`, `marks`, `deferred`).

| Test | Proves | Expected red |
|---|---|---|
| `opens a link with one request around the message` — fresh mount, `?message=` on page 25 | Req 5: exactly `[around=<id>]`; centred (`scrollIntoView({block:'center'})`), highlighted, param removed (`replace`) | assertion on requests: `[null, p2…]` paging |
| `a link to a message already loaded asks for nothing beyond the history` — cached pages contain it | *Paths*: current page | **green at red** (today's behaviour); fails a build that always loads a window |
| `a message that isn't there opens at the present with the notice` — `around` → 404 `No such message.` | Req 6: then one plain request; `role="status"` "That message isn't here any more."; nothing highlighted; param removed | notice text differs; requests |
| `ends on a failed window load with the list's own error` — 503 | decision 19 | requests (`around` never asked) |
| `highlights a tombstone` · `fades the highlight after two seconds` (1999/1) | Req 8; timing | requests / no highlight in time |
| `a second link replaces the first window` — mounted on window A, navigate to B outside it | *Paths*: two links; A's rows gone, B highlighted, requests `[around=A, around=B]` | requests |
| `follows only the latest target` — A's window held, navigate to B, release A | race, both orders: B wins whichever lands last | requests |
| `waits for a refetch in flight before loading a window` — cached history, mount refetch held | no `around` until it lands | paging request after the refetch |
| `holds reads off during the jump, then reads once it ends at the present` | existing rule, now with a window reaching the present | requests |
| `abandons the jump when the param is removed by navigation, and when the list unmounts` | lifecycle | requests |
| `Back after a jump, then returning to the channel: starts at the present` — unmount detached, remount with no param | decision 17: plain request, no Jump to latest | at red the remount refetches the paged-back pages (`[…, null, p2, …]`) |
| `shows the divider and the highlight together` | decision 26 | requests |

`MessageList.window.test.tsx` — new; every test opens `?message=<id>` on a window that does not reach
the present (`giveLayout` for geometry, one test per direction). **Expected red for every test: the
window never loads, so the first `await screen.findByRole('button', { name: 'Jump to latest' })`
times out.**

| Test | Proves |
|---|---|
| `shows Jump to latest while short of the present, and not once newer pages reach it` | Req 5 |
| `Jump to latest loads the newest page and sits at the bottom` | one plain request; button gone; `scrollTop === scrollHeight` |
| `scrolling to the bottom loads newer pages until the present` | `cursor=<prev>&direction=newer`, again until `prevCursor` null; never while another fetch runs |
| `a newer page keeps the reader where they were` | `scrollTop` unchanged after the append (no stick while detached) |
| `a live message is not added while detached, and is there once the present is reached` | *rules meet* — via `upsertMessage`, then a scroll to the present where the server's page has it |
| `an edit and a delete apply inside the window` | *rules meet* — `replaceMessage` |
| `reads nothing while detached — at its bottom, attending — and reads the newest once the present is in view` | Req 5 / D31: `marks` empty and `readingChannelId` null, then one mark for the newest; the badge is not hidden meanwhile |
| `sending while detached returns the list to the present` | decision 18 — a sibling calling `useSendMessage(...).mutate`; one plain request, button gone, the confirmed message shown |

`ChannelView.link.test.tsx` — new, the real `ChannelView` + `ChannelList` as in
`ChannelView.thread.test.tsx` (copy its `startServer`/`renderShell` shape).

| Test | Proves | Expected red |
|---|---|---|
| `a reply link opens the channel around the root and the thread with the reply highlighted` | Req 7: history request `around=<root>`; the panel's reply row `data-highlighted="true"`, the root too in the list (decision 20) | requests; reply not highlighted |
| `the thread pages back to an older reply with no cap` — reply on thread page 12 | Req 7: thread cursors p2…p12 asked, then highlighted | not highlighted |
| `once both land, ?message= is gone and ?thread= stays` — thread held until after the channel ends; then the other order | decision 21, both orders | highlight assertions first |
| `a reply the thread doesn't hold shows the notice in the panel` | decision 22 | no notice |
| `a link into a channel the caller can't see shows the channel's not-found state and asks for no history` | Req 6 first clause through the real parent | **green at red** — a guard on `ChannelView.tsx:100`; fails a build that loads history before the channel |

## Task 4: The journey (RED)

**Files:** `tests/bdd/features/message_links.feature`, `steps/test_message_link_steps.py`,
`pages/chat_page.py`, and the two moved steps (file map).

```gherkin
@bdd
Feature: Message links

  Every message has a link. Ada copies it from the message's menu, and opening it
  shows the message where it was said, loaded around it however far back it is,
  and highlighted.

  Background:
    Given Ada is signed in

  # The one journey a browser is needed for: the clipboard, a fresh page load on the
  # link, and Messaging's history around the message. Reply links, the not-found
  # notice and live messages while detached are proven in Vitest and integration.
  Scenario: Ada opens a link to a message sixty messages back
    Given Ada has created a public channel named "general"
    And Ada has sent "the zeppelin lands at dawn" in "general"
    And Ada has copied the link to "the zeppelin lands at dawn"
    And Grace has sent 60 messages in "general"
    When Ada opens the link she copied
    Then Ada sees "the zeppelin lands at dawn" highlighted
    And Ada is looking at the "general" channel
    And Ada can jump to the latest message
    When Ada jumps to the latest message
    Then Ada sees "filler message 060" in the channel
```

- Reused verbatim: `Ada is signed in`, `Ada has created…`, `Ada has sent…`, `Grace has sent {count:d}
  messages in "{channel}"` (moved from `test_phone_layout_steps.py:66` with its `filler` fixture),
  `Ada sees "{body}" highlighted` (moved from `test_search_steps.py:55`), `Ada is looking at…`,
  `Ada sees "{body}" in the channel`.
- New steps → page object: `copy_link_to(body) -> str` grants `clipboard-read`/`clipboard-write` on
  `self.page.context` for `base_url`, opens "⋯" through `_open_actions`, presses
  `message-copy-link`, waits for `link-copied`, returns `navigator.clipboard.readText()`;
  `open_link(url)` (`goto` + `networkidle`); `can_jump_to_latest()` and `jump_to_latest()` on
  `jump-to-latest`. New testids — `message-copy-link`, `link-copied`, `jump-to-latest` — exist only
  in the page object and Tasks 7–8's markup.
- Sixty filler messages put the anchor's window (anchor + 24 newer) short of the present, so the
  `Jump to latest` step fails on `main`, where nothing loads a window.
- Expected red: cannot run before the code-writer. `uv run pytest tests/bdd --collect-only -q`
  parses; `--generate-missing` prints nothing once the steps exist.

## Task 5: The route (GREEN)

**Files:** `messages.py`, `schemas.py`, `routers/messages.py`

- [ ] Task 1's rules. `HistoryWindow(items, next_cursor, prev_cursor)` (frozen dataclass), and
  `async def history(session, *, channel_id, page, mode, around) -> HistoryWindow`, raising
  `NoSuchMessageError` when `is_anchor` fails. `history_page` stays for `latest`/`older`; `older`
  adds `prev_cursor` per decision 11.

```python
# around — two keyset reads on the history predicates, never OFFSET:
older = (base.where(Message.id < anchor.id).order_by(Message.id.desc())
         .limit(n_older + 1))                   # one extra: "is there more below?"
newer = (base.where(Message.id >= anchor.id).order_by(Message.id.asc())
         .limit(n_newer + 1))                   # anchor first; one extra: "more above?"
# base = select(Message).where(channel_id == …, thread_root_id IS NULL) — no deleted_at filter
```

- [ ] `HistoryResponse(MessageListResponse)` with `prev_cursor: str | None = None`, docstring
  "history only — search keeps `MessageListResponse`".
- [ ] `list_messages`: `around: uuid.UUID | None = None`, `direction: Literal["older", "newer"] =
  "older"`; `_visible_channel` first; `HistoryParamsError` → `ProblemException.validation_error(
  message, errors={field: [message]})`; `NoSuchMessageError` → `not_found("No such message.")`.
  Same page-wide aggregates as today. Task 1 passes (unit), Task 2 passes (13 tests + 5 parametrized
  cases); integration 746 or more.
- [ ] Leave uncommitted.

## Task 6: The contract (GREEN)

- [ ] `uv run python -m messaging.openapi > src/frontend/openapi/messaging.json`, then
  `npm --prefix src/frontend run generate:api`. `HistoryResponse` appears with optional
  `prevCursor`. Leave uncommitted.

## Task 7: History windows in the SPA (GREEN)

- [ ] `lib/api/messaging.ts`: `HistoryPage`, `listMessages(…, extra)`.
- [ ] `messageLink.ts` to Task 3's interface (`SearchResult` uses it in Task 8).
- [ ] `useMessages.ts`: the param type and functions; `upsertMessage` returns `cached` unchanged
  for a new id when `!reachesPresent(cached)`; `refetchHistory` waits when
  `fetchMeta?.fetchMore?.direction` is either value; `useSendMessage` gets `mutationKey:
  sendKeys.channel(workspaceId, _channelId)`; delete `loadedPageCount`. Docstring: a window is the
  same query started elsewhere.
- [ ] `jump.ts` / `useMessageJump.ts`: `JumpHistory` becomes `{ messages, windowAnchor, isFetching,
  isError, isSuccess, failure, openWindow(id), returnToPresent() }`; `Jump` becomes `{ jumping,
  highlightedId, missing }`. Target from `linkTargets(params).channel`; `load-window` →
  `openWindow`; `missing` → `returnToPresent`, notice, remove param; `failed` as today.
  `failure` is `'not-found'` for a `ProblemError` with status 404.
- [ ] `MessageList.tsx`: `anchor` state (initial: `linkTargets(params).channel`) plus a request
  counter; an effect after `useMessages` resets history on each request (decision 15). Jump to
  latest (`<button type="button" data-testid="jump-to-latest">Jump to latest</button>` below the
  scroller while `hasPreviousPage`) sets `wasAtBottom` and returns to the present. `onScroll` near
  the bottom calls `loadNewer` (`fetchPreviousPage({ cancelRefetch: false })`, same guards and
  "wanted" ref as `loadOlder`). The stick-to-bottom rule also requires the list to have reached the
  present **before** the growth (a ref set in the layout effect). `beingRead` adds `&&
  reachesPresent`. Unmount: `removeQueries` exact when detached. A pending send for this channel
  while detached → `returnToPresent`. The notice reads "That message isn't here any more."
  (`role="status"`, `data-testid="jump-notice"`).
- [ ] `MessageList.jump.test.tsx`, `MessageList.window.test.tsx`, the `useMessages`/`jump`/
  `messageLink` tests pass. Leave uncommitted.

## Task 8: Copy link, reply jumps, search (GREEN)

- [ ] `actionRules.ts`: decision 23 — tombstone `['link']`, pending `[]`.
- [ ] `MessageActions.tsx`: `link: { label: 'Copy link', testId: 'message-copy-link', onChoose:
  () => choose(onCopyLink) }`.
- [ ] `MessageItem.tsx`: `onCopyLink` writes `absoluteMessageLink(message)`; on resolve
  `<span role="status" data-testid="link-copied">Link copied</span>`, on reject "Couldn't copy the
  link.", each for `COPY_NOTICE_MS`, a new copy restarting the timer; cleared on unmount.
- [ ] `useThreadJump({ rootId, replies, hasNextPage, isFetching, isError, isSuccess, loadOlder },
  scroller) -> { highlightedId }` in `features/threads/` — `loadOlder` is `ThreadPanel`'s, which
  sets its prepend anchor and calls `fetchNextPage({ cancelRefetch: false })`. It
  captures `linkTargets(params).thread` while `?thread=` is this root, at mount and on change;
  runs `nextReplyJumpStep`; `fetch` → `loadOlder()`; `found`
  → `scrollIntoView({ block: 'center' })` and highlight for `HIGHLIGHT_MS`; never touches the URL.
  `ThreadPanel` passes `highlighted` to its rows and shows the decision-22 notice.
- [ ] `SearchResult.tsx`: `to={messageLink(message)}`.
- [ ] Task 3 passes in full; `npm --prefix src/frontend run typecheck` clean. Leave uncommitted.

## Task 9: The journey's markup check (GREEN)

- [ ] Confirm `message-copy-link`, `link-copied`, `jump-to-latest` are in the markup exactly as
  `chat_page.py` reads them, and that `data-highlighted` is unchanged. The journey runs in Task 11.

## Task 10: The record

- [ ] Doc 02 §3.1 row and §3.1.1/§3.1.3: `around`, `direction`, `prevCursor`, `HistoryResponse`,
  the 404 order and the 400s (decisions 9–13). `messaging/README.md:85`: `history` too has no
  `deleted_at` clause.
- [ ] Doc 06 §5.2: the detached window, Jump to latest, no reads while detached, sending returns to
  the present, leaving drops a window; message actions now include Copy link (tombstones too) and
  the live-delete focus rule (decision 25). §5.4: links reach any age; the 10-page cap and "too far
  back" go; reply links.
- [ ] Register: **D53** in the Messaging table, 🟢, *assumed* rows named; D47's row: "Copy link
  added (gh-19)".
- [ ] ADR with the `adr-writer` skill: links as a contract; windows as one query started from an
  anchor.
- [ ] Sweep: `grep -rn "JUMP_PAGE_CAP\|too far back\|10 loaded pages\|loadedPageCount" src docs/design
  tests` finds nothing but history; `docs/issues/002.md` is history and stays.

## Task 11: Verification

- [ ] `scripts/test.sh lint unit integration`, then `scripts/test.sh e2e` — each layer once:
  integration because Messaging's Python and SQL change; e2e whole, because a journey is added and
  the "⋯" menu, the message list and the search jump that other journeys drive all change. Counts at
  or above the baseline.
- [ ] `python3 .claude/hooks/checks/conventions.py $(git diff --name-only HEAD)` and
  `.claude/hooks/security.sh`.
- [ ] **First real run**, `docker compose up -d --build`: 600 messages through the API, open a link to
  the first; a reply link; a made-up id; Copy link at phone width; Back after a jump. Fix what it
  finds with a test, and record it below.
- [ ] If `main` moved, merge it and rerun the above. Fill in *Found while building*.

## Found while building

*Filled in by the code-writer: every deviation from this plan, and every bug the first real run
found, each with the test that now pins it down. Empty until then.*

## Not in this plan

- Links carrying the workspace, unfurling, links to designs or attachments (issue's *Not in this
  issue*).
- A count on Jump to latest; filling a short window side (decisions 9, 24).

## Left for the human

- Nothing in `CLAUDE.md` or `.claude/` needs changing.

## Self-review

- **Issue coverage:** Req 1 → Tasks 3, 7, 8 (`messageLink.test.ts`); Req 2 → 3, 8 (`MessageItem`,
  `MessageActions`, `actionRules`); Req 3 → 1, 2, 5; Req 4 → 2, 5, 3 (`useMessages` newer);
  Req 5 → 3, 7 (`MessageList.jump`, `.window`); Req 6 → 3 (`not there` notice, `ChannelView.link`
  guard), 2 (404s); Req 7 → 3 (`ChannelView.link`), 8; Req 8 → 2 (tombstone anchor), 3 (highlights
  a tombstone); Req 9 → 3 (`upsertMessage` rule, `.window` live/reads). *Rules meet*: detached +
  live, edit/delete, read marker → `.window`; search link → Task 8 (href unchanged); thread+message
  params → decision 21 tests, closing keeps `message` already tested in `ChannelView.thread.test.tsx:218`.
  *Paths*: months ago → `.jump` (page 25); current page → `.jump` guard; signed out →
  `App.links`; another workspace → Task 2; two links → `.jump`; Back → `.jump` remount; mobile →
  not new (see *What no test covers*). *Tests* section's list: all present.
- **Names:** `prevCursor`/`prev_cursor`, `HistoryResponse`, `jump-to-latest`, `message-copy-link`,
  `link-copied`, "That message isn't here any more." — identical in every task.
- **Known ripple:** existing tests broken by the change are all RED (Task 2's `test_pagination.py`,
  Task 3's `actionRules`, `MessageActions`, `MessageItem`, `MessageList.actions`, `ThreadPanel`,
  `MessageList.jump`, `useMessages`'s `loadedPageCount`, and the two BDD steps moved).
