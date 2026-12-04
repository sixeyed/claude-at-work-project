# Share a design in a message, and open links from messages

## Summary

From an open design, a person shares it into one of their channels or DMs as a message carrying the design's link, or copies the link. In any message, an `http(s)` URL is now a link: one to this app opens in place, without a reload; any other opens in a new tab. Today no URL in a message is clickable, not even a gh-19 message link.

## Services touched

**The SPA only.** No service changes: the message is sent with the existing `send_message`, and the design is read with the existing `GET /api/v1/documents/{id}`. Read `docs/design/06-frontend-spa.md` (Threads, the "⋯" menu, the message list) and `docs/design/03-canvas-service.md` §3.1.

## What exists already

- **Designs (gh-12):** the SPA routes `/d` (`DesignsPage`) and `/d/:documentId` (`DesignRoute` → `DesignView`, `App.tsx`). A design's address is `/d/<uuid>`, built inline in `DesignsPage.tsx` (no helper yet). `useDesign` reads it (`features/canvas/useDesigns.ts`). A missing or other-workspace design is a 404, which `DesignView` shows as "This design doesn't exist, or you can't see it". Any workspace member may open any design (register **D49**).
- **Message links (gh-19, D53):** `messageLink()` and `absoluteMessageLink()` in `features/channels/messageLink.ts`; Copy link writes the absolute link and shows "Copied" for `COPY_NOTICE_MS` (2000). Opening `/c/<channel>?message=<id>` jumps to the message.
- **Sending:** `emitSend(socket, {channelId, body, threadRootId?})` in `features/channels/useMessages.ts` resolves with the confirmed `Message` or rejects: no socket ("Not connected…"), no ack within `SEND_TIMEOUT_MS` (5000), or the server's problem. `useSocket()` gives the one live socket, held by `ChatLayout`, which wraps `/d/:documentId` too.
- **Channels:** `useChannels(accessToken, workspaceId)` is the sidebar's list (the first page, refetched every 30 s), DMs included; `channelTitle`/`channelLabel` in `features/channels/directMessages.ts` give `#name` or the other person's name.
- **Message text:** `MessageText({body})` (`features/mentions/MessageText.tsx`) renders a body as plain text, with only `<@id>` tokens split into mention chips. It is used by `MessageItem` (channel and thread), `SearchResult` and `MentionsPage`. There is no linkify or markdown library in `package.json`.
- **Search results and Mentions rows are themselves `<Link>`s** to the message (`SearchResult.tsx`, `MentionsPage.tsx`).
- `components/Dialog.tsx`: the generic modal `CreateChannelDialog` uses.

## Requirements

1. **Share.** An open design has a **Share** button. It opens a dialog to send the design to a channel or DM.
2. **Where to.** The dialog lists every channel and DM the person is a member of in the current workspace, private channels included, with a box that filters the list by name (case-insensitive, by the title shown). It never lists another workspace's channels.
3. **The message.** The dialog's text starts as `<design name> <link>`, where `<link>` is the design's absolute URL, `https://<origin>/d/<id>`, and the name is the design's when the dialog opened. The text is editable. **Send** is disabled while the text is only whitespace or no channel is chosen. Enter adds a new line; Ctrl+Enter or Cmd+Enter sends, like the Send button. There is no @-picker in the dialog: `@rui` typed there is sent as text.
4. **Sent once.** Send posts the text once, as a top-level message from the person in the chosen channel. On success the dialog closes and the design shows "Shared to #channel" (or the DM's name), with a link to the new message, for 5 seconds.
5. **A failed send.** If the send fails (not connected, no ack in time, refused), the dialog stays open with the text and the chosen channel, and shows why. Send is disabled while a send is in flight, so one click never posts twice.
6. **Copy link.** Beside Share, **Copy link** puts the design's absolute URL on the clipboard and shows "Copied" for 2 seconds, as a message's Copy link does.
7. **Links in messages.** In message text, wherever `MessageText` renders it (channel messages, thread replies, search results, Mentions), each URL starting `http://` or `https://` is a link. Text inside a backtick pair on one line (`` `like this` ``) or inside a triple-backtick block stays text; an unpaired backtick changes nothing. Mention chips work as before beside links. No other scheme is ever a link (`javascript:`, `data:`, `mailto:`, bare `www.` or `example.com` stay text).
8. **Where a link ends.** A URL runs to the next whitespace, less any trailing `.`, `,`, `;`, `:`, `!`, `?`, `'` or `"`; a trailing `)` is left out unless the URL contains a `(`. The text left out is shown as text after the link.
9. **Opening a link.** A link whose origin is this app's (`window.location.origin`) opens in place on a plain click, through the router, with no reload; Ctrl/Cmd-click, a middle click and "open in new tab" behave as for any link. A link to any other origin, including another deploy of CollabHub, opens in a new tab with `rel="noopener noreferrer"`.
10. **No link inside a link.** In a search result or a Mentions row, a URL in the text is its own link and opens its own target; clicking elsewhere on the row still opens the message. The markup never nests one link inside another.

## Where the rules meet

- **Share and the channel list (Req 2, Req 5):** someone removed from a channel after the list loaded can still choose it; the server refuses the send, and Req 5 shows the refusal. Nothing is sent.
- **Share and a rename (Req 3):** a rename by someone else after the dialog opened doesn't change the text; the link stays right, because it carries the id, not the name.
- **Links and mention chips (Req 7):** a body with both renders both; a mention token never contains a URL.
- **A design link and its access (Req 9, D49):** a link to another workspace's design, or a missing one, opens the existing 404 view, which shows no name.
- **A message link (Req 9, gh-19):** clicking a `/c/…?message=` link opens the channel and jumps to the message, exactly as opening that URL does today.
- **Links in a row that is a link (Req 10, Req 9):** the URL's click opens the URL's target, not the row's message.

## Paths each rule holds on

| Path | What must be true |
|---|---|
| A live message (`message_received`) | its URLs are links as soon as it shows |
| An edited message | the edited text is re-rendered; a URL added by the edit is a link |
| A thread reply | the same as a channel message |
| A search result, a Mentions row | Req 10 |
| A link to this app while signed out | sign-in, then the link's page (the existing return path) |
| A design link while signed into another workspace | the 404 view, no name |
| Share with the socket disconnected | Req 5's "not connected" error; the dialog keeps the text |
| The channel list refetches while the dialog is open | the chosen channel stays chosen if it is still listed |

## What this assumes — check before building on it

- **`emitSend` resolves with the stored message,** whose `id` and `channelId` build the "Shared to" link with `messageLink()`. Checked in the code; the plan confirms the shape the ack carries.
- **The sidebar's list is enough for the dialog:** it is the first page of channels (up to the API's default page). A workspace with more channels than one page would not list them all; the seed has 20.
- **`ChatLayout` wraps `/d/:documentId`,** so `useSocket()` has the live socket on a design page.
- **React escapes text and attribute values,** so rendering a URL as `href` is safe once Req 7 rules out every scheme but `http` and `https`.

## Timing

```
t0      Ada clicks Send        → Send disabled; emitSend in flight
t0+ack  ack ok                 → dialog closes; "Shared to #general" shows
t0+ack+5000                    → the notice goes
or
t0+5000 no ack                 → the dialog shows the error, keeps the text; Send enabled
```

Copy link: "Copied" shows at the click and goes 2000 ms later; a second click restarts it.

## Decided already

1. Scope is Req 1–10; *Not in this issue* stays out.
2. The design link is a plain absolute URL in the message text; nothing new is stored.
3. Every `http(s)` URL becomes a link, not only this app's.
4. Who can open a design is unchanged: **D49**, any workspace member. No register entry this work depends on is 🔴.

Left to the plan on purpose: the dialog's layout and copy beyond the words above, where the link parser lives, and how the search and Mentions rows are restructured for Req 10.

## Tests

- **Vitest below the journey:** the parser (each Req 8 case, each scheme in Req 7, backticks, a mention chip beside a link); same-origin versus other-origin links and their `target`/`rel`; a plain click navigating without a reload; the dialog (the list, the filter, the prefill, Send disabled, Ctrl/Cmd+Enter, success, every failure, no second send); Copy link; no nested anchors in a search result.
- **One BDD journey:** Ada opens a design and shares it to a channel; Grace, in that channel, clicks the link and the design opens.

## Record in this slice

- Register: a new entry **D56**, "Links in messages and the design link": every `http(s)` URL in message text is a link; this app's open in place; the design link is `https://<origin>/d/<id>`. 🟢 once built.
- Doc 06: message text renders links (Req 7–10); the Share dialog and Copy link on a design.
- Doc 03 §3.1: a design's address in the SPA is `/d/<id>`, and it is shared as that link.

## Not in this issue

- Name chips, previews or unfurls for any link.
- Markup in messages (bold, code, lists): a later issue.
- Sharing permissions: Canvas's members routes and `private` designs (D49 stands).
- Sharing to several channels at once, or into a thread.
- Seed data with designs: done outside the factory.

## Acceptance — on the branch's preview

With Ada and Grace in two browsers. Each check fails on `main`, which has no Share button and no clickable URLs; each makes its own design, channel or message, so none needs a fresh preview. First, Ada creates a public channel `#share-check-<n>` (a new `<n>` each run) and Grace joins it.

1. Ada creates a design, renames it "Share check", and shares it to `#share-check-<n>`: the message `Share check https://<preview>/d/<id>` appears there, and Ada's design shows "Shared to #share-check-<n>".
2. Grace, already looking at `#share-check-<n>`, clicks that link: the design opens with no full page load (no new document request).
3. Ada clicks Copy link on a design: the clipboard holds its absolute URL; "Copied" shows.
4. Ada posts `see https://example.com/docs.` in `#share-check-<n>`: `https://example.com/docs` is a link, the full stop is text, and the link opens in a new tab with `rel="noopener noreferrer"`.
5. Ada posts `try javascript:alert(1) and www.example.com`: neither is a link.
6. Grace searches for "Share check": in the result, the design link opens the design, and clicking elsewhere on the result opens the message.

## References

- `docs/design/03-canvas-service.md` §3.1; register D49, D53, D47
- `docs/design/06-frontend-spa.md`
- gh-19 (PR #25), message links — the template for Copy link and an in-app link
- gh-12 (PR #20), designs
