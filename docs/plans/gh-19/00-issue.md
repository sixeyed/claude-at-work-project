# A link to every message, at any age

## Summary

Every message, at any age, has a link. **Copy link** in a message's "⋯" menu copies it. Opening the link goes to the message's channel, scrolled to the message and highlighted, however far back it is. A link to a thread reply also opens its thread with the reply highlighted. Today a jump from search gives up after 10 pages (about 500 messages), so a months-old message can't be reached. This issue replaces paging-back with loading the history *around* the message. Links are the contract the CollabHub assistant (book chapter 10) will cite its sources with, so their format is fixed here.

**Assumed, not grilled.** The person who asked for this chose not to be interviewed. Every decision below that the code doesn't settle is marked *(assumed)*. The plan may revisit one only by recording why.

## Services touched

**Messaging and the SPA.** Read `docs/design/02-messaging-service.md` §3.1 and §3.1.1, and `docs/design/06-frontend-spa.md` §5.2 and §5.4.

## What exists already

- **The jump:** `features/channels/jump.ts` (`JUMP_PARAM = 'message'`, `JUMP_PAGE_CAP = 10`, `HIGHLIGHT_MS = 2000`, the pure `nextJumpStep`) and `useMessageJump.ts`, used by `MessageList.tsx`. Search results link to `/c/<channelId>?message=<id>` (`SearchResult.tsx`).
- **Threads in the URL:** `features/threads/useThreadParam.ts` keeps the open thread as `?thread=<rootId>`. Opening pushes, closing replaces, and other params such as `?message=` survive.
- **History:** `GET /api/v1/channels/{id}/messages` (`routers/messages.py`, `messages.history_page`), newest first, cursor-paginated by id, tombstones included. `GET /api/v1/messages/{id}` returns one message with its reply summary. `GET /api/v1/messages/{id}/thread` returns a root and a page of its replies. A reply's id there is a 404 "No such thread.", and an unknown or invisible one is a 404 "No such channel."
- **The "⋯" menu:** `MessageActions.tsx`, with `actionRules.ts` deciding which actions show (gh-8).
- **Visibility:** every read answers a message the caller can't see with a 404, never a 403 (CH004).

## Requirements

1. **The link format.** A top-level message is `/c/{channelId}?message={messageId}`. A thread reply is `/c/{channelId}?thread={rootId}&message={replyId}`. The format is relative to the origin and contains nothing else *(assumed: no workspace in the path; the link opens in whichever workspace the user is in, and a message from another one is not found, Req 6)*.
2. **Copy link.** Every message, root or reply, has **Copy link** in its "⋯" menu. It copies the absolute URL (origin + Req 1) and shows "Link copied" for 2 s. Tombstones have it too.
3. **History around a message.** `GET /api/v1/channels/{id}/messages?around={messageId}&limit=` returns up to `limit` messages centred on that one: about half older, half newer, and the message itself, newest first like every history page. It also returns `nextCursor` (older) and a new `prevCursor` (newer, `null` at the present). `around` a reply, a message in another channel, or one the caller can't see is a 404 "No such message."
4. **Newer pages.** `GET /api/v1/channels/{id}/messages?cursor={prevCursor}&direction=newer` pages forward towards the present. Without `direction`, paging is older, as today.
5. **Opening a link.** The SPA loads the window around the message, scrolls it into view, and highlights it for `HIGHLIGHT_MS`. It no longer pages back from the newest. `JUMP_PAGE_CAP` goes away. While the window isn't at the present, a **Jump to latest** button shows, and scrolling down loads newer pages until the present is reached, where the list behaves exactly as today.
6. **Not found.** A link to a message that doesn't exist, that is in another workspace, or that is in a channel the caller can't see shows the channel's existing not-found state if the channel itself is invisible. If the channel is visible but the message isn't found, the channel opens at the present with a notice: "That message isn't here any more." The two cases never reveal more than the caller could see anyway.
7. **Reply links.** `?thread={rootId}&message={replyId}` opens the channel around the root (Req 5) **and** the thread panel, scrolled to the reply and highlighted. If the reply is older than the thread's loaded pages, the panel pages back until it finds it, with no cap *(assumed: threads are short enough that paging is fine)*.
8. **Deleted messages.** A link to a deleted message lands on its tombstone, highlighted like any other.
9. **Live while detached.** While the window isn't at the present, new messages arriving over the socket don't jump the view. The unread count and the **Jump to latest** button show that there is more below.

## Where the rules meet

- **A detached window and live messages (Req 5, Req 9):** a `message_received` for the channel is not inserted into a window that doesn't reach the present. It is there when the window reaches the present.
- **An edit or delete of a message in the window (Req 5):** `message_edited` and `message_deleted` apply to the window as they do to history today.
- **Read markers (Req 5, issue 1's rule):** reading a message in a detached window never moves the read marker backwards. The marker moves only when the present is in view, as today.
- **Search results (Req 1):** search keeps its current link, which is already Req 1's format for top-level messages. It now reaches any age.
- **Thread and message params together (Req 7, `useThreadParam`):** closing the thread removes `thread` and keeps `message`, as today.

## Paths each rule holds on

| Path | What must be true |
|---|---|
| Link to a message from months ago | the window loads around it; no paging from the newest |
| Link to a message in the current page | scroll and highlight; no extra request beyond the window |
| Link while signed out | sign in, then land on the message (`isSafeReturnPath` allows `/c/...`) |
| Link from another workspace | not found under the current workspace's rules (Req 6) |
| Two links opened one after the other in the same tab | each lands; the second replaces the first window |
| Back after a jump | returns to the previous URL; history is cached, as today |
| Mobile width (gh-9) | Copy link is in the same "⋯" menu; the thread panel opens full-screen |

## What this assumes — check before building on it

- `history_page` can take a keyset in both directions on the id (UUID v7), so `around` is two queries: `< id` descending and `>= id` ascending, merged.
- TanStack Query's `useInfiniteQuery` supports `getPreviousPageParam` for the newer direction, so the window can be one infinite query keyed by its anchor.
- `navigator.clipboard.writeText` is available on every origin CollabHub runs on. Previews are HTTPS, and local is `localhost`, which counts as secure.

## Timing

There is no throttle or window. The highlight lasts `HIGHLIGHT_MS` (2 s) from when the message is scrolled into view, as today.

## Decided already

1. Scope is Req 1–9. Everything in *Not in this issue* stays out.
2. *(assumed)* The link carries no workspace, so it opens in the current workspace.
3. *(assumed)* `around` and `direction=newer` extend the existing history route. There is no new route.
4. *(assumed)* Replies are linked through their root. A reply has no window of its own in the channel, because replies aren't in channel history.
5. Register entries nearest: **D31** (read state: unchanged; the marker never moves back) and **D8a** (threads, unchanged). No 🔴 entry is touched.

Left to the plan, on purpose: the window's cache key, the Jump to latest component, and the copy confirmation's component.

## Tests

- **Unit:** link building for a root and a reply; the jump rules without the page cap; the detached-window rules for live messages and the read marker.
- **Integration (Messaging):** `around` (centred, at the oldest message, at the newest, a reply → 404, invisible → 404); `direction=newer` paging to `prevCursor: null`; tombstones in a window.
- **Vitest:** Copy link (clipboard mocked); a link to a reply opens the thread; Jump to latest.
- **One BDD journey:** Ada copies a link to an old message and opens it; the message is highlighted.

## Record in this slice

- Doc 02 §3.1 and §3.1.1: `around`, `direction`, `prevCursor`.
- Doc 06 §5.2 (the detached window, Jump to latest) and §5.4 (search links reach any age).
- The register: a new entry for message links, 🟢 once built, marked *assumed* where this issue assumed.

## Not in this issue

- Links that carry the workspace, or switch workspace on open.
- Unfurling or previewing a CollabHub link pasted into a message.
- Links to designs or to attachments.

## Acceptance — on the branch's preview

With Ada and Grace. Each check fails on `main`, which has no Copy link and gives up on a jump after 10 pages:

- Ada posts 600 messages in a new channel (a script through the API is fine) and copies a link to the first one. Opening it shows that message highlighted, with Jump to latest showing.
- Grace opens Ada's link from the first check in a fresh session and lands on the same message.
- Ada copies a link to a thread reply. Opening it opens the thread with the reply highlighted.
- Ada opens a link with a made-up message id in a channel she can see, and reads "That message isn't here any more."

## References

- `features/channels/jump.ts`, `useMessageJump.ts`, `features/threads/useThreadParam.ts`, `MessageActions.tsx`
- `docs/design/02-messaging-service.md` §3.1.1
- gh-8 (the "⋯" menu)
