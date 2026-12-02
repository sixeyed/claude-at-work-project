# Mention people with @, and see who needs you

## Summary

Anyone writing a message can mention a person who can see the channel, by typing `@` and picking them. The person mentioned sees a `@N` count on that channel and a workspace-wide **Mentions** list, live, and each mention stays new until they have read it. Notifications in this slice are in-app only: this settles register **D18** as in-app first, with push and email later. It is also what the ch10 assistant will read to answer "who needs me?".

## Services touched

**Messaging and the SPA.** Read `docs/design/02-messaging-service.md` §3.1 (messages, edits, deletes), §3.1.7 (read state) and its Socket.IO event tables, and `docs/design/06-frontend-spa.md` on read state, badges and the composer. Auth is not changed. The Worker is not changed: `jobs:notify` stays unconsumed and the `notify` pool stays off (D17).

## What exists already

- Message bodies are plain text. `MessageItem.tsx` renders `message.body` in a `whitespace-pre-wrap` paragraph, with no markdown and no `@` handling.
- The composers are `MessageComposer` (`features/channels/MessageComposer.tsx`, Enter sends), `ThreadComposer` (`features/threads/ThreadComposer.tsx`) and `MessageEditor.tsx`.
- Messages are created in `routers/messages.py` `send_message` (REST) and in `realtime_writes.py` (socket `send_message`), which run the same steps: `_visible_channel`, `validate_body`, `messages.create`, commit, then the broadcasts and `indexing.enqueue_upsert`.
- Edits are author-only, check and bump `version`, set `edited_at` and broadcast `message_edited`. Deletes (author or channel admin) are soft, set `deleted_at` and broadcast a redacted `message_deleted`.
- Read state (D31): `channel_reads.last_read_id`, a forward-only marker moved by `POST /channels/{id}/read` (`read_state.py`), and `unreadCount` on the Channel DTO from `_with_read_state` in `channels.py`. Thread replies are never unread (D8a).
- Rooms (`realtime.py`): `channel:{id}` for channel traffic, and `reader_room()` → `user:{workspaceId}:{userId}`, which every connection joins on connect. `publish_read_receipt` and `publish_channel_added` already send to it.
- Visibility: `channels.py` `_visible_query` (same workspace, not archived, public or a membership row). A channel the caller can't see is a 404 "No such channel.".
- The SPA's directory is `useWorkspaceMembers` (`['workspace-members', ws]`), from Auth's `GET /workspaces/{id}/members`. Search's `from:@name` matching (`features/search/searchSyntax.ts`) folds case and accents with `fold(displayName)`.
- Sidebar badges are `UnreadBadge.tsx` in `ChannelList.tsx` and `DirectMessageList`. The channel list is `['channels', ws]`, polled every 30 s (`CHANNEL_POLL_MS`).
- Message links (gh-19, commit `21276879`) open any message, at any age, highlighted. That commit is the nearest template: a Messaging route and schema, the OpenAPI types, the SPA's message list and socket hook, and a BDD feature.

## Requirements

1. **The picker.** Typing `@` in the message box, the thread reply box or the edit box opens a list of the people who can see the channel: the workspace directory for a public channel, the members for a private channel or a DM. It matches the start of any word of a display name, ignoring case and accents, as search's `from:@` does. Arrow keys move, and Enter or Tab inserts the mention; while the list is open, Enter picks and does not send. Escape closes it.
2. **The token.** A picked mention is stored in the body as `<@userId>`, with the user's UUID. The server finds mentions only by this token, never by a name.
3. **Who it counts for.** A mention creates a notification only for a person who can see the channel when the message is sent or edited. Mentioning yourself creates none. A token naming anyone else (another workspace, a non-member of a private channel, an unknown id) creates none and is not an error: the text is kept as written.
4. **At most 20.** A message, or an edit, that mentions more than 20 different people is refused with a message that says why, and nothing changes. The same person mentioned twice counts once and gets one notification.
5. **Shown as a name.** Everywhere message text is shown (the channel, a thread, search results and the Mentions list) a token is shown as `@` plus that person's current display name, styled as a mention. A person the reader's directory doesn't know is shown as `@unknown`. Every reader sees it styled, not only the person mentioned.
6. **Per channel.** Each channel and DM in the sidebar shows a `@N` pill with the reader's new mentions in it, beside the unread pill, hidden on the open channel as the unread pill is.
7. **The Mentions list.** A **Mentions** entry at the top of the sidebar shows the total of new mentions in the workspace and opens a list of the reader's mentions, newest first, paged by cursor. Each entry shows the channel, the author, the time and the message text, marks whether it is new, and links to the message as gh-19's links do. The list keeps seen mentions; it does not empty itself.
8. **When a mention stops being new.** A mention in a top-level message stops being new when the reader's read marker for that channel reaches it. A mention in a thread reply stops being new when the reader opens that thread. Any mention stops being new when the reader clicks it in the Mentions list. Nothing else makes one seen.
9. **Follows the text.** Mentions follow the message's current body: an edit that adds a person mentions them (new), an edit that removes one removes their mention, and a delete removes every mention of that message.
10. **Live.** A mention made, removed or seen changes the person's `@N` pills, Mentions total and list without a reload, sent to their `user:{workspaceId}:{userId}` room and never to the channel's room.
11. **Lost access.** Mentions in a channel the reader can no longer see (removed from a private channel, or the channel archived) leave their list and their counts.

## Where the rules meet

- **Req 8 and read state (D31, D8a):** marking a channel read clears its top-level mentions only. A reply mention stays new until its thread is opened, even when the channel shows no unread.
- **Req 9 and Req 8:** a mention removed by an edit and added back by a later edit is new again, whatever its earlier state.
- **Req 3 and Req 9:** an edit is checked against who can see the channel at the time of the edit, not when the message was first sent.
- **Req 4 and edits:** an edit that would take a message past 20 is refused and the message keeps its old body and mentions.
- **Req 10 and the response:** the sender's own client never needs a mention event; the person mentioned may get the broadcast before or after the sender's response lands. Their counts are the same either way.
- **Req 11 and Req 7:** a mention hidden by lost access comes back if access comes back, as the channel does.
- **Req 5 and renames (gh-5):** a person who renames themselves is shown by their new name in every old mention.

## Paths each rule holds on

| Path | What must be true |
|---|---|
| First load | counts and the Mentions list come from the server |
| Return to a cached Mentions list or channel list | refetched, so a mention made while away appears |
| A second tab or device of the person mentioned | sees the count change live; a thread opened or a mention clicked in one tab clears it in the other |
| Reconnect after a dropped socket | events missed while down are recovered by refetching counts and the list |
| Thread replies | Req 8's thread rule, not the read marker |
| DMs | a mention in a DM counts like any other |
| Losing access to a private channel | its mentions leave the list and the counts; nothing shows from a cached list |
| Sending by REST or by socket | the same rules and the same refusal |

## What this assumes — check before building on it

- **UUID v7 message ids sort by time,** so "the read marker reaches a mention" is `message_id <= last_read_id`, as unread already compares.
- **Messaging does not check user ids with Auth (D44).** A token's id is only checked against who can see the channel, and that check can use what Messaging holds: for a public channel, the plan must find a way to tell a workspace member from anyone else without reading Auth's tables (D25 forbids that); if none exists, a public-channel mention is kept for any id and is harmless because every list is scoped by the reader's `wsp` claim and visibility. The plan decides and records which.
- **Joining the per-user room on connect** means a broadcast before the join is missed, so the SPA refetches counts on connect, as it does for channels.
- **Search indexes the raw body,** so a search for a person's name doesn't find a mention token. That is accepted in this slice.

## Timing

No throttle or window. The order that matters, for Grace being mentioned by Ada:

```
t0  Ada sends "<@grace> can you look?" in #general → Grace: @1 on #general, Mentions 1 (new)
t1  Ada edits, removing <@grace>                    → Grace: @0, Mentions 0, entry gone
t2  Ada edits, adding <@grace> back                 → Grace: @1, Mentions 1 (new again)
t3  Grace opens #general; her marker moves past it  → Grace: @0, Mentions 0, entry kept as seen
```

## Decided already

1. Scope is Req 1–11; everything in *Not in this issue* stays out.
2. **D18 is decided: in-app only in v1.** Push and email are later, and this slice builds no Worker handler.
3. Mentions are stored as `<@userId>` tokens in the body, not by name.
4. Only `@person`; no group mentions.
5. At most 20 different people per message.
6. A mention's "new" state is its own, set seen only by the three actions in Req 8.

Left to the plan, on purpose: where mentions are stored, the fields that carry counts (on the Channel DTO or a route of their own), the live event's name and payload, the Mentions list's route and cursor, how opening a thread reaches the server, and the refusal's status code (a Problem Details 4xx).

## Tests

- **pytest and Vitest below the journey:** token parsing; the 20 limit and duplicates; self and invisible mentions creating nothing; edits adding, removing and re-adding; delete; the three seen rules; lost access; the per-user broadcast never reaching the channel room; REST and socket alike; the picker's matching and Enter-picks-not-sends; rendering `@Name` and `@unknown`.
- **One BDD journey:** Ada mentions Grace in #general with the picker; Grace, in another channel, sees `@1` and Mentions 1 without reloading, opens Mentions, clicks it, and lands on the highlighted message with both counts back to 0.

## Record in this slice

- Doc 02: the mention token, the store, the routes, the event, and the rules in Req 3, 4, 8, 9 and 11.
- Doc 06: the picker, the `@N` pill, the Mentions entry and list, and rendering tokens.
- Doc 05: D18 decided as in-app only; `jobs:notify` and the `notify` pool still unused.
- Register: D18 🟢 (in-app first, built here), and a new entry for mentions, 🟢 once built.
- An ADR: mentions as id tokens in the body rather than names, and an in-app-only notification store in Messaging rather than the Worker.

## Not in this issue

- `@channel`, `@here` and any group mention.
- Toasts, browser or OS push, email, and the Worker's `notify.dispatch`.
- Muting a channel or turning mentions off (preferences).
- Inviting someone from a mention who can't see the channel.
- Finding mentions of a person through search.

## Acceptance — on the branch's preview

With Ada, Grace and Alan in separate browsers. Each check fails on `main`, which has no mentions, and each uses its own channel, so none depends on another:

1. Ada makes a public channel, types `@gr` in it, picks Grace and sends. Grace, looking at a different channel, sees `@1` on Ada's channel and Mentions 1 without reloading.
2. Grace opens Mentions and clicks that entry: she lands on the message, highlighted, and both counts go back to 0. The entry is still in the list, no longer new.
3. Ada makes another channel and posts a message, then replies in its thread mentioning Alan. Alan's count rises; when he opens that thread it goes back to 0, even though he never reads the channel.
4. Ada makes a third channel and mentions Grace; Grace's count rises. Ada edits the message to remove the mention: Grace's count falls back without a reload, and the entry leaves her list.

## References

- `docs/design/02-messaging-service.md` §3.1, §3.1.7 and the Socket.IO event tables
- `docs/design/06-frontend-spa.md`: read state, badges, the composer
- `docs/design/05-worker-service.md`: `jobs:notify`, D18
- Register D18, D17, D25, D31, D8a, D44
- Commit `21276879` (gh-19, message links), the template
