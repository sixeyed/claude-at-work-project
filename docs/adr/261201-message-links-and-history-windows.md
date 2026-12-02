# A message's link is a contract, and a history window is the one history query started from an anchor

- **Status:** Accepted
- **Date:** 2026-12-01

## Context

Every message needed a link (gh-19) that opens however old the message is. The format will be pasted into chats and tickets and cited by an assistant, so it is a contract; and the SPA had to show history *around* a message without a second copy of the channel's messages (D24: TanStack owns server state) and without breaking the writers that already find history under `['messages', ws, channelId]`. The old jump paged back from the present and gave up after 10 loaded pages.

## Decision

We will link a top-level message as `/c/{channelId}?message={id}` and a reply as `/c/{channelId}?thread={rootId}&message={replyId}` — relative, no workspace, built only by `messageLink` (register D53). Messaging's history route takes `?around=` (up to `limit // 2` older rows, the anchor, the rest newer) and `?cursor=&direction=newer`, and answers `HistoryResponse` with a `prevCursor` beside `nextCursor`; search keeps its own response. In the SPA a window is **the same infinite query started from `{ around }`** instead of the present: `prevCursor !== null` on the first page means the list is detached (Jump to latest, no live inserts, no reads), and the latest page has a param of its own, `LATEST`, so every refetch of an attached list reads the latest page.

## Consequences

Links keep working as long as the row exists; one that outlives a purge reads "That message isn't here any more." (D16 is unchanged). Every cache writer — socket events, sends, edits, reactions, thread summaries, refetch on join — keeps writing one key, and the one rule that a detached list takes no inserts lives in `upsertMessage`. The page-param type is wider than a cursor, and a cache seeded by hand needs `LATEST` or nothing. A window needs `structuralSharing` to pin its first param once it reaches the present. Leaving a channel drops a detached window, so Back returns to the present.

## Alternatives Considered

### One query key per anchor

Simple to read, but every writer would write one key while the screen read another.

### Page back from the present to the message

What the jump did; it needs a cap, and a link to an old message cannot work.

### Put `prevCursor` on `MessageListResponse`

Gives search a cursor it cannot honour and changes four exact-body search tests.
