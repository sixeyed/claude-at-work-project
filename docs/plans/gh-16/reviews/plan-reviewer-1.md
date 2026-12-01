# Plan review — gh-16, round 1: changes_requested

A careful plan: almost every expectation below is settled in a decision row, and the hard rules (the gap on
join, the fold against an append, the engine.io frame limit) are pinned by tests. But the chart never gives
Canvas the explicit CORS list that Conventions §6/§5.6 and ADR 261015 require, so the canvas socket would be
refused on every deployed preview. Four major holes need fixing too: the fold's `FOR UPDATE` blocks the very
append its own test needs (so the test would hang), an update over 2 MiB still drops the socket and loops
forever, the Delete/Escape keys are caught on an element that has no focus after a canvas click, and an edit
made between the handshake and the join ack has no rule.

## Expectations

Written before the plan was opened, from the issue, doc 03, doc 06 §5.1/§5.3, Conventions §6,
the register, and the code named (`canvas/*`, `messaging/realtime.py`, `useChannelSocket.ts`,
`socket.ts`, `test/socket.ts`, `test/setup.ts`, `ingress.yaml`, values, Compose, `tests/bdd/conftest.py`).

**Decisions**
- E1. "over 1 MB" (Req 12) — 1,000,000 or 1,048,576 bytes; strict `>`; and the refusal's status (the issue leaves it to the plan).
- E2. Req 10 "whenever a `join_document` finds the log not empty" — fold before or after the state read for `sync_step1`/`sync_step2`; in the join handler (blocking the ack) or after it?
- E3. Req 10 "reaches 200 rows, checked on each append" — `>=` 200, or exactly 200? Inside the append's transaction or after the ack?
- E4. Fold locking: `SELECT … FOR UPDATE` on `documents` or an advisory lock; how is `seq` assigned under concurrent appends from two pods (max+1 under the same lock? a sequence?) and what a unique-violation on `(document_id, seq)` does.
- E5. Where `document_state` sits for a doc never folded (Path "First joiner, no `document_state` yet").
- E6. The 50 ms merge (Timing): leading or trailing edge? "at most one every 50 ms, during the whole drag" — is the first update sent at once or after 50 ms?
- E7. Text commit (Req 4): blur vs Enter vs Escape during text edit — does Escape discard? What does an empty text commit do (shape kept with "" or removed)?
- E8. Req 1 "Escape while drawing cancels" — is the shape written to the `Y.Doc` only on mouse-up, so nothing is ever sent for a cancelled one? A click with no drag (zero size) — shape or nothing?
- E9. Req 5 "z one above the highest" — highest including unknown-type shapes? Two concurrent creates get the same z — ties by `shapeId` (stated). Integer z?
- E10. Req 6 "25% to 400%" — the zoom step, and clamping at both ends.
- E11. Req 7 "first 30 characters" — code units or code points; an empty text row's label; "top to bottom in paint order" — topmost first?
- E12. Req 11 banner: the issue's "Offline — changes will sync" shows while *the canvas socket* is down — does it also show at first `connecting`, before ever connecting?
- E13. Req 12 reset: "discards its `Y.Doc`, rejoins with a fresh one" — same socket (leave + join) or a reconnect? And when does the message clear?
- E14. Req 14 `data-joined-document` — cleared on disconnect only, or also on leave/navigation and on the reset of Req 12?
- E15. Token rotation path: "keeping its `Y.Doc`" — the doc must outlive the socket effect; so who owns the `Y.Doc` lifetime (keyed on documentId + workspace, not token)?
- E16. The register IDs: the issue says "D47 (new)" and "D48 (all designs workspace, from gh-12)" — but D47 (message actions menu) and D48 (layout below 768px) already exist, and gh-12's rule is D49. Which ID does the path decision get?
- E17. D11 and D21 are 🔴 in the register; the issue (the spec) decides them 🟢. Does the plan record that the issue made the decision, and record them in this slice?
- E18. The canvas socket module: `test/setup.ts` mocks `lib/realtime/socket` with **only `connect`** — a `connectCanvas` added there is `undefined` in every test, and a new module is not mocked at all (existing `DesignView` tests would open a real socket). Which, and is `setup.ts` changed as RED work?
- E19. Vitest and Konva: jsdom has no `<canvas>`; canvas mock, or Konva tested only through BDD — the issue leaves it, but a decision row must say how Req 1/2 tools are tested and where.

**Conflicts**
- C1. Doc 03 §8 "No update is acknowledged … persistence is async" vs Req 9 "ack only after the append" — doc 03 changes; is §8 in the record list? (Issue lists §2,§3.2,§4.1,§5,§6,§9 — not §8.)
- C2. Doc 03 §3.2 `join_document` "Server responds with `sync_step1`" vs the issue's ack `{ok, data:{role}}` *and* `sync_step1` — ordering: the Timing has ack at t2 before `sync_step1`.
- C3. Doc 06 §5.1 "created lazily … single shared connection state" vs a per-design canvas socket; doc 06 §5.3 "Initial load may also use REST snapshot" — not built.
- C4. Doc 03 §8 "Max document size cap enforced on snapshot" vs *Not in this issue* (no 25 MB cap) — the fold must not enforce it.
- C5. Req 2 "Backspace removes the selected shape" vs "Delete during editing" — and Backspace in the toolbar/other inputs (e.g. the design title rename field) — must not delete a shape.

**Tests**
- T1. Ack only after the append: a test that would fail if the ack came first (hold the DB, or read the row inside the ack callback).
- T2. Relay excludes sender — and a second client *does* receive (guard with positive).
- T3. Two app instances on one R2 with `channel="canvas"`; also that a Messaging emit doesn't leak in?
- T4. Fold during concurrent append — a deterministic interleave (append after the fold read its `seq`, before delete) and the row survives; two folds serialize.
- T5. 200-row trigger: at 199 no fold, at 200 fold (both sides of the boundary), with the setting lowered in the test.
- T6. Join-with-log fold sets `updated_at` and moves the design; join with an empty log does not change `updated_at`.
- T7. 1 MB: exactly at the limit accepted, one over refused; nothing stored or relayed (guard with a relay positive); the connection survives (engine.io default `max_http_buffer_size` is 1,000,000 — checked in the installed `engineio/async_socket.py:157`, which closes the socket with "packet is too large").
- T8. 404 for missing and foreign designs, with the Problem `detail`, and a malformed id.
- T9. pycrdt ↔ yjs v1 interop — the issue asks a pycrdt client to stand in, but that proves pycrdt↔pycrdt; does anything prove a *yjs*-produced update reads in pycrdt (a fixture of yjs bytes)?
- T10. Provider: handshake order, 50 ms merge (49/51 ms pair), rejoin on reconnect, refused-update reset, token rotation keeps the doc, `update` from the server not echoed back as `sync_update`.
- T11. Shape ops: resize normalises scale (both axes, non-1 scale), z with ties, unknown type left untouched by every op.
- T12. Delete key while editing text: guard proves the positive (Delete removes when not editing).
- T13. BDD: last step a reload (Ada sees Grace's fill after reload); offline scenario ends on the *other* user's view.
- T14. Restart test: a new app instance, join, full state from snapshot + log.

**Risks**
- R1. engine.io's 1,000,000-byte frame limit kills the connection before the handler can refuse (above).
- R2. `seq` allocation race between two pods appending at once.
- R3. Fold on every join: N joiners at once all try to fold — lock contention; and the fold on the join path delays the join ack.
- R4. Preview CORS: ADR 261015 — Traefik reports `X-Forwarded-Proto: ws`, so Messaging needs `CORS_ALLOWED_ORIGINS=[origin]` from the chart; Canvas's configmap doesn't set it, so the Canvas socket handshake would be refused on the preview unless the chart sets it.
- R5. A provider applying a remote `update` must not re-emit it (origin check), else every update echoes forever.
- R6. Two Canvas replicas in k3d: the migrate job, and the fold race across pods.
- R7. A `connect_error` that disconnects for good (messaging's rule) on a rotated token.
- R8. BDD truncation must cover `document_updates, document_state`.
- R9. Nothing else may share R2 channel `canvas`; the health check, the ASGI app wrapping (`build_asgi_app`) and uvicorn entrypoint now must serve the Socket.IO app.
- R10. Konva Transformer scale normalisation and Konva event model — the `Text` editing overlay (an HTML textarea over the canvas).

## Coverage

| Issue item or expectation | Plan | Outcome |
|---|---|---|
| Req 1 Tools (drag to draw, click-and-type text, Escape cancels) | dec 20–22; Task 4 `DesignEditor` draw/Escape/text tests; journey draws | covered in Vitest — **but Escape in a real browser: finding 4** |
| Req 2 Editing (single select, move, resize, 8-colour palette, dbl-click edit, Delete/Backspace except while editing) | Task 3 shapes ops, `keys.test.ts`; Task 4 editor tests incl. Backspace in the text box and in an outside `<input>` | covered in Vitest — **Delete after a canvas click: finding 4** |
| Req 3 One `Y.Doc`, one `transact` per edit, no shape in React/Zustand, unknown type untouched | shapes.test (transaction count, `star` entry byte-for-byte), global constraint D24 | covered |
| Req 4 Text commits once, last commit wins | editor test (typing writes 0 transactions), concurrent `setText` converge | covered |
| Req 5 z one above highest, ties by shapeId | dec 24; shapes.test `0,5 → 6`, equal-z pair | covered |
| Req 6 Pan, Ctrl/⌘ zoom 25–400 %, per viewer, never sent | `view.test.ts` both limits both directions; editor: wheel writes/emits nothing | covered |
| Req 7 Layers panel order, labels, swatch, highlight, click, live | dec 23, 25; `LayersPanel.test.tsx` | covered |
| Req 8 Live within 2 s across pods | `test_peers_on_two_pods…`, journey | covered |
| Req 9 Ack only after append; survives reload, reconnect, all pods restarted | `test_the_ack_waits_for_the_append`, `test_every_change_survives_a_restart`, journey reload | covered |
| Req 10 Fold at 200 (each append) and on join with a log; delete folded rows; `updated_at` | dec 12–14; `test_snapshots.py` | settled — **lock choice: finding 2** |
| Req 11 Offline banner; both sides exchange on reconnect; reload loses | dec 18–19, 27; canvasSync/useCanvasDoc; offline journey | covered — **edit between handshake and ack: finding 5** |
| Req 12 > 1 MB refused with error ack, not stored or relayed; SPA resets + notice | dec 7, 8, 10; Task 1 boundary, Task 2 refusal + 1,000,000<len≤1 MiB; hook refusal test | **misread above 2 MiB — finding 3** |
| Req 13 Any member joins; missing and foreign same 404 | dec 6, 15; `…same_404` asserting the detail | covered |
| Req 14 `canvas-status` `data-status`, `data-joined-document` set on ack, cleared on disconnect | useCanvasDoc test; editor test; BDD steps | covered |
| Req 15 Path, namespace, Ingress prefix, `channel="canvas"`, k3d 2 replicas, test ping 2 s | Task 1 `test_the_backplane…`; Task 2 chart tests; Task 9 | covered in the chart and test stack — **deployed handshake refused: finding 1** |
| Decided 1 scope | Not in this plan | covered |
| Decided 2 D10/D11/D21/D47 → 🟢 | dec 2, 30; Correction 1 (D50) | settled, correction verified (D47 is gh-8's menu, D48 gh-9's layout, register lines 174–175) |
| Decided 3 triggers dropped, interval setting removed | dec 3; `test_the_snapshot_interval_setting_is_gone`; Task 9 | covered |
| Decided 4 text string, single selection | dec 4 | covered |
| Decided 5 D12/D19 untouched, D48→D49, D30 | dec 6 cites D49; "Nothing here builds on a 🔴" | covered |
| Tests — Vitest list | Task 3/4 | covered |
| Tests — Integration list (incl. two instances on one R2) | Task 2 | covered — fold test **hangs: finding 2** |
| Tests — one BDD journey + offline scenario | Task 5, last steps are Ada's reload / Ada's panel | covered |
| Record | Task 12 (incl. doc 03 §8, §4 — beyond the issue's list) | covered |
| Not in this issue | Not in this plan | covered |
| E1 1 MB counting/status | dec 7, 8 (assumed, recorded) | settled |
| E2 fold vs state read on join | dec 14 | settled |
| E3 200 `>=`, where | dec 13, `should_fold` | settled |
| E4 lock, seq | dec 11, 12 | settled — finding 2 |
| E5 no `document_state` | first-joiner test | settled |
| E6 50 ms leading/trailing | dec 18 (trailing; matches Timing) | settled |
| E7 text Escape / empty | dec 21, 22 | settled |
| E8 draft not written until pointer-up; tiny drag | dec 20 | settled |
| E9 z incl. unknown | dec 24 | settled |
| E10 zoom step, clamp | `ZOOM_STEP`, view tests | settled |
| E11 30 chars, order | dec 23, 25 | settled |
| E12 banner while first connecting | dec 27 | settled |
| E13 reset: same socket | useCanvasDoc refusal test (rejoin) | settled |
| E14 joined cleared on refusal/leave | not said for the refusal | minor, left for later |
| E15 doc outlives socket on rotation | Task 10, rotation test | settled |
| E16 register IDs | Correction 1 | settled |
| E17 D11/D21 🔴 → decided by the issue | dec 2 | settled |
| E18 setup.ts mock | Task 3 helpers (and the nonexistent-path check) | settled |
| E19 Konva in Vitest | dec 28 | settled |
| C1 doc 03 §8 async persistence | Task 12 §8 | settled |
| C2 ack vs `sync_step1` order | Correction 2 (verified: ack is the handler's return) | settled |
| C3 doc 06 §5.1 lazy/single state | dec 17 | settled |
| C4 25 MB cap not on fold | Not in this plan | settled |
| C5 Backspace in other inputs | `inField`, outside-`<input>` test | settled |
| T1–T8, T10–T14 | Tasks 1–5 | covered |
| T9 yjs-produced bytes read by pycrdt | declared under *What no test covers* — journey only | settled (minor below) |
| R1 frame limit | dec 10 | partly — finding 3 |
| R2 seq race | dec 11 | settled |
| R3 fold on every join | dec 12/14; serialize test | settled |
| R4 preview CORS | not addressed | **missing — finding 1** |
| R5 echo | Task 10, "never echoed" test | settled |
| R8 BDD truncation | verified: `TRUNCATE … CASCADE` in `tests/bdd/conftest.py:235` and `testkit/db.py:27` reaches FK children | settled |
| R9 ASGI entrypoint | Task 8 `asgi_factory`, Dockerfile CMD | settled |

## Findings

### 1. The chart gives Canvas no CORS list, so the canvas socket is refused on every deployed preview — critical
**Where:** Task 9 and the file map (no `templates/canvas/configmap.yaml` row); Global constraints. **Checked:**
`charts/collabhub/templates/messaging/configmap.yaml:22` renders `CORS_ALLOWED_ORIGINS` from the required
`origin`; `templates/canvas/configmap.yaml` renders only `components.canvas.env`, which has no CORS key
(`values.yaml:149-162`); ADR 261015 lines 25–28: Traefik reports `X-Forwarded-Proto: http`/`ws` even over
https, so the empty-list predicate (`shared/cors.py:90-104`) rebuilds `http://host` and refuses an
`https://` origin; Conventions §6 (line 331–333): "`charts/collabhub` always sets one … so it is no longer the
deployed path".
Canvas's REST needed no CORS (same origin, no middleware), so nothing broke in gh-12. The socket is the first
Canvas surface that engine.io checks. On the https preview every canvas handshake is refused: no check in
*Acceptance* can pass, and no RED test catches it — the Compose test stack sets the list explicitly
(`docker-compose.test.yml:106`). **Settle:** the Canvas ConfigMap gets `CORS_ALLOWED_ORIGINS` from `origin`, as
Messaging's does, with a chart test in `test_canvas_chart.py` (RED, Task 2), and the ingress/ConfigMap comments
say why.

### 2. `FOR UPDATE` on `documents` blocks every append, so the concurrent-append test hangs — major
**Where:** decision 12 ("Appends take no lock, so they never wait for a fold"); Task 2
`test_an_update_appended_during_a_fold_is_kept_for_the_next`; Task 7. **Checked:** the migration the plan gives
(`document_updates.document_id` → `documents.id` FK); PostgreSQL's FK check takes `FOR KEY SHARE` on the
referenced row, and `FOR KEY SHARE` conflicts with `FOR UPDATE` (row-level lock table) — from the documented
behaviour, not run here.
An insert into `document_updates` for a design waits while a fold holds `FOR UPDATE` on that design's
`documents` row. The test, as sequenced — session 1 `lock_and_read`, session 2 appends **and commits**, then
session 1 `write_fold` — awaits session 2's commit while session 2 waits on session 1's lock, so it never
finishes. In the app, every sender's ack waits on any fold of that design. The issue's own rule ("an update
appended meanwhile is left in the log") is still kept, but by a lock the plan says isn't there. **Settle:** a
lock that serializes folds without blocking key-share (`FOR NO KEY UPDATE`, which the `updated_at` UPDATE takes
anyway, or an advisory lock), with decision 12's reason corrected; or keep `FOR UPDATE`, say appends wait, and
restructure the test so the append runs concurrently and lands after the fold.

### 3. An update over 2 MiB still closes the socket — no error ack, and the client resends it forever — major
**Where:** decision 10; Task 2 refusal tests; Task 13's "paste a 2 MB string". **Checked:**
`engineio/async_socket.py:155-158` raises `ValueError('packet is too large')` on a frame above
`max_http_buffer_size`, and `:242-263` then closes the connection (`TRANSPORT_CLOSE`) — no handler runs.
Raising the limit to `2 * MAX_UPDATE_BYTES` moves the cliff, it doesn't remove it. Req 12 says *any* update over
1 MB is refused with an error ack; a 3 MB paste into the text box (one line, dec 22) gives no ack, the client
reconnects, the handshake's diff carries the same edit, and the loop never ends — decision 10's own stated
failure. The manual 2 MB check sits just under 2,097,152 bytes and would not show it. **Settle:** a rule that
holds for every size — e.g. the provider refuses locally (resets with the same notice) before sending anything
over the limit, and/or a frame limit tied to something the client can't exceed — and a test that pins it above
the frame limit (Vitest for a client check; integration for a server-side one).

### 4. Delete, Backspace and Escape are listened for on the editor root, which has no focus after a canvas click — major
**Where:** Task 11 "Keys on the editor root's `keydown`"; Task 4 editor tests. **Checked:** the plan's markup
gives the root and the `canvas-stage` container no `tabIndex`; Konva's stage container is a plain `<div>`, and
clicking a non-focusable element leaves `document.activeElement` on `body`, so the key event never passes the
root. Selecting from a layers row works (focus stays on the button); selecting a shape on the canvas, or Escape
mid-drag, does not. Vitest's `fireEvent.keyDown` on the root would pass either way, and the journey never presses
a key. **Settle:** say where keys are listened (document with the `inField` rule, or a focusable root that takes
focus on a stage pointer-down), and have the editor test deliver the key where a browser would — to
`document.activeElement` after a stage `onSelect`/`onDrawStart`, not to the root.

### 5. An edit made after the handshake's diff and before the join ack has no rule — major
**Where:** decision 18 ("Only after the join ack"); Correction 2 (`sync_step1` arrives before the ack); Task 3
"nothing sent before the join ack (then the handshake carries it)". **Checked:** the plan's own server order
(Task 2: emit `sync_step1` → return the ack) and `FakeSocket.send` (acks on a microtask).
With the real order, the client answers `sync_step1` (computing its diff) before the ack arrives. A local
transaction between the two is in neither: not in the diff, and — if "only after the ack" drops it — never sent
until the next reconnect, so peers never see it and a reload loses it, though the user saw it drawn. The test
named for this assumes the opposite order. **Settle:** a rule for that window (e.g. local updates before the ack
are held and flushed in the first window after it; duplicates are harmless), and a canvasSync test that edits
between `sync_step1` and the ack and sees it sent.

## Left for later stages

- **Minor — yjs↔pycrdt v1 interop is proven only by the journey.** The issue's assumption asks for a proof; a
  committed fixture of bytes made by `yjs` and read by `canvas.crdt` in a unit test would prove it two layers
  down. The plan declares the gap, so this is the test pair's option, not a block.
- **Minor — decision 19:** `Y.encodeStateAsUpdate(doc, sv)` carries the whole delete set, so once a doc holds
  any delete, every handshake sends a `sync_update` and appends one row. Harmless (idempotent, folded on the next
  join); worth a line in the provider's header so a reviewer doesn't chase it.
- **Minor — decision 13:** a fold that raises after the append has committed gives the sender a 500 ack for a
  stored update. The SPA only acts on 413, so harmless; say so in the handler.
- **Minor — E14:** whether `data-joined-document` clears during a refusal's rejoin isn't said; pick one in code.
- **Minor — workspace switch:** the issue's Paths row says "`leave_document`, and the `Y.Doc` is destroyed";
  `App.designs.test.tsx` asserts only the close. The hook's unmount test covers both; an assertion on the switch
  itself would match the issue's wording.
- **Minor — `connectCanvas`'s `path`/namespace/transports** are proven only by the journey (the module is mocked
  everywhere). Fine, but worth naming under *What no test covers*.

## Checked and sound

- Base commit: header `31c3e75` is HEAD's parent (`git log`: `2aa7b8d` is the plan-writer's commit on it).
- Correction 3: `values.yaml:138` already `replicaCount: 2`; `values-k3d.yaml:39` is 1.
- engine.io claims: default 1,000,000 (`base_server.py:36`), `engineio_path` normalised to `/canvas/socket.io/`
  (`async_drivers/asgi.py:51-56`, socketio `asgi.py:44-46`), `transports` (`base_server.py:111`),
  `AsyncRedisManager` connects lazily (`async_redis_manager.py:65-76, 127, 148`).
- Binary over the backplane: `async_pubsub_manager.py:87-90` base64-encodes attachments, so `bytes` relay across pods.
- Ripple: `test_canvas_chart.py:81` (`not …startswith("/canvas")`) and `DesignView.test.tsx:56` exist and are RED
  work; Dockerfile CMD is the only `canvas.main:app_factory` caller; the moved helpers have one importer
  (`realtime_writes.py:62`) and need no socketio in `shared`; no OpenAPI change.
- Expected reds: whole-file `ImportError` only where every test needs the name; `build_asgi_app` imported inside
  its test; `pycrdt` inside helpers; the `vi.mock` of a not-yet-existing path checked before relying on it.
- Guards prove their positives (relay anchored on Hopper; not-joined send paired with the joined send; refusal
  anchored on the next update).
- Journey ends on server state (Ada's reload; Ada's panel in the offline scenario).
- Workflow: exemplar sections and header, 582 lines, RED 1–5 before GREEN 6–13, *Found while building* empty, no
  committing task, record task, verification names `lint unit integration` and `e2e`; dependency changes are
  GREEN (code-writer may `uv add` / `npm install`).
