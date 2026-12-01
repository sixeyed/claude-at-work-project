# Plan review — gh-17, round 1: changes_requested

A strong plan. Its library claims check out against the installed python-socketio, the register
correction is right, and nearly every expectation below is settled by a decision row. It goes back
for three major findings. (1) Konva suppresses stage `mousemove`/`mouseleave` during a drag or a
transform, so a person dragging a shape freezes for everyone else. (2) Nothing pins the late-join
path, where peers' re-sends arrive before the joiner's own ack. (3) A silent reading makes the
15 s heartbeat flip the outline colour on a shared shape. Each can be fixed with a decision row
and a test or two.

## Expectations

Written before the plan was opened, from the issue, doc 03 §3.2/§4.1/§6–8, doc 06 §3/§5.3/§8,
Conventions §6, the register (D48–D50, D12, D19), `canvas/realtime.py`, `useCanvasDoc.ts`,
`canvasSync.ts`, `DesignEditor.tsx`, `DesignView.tsx`, `view.ts`, `useWorkspaceMembers.ts`, and
the installed python-socketio (`async_server.py`, `async_pubsub_manager.py`).

### Decisions

- **The register number.** "D49 (new)" is already taken (gh-12: who may open a design), and
  D50 is gh-16's. Decided already 5's "D48 … every member may join any design" is D49 too —
  D48 is the phone layout. Does the plan correct the issue, and which number does the
  awareness decision get (next free is D51)?
- **The timeout value on the client.** `CANVAS_AWARENESS_TIMEOUT_SECONDS` is a *Canvas* setting;
  Decided 4 says clients apply it. Does the SPA get it from the server (join ack data?
  a changed ack contract) or hold a literal 30 — and if a literal, is the setting still
  "nothing uses it"?
- **Heartbeat timing.** "Every 15 s, even if it hasn't changed" — a fixed 15 s interval, or
  15 s since the last send (reset by every move)? When does it start — on the join ack? Does
  it stop on disconnect and restart on rejoin?
- **What counts as "heard from"** for the 30 s timeout — `awareness_update` only, or
  `peer_joined` too? Is the boundary exactly 30 000 ms, strict or inclusive?
- **Does the joiner send its own state on join?** Req 4 has *receivers* re-send. Without
  a send at the join ack, a reconnecting person's cursor/header entry reaches others only on
  move or at the next heartbeat (up to 15 s).
- **Does `peer_joined` itself add a connection to presence** (header, before any state)? Or
  only the first `awareness_update`?
- **Throttle details.** Is a selection change sent with the current cursor (full state)?
  Does it reset or flush the pointer window? Is `cursor: null` on pointer-leave sent at once,
  and does it cancel a pending trailing position (else the trailing move redraws a cursor
  after it left)? What do the heartbeat and the `peer_joined` re-send send if a trailing
  position is pending?
- **"Your own cursor is not drawn"** — this connection's only, or every connection of your
  `userId` (your other tab)? And your other tab in your own header: merged into "you"?
- **The header's "up to 5"** — 5 people including you, or you plus 5 others? What does "+N"
  count — people, not connections?
- **"Whichever selection arrived last"** (two people, one shape) — last *change*, or last
  message? A 15 s heartbeat re-sending the same selection would flip the outline colour.
- **Payload shape.** What is "the wrong shape": `cursor` not `{x, y}` numbers — booleans
  (Python `bool` is `int`), NaN/±Infinity, extra keys; `selection` not a list of strings;
  non-string `documentId`; extra top-level keys (`userId`, `name`) dropped vs payload
  refused? Is exactly 100 ids accepted and 101 dropped?
- **"Joined"** — tested against `presence:{id}` or `doc:{id}` room membership?
- **Own socket's disconnect/reconnect** — does the client clear its remote-presence map, or
  keep it until peers re-send / time out? A 413 refusal rebuilds the provider on the same
  socket and rejoins: does that send another `peer_joined` and a re-send storm, harmlessly?
- **Where presence state lives** given the socket is in `DesignEditor` (`useCanvasDoc`) and
  the header is in `DesignView`: lifted, or a header rendered from the editor?
- **The colour hash and palette** — which hash, what 12 colours, and is the test a pinned
  value (stable across clients) rather than "same input twice"?
- **Initials** — from `nameFor`, including the `shortId` fallback while unknown?

### Conflicts

- Decided 2/register numbering vs the register as it stands (D49 taken, D48 misnamed).
- Req 6/Decided 4 (clients apply the timeout) vs the setting living in Canvas's settings.
- Req 3 "stores no presence" vs the issue's fallback "keep the joined designs in the socket's
  session" — is an in-memory session store "presence"?
- Doc 03 §3.2 (opaque bytes, `peer_left {userId}`) vs Req 1/2/5 — the record must rewrite it.
- Req 10's "outline in the colour of whichever arrived last" vs Req 6's heartbeat re-sends.

### Tests

- Server: relay carries the handshake `userId` and `sid`, sender excluded — and the payload's
  `userId`/`connectionId`/name ignored, with a third socket proving the relay *does* reach
  others in the same test; drop when not joined (positive: same socket after joining is
  relayed), malformed (each field alone), 100 vs 101 ids; **no ack** — note python-socketio
  sends an empty ACK whenever the client asked for one and the handler doesn't return
  `not_handled` (`_handle_event_internal`), so "nothing sent back" must be pinned without
  `@acked` and with a client that asks; `peer_joined` to others not the joiner; `peer_left`
  on leave and disconnect, once per design (leave then disconnect → one), and nothing for a
  leave of a design never joined; two app instances on one R2.
- SPA (Vitest, fake socket, fake timers): throttle leading/trailing at 0/10/30/50 with the
  49/50 instants; selection at once; `cursor: null`; heartbeat 14 999/15 000; timeout
  29 999/30 000 with a message at, say, 20 s proving the reset; `peer_joined` re-send;
  `peer_left` removal; two connections → two cursors, one avatar; header order, "+N" at 5/6;
  chips one per person; id naming no shape ignored; payload `userId` ignored; colour stable;
  overlay position from pan/zoom (pure function).
- BDD: Ada + Grace; the last `Then` is Ada's window (another user's view of what the server
  relayed) — Grace gone.

### Risks

- **python-socketio's `disconnect` handler** runs before `manager.disconnect` (installed
  `async_server.py` 595–597), so rooms are still listable — the plan should say it read this.
- **An existing `leave_document` has no join check**, so "once per design" needs a membership
  check before leaving, or a leave of a never-joined design emits `peer_left`.
- **The SPA's cleanup emits `leave_document` then closes** — leave and disconnect for one
  design must give one `peer_left`.
- **Amplification:** ~20 msgs/s per active pointer through R2 to every pod; every
  `peer_joined` makes every peer send; the handler must not touch Postgres or R1, and must not
  log per event at info.
- **State captured once:** a remote selection id for a shape later deleted; a name unknown
  at first render (directory refresh); the colour from `userId`, never from a name.
- **Re-render cost:** each remote message re-rendering `DesignEditor`/Konva at 20 Hz × peers.

## Coverage

| Issue item or expectation | Plan | Outcome |
|---|---|---|
| Req 1 the event, no ack | Task 2 contract; dec. 11; `awarenessClient` payload test (no ack fn) | covered |
| Req 2 server fills in who, never from payload | dec. 9, 12; Task 1 strip test; Task 2 relay + forged ids | covered |
| Req 3 dropped silently; no store | dec. 9–11; Task 1 parametrized; Task 2 not-joined/malformed/stores-nothing | covered |
| Req 4 `peer_joined`; receivers re-send at once | dec. 16; Task 2 join test; Task 3 `peer_joined` → send | covered for the sender side; **the joiner keeping re-sends that land before its ack: missing** (finding 2) |
| Req 5 leave and disconnect, once per design; removal at once | dec. 14, 15; Task 2 two tests; store `left` | covered |
| Req 6 heartbeat 15 s; timeout 30 s | dec. 17 (assumed); 14 999/15 000 and 29 999/30 000 tests; reset at 20 s | covered; heartbeat-after-a-move timing unstated (minor 4) |
| Req 7 throttle; selection at once; `cursor: null` | dec. 27; Task 3 throttle timeline, null cancels trailing | **misread for drags**: "pointer moves are sent", and Konva sends none while dragging or transforming (finding 1) |
| Req 8 cursors in a DOM layer, pan/zoom, own not drawn, null hides | dec. 21, 25; editor tests | covered |
| Req 9 names from `nameFor(userId)`; refresh | dec. 20; "Mallory" test; `scriptDirectory` test | covered |
| Req 10 outline, chips, unknown id, yours unchanged | `selectionsByShape`; editor and LayersPanel tests | covered; "arrived last" read silently (finding 3) |
| Req 11 colour hash, 12-colour palette | dec. 22; pinned FNV values | covered |
| Req 12 two tabs → two cursors, one person | Task 2 second tab; `headerPeople`; dec. 25 | covered |
| Req 13 header: you first, order, 5 + "+N", hover, last connection | dec. 24 (assumed: 5 includes you); `PresenceBar` tests | covered |
| Decided 1–5 | dec. 1–5; corrections for D49/D48 | covered |
| Decided 5 "D48" vs register | *Corrections* — D49 | settled (verified: register 176 = D49 gh-12, D48 = phone layout) |
| Decided 2 "D49 (new)" vs register | dec. 8 → D51 | settled (verified: D50 is the last row) |
| Tests — Vitest, Integration, one BDD | Tasks 1–4 | covered |
| Record — D49→D51, doc 03 §3.2/§4.1/§6, doc 06 §5.3/§3 | Task 8 | covered |
| *Not in this issue* | *Not in this plan* | covered |
| Exp: timeout value on the client | dec. 17 assumed | settled |
| Exp: what counts as "heard from" | store `joined` arms, `heard` re-arms | settled |
| Exp: joiner sends its own state on join | dec. 28 | settled |
| Exp: `peer_joined` adds to presence | `store.joined` | settled |
| Exp: selection carries cursor; null cancels trailing | dec. 27, `select` interface | settled |
| Exp: own other tab | dec. 25 | settled |
| Exp: "up to 5" | dec. 24 | settled |
| Exp: payload shape (bool, NaN, extra keys, 100/101) | dec. 9, Task 1 | settled |
| Exp: joined = which room | Task 5 (`presence:`) | settled |
| Exp: own disconnect; 413 rejoin | dec. 26, 16 | settled |
| Exp: where presence state lives | dec. 18, 19 | settled |
| Exp: initials incl. short id | dec. 23 | settled |
| Exp: heartbeat vs "arrived last" conflict | interface comment and one test only | **silent** (finding 3) |
| Exp: `leave_document` has no join check | dec. 15 | settled |
| Exp: leave then disconnect → one `peer_left` | dec. 15; `test_leaving_tells_the_others_once` | settled |
| Exp: disconnect handler can list rooms | dec. 14 | settled (verified) |
| Exp: amplification / re-render | handler touches no DB, logs nothing | settled for the server; SPA re-render left (minor 7) |

## Findings

### 1. Konva fires no stage `mousemove` or `mouseleave` during a drag or a transform — major

**Where:** dec. 27 ("`mousemove`/`touchmove` feed the throttle in every tool"), Task 7's
`CanvasStage` bullet · **Checked:** installed `konva/lib/Stage.js:415-428` (`_pointermove`
returns early when `Konva.isDragging() || Konva.isTransforming()` unless `hitOnDragEnabled`),
`:342-372` (`_pointerleave` fires the stage's `mouseleave` only under the same condition), and
`Global.js:29` (`hitOnDragEnabled: false`).

The plan feeds the throttle from the stage's `onMouseMove`/`onTouchMove` and sends `null` from
`onMouseLeave`, and it assumes both fire on every move. In the installed Konva they don't while a
shape is being dragged or resized. Dragging a shape is the most common thing to do together on a
canvas, and while someone does it, the peers see the shape move and the cursor stay where the drag
began. A pointer that leaves the canvas mid-drag sends no `null` either. Req 7 says "pointer
moves are sent" and Req 8 that each cursor is drawn. No test would catch this: Vitest stubs the
stage, and the journey never drags.

**To settle:** a decision row saying how pointer moves are heard during a drag. Options include a
DOM `pointermove`/`pointerleave` on the stage's container div, the shapes' `onDragMove`/transform
callbacks feeding `onPointer` as well, or `Konva.hitOnDragEnabled`. Or a decision row accepting a
frozen cursor during a drag, marked **assumed**. Whichever is chosen, if it lives outside
`CanvasStage`'s Konva props, add a test that can see it (a DOM listener is visible to Vitest).

### 2. The joiner's re-sends arrive before its join ack, and no test keeps them — major

**Where:** Task 3 `awarenessClient` *Events* and *Before joined*; Task 5 `join_document` order
· **Checked:** `realtime.py:179-189` (the ack is the handler's return, after the fold and the state
read); dec. 16 (`peer_joined` right after the rooms are entered, before the fold); `canvasSync.ts`
(the provider applies remote updates whether or not joined).

`peer_joined` goes out before the fold, the state read and `sync_step1`. Peers answer at once, so
on any design with a log, their `awareness_update`s typically reach the joiner **before** its
`join_document` ack. The plan gates *sending* on `joined` and says the client listens to
`awareness_update`. But no test shows that an event arriving before `setJoined(true)` is stored
and survives the ack. "Before joined" only covers sending. A build that ignores incoming events
until joined, which is easy to write by symmetry with "nothing is sent unless joined", passes
every planned test and breaks the *Paths* row "joining while others are idle … within 2 s": the
joiner would see idle peers only at their next heartbeat, up to 15 s later. The journey doesn't
reach it either, because it checks Grace → Ada and never Ada → Grace.

**To settle:** a Vitest test where `awareness_update` (and `peer_joined`) arrive with the join ack
held back (the fake socket's promise responder), then the ack lands, and the peer is still in
the store. A matching `DesignEditor` test is worth adding too. One line in the plan saying incoming
presence is never gated on `joined`.

### 3. "Whichever selection arrived last" against the heartbeat is read silently — major

**Where:** Task 3 interface (`outlineBy: userId, latest arrival`); test "then Grace re-sends →
outline flips to Grace's colour"; *Self-review* "two on one shape → both ways round"
· **Checked:** the issue's *Where the rules meet* (Req 10) and Req 6.

`arrived` advances on every `heard`, heartbeats included, so two people with one shape selected
swap the outline's colour every few seconds as their 15 s heartbeats land. That is one reading of
"arrived last". The other is "the latest *change* of selection", which a heartbeat repeating the
same selection doesn't count as. The two give behaviour a user sees, and the plan takes the first
only in an interface comment and a test, with no decision row. That is the silent-deviation case
(checklist 1, and *Issue or plan?*).

**To settle:** a decision row naming the Req 10 / Req 6 interaction and the reading taken, marked
**assumed**. Either reading is acceptable once recorded. If it's "last change", the
`selectionsByShape` test needs a heartbeat that re-sends the same selection and leaves the
outline as it was.

### 4. When the heartbeat fires after other sends is not stated — minor

**Where:** Task 3 *Heartbeat*, Task 6. "Every 15 s" could mean a fixed interval from the join, or
15 s since the last send. The tests cover only a client that never moves. Either reading meets Req
6. Name it so the test-writer pins one reading and doesn't invent the other.

### 5. `peer_left` from `disconnect` has no `skip_sid` — minor

**Where:** Task 2 contract, Task 5 `disconnect` · **Checked:** `async_server.py:595-597`. The
disconnecting sid is still in the room when the handler runs, so the emit is queued to the closing
socket too. That's harmless, but it's unlike every other presence emit. Say `skip_sid=sid`, or say
why not.

### 6. Verification commands outside the code-writer's run scope — minor

**Where:** Task 9 · **Checked:** `tools/delivery/tests/unit/fixtures/deliver-rules.json:161-205`.
`docker compose up -d --build` is not in the code-writer's allowed tools, and
`conventions.py $(git diff …)` contains a `$`, which the shared context says is refused. A headless
stage can't run the "two browsers" walkthrough at all. The exemplar has the same lines, so this is
inherited. Name the files to the checker explicitly, and leave the manual run to the
acceptance-reviewer's preview.

### 7. Every cursor message re-renders the whole editor and the Konva stage — minor

**Where:** Task 7 (`useSyncExternalStore` in `DesignEditor`). At 20 Hz per moving peer, the stage,
the layers panel and every shape reconcile each time. Doc 06 §8 sets 60 fps as a target. One
option is for `RemoteCursors` to subscribe (and call `useWorkspaceMembers`) itself, with outlines
and chips taken from a snapshot that changes only when a selection does. That is the code-writer's
call. Recorded so the code-reviewer looks.

### 8. Stale reference — minor

**Where:** Test approach, "doc 06 §11". Doc 06 has no §11; the 60 fps target is in §8.

## Left for later stages

- Minors 4–8 above, if the writer leaves them.
- Assumed rows the human should see at the end: 9 (64-character id cap, strip not drop), 16
  (repeat join re-announces), 17 (SPA constants mirror the env var, which Canvas doesn't read), 23
  (initials), 24 (you count inside the 5), 25 (your other tab is drawn), 26 (clear on your own
  disconnect, so the header briefly shows only you on every token rotation), 27, 31 (the journey
  leaves by navigation; disconnect is proven at integration).
- Code-reviewer: check that `awareness_update` has no `@acked`, and that the handler reads no
  Postgres and logs nothing per event.

## Checked and sound

- Base commit: `af036f8`'s parent is `b2345cd` (gh-16), as the header says.
- Library claims: `base_manager.py:83-110` (rooms survive into the disconnect handler),
  `async_pubsub_manager.py:91-96,181-185` (`skip_sid` published and applied on every pod),
  `async_server.py:619-632` (empty ack when one is asked for), `engineio/async_socket.py:116-126`.
- Register: D49 and D50 taken, D51 next free; D48 is the phone layout. The corrections are right.
- Repo references: `chat_page.py:173,211-215`, `steps/conftest.py:31,157,162,169`,
  `test_canvas_steps.py:52`, `CanvasStage.tsx:177-183`, `shapes.ts:46`, `App.tsx:133,160-170`,
  the settings/`.env.example`/chart lines for the timeout, `YClient`/`next_event`/`silent`, the
  `test_sync.py` line refs, and `FakeSocket.onEmit`/`listenerCount`/`latestCanvasSocket`/
  `scriptDirectory`/`stageProps()`, which all exist as described.
- The ripple: `test_sync.py` is protected by the conftest change. The existing SPA tests filter
  `emitted` by event, so new `awareness_update` emits don't break them. `DesignView` tests get
  `userId`. No env var, chart, migration or OpenAPI change is needed.
- Expected reds: a module that isn't found fails the whole file only where every test needs it;
  the editor tests import existing modules only; integration negatives are anchored by positives
  that time out at red.
- Workflow: the exemplar's sections and header; 585 lines; RED 1–4 before GREEN 5–7 with the
  test-reviewer gate; *Found while building* empty; no task commits; nothing built on a 🔴; the
  record task covers the register, the ADR, doc 03, doc 06 and the vocabulary (which is in the
  code-writer's `docs/` scope); verification names lint, unit, integration and e2e.
- The journey: the last `Then` is Ada's window showing what the server relayed. Its negatives are
  anchored by earlier positives and fail within the default 5 s expect timeout, well under 30 s.
