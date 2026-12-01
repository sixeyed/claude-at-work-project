# Draw together on a design, and keep every change

## Summary

Everyone with a design open draws on it together. There are rectangles, ellipses and text, which can be moved, resized, recoloured and deleted. Everyone else sees each change within a couple of seconds, and every acknowledged change survives a reload, a dropped connection and a restarted Canvas pod. The document is a Yjs CRDT that the SPA owns. Canvas relays its updates over a new `/canvas` Socket.IO namespace, appends each one to a log in Postgres before acknowledging it, and folds the log into a snapshot with `pycrdt`. A layers panel lists every shape. That makes the canvas usable without a mouse, and it is how the tests see what Konva draws.

**Builds on gh-12** (Designs: create, list, open and rename), which must be merged first. That issue adds `documents`, `document_members`, the `/d/:documentId` page with its empty canvas area, and Canvas's Alembic, Problem Details, security and OpenAPI.

## Services touched

**Canvas, the SPA, the chart (Ingress, k3d values) and the test Compose stack.** Read `docs/design/03-canvas-service.md` §2–§5 and §8, `docs/design/06-frontend-spa.md` §5.1 and §5.3, and `docs/design/00-platform-conventions.md` §6.

## What exists already

- **Messaging's real-time is the template.** `messaging/realtime.py` has `build_server` (`AsyncRedisManager(..., channel=BACKPLANE_CHANNEL)`, `transports=["websocket"]`, `socket_allowed_origins`, and ping settings), the `connect` handler (`_token_from` reads `auth["token"]`, `verify_user_token`, and the session saves `principal`), `@_acked` with `_ok()` and `_problem()` acks, and `join_channel` (authorize, then `enter_room`). `messaging/main.py` `build_asgi_app` returns `socketio.ASGIApp(sio, other_asgi_app=app)` with the default path `socket.io`.
- **The path collision.** `charts/collabhub/templates/ingress.yaml` routes the prefix `/socket.io` to Messaging, and its comment says Canvas will need its own. The Ingress can't route by namespace.
- **Heartbeat.** `messaging_socket_ping_interval_seconds`/`_timeout_seconds` (25/20) are in `messaging/settings.py`, `.env.example` and `charts/collabhub/values.yaml`. `docker-compose.test.yml` sets them to 2, because "Playwright's offline mode does not close an open WebSocket, only a missed ping does".
- **Canvas settings** already have `redis_realtime_url`, `canvas_snapshot_every_updates` (200), `canvas_max_doc_bytes`, `canvas_awareness_timeout_seconds` and `canvas_snapshot_interval_seconds`. The last is unused after this issue (see Decided already).
- **Versions:** python-socketio 5.16.4 and python-engineio 4.13.5 in `uv.lock`; socket.io-client 4.8.3. **New dependencies:** `python-socketio` and `pycrdt` for Canvas; `yjs`, `konva` and `react-konva` for the SPA. None is installed. Nothing sends `bytes` over Socket.IO today.
- **The SPA socket.** `lib/realtime/socket.ts` `connect(accessToken)` opens `/messaging` as a namespace on the URL, not a `path`. `useChannelSocket.ts` creates it in an effect keyed on the token, so a token rotation recreates the socket. It sets `connectionStatus` and rejoins on `connect`, and its header explains why a refetch runs on the join ack and not alongside it.
- **Test helpers.** `src/test/socket.ts` `FakeSocket` (`onEmit`, `serverEmit`, `serverDisconnect`; arguments passed by reference, so a `Uint8Array` goes through). `test/setup.ts` mocks only `connect` in `lib/realtime/socket`. jsdom has no `<canvas>`, and no canvas mock is installed. Integration tests: `testkit.apps.serve`, and `socketio.AsyncSimpleClient` in `messaging/tests/integration/test_realtime.py`. **No test runs two app instances on one R2.**
- **BDD.** `ChatPage.go_offline()` uses `context.set_offline`, and `features/realtime.feature` "The stream recovers after the connection drops" is the template for a drop. No step drags with the mouse yet.
- **k3d values** run Canvas at 1 replica and Messaging at 2 ("so real-time delivery crosses pods").

## Requirements

1. **Tools.** A toolbar has Select, Rectangle, Ellipse and Text. Rectangles and ellipses are drawn by dragging. A text shape is placed by clicking, and then the user types. Pressing Escape while drawing cancels the shape.
2. **Editing.** One shape is selected at a time, by clicking it on the canvas or its row in the layers panel. A selected shape moves by dragging and resizes with handles. Its fill comes from a palette of exactly 8 colours. Double-clicking text edits it in place. **Delete** or **Backspace** removes the selected shape, except while text is being edited.
3. **The document.** All content lives in one `Y.Doc` per open design, in the schema below, and every edit is one `doc.transact`. No shape is held in React state or Zustand. A shape whose `type` the SPA doesn't know is drawn as nothing and left untouched.
4. **Text commits once.** A text shape's `text` is a plain string, written when the edit ends (Enter, or blur), not on every keystroke. If two people edit the same text, the last commit wins.
5. **Paint order.** A new shape gets `z` one above the highest. Shapes paint in `z` order, with ties broken by `shapeId`. There is no reordering.
6. **Pan and zoom.** The scroll wheel pans. Ctrl or ⌘ with the scroll wheel zooms from 25% to 400%. Each viewer's view is their own: it is never sent and resets on load.
7. **The layers panel.** On the right of the canvas, it lists every shape top to bottom in paint order, as "Rectangle", "Ellipse" or "Text: <first 30 characters>". Each row has a swatch of the shape's fill and highlights when its shape is selected. Clicking a row selects the shape. It updates live as anyone edits.
8. **Live.** A change one person makes is shown to everyone else with the design open within 2 s, whichever Canvas pod each is connected to.
9. **Durable.** Canvas acknowledges a `sync_update` only after it is appended to `document_updates`. Every acknowledged change is there after a reload, a reconnect, or a restart of every Canvas pod.
10. **Snapshots.** When the log for a design reaches `CANVAS_SNAPSHOT_EVERY_UPDATES` (200) rows, checked on each append, and whenever a `join_document` finds the log not empty, Canvas folds the log into `document_state` with `pycrdt`, deletes the folded rows, and sets `documents.updated_at`. So a design that has been drawn on moves to the top of Designs.
11. **Offline.** While the canvas socket is down, edits are kept in memory and a banner reads "Offline — changes will sync". On reconnect, both sides exchange what the other lacks, so edits made offline reach peers and peers' edits arrive. A reload while offline loses the unsynced edits.
12. **Too large.** A `sync_update` over 1 MB is refused with an error ack and not stored or relayed. The SPA discards its `Y.Doc`, rejoins with a fresh one, and shows "That change was too large and was undone".
13. **Who may join.** Any workspace member joins any design in their workspace. A design that doesn't exist and one in another workspace get the same 404 error ack.
14. **Canvas status.** `data-testid="canvas-status"` carries `data-status` (`connecting`, `connected` or `disconnected`) and `data-joined-document`, which is set once a join is acknowledged and cleared on disconnect.
15. **Reachable.** The Canvas Socket.IO server is served at path `/canvas/socket.io`, namespace `/canvas`, and the Ingress routes that prefix to Canvas. The backplane uses `channel="canvas"`. k3d runs Canvas at 2 replicas. The test stack sets the Canvas ping to 2 s.

## The document

```
Y.Doc
└── "shapes": Y.Map<shapeId, Y.Map>    shapeId: UUID v7 made by the client
      type: "rect" | "ellipse" | "text"
      x, y, width, height: number       canvas units, origin top-left
      rotation: number                  always 0 in this issue
      fill, stroke: string              CSS hex; stroke not editable in this issue
      text: string                      text shapes only
      z: number
```

## The socket protocol (namespace `/canvas`)

| Client → server | Ack | Server does |
|---|---|---|
| `join_document(documentId)` | `{ok, data: {role}}` or 404 | authorizes, enters `doc:{id}` and `presence:{id}`, then emits `sync_step1(serverStateVector)` |
| `sync_step1(documentId, stateVector)` | `{ok}` | emits `sync_step2(diff)` from snapshot + log |
| `sync_update(documentId, update)` | `{ok}` after the append, or an error ack (404; Req 12's refusal, status left to the plan) | appends, relays `update` to `doc:{id}` except the sender, checks Req 10 |
| `leave_document(documentId)` | `{ok}` | leaves both rooms |

All payloads named `update`, `diff` or `stateVector` are binary (`bytes` / `Uint8Array`). Awareness, cursors and `peer_left` are not in this issue.

## Where the rules meet

- **A snapshot and an append (Req 9, Req 10):** a fold takes the document's row lock, reads the log up to a `seq`, folds it and deletes exactly those rows. An update appended meanwhile is left in the log, never lost and never folded twice. Two pods folding at once serialize on the lock, and the second finds nothing left.
- **A join and the state read (Req 8, Req 9):** the server enters the rooms **before** it reads state. An update appended between the two reaches the joiner both live and in the diff, and Yjs ignores the duplicate.
- **A refusal and other unsynced edits (Req 12, Req 11):** discarding the `Y.Doc` also drops any other edit not yet acknowledged. That is accepted.
- **Delete during editing (Req 2):** Delete or Backspace while editing text edits the text and never removes the shape.
- **Concurrent edits (Req 3):** one person deletes a shape while another moves it, and the shape ends deleted for both. Two people move one shape, and each field ends with one value, the same on every client. Both are Yjs's rules, not code to write.
- **Snapshots and the list (Req 10, gh-12):** `updated_at` changes on a fold, not on every update, so a design moves up the list after its log is folded.

## Paths each rule holds on

| Path | What must be true |
|---|---|
| First joiner, no `document_state` yet | state is the empty doc plus the log |
| Late joiner while others draw | handshake, then the live stream; nothing missed (see Timing) |
| Peers on different pods | relayed through R2 |
| Every Canvas pod restarted | clients reconnect and resync; nothing acknowledged is lost |
| Token rotation | the canvas socket is recreated, as messaging's is; the provider rejoins and resyncs, keeping its `Y.Doc` |
| Offline, then back | both sides' edits are exchanged once the socket is back |
| Leaving `/d/:id` or switching workspace | `leave_document`, and the `Y.Doc` is destroyed |
| A second tab of the same user | a peer like any other |

## What this assumes — check before building on it

- **`pycrdt` reads and writes the v1 updates `yjs` emits.** `Doc.get_update(state_vector)` gives the diff and `get_state()` the state vector. Pin both libraries and prove it in an integration test where a `pycrdt` client stands in for the browser.
- **python-socketio 5.16 carries `bytes` arguments as binary attachments**, and socket.io-client delivers them as `ArrayBuffer`, not base64.
- **Konva's `Transformer` changes `scaleX`/`scaleY`, not width and height.** Normalise the scale into `width`/`height` on transform end, or two clients disagree on a shape's size.
- **No WebSocket annotation is needed on the Ingress:** a 25 s ping is below ingress-nginx's 60 s read timeout.
- **`socketio.ASGIApp(..., socketio_path="canvas/socket.io")`** serves the path, with socket.io-client given `path: '/canvas/socket.io'` and the namespace on the URL.

## Timing

```
join (Req 8, the gap):
t0  client  join_document(id)
t1  server  authorize → enter doc:{id}, presence:{id}
t2  server  ack {ok}; read snapshot + log; emit sync_step1(serverSV)
t3  client  sync_step1(clientSV); sync_update(diff the server lacks)
t4  server  sync_step2(diff the client lacks)
    an update appended after t1 is relayed live too; the duplicate is harmless

edit (Req 8, Req 9):
t=0      Ada drags a rect      local updates merged
t=50ms   one sync_update sent  (at most one every 50 ms, during the whole drag)
t=50ms+  appended as seq 41    ack to Ada; `update` relayed to Grace
≤ 2 s    Grace's canvas and layers panel show it
```

The client does not wait for one ack before sending the next update. An unacknowledged update lost to a drop is resent by the state-vector exchange on reconnect.

## Decided already

1. Scope is Req 1–15. Everything in *Not in this issue* stays out.
2. **D10 → 🟢:** snapshot plus append log. **D11 → 🟢:** server-side Yjs with `pycrdt`. **D21 → 🟢:** Konva via `react-konva`. **D47 (new) → 🟢:** Canvas's Socket.IO server is at path `/canvas/socket.io`, because `/socket.io` is Messaging's on the one origin.
3. **Snapshot triggers change from doc 03 §5:** the 10-second timer and the last-editor-leaves trigger are dropped, leaving the 200-row count and join-with-a-log. Pods hold no document between events, and there is no R1 hot-document cache (doc 03 §4.1). `CANVAS_SNAPSHOT_INTERVAL_SECONDS` is removed.
4. Text is a plain string with the last commit winning, not `Y.Text`. Single selection only.
5. Register entries nearest: **D12** and **D19** (🔴) are untouched; nothing indexes or renders server-side. **D48** (all designs `workspace`, from gh-12) is what Req 13 follows. **D30** (WebSocket only) applies to the new socket.

Left to the plan, on purpose: component and module names, how the 50 ms merge is done (`Y.mergeUpdates` or otherwise), how the fold is locked (row lock or advisory lock), whether Vitest gets a canvas mock or the Konva components are tested only through BDD, and the exact palette colours.

## Tests

- **Vitest:** the provider against `FakeSocket` with a real `Y.Doc` (the handshake, the 50 ms merge, rejoin on reconnect, the refused-update reset), shape operations as pure functions over a `Y.Doc` (create, move, resize with scale normalised, delete, z), the layers panel from a `Y.Doc`, and the Delete key while editing text.
- **Integration (Canvas):** the handshake with `pycrdt` clients; ack only after the append; the relay excludes the sender; **two app instances on one R2**; a fold during a concurrent append; restart (stop the app, start a new one, join, full state); the 1 MB refusal; 404 for a foreign or missing design.
- **One BDD journey:** Ada draws a rectangle in a design Grace has open; Grace's layers panel lists it; Grace changes its fill; Ada reloads and sees Grace's colour. A second scenario covers going offline, using the 2 s heartbeat.

## Record in this slice

- Register: D10, D11, D21 → 🟢; D47 new, 🟢. ADRs for D11 and D47.
- Doc 03: §2 (`pycrdt` adopted), §3.2 (the path, the acks, binary payloads), §4.1 (no R1 cache yet), §5 (the triggers as built), §6 (the interval setting removed), §9 (open decisions closed).
- Doc 06: §5.3 gets the document schema above and the provider's rules; §2's renderer row reads Konva; §9 closes the renderer decision.
- Conventions §6: Canvas's backplane channel is `canvas` and its path is `/canvas/socket.io`.
- `.env.example` and `charts/collabhub/values.yaml`: the Canvas ping settings.

## Not in this issue

- Cursors, selections of others, presence, `awareness_update` and `peer_left`.
- Undo and redo, multi-select, copy and paste, rotation, stroke editing, reordering, grouping, images.
- The 25 MB document cap (`CANVAS_MAX_DOC_BYTES`) and the R1 hot-document cache.
- Offline edits that survive a reload (no IndexedDB).
- Roles, viewers and sharing.

## Acceptance — on the branch's preview

With Ada and Grace in two browsers. Every check uses a design made for it, and each fails on `main`, which has no canvas, toolbar or layers panel:

- Ada and Grace open the same new design. Ada draws a rectangle, and within 2 s Grace's layers panel lists "Rectangle".
- Grace changes that rectangle's fill, and Ada's layers row shows the new colour's swatch.
- Ada reloads, and the rectangle is there with Grace's fill.
- Grace goes offline and draws an ellipse. Her banner reads "Offline — changes will sync". She comes back online, and Ada's layers panel lists "Ellipse" within 60 s (the preview's heartbeat is 25 s, with a 20 s timeout).
- Ada creates design A and then design B, so B is at the top of Designs. She draws in A and reloads it, which folds the log. Back on Designs, A is at the top.

## References

- `docs/design/03-canvas-service.md` §2–§5, §8
- `docs/design/06-frontend-spa.md` §5.1, §5.3
- `docs/design/00-platform-conventions.md` §6
- `messaging/realtime.py` and `useChannelSocket.ts`, the templates for the server and the client socket
- gh-12, the slice this builds on
