# See each other in a design: named cursors, selections and who's here

## Summary

In an open design, everyone sees everyone else. Each person's pointer appears as a cursor labelled with their display name. The shapes each person has selected are outlined in that person's colour. The page header shows who is there. Someone who joins late sees the others straight away, and someone who leaves disappears within seconds, even if their pod crashes. Presence is a small JSON event over the `/canvas` socket. The server fills in who sent it, so no client can move someone else's cursor. It is relayed, never stored.

**Builds on gh-16** (Draw together on a design, and keep every change) and gh-12, both of which must be merged first. gh-16 adds the `/canvas` namespace, `join_document`/`leave_document` with the rooms `doc:{id}` and `presence:{id}`, the SPA's canvas socket and provider, the Konva stage, and the layers panel.

## Services touched

**Canvas and the SPA.** Read `docs/design/03-canvas-service.md` §3.2, §4.1 and §6, `docs/design/06-frontend-spa.md` §5.3 and §8, and `docs/design/00-platform-conventions.md` §6.

## What exists already

- **From gh-16:** `join_document` enters `presence:{id}` but nothing is sent there yet. The canvas socket is recreated when the token rotates, and the provider rejoins on reconnect. The layers panel lists shapes with a swatch and a selected state, and `data-testid` selectors drive it in BDD. Selection is local, single-shape state.
- **Settings:** `canvas_awareness_timeout_seconds` (30) is in Canvas's settings and `.env.example` (`CANVAS_AWARENESS_TIMEOUT_SECONDS`), and nothing uses it yet.
- **Names:** `useWorkspaceMembers(accessToken, workspaceId).nameFor(userId)` in `features/channels/useWorkspaceMembers.ts`. It refetches for ids it doesn't know (issue 7's `directoryRefresh.ts`).
- **Not there:** no avatar component (`avatarAsset` on the user in `lib/auth/api.ts` is rendered nowhere), no colour-from-id helper, and no ephemeral fan-out to copy. Messaging's `typing` → `user_typing` (doc 02 §3.2) is specified but not built. Its rule, "an event for something the sender cannot see is dropped silently, since there is no ack to carry a 404", is the one this issue follows.
- **Doc 03 §3.2** describes awareness as opaque Yjs bytes. This issue replaces that (see Decided already).

## Requirements

1. **The event.** A client sends `awareness_update(documentId, {cursor, selection})`. `cursor` is `{x, y}` in canvas units, or `null`. `selection` is a list of shape ids. There is no ack.
2. **The server fills in who.** Canvas relays `awareness_update {userId, connectionId, cursor, selection}` to `presence:{documentId}`, excluding the sender. `userId` comes from the socket's handshake principal and `connectionId` is the socket's id. Neither is ever read from the payload.
3. **Dropped, silently.** An `awareness_update` for a design the socket hasn't joined, with a payload of the wrong shape, or with more than 100 selected ids, is dropped with nothing sent back. Canvas stores no presence: not in Postgres, not in R1.
4. **Late join.** Once a `join_document` is authorized and its rooms entered, Canvas sends `peer_joined {userId, connectionId}` to `presence:{documentId}`, excluding the joiner. Every client that receives it re-sends its current state at once.
5. **Leaving.** `leave_document`, and a disconnect from a socket that had joined the design, each send `peer_left {userId, connectionId}` to that design's presence room, once per design. A client that receives it removes that connection's cursor and selection at once.
6. **Heartbeat and timeout.** While joined, a client re-sends its current state every 15 s, even if it hasn't changed. A client drops any connection it hasn't heard from in `CANVAS_AWARENESS_TIMEOUT_SECONDS` (30 s), which covers a crashed pod that sent no `peer_left`.
7. **Throttle.** Pointer moves are sent at most once every 50 ms. The first move after a quiet period is sent at once, and the latest position in each 50 ms window is sent when it ends (see Timing). A selection change is sent at once. A pointer that leaves the canvas sends `cursor: null`.
8. **Cursors.** Each other connection's cursor is drawn in a DOM layer above the Konva stage, as an arrow and a name tag in that person's colour, placed from canvas units through the viewer's own pan and zoom. Your own cursor is not drawn. `cursor: null` hides it.
9. **Names.** A cursor's name and an avatar's tooltip come from `nameFor(userId)`, using the `userId` Canvas filled in, never anything in the payload. A display-name change shows when the directory next refetches.
10. **Selections.** A shape selected by another connection is outlined on the canvas in that person's colour, and its layers-panel row shows a chip with that person's initials in their colour, one chip per person. An id that names no shape is ignored. Another person's selection never changes yours.
11. **Colour.** A person's colour is a stable hash of their `userId` into a fixed palette of 12 colours, separate from the fill palette. It is the same on every client and every visit. Two people may share a colour.
12. **Two tabs.** Each connection has its own cursor and selection, so one person in two tabs shows two cursors with the same name. The header shows that person once.
13. **The header.** The design page header shows who is present as initials in their colour: you first, then others in the order their first connection was seen. Each person appears once, up to 5, and the rest as "+N". Hovering shows the display name. A person leaves the header when their last connection does.

## Where the rules meet

- **Late join and the heartbeat (Req 4, Req 6):** a re-send prompted by `peer_joined` and a heartbeat can land together. The same state twice is harmless.
- **Reconnect and leaving (Req 5, Req 4):** a reconnect or a token rotation (gh-16) is a new connection with a new `connectionId`. The old connection's `peer_left` is sent on its disconnect, and the new one's `peer_joined` on its join. If the old `peer_left` is lost to a crash, the 30 s timeout removes the old cursor.
- **Selection and delete (Req 10, gh-16):** a shape deleted while someone has it selected loses its outline and chip with it, and their stale selection id is ignored until they next send.
- **Two people, one shape (Req 10):** two chips on one row, and the outline in the colour of whichever selection arrived last.
- **The header and two tabs (Req 13, Req 12):** a person with two tabs who closes one stays in the header.
- **Spoofing (Req 2, Req 9):** a payload carrying `userId`, `connectionId` or a name has them ignored. The relayed event carries the server's.

## Paths each rule holds on

| Path | What must be true |
|---|---|
| First person in a design | header shows only you; nothing else drawn |
| Joining while others are idle | their cursors and selections appear within 2 s, without them moving (Req 4) |
| Leaving the page or switching workspace | `leave_document` → others see you gone at once |
| Closing the tab or losing the network | `peer_left` on disconnect, or else the 30 s timeout |
| A Canvas pod crash | its connections vanish from peers within 30 s |
| Peers on different pods | relayed through R2, like gh-16's updates |
| Pan or zoom by the viewer | remote cursors stay over the same canvas point |
| A peer who joined after the directory loaded | named through issue 7's refresh, never shown as an id for good |

## What this assumes — check before building on it

- **python-socketio's `sid` is unique per connection across pods** and is safe to send to other clients as `connectionId`.
- **`emit(..., room=..., skip_sid=sid)`** excludes the sender through the R2 backplane, as it does on one pod.
- **The `disconnect` handler can still list the socket's rooms**, to send `peer_left` to each design it had joined. If it can't, keep the joined designs in the socket's session.
- **Konva's stage transform** (`getAbsoluteTransform`, or position and scale) maps canvas units to screen pixels for the DOM overlay.

## Timing

```
cursor throttle (Req 7):
t=0      move → sent at once (leading)
t=10     move ┐
t=30     move ┘ → at t=50 the t=30 position is sent (trailing)
t=50+    no moves → nothing more until the heartbeat

late join (Req 4):
t0       Alan join_document → authorized, rooms entered
t0+      peer_joined{Alan} → Ada, Grace
t0+      Ada, Grace re-send state → Alan sees both cursors (well under 2 s)

leaving (Req 5, Req 6):
t0       Grace closes the tab → disconnect → peer_left{Grace} → gone for Ada at once
or t0    Grace's pod crashes  → nothing sent → gone for Ada by t0+30 s
```

## Decided already

1. Scope is Req 1–13. Everything in *Not in this issue* stays out.
2. **D49 (new) → 🟢:** awareness is a JSON event whose `userId` and `connectionId` the server fills in. A client can't speak for another, and a label comes from the directory by that `userId`. Yjs awareness and `y-protocols` are not used, so doc 03 §3.2's "opaque bytes" for awareness no longer holds.
3. Presence keys on the connection, and the header on the person.
4. No server-side presence state and no R1 use. The 30 s timeout is applied by clients.
5. Register entries nearest: **D48** (every member may join any design in their workspace, from gh-12) is what decides who sees whom. **D12** and **D19** (🔴) are untouched.

Left to the plan, on purpose: the hash, the 12 colours, the component names, how the overlay follows the stage, and whether the throttle is a hook or part of the provider.

## Tests

- **Vitest:** the throttle as in the timeline; heartbeat and timeout with fake timers; `peer_joined` → re-send; `peer_left` → removal; two connections of one person → one avatar, two cursors; the colour hash is stable; chips and the "+N" cut-off; a payload `userId` is ignored.
- **Integration (Canvas):** relay with the ids filled in and the sender excluded; dropped when not joined, malformed, or over 100 ids, with no ack; `peer_joined` on join; `peer_left` on leave and on disconnect, once per design; across two app instances on one R2.
- **One BDD journey:** Ada and Grace in a design; Grace points and selects; Ada sees Grace's named cursor and her chip; Grace leaves and Ada sees her gone.

## Record in this slice

- Register: **D49**, new, 🟢.
- Doc 03: §3.2's `awareness_update` (both directions), `peer_joined` and `peer_left`, and the dropping rule; §4.1, that awareness lives in no store; §6, that the timeout is a client rule.
- Doc 06: §5.3's awareness bullet; §3, that `/features/presence` exists.

## Not in this issue

- Following another person's view, or jumping to their cursor.
- Photo avatars (`avatarAsset`), and "away" or idle states.
- Presence outside an open design: in the Designs list or in chat.
- Roles: viewers see and are seen like anyone else until sharing is built.

## Acceptance — on the branch's preview

With Ada, Grace and Alan. Every check uses a design made for it, and each fails on `main`, which has no presence:

- Ada and Grace open a new design. Grace moves her pointer over the canvas, and Ada sees a cursor labelled with Grace's display name.
- Grace selects a rectangle, and Ada's layers row for it shows Grace's initials chip.
- Ada's header shows both of them. Grace closes her tab, and within 5 s Grace's cursor and avatar are gone from Ada's page.
- **Late joiner:** Grace opens a new design, moves once, and then stays still. Alan, who hasn't opened that design before, opens it and sees Grace's cursor within 2 s, without Grace moving. Alan is used so that no state from the earlier checks counts.

## References

- `docs/design/03-canvas-service.md` §3.2, §4.1, §6
- `docs/design/06-frontend-spa.md` §5.3, §8
- `docs/design/02-messaging-service.md` §3.2, the drop-silently rule for `typing`
- gh-16 and gh-12, the slices this builds on
