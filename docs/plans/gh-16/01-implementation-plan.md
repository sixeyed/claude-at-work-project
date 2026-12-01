# Draw together on a design — implementation plan

> **For agentic workers:** this plan is executed by `scripts/deliver.sh`: the test-writer does every
> RED task, the code-writer every GREEN one. Three project rules override the superpowers skills.
> **Never commit** — every task ends with the worktree dirty. **Red first** — no production code
> until the test-reviewer has approved the failing tests. **Plans live in `docs/plans/`.**

**Goal:** Everyone with a design open draws rectangles, ellipses and text on it together, sees each
other's changes within 2 s, and keeps every acknowledged change across reloads, drops and restarts.

**Architecture:** The SPA owns one `Y.Doc` per open design and a small provider that speaks the
`/canvas` Socket.IO protocol (path `/canvas/socket.io`) to Canvas. Canvas treats updates as opaque
bytes on the wire: it appends each to `document_updates`, relays it over R2 (`channel="canvas"`),
then acks. `pycrdt` is used only to fold the log into `document_state` (at 200 rows, and on a join
that finds a log) and to answer `sync_step1`. Konva draws; everything Konva doesn't need is a pure
function or a DOM component, so it is testable below the browser.

**Tech Stack:** Python 3.12, FastAPI, python-socketio 5.16, `pycrdt`, SQLAlchemy 2 async, Alembic,
pytest + testcontainers · React 19, `yjs`, `konva` + `react-konva`, TanStack Query, Vitest ·
pytest-bdd + Playwright · Helm.

**Issue:** `docs/plans/gh-16/00-issue.md` — read it first; this plan does not repeat it.

**Worktree:** `/home/runner/work/claude-at-work-project/caw-gh-16`, branch `feature/gh-16`, from
`main` at `31c3e75` (gh-12 merged: `documents`, `/d/:documentId`, Canvas's Alembic and OpenAPI).

## Decisions

Decided by the issue:

| # | Question | Answer |
|---|---|---|
| 1 | Scope | Req 1–15; *Not in this issue* stays out |
| 2 | Storage, server-side Yjs, renderer | D10, D11, D21 → 🟢: snapshot + append log, `pycrdt`, Konva via `react-konva`. D11 and D21 are 🔴 in the register today; the issue's *Decided already* is a person's answer to them, so this slice records it and does not invent it |
| 3 | Snapshot triggers | 200 rows (checked on each append) and join-with-a-log only. No timer, no last-editor trigger, no R1 cache; `CANVAS_SNAPSHOT_INTERVAL_SECONDS` removed |
| 4 | Text | A plain string, written once per edit; last commit wins. Single selection |
| 5 | Socket path | `/canvas/socket.io`, namespace `/canvas`, backplane `channel="canvas"` — a new register entry (see Corrections: **D50**, not D47) |
| 6 | Who may join | Any member, any design in their workspace (D49); missing and foreign are the same 404 |

Taken in this plan — each needs the plan-reviewer's yes or no:

| # | Question | Answer | Why, and the alternative |
|---|---|---|---|
| 7 | How "1 MB" is counted — **assumed** | `MAX_UPDATE_BYTES = 1_048_576`; an update of exactly that is accepted, one byte more refused | The issue says "1 MB". A binary MiB is how the other byte limits here are written (`CANVAS_MAX_DOC_BYTES` = 25 MiB). Changing to 1,000,000 is one constant and two test literals |
| 8 | The refusal's status | `413`, detail `"That change is too large."` | The issue leaves it to the plan. 413 is what a REST upload of the same would get; 400 would say the bytes were malformed, which is decision 9's case |
| 9 | A payload that isn't a Yjs update | `400` `"That is not a Yjs update."`, nothing stored or relayed — checked by decoding it into a throwaway `pycrdt.Doc` | Not in the issue. One undecodable row in the log would make every later fold, and so every join, fail for that design forever. The alternative (store anything) is a durability bug |
| 10 | An update too large for any frame | Two parts. **The provider never sends bytes over `MAX_UPDATE_BYTES`** — a merged window or a handshake diff over it is dropped unsent and treated exactly as a 413 ack (`onRefused`: reset, rejoin, notice). **The server** sets `max_http_buffer_size = 2 * MAX_UPDATE_BYTES`, so every update the provider may send, with its framing, reaches the handler | engine.io **closes the socket** on a frame over its limit, before any handler runs (`engineio/async_socket.py:155-158, 242-263`; default 1,000,000 at `base_server.py:36`). Raising the limit only moves that cliff: a 3 MB paste would drop the socket, the handshake would resend it, forever. With the client check, the SPA never reaches the cliff at any size. The limit is written twice (`canvas.rules` and `canvasSync.ts`): the server's is the rule, the client's a pre-check to keep the socket; both are tested on the same boundary and doc 03 §3.2 names the number. A non-SPA client sending over 2 MiB is still disconnected — that is engine.io's answer, not a loop, since nothing resends it |
| 11 | How `seq` is allocated | `seq bigint GENERATED ALWAYS AS IDENTITY`, one sequence for all designs; PK `(document_id, seq)` as doc 03 §4 | `max(seq)+1` races between pods, or needs the document lock on every append. Yjs updates commute, so a gap or a commit out of `seq` order is harmless |
| 12 | How the fold is locked | `SELECT … FROM documents WHERE id = … FOR NO KEY UPDATE` — SQLAlchemy `.with_for_update(key_share=True)` (`sqlalchemy/dialects/postgresql/base.py:2181-2182`) — in the fold's transaction; delete **exactly the seqs read** (`seq = ANY(:seqs)`); `updated_at = clock_timestamp()` | The issue offers a row or an advisory lock. An append's FK check takes `FOR KEY SHARE` on the `documents` row, which `FOR UPDATE` blocks and `FOR NO KEY UPDATE` does not. So folds serialize with each other (and with `rename_document`'s `UPDATE`, which takes the same lock), and **appends never wait for a fold**. `FOR UPDATE` would hold every sender's ack behind any fold of that design |
| 13 | When the 200-row fold runs | Inline in `sync_update`, **after** the relay and before the ack | Peers never wait for it; only the sender's ack does, once per 200 updates. A background task would make "the second finds nothing" untestable without sleeps. A fold that raises after the append committed gives the sender a 500 ack for a stored update; the SPA acts only on 413, so that is harmless — the handler's comment says so |
| 14 | Order inside `join_document` | authorize → enter `doc:` and `presence:` → fold if the log has rows → read state → emit `sync_step1` → return the ack | python-socketio sends an ack when the handler returns, so `sync_step1` reaches the client **before** the ack (see Corrections). The provider never depends on that order |
| 15 | Sending only to joined rooms | `sync_step1`/`sync_update` from a connection not in `doc:{id}` get the same 404 as a foreign design | Otherwise any connection could write to any design id it guessed (Conventions §5.4) |
| 16 | Socket ack helpers | `_acked`, `_ok`, `_problem`, `_token_from` move from `messaging/realtime.py` to a new `shared/realtime.py`; Messaging keeps its private names as imports | A rule a family shares lives in one function. The alternative, a copy in Canvas, drifts. `realtime_writes.py` imports them from `messaging.realtime` and needs no change |
| 17 | The canvas socket's lifetime | Opened by the open design (`useCanvasDoc`), keyed on the access token; closed on leaving `/d/:id` | Doc 06 §5.1 says "created lazily". A socket in `ChatLayout` would sit open on every chat screen for nothing |
| 18 | When the provider sends local edits | Every local update, at any time, goes into `pending`. The first update in an empty `pending` opens a 50 ms window; when it closes, `Y.mergeUpdates(pending)` is sent **if joined**. A window that closes before the join ack keeps `pending`, and the ack sends it at once. A disconnect clears `pending` (the handshake's diff covers it) | The issue's timing. The server emits `sync_step1` before its ack (Correction 2), so the client's diff is computed before the ack: an edit between the two is in no diff, and a rule of "drop until joined" would lose it. An edit both in a diff and in `pending` is sent twice; Yjs ignores the duplicate |
| 19 | When the handshake sends a diff | Always, unless `Y.decodeUpdate(diff)` has no structs **and** an empty delete set | A deletion advances no state vector, so comparing vectors would lose an offline delete. Once a doc holds any delete, every handshake therefore sends a `sync_update` and appends a row — harmless (idempotent; folded on the next join); the provider's header says so |
| 20 | A rect or ellipse being drawn — **assumed** | Held as a `draft` box in the editor and written as one `createShape` on pointer-up; under 2 canvas units in either dimension creates nothing | Req 1's Escape cancels the shape, which is simplest when nothing was written yet. The draft is a gesture, not document content (Req 3). Writing on pointer-down would put half-drawn shapes on every screen |
| 21 | Placing text — **assumed** | A click opens the text box; the shape is created by the commit (Enter or blur) if the text is non-empty; Escape cancels. Editing an existing text to empty keeps the shape with `""` | Req 4 writes text once, so creation is that write too. Deleting an emptied shape would be a second, silent delete. One branch to change either way |
| 22 | Text box keys — **assumed** | Enter commits, so text is one line; Escape cancels the edit | Req 4 names Enter as a commit. Shift+Enter for a newline is one branch to add |
| 23 | Layers panel order — **assumed** | First row = the shape painted last (frontmost), i.e. the exact reverse of paint order | "Top to bottom in paint order" reads as top-most shape first, as every design tool lists layers. Reversing is one call and one test |
| 24 | `z` for a new shape — **assumed** | One above the highest `z` of **every** entry in `shapes`, unknown types included; `0` in an empty doc | Req 3 leaves unknown shapes untouched; counting them keeps a newer client's shape from being painted over by accident |
| 25 | "First 30 characters" — **assumed** | 30 code points (`Array.from`), as `canvas.rules.NAME_MAX` counts | An emoji is one character to a user. UTF-16 units would split it |
| 26 | Palette and defaults | Ink `#1e1e1e`, Grey `#868e96`, Red `#e03131`, Orange `#f08c00`, Yellow `#fcc419`, Green `#2f9e44`, Blue `#1971c2`, Violet `#9c36b5`. New rect/ellipse fill Blue, text fill Ink, stroke Ink, rotation 0; a new text box is 200 × 24 | The issue leaves the colours to the plan |
| 27 | Offline banner and notice — **assumed** | The banner shows while `status` is `disconnected` (not while first connecting). The too-large notice stays until its **Dismiss** button. A refusal clears `joinedDocumentId` until the fresh doc's join is acked | The issue gives the texts, not their lifetimes. Either is one condition |
| 31 | Where editing keys are heard — **assumed** | A `keydown` listener on `document`, added by `DesignEditor` while mounted; `inField` is true when the event target is an `input`, `textarea`, `select` or `contenteditable` anywhere on the page | Konva's container is a plain `<div>`: after a click on the canvas focus stays on `body`, so a listener on the editor root never hears Delete or Escape. The alternative, a focusable root that grabs focus on stage pointer-down, steals focus from the title field mid-rename. One effect either way |
| 32 | Canvas's CORS list in the chart | The Canvas ConfigMap sets `CORS_ALLOWED_ORIGINS` to `[origin]`, exactly as Messaging's | Conventions §6 and ADR 261015: Traefik reports `X-Forwarded-Proto: http`/`ws` behind https, so an empty list makes engine.io rebuild `http://host` and refuse the browser's `https://` origin. Canvas's REST never needed it; its socket does |
| 28 | How Vitest meets Konva | Never. `CanvasStage.tsx` is the only importer of `konva`/`react-konva`, and `src/test/setup.ts` mocks it for every test with a stub that records its props; Konva itself is proven by the journey | The issue leaves it to the plan. jsdom has no canvas, and a canvas mock would test the mock |
| 29 | Shape ids | A 15-line `uuidv7()` in `src/lib/uuid7.ts` | The issue says UUID v7. `crypto.randomUUID()` is v4, and a dependency for one function is more to pin than to write |
| 30 | The register | D10, D11, D21 → 🟢; **D50** new, 🟢; ADRs for D11 and D50 | As the issue's *Record*, renumbered |

Nothing here builds on a 🔴 entry. **D12** (index canvas content) and **D19** (export renderer) are
nearest: nothing indexes, exports or renders a design server-side; `pycrdt` only folds bytes.

## Corrections to the issue

1. **D47 is taken** — gh-8's message-actions menu. The socket-path entry is **D50**, the next free ID.
   Every "D47" in the issue's *Decided already* and *Record* means D50 here.
2. **`sync_step1` arrives before the join ack**, not after it as *Timing* draws (`t2`): the ack is the
   handler's return value. The gap rule holds (rooms entered first, decision 14); decision 18 covers the client.
3. **`charts/collabhub/values.yaml` already runs Canvas at 2 replicas.** Only `values-k3d.yaml` (1) changes.

## Test approach — recommendation to the test pair

**TDD, with one two-scenario journey on top** — the issue asks for exactly that journey. Almost
every rule here is a pure function (the shape operations, the view, the keys, the layer labels), a
provider against `FakeSocket` with a real `Y.Doc`, or Canvas's protocol and SQL against real
containers. The browser proves only what nothing lower can: Konva receives a mouse drag, a Yjs update
from a browser folds in `pycrdt` and comes back after a reload, and a dropped network recovers.

| Behaviour | Layer | File |
|---|---|---|
| Ada draws, Grace sees and recolours, Ada's reload keeps it; offline drawing reaches Ada | **BDD** | `tests/bdd/features/canvas.feature` |
| Size limit, fold threshold, rooms, settings, backplane channel; `pycrdt` fold, diff, validation; shared ack helpers | unit | `canvas/tests/unit/test_sync_rules.py`, `test_crdt.py`, `test_settings.py`; `shared/tests/unit/test_realtime.py` |
| The protocol: handshake, ack after append, relay, 404/400/413, two pods, restart, path | integration | `canvas/tests/integration/test_sync.py` |
| Folds: threshold, join, concurrent append, concurrent folds, `updated_at` and the list | integration | `canvas/tests/integration/test_snapshots.py`, `test_migrations.py` |
| Ingress prefix, k3d replicas, ping vars | unit (chart) | `testkit/tests/unit/test_canvas_chart.py` |
| Shape ops, paint order, labels, concurrency; view; keys; uuid7 | Vitest | `shapes.test.ts`, `view.test.ts`, `keys.test.ts`, `lib/uuid7.test.ts` |
| The provider; the hook's lifecycle | Vitest | `canvasSync.test.ts`, `useCanvasDoc.test.tsx` |
| Layers panel; the editor; leaving and switching through `App` | Vitest | `LayersPanel.test.tsx`, `DesignEditor.test.tsx`, `DesignView.test.tsx`, `App.designs.test.tsx` |

**What no test covers:** Konva's hit-testing, `Transformer` handles and drag rendering below the
journey — the journey drives one drag and the palette, not a move or a resize; those are proven as
the operations Konva's callbacks call. That `yjs` and `pycrdt` share the v1 format is proven only by
the journey's reload (a browser's updates folded by `pycrdt` and served back); the integration tests
use `pycrdt` clients on both ends. `connectCanvas`'s URL, `path` and transports (the module is mocked
in every Vitest test) — proven by the journey. That engine.io disconnects a non-SPA client's frame
over 2 MiB (decision 10) is engine.io's behaviour, not tested. The Compose ping override and the `.env.example` lines are config,
read by the reviewer.

**Baseline** (`docs/test-report.md` at `6857d520d620-dirty`): unit 2206, integration 653, e2e 28 — "N or more".

**Dependencies are GREEN's** (Task 6): the test-writer may not change `package.json`, `uv.lock` or a
`pyproject.toml`. So `yjs` and `pycrdt` are absent at red, and every new file that needs them fails to
load. That is the right red only for **new** files; no existing file imports either.

## Global constraints

- Workspace from the token's `wsp` only (CH001). A missing, foreign or malformed design id, and a
  design this connection hasn't joined, are the same ack `{ok: false, problem: {status: 404, detail:
  "No such design."}}` — never a 403 (CH004).
- `verify_user_token(…, sensitive=False)`: the canvas socket is not in Conventions §5.2's set.
- **Append, commit, relay, then ack.** WebSocket only (D30). Backplane on R2 with `channel="canvas"`.
  The chart gives Canvas the explicit `CORS_ALLOWED_ORIGINS` (decision 32); Compose already does.
- `document_state` and `document_updates` reference `documents` (same database); no soft delete on
  either. `update` is a reserved word in Postgres: raw SQL in tests quotes it (`"update"`).
- New env vars `CANVAS_SOCKET_PING_INTERVAL_SECONDS` (25) and `CANVAS_SOCKET_PING_TIMEOUT_SECONDS`
  (20); `CANVAS_SNAPSHOT_INTERVAL_SECONDS` removed everywhere.
- **D24:** no shape in React state or Zustand. Selection, tool, draft, view and status are client
  state in the editor; the `Y.Doc` is the only document.

## File map

Paths shortened from `src/services/canvas/`, `src/frontend/src/` and `features/canvas/`.

| File | Change | Responsibility | Task |
|---|---|---|---|
| `canvas/tests/unit/test_sync_rules.py` · `test_crdt.py` · `test_settings.py` | create | rules, `pycrdt` wrapper, settings, backplane | 1 |
| `shared/tests/unit/test_realtime.py` | create | the moved ack helpers | 1 |
| `canvas/tests/integration/conftest.py` | modify | `serve_canvas`, `yclient`, `make_design` fixtures | 2 |
| `canvas/tests/integration/test_sync.py` · `test_snapshots.py` | create | protocol, folds | 2 |
| `canvas/tests/integration/test_migrations.py` | modify | the log's FK and identity | 2 |
| `testkit/tests/unit/test_canvas_chart.py` | modify | asserts **no** `/canvas` route today — an existing test the change breaks | 2 |
| `test/socket.ts` · `test/setup.ts` · `test/canvasStage.tsx` | modify · modify · create | `fakeConnectCanvas`; the global `CanvasStage` mock | 3 |
| `lib/uuid7.test.ts`, `shapes.test.ts`, `view.test.ts`, `keys.test.ts`, `canvasSync.test.ts`, `useCanvasDoc.test.tsx` | create | the SPA's rules and sync | 3 |
| `LayersPanel.test.tsx`, `DesignEditor.test.tsx` | create | components | 4 |
| `DesignView.test.tsx` | modify | "empty canvas area with no placeholder text" — broken by the change | 4 |
| `App.designs.test.tsx` | modify | leaving and switching, through the real routes | 4 |
| `tests/bdd/features/canvas.feature` · `steps/test_canvas_steps.py` · `steps/conftest.py` · `steps/test_design_steps.py` · `steps/test_realtime_steps.py` · `pages/chat_page.py` | create · create · modify ×3 · modify | the journey; shared steps moved | 5 |
| `canvas/pyproject.toml`, `uv.lock`, `src/frontend/package.json` + lock | modify | `python-socketio>=5.16`, `pycrdt`; `yjs`, `konva`, `react-konva` | 6 |
| `shared/shared/realtime.py` · `shared/__init__.py` · `messaging/messaging/realtime.py` | create · modify · modify | the helpers, moved | 6 |
| `canvas/canvas/settings.py` | modify | ping settings in, interval out | 6 |
| `canvas/canvas/rules.py` · `crdt.py` · `updates.py` · `models.py` · `alembic/versions/0002_document_log.py` | modify · create · create · modify · create | rules, fold, store, tables | 7 |
| `canvas/canvas/realtime.py` · `main.py` · `docker/canvas/Dockerfile` | create · modify · modify | the namespace; `build_asgi_app`; CMD | 8 |
| `charts/collabhub/templates/ingress.yaml` · `values.yaml` · `values-k3d.yaml` · `templates/canvas/configmap.yaml` (CORS) · `templates/canvas/networkpolicy.yaml` (comment) · `docker-compose.test.yml` · `.env.example` | modify | reachable | 9 |
| `lib/uuid7.ts`, `lib/realtime/socket.ts`, `lib/config.ts` (comment), `shapes.ts`, `useShapes.ts`, `view.ts`, `keys.ts`, `stageProps.ts`, `canvasSync.ts`, `useCanvasDoc.ts` | create (socket, config modify) | the SPA's rules and sync | 10 |
| `DesignEditor.tsx`, `Toolbar.tsx`, `FillPalette.tsx`, `LayersPanel.tsx`, `TextEditor.tsx`, `CanvasStage.tsx`, `DesignView.tsx` | create ×6 · modify | the editor | 11 |
| doc 03, doc 06, conventions §6, register, two ADRs, `ch06/gherkin/00-scenario-vocabulary.md` | modify · create | the record | 12 |

Unchanged: `tests/bdd/conftest.py` and the integration `TABLES` (`TRUNCATE documents … CASCADE` reaches
both new tables); OpenAPI (no REST change); the NetworkPolicy's rules (R2 egress and ingress allowed).

## How this plan runs

| Phase | Tasks | Who | Ends with |
|---|---|---|---|
| **RED** | 1–5 | test-writer | failing unit, integration, chart, Vitest and BDD tests, each for the reason given — **test-reviewer gate** |
| GREEN — Canvas | 6–9 | code-writer | Tasks 1–2 pass |
| GREEN — SPA | 10–11 | code-writer | Tasks 3–4 pass; `tsc` clean |
| Finish | 12–13 | code-writer | the record; verification, where the journey first runs |

---

## Task 1: Canvas rules, the fold, settings, shared helpers (RED)

**Interfaces** — `canvas.rules` (added): `MAX_UPDATE_BYTES = 1_048_576`; `update_too_large(update:
bytes) -> bool` (`len > MAX`); `should_fold(log_rows: int, every: int) -> bool` (`>= every`);
`doc_room(id) -> "doc:{id}"`, `presence_room(id) -> "presence:{id}"`.
`canvas.crdt`: `Folded(state: bytes, state_vector: bytes)` (frozen dataclass); `fold(state: bytes |
None, updates: Sequence[bytes]) -> Folded`; `state_vector(state, updates) -> bytes`; `diff(state,
updates, client_state_vector: bytes) -> bytes`; `is_update(data: object) -> bool`.
`canvas.realtime`: `NAMESPACE = "/canvas"`, `BACKPLANE_CHANNEL = "canvas"`, `SOCKETIO_PATH =
"canvas/socket.io"`, `MAX_FRAME_BYTES = 2 * MAX_UPDATE_BYTES`, `build_server(context) ->
socketio.AsyncServer`, `RealtimeContext(settings, sessions, security)`.
`shared.realtime`: `acked(handler)`, `ok_ack(data=None)`, `problem_ack(exc)`,
`handshake_token(environ, auth) -> str | None` — the bodies of Messaging's `_acked`, `_ok`,
`_problem`, `_token_from`, unchanged.

| Test (file) | Proves | Expected red |
|---|---|---|
| `test_an_update_of_exactly_the_limit_is_accepted` · `…one_byte_over_is_too_large` (`test_sync_rules.py`) | the boundary, both sides, with literals `1_048_576` / `1_048_577` | `ImportError: cannot import name 'MAX_UPDATE_BYTES'` — whole file; every test needs it |
| `test_the_log_folds_at_the_threshold_not_before` | `should_fold(199, 200)` false, `(200, 200)` and `(201, 200)` true | same |
| `test_rooms_are_named_for_the_design` | `doc:`/`presence:` names | same |
| `test_folding_keeps_every_update` (`test_crdt.py`) | two `pycrdt` client docs' updates, folded onto a prior state, give a doc holding all three edits | `ModuleNotFoundError: canvas.crdt` — whole file |
| `test_the_state_vector_is_the_folded_docs` | `state_vector` equals a doc with all updates applied | same |
| `test_the_diff_holds_only_what_the_client_lacks` | a client with update 1 gets update 2 and not 1 (apply to its doc: both present; diff alone onto an empty doc: only 2's key) | same |
| `test_garbage_is_not_an_update` · `test_a_string_is_not_an_update` · `test_a_real_update_is_one` | `is_update` both ways | same |
| `test_ping_defaults_are_python_socketios` (`test_settings.py`) | `canvas_socket_ping_interval_seconds == 25`, `…timeout… == 20` | `AttributeError` |
| `test_the_snapshot_interval_setting_is_gone` | `not hasattr(Settings(...), "canvas_snapshot_interval_seconds")` | `AssertionError` (it exists) |
| `test_the_backplane_is_canvass_own` (`test_settings.py`) | `asgi = build_asgi_app(settings)`: `asgi.engineio_path == "/canvas/socket.io/"`; `asgi.engineio_server.manager.channel == "canvas"`; `….eio.max_http_buffer_size == 2_097_152`; `….eio.transports == ["websocket"]` (attributes at `engineio/async_drivers/asgi.py:49-56`, `engineio/base_server.py:49, 111`). No network: `AsyncRedisManager` connects only on publish or listen (`socketio/async_redis_manager.py:65, 127, 148`) | `ImportError: cannot import name 'build_asgi_app'` inside the test (import it there, not at the top, so the settings tests run) |
| `test_a_problem_becomes_an_error_ack` · `test_anything_else_becomes_a_500_ack` · `test_the_token_comes_from_auth_then_the_query` (`shared/tests/unit/test_realtime.py`) | the moved helpers | `ModuleNotFoundError: shared.realtime` |

Build `Settings` as `canvas/tests/unit/test_app.py` does. `pycrdt` is imported inside test helpers,
never at module top, so the red names `canvas.crdt` — the module GREEN creates — not the library.

## Task 2: The protocol, the folds and the chart (RED)

**Wire contract** — namespace `/canvas`, `socketio_path="canvas/socket.io"`. Binary arguments are
`bytes` in Python and `ArrayBuffer` in the browser. A Python client sends two arguments as a tuple:
`client.call("sync_update", (document_id, update))`.

```
connect          auth {token} | ?access_token=        refused: connect_error with the Problem detail
join_document(id)                 → {ok: true, data: {role: "owner"|"editor"}} | 404
    order: authorize → enter doc:{id}, presence:{id} → fold if log rows → read state
           → emit sync_step1(serverStateVector) to this sid → return the ack
sync_step1(id, stateVector)       → {ok: true}; emits sync_step2(diff) to this sid | 404 | 400
sync_update(id, update)           → {ok: true} after the append commits | 404 | 413 | 400
    order: joined? → size → decodes? → append + commit → emit update(bytes) to doc:{id}
           skipping the sender → fold if should_fold → return the ack
leave_document(id)                → {ok: true}; leaves both rooms
server → client:  sync_step1(bytes) · sync_step2(bytes) · update(bytes)
```

**Store** — `canvas.updates`: `append_update(session, document_id, update) -> int` (commits, returns
`seq`); `log_size(session, document_id) -> int`; `load_state(session, document_id) -> tuple[bytes |
None, list[bytes]]` (snapshot, log in `seq` order); `lock_and_read(session, document_id) ->
tuple[bytes | None, list[LogRow]]` (`FOR NO KEY UPDATE` on the live `documents` row, decision 12; no commit);
`write_fold(session, document_id, folded, seqs) -> None` (upserts `document_state`, `update_seq +=
len(seqs)`, deletes exactly `seqs`, sets `documents.updated_at = clock_timestamp()`; no commit);
`fold_document(session, document_id) -> bool` (the three in one transaction; `False` and no write when
the log is empty).

**Fixtures** (`conftest.py`, importing `canvas.*` and `pycrdt` inside the fixture as today):
`serve_canvas(**overrides)` — an async context manager serving `build_asgi_app` on a fresh uvicorn
via `testkit.apps.serve`, so a test can run two at once or stop one; `canvas_url` — one of them;
`yclient(url, headers)` — an `AsyncSimpleClient` on the path and namespace with a `pycrdt.Doc`, and
helpers `join(id)`, `handshake(id)` (answer `sync_step1`, apply `sync_step2`), `edit(key, value) ->
bytes` (the update for one map write: state vector before, `get_update(sv)` after); `make_design(url,
headers) -> id` over REST through the served app.

`test_sync.py` — every expected red is a **setup error**: `ImportError: cannot import name
'build_asgi_app' from 'canvas.main'` (or `pycrdt`), both GREEN's.

| Test | Proves |
|---|---|
| `test_the_socket_is_served_at_canvas_socket_io` · `test_the_default_socket_io_path_is_not_canvass` | Req 15: connects on the path; `/socket.io/` falls through to FastAPI's 404 |
| `test_no_token_is_refused` · `test_polling_is_refused` | handshake; D30 |
| `test_joining_acks_the_role` | creator `owner`, Grace `editor`; `sync_step1` received |
| `test_a_missing_a_foreign_and_a_malformed_design_ack_the_same_404` | Req 13; asserts the Problem `detail`, so a missing handler can't pass it |
| `test_sending_to_a_design_you_have_not_joined_is_404_and_stores_nothing` | decision 15: Grace joins design A and sends to B; `document_updates` for B is empty, while her send to A is stored |
| `test_the_handshake_gives_each_side_what_it_lacks` | first joiner after log rows inserted directly (no `document_state`): `sync_step2` applied to her doc holds them; her own edit, sent as `sync_update`, is stored |
| `test_the_ack_waits_for_the_append` | the test holds `LOCK TABLE document_updates IN EXCLUSIVE MODE`; with `socketio.AsyncClient` and a callback: no ack and no relay to Grace within 1 s; after release, the ack arrives and the row exists |
| `test_an_update_reaches_others_not_the_sender` | Grace receives `update` with the same bytes; anchored: after Hopper (a third client, same pod as Ada) receives it, Ada's `receive(timeout=1)` times out |
| `test_a_second_tab_of_the_same_user_is_a_peer` | two connections with Ada's token |
| `test_a_joiner_is_in_the_room_before_the_state_is_read` | the test holds `LOCK TABLE document_state IN ACCESS EXCLUSIVE MODE` while Grace joins (empty log); Ada sends; Grace receives `update` while her join is still pending; released, the join acks |
| `test_peers_on_two_pods_see_each_other` | Req 8: two `serve_canvas` on one R2; Ada on one, Grace on the other, `update` within 2 s |
| `test_every_change_survives_a_restart` | Req 9: acked edits, the server stopped, a new one served; a fresh joiner's handshake holds them all |
| `test_an_update_over_the_limit_is_refused` | Req 12: a valid `pycrdt` update > 1,048,576 bytes → 413 with the detail; no row; anchored: the next small update is the first thing Grace receives |
| `test_a_large_update_under_the_limit_is_accepted` | decision 10: a valid update with `1_000_000 < len ≤ 1_048_576` (asserted in the test) is acked and stored — the default engine.io limit would close the socket |
| `test_a_payload_that_is_not_an_update_is_refused` | decision 9: garbage bytes and a string → 400; no row; Grace receives nothing (anchored as above) |
| `test_leaving_stops_the_relay` | after `leave_document`, Grace gets nothing; anchored by Hopper |

`test_snapshots.py` — expected red: setup error as above, or `ModuleNotFoundError: canvas.updates`
inside the test for the store-level ones.

| Test | Proves |
|---|---|
| `test_the_log_folds_at_the_threshold` | `serve_canvas(canvas_snapshot_every_updates=3)`: after 2 acks, 2 rows and no state; after the 3rd, no rows, a state, `update_seq == 3` |
| `test_a_join_folds_a_log` · `test_a_join_with_no_log_changes_nothing` | Req 10; `updated_at` moves on the first, not on the second |
| `test_an_append_does_not_touch_updated_at` | `updated_at` unchanged by 2 acked updates |
| `test_an_update_appended_during_a_fold_is_kept_for_the_next` | `lock_and_read` in session 1 reads rows 1–3; session 2's `append_update` of row 4, wrapped in `asyncio.wait_for(…, 5)`, commits **while session 1 still holds its lock**; `write_fold` + commit; row 4 remains, the state holds 1–3 and not 4; a later `fold_document` takes 4. A delete-all build loses row 4; a `FOR UPDATE` build fails on the `TimeoutError` (the append's FK check waits for the lock) instead of hanging |
| `test_two_folds_at_once_fold_once` | `asyncio.gather` of two `fold_document` on separate sessions → `{True, False}`, `update_seq == 3`, log empty |
| `test_a_fold_moves_the_design_up_the_list` | A made before B; edit A, join A (fold); `GET /api/v1/documents` lists A first |

`test_migrations.py`: `test_a_log_row_needs_its_design` (FK `IntegrityError`) and
`test_seq_is_generated` (two inserts without `seq` get increasing values) — red: `ProgrammingError`,
relation `document_updates` does not exist.

`testkit/tests/unit/test_canvas_chart.py`: replace the last line of
`test_the_ingress_routes_documents_to_canvas` (`not … startswith("/canvas")`) with a new
`test_the_ingress_routes_the_canvas_socket` — exactly one `/canvas/socket.io` Prefix path to
`collabhub-canvas`, and `/socket.io` still Messaging's. Add `test_k3d_runs_two_canvas_pods`
(`templates/canvas/deployment.yaml`, `replicas == 2`) and `test_the_canvas_ping_is_configured`
(ConfigMap has both ping keys, no `CANVAS_SNAPSHOT_INTERVAL_SECONDS`), and
`test_the_canvas_socket_checks_the_configured_origin` (decision 32: the ConfigMap's
`CORS_ALLOWED_ORIGINS == '["http://a.localhost"]'`, the `origin` `_render` already sets; an empty
list, the deployed failure, fails it too). Red: `AssertionError` on each, `KeyError: 'CORS_ALLOWED_ORIGINS'` on the last.

## Task 3: The SPA's rules and sync (RED)

**Interfaces** (`features/canvas/`):

```ts
// shapes.ts
export type ShapeType = 'rect' | 'ellipse' | 'text'
export interface Box { x: number; y: number; width: number; height: number }
export interface Shape extends Box { id: string; type: ShapeType; rotation: number; fill: string; stroke: string; text?: string; z: number }
export const PALETTE: readonly { name: string; hex: string }[]   // decision 26, exactly 8, in that order
export const MIN_DRAW = 2
export function shapesMap(doc: Y.Doc): Y.Map<Y.Map<unknown>>     // doc.getMap('shapes')
export function readShapes(doc: Y.Doc): Shape[]                   // known types only, paint order: z asc, then id asc
export function layerOrder(shapes: readonly Shape[]): Shape[]     // exact reverse of paint order
export function layerLabel(shape: Shape): string                  // "Rectangle" | "Ellipse" | `Text: ${first 30 code points}`
export function boxFromDrag(a: Point, b: Point): Box | null       // normalised; null under MIN_DRAW
export function normaliseTransform(raw: Box & { scaleX: number; scaleY: number }): Box
export function createShape(doc: Y.Doc, init: Box & { type: ShapeType; text?: string }): string
export function moveShape(doc, id, x, y): void      // sets fields on the existing Y.Map, never replaces it
export function resizeShape(doc, id, box: Box): void
export function setFill(doc, id, fill): void
export function setText(doc, id, text): void
export function deleteShape(doc, id): void          // each: one doc.transact; a missing id is a no-op
// view.ts
export interface Point { x: number; y: number }
export interface View { x: number; y: number; scale: number }   // screen = canvas × scale + (x, y)
export const MIN_SCALE = 0.25, MAX_SCALE = 4, ZOOM_STEP = 1.1
export interface WheelInput { deltaX: number; deltaY: number; ctrlKey: boolean; metaKey: boolean; pointer: Point }
export function applyWheel(view: View, input: WheelInput): View  // pan by −delta; with ctrl/meta, scale × ZOOM_STEP^(−sign deltaY), clamped, the pointer's canvas point fixed
export function toCanvasPoint(view: View, screen: Point): Point
// keys.ts
export function keyAction(key: string, s: { drawing: boolean; selectedId: string | null; inField: boolean }): 'delete' | 'cancel-draw' | null
// canvasSync.ts
export const SEND_INTERVAL_MS = 50
export const MAX_UPDATE_BYTES = 1_048_576                       // = canvas.rules.MAX_UPDATE_BYTES (decision 10)
export function tooLarge(bytes: Uint8Array): boolean            // byteLength > MAX_UPDATE_BYTES
export interface SyncEvents { onJoined(role: 'owner' | 'editor'): void; onRefused(): void }
export class CanvasSync { constructor(socket: Socket, documentId: string, doc: Y.Doc, events: SyncEvents); destroy(): void }
// useCanvasDoc.ts
export type CanvasStatus = 'connecting' | 'connected' | 'disconnected'
export function useCanvasDoc(accessToken: string, documentId: string, enabled: boolean):
  { doc: Y.Doc; status: CanvasStatus; joinedDocumentId: string | null; notice: string | null; dismissNotice(): void }
// lib/realtime/socket.ts:  connectCanvas(accessToken): Socket
//   io(`${CANVAS_URL}/canvas`, { path: '/canvas/socket.io', auth: { token }, transports: ['websocket'] })
// lib/uuid7.ts:  uuidv7(now?: number): string
```

**Helpers** (test-writer's): `test/socket.ts` gains `fakeConnectCanvas`, `latestCanvasSocket()`
(throws `connectCanvas() has not been called`) and `openedCanvasSockets()`, kept apart from
`fakeConnect` so `latestSocket()` stays Messaging's in `App` tests; `resetSockets` clears both.
`test/setup.ts`'s mock of `../lib/realtime/socket` adds `connectCanvas: fakeConnectCanvas`, and a
second `vi.mock('../features/canvas/CanvasStage', …)` returns `test/canvasStage.tsx`: a
`CanvasStage` that renders nothing and records its props, read with `stageProps()`. **Check first**
that a `vi.mock` of a path that doesn't exist yet leaves the suite loading: run `npm --prefix
src/frontend test -- src/lib/config.test.ts` after editing `setup.ts`. If it doesn't, put the mock in
each new file that mounts the editor instead, and say so in the red report.

Every file here is new, and each fails to load — `Failed to resolve import` of the module under test
or of `yjs`, both GREEN's (Tasks 6, 10). `uuid7.test.ts` imports neither.

| File | Tests (each names the wrong build it fails) |
|---|---|
| `lib/uuid7.test.ts` | version nibble `7` and variant `8–b`; the first 48 bits are `now`; ids from increasing `now` sort increasing |
| `shapes.test.ts` | `createShape` writes every schema field (rotation 0, decision 26's defaults), a v7 id, in **one** transaction (count `afterTransaction`); `z` is 0 in an empty doc and max+1 over gaps (`0, 5 → 6`) **including an unknown `type: 'star'` entry**; `readShapes` skips the unknown entry, and every op leaves it byte-for-byte; paint order by `z` then id — two shapes with equal `z` whose ids sort opposite to insertion; `layerOrder` is its reverse; `layerLabel` at 29, 30 and 31 characters and with an emoji at position 30; `boxFromDrag` up-left normalises, 1.9 units is `null`, 2 is a box; `normaliseTransform` with `scaleX 2, scaleY 0.5` and a negative scale; ops on a missing id write nothing; **with two docs exchanging updates:** a move concurrent with a delete ends deleted on both (fails a `moveShape` that re-sets the shape's map), two concurrent moves converge, two concurrent `setText`s converge to one value |
| `view.test.ts` | pan subtracts both deltas; ctrl and meta each zoom in and out; 0.25 and 4 hold against further zoom, both directions; the canvas point under the pointer is the same before and after a zoom; `toCanvasPoint` inverts the transform at scale ≠ 1 and offset ≠ 0 |
| `keys.test.ts` | Delete and Backspace with a selection → `delete`; each with `inField` → `null`; with no selection → `null`; Escape while drawing → `cancel-draw`, not drawing → `null`; another key → `null` |
| `canvasSync.test.ts` (`FakeSocket`, real `Y.Doc`, `vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })`) | on `connect` emits `join_document(id)`; `onJoined('editor')` from the ack; `sync_step1` handled **before** the ack (the server's real order) and after; on `sync_step1` emits `sync_step1(id, clientSV)` and a `sync_update` of the diff — not when there is nothing, **sent when the only change is an offline delete** (decision 19); `sync_step2` and `update` applied from both `ArrayBuffer` and `Uint8Array`, and never echoed; local edit at 0 → nothing at 49 ms, one `sync_update` at 50; edits at 0, 10, 40 → one send whose bytes rebuild all three on a fresh doc; an edit at 60 → second send at 110; **the window between the diff and the ack** (decision 18): the join ack held with a deferred responder, `sync_step1` answered, then a local edit, 60 ms advanced → no `sync_update` yet; the ack released → exactly one `sync_update`, whose bytes applied to a doc built from the diff alone add the edit (fails a build that drops edits until joined, and one that sends before the ack); an edit before `connect` while disconnected reaches a fresh doc through the handshake's sends; disconnect inside a window → nothing sent, and after reconnect the handshake's diff holds the edit; `tooLarge` at `1_048_576` false and `1_048_577` true (`new Uint8Array(n)`, literals); **a 3,000,000-character `setText`** after a small edit that was sent → after 50 ms no further `sync_update`, `onRefused` once (fails a build that sends it, which a real server would answer by closing the socket); the same edit made offline → on the next `sync_step1` no `sync_update`, `onRefused` once; a 413 ack → `onRefused` once, a 404 or 400 ack → not; `destroy()` stops all of it (a later `update` changes nothing) |
| `useCanvasDoc.test.tsx` (`renderHookWithProviders`) | `enabled` opens one canvas socket with the token, disabled opens none; `status` connecting → connected → disconnected, `joinedDocumentId` set on the ack and cleared on disconnect; `connect_error` closes the socket and opens no other; **token rotation** closes the old socket, opens one with the new token, keeps the same `doc` instance and its edits, and rejoins; **unmount** emits `leave_document(id)` on the connected socket, closes it, and destroys the doc (`doc.on('destroy')`); **a refusal** gives a new, empty `doc`, destroys the old one, emits `join_document` again, sets `notice` to `"That change was too large and was undone"`, clears `joinedDocumentId` until the new join's ack sets it again (decision 27), and drops a second local edit that was still unacknowledged (*Where the rules meet* 3); `dismissNotice` clears it |

## Task 4: The editor and its parents (RED)

**`stageProps.ts`** — what the editor gives Konva, and what `stageProps()` returns:

```ts
export type Tool = 'select' | 'rect' | 'ellipse' | 'text'
export interface CanvasStageProps {
  shapes: readonly Shape[]; selectedId: string | null; editingId: string | null
  draft: (Box & { type: 'rect' | 'ellipse' }) | null; tool: Tool; view: View
  onSelect(id: string | null): void
  onMove(id: string, x: number, y: number): void                       // every dragmove
  onTransformEnd(id: string, raw: Box & { scaleX: number; scaleY: number }): void
  onDrawStart(p: Point): void; onDrawMove(p: Point): void; onDrawEnd(): void   // canvas units
  onPlaceText(p: Point): void; onEditText(id: string): void; onWheel(input: WheelInput): void
}
```

**Markup** (Vitest queries the roles and names; BDD the `data-testid`s, which only the page object
reads): toolbar `role="toolbar"` `aria-label="Tools"` with buttons Select, Rectangle, Ellipse, Text
(`aria-pressed`; `tool-select|rect|ellipse|text`); layers `<aside aria-label="Layers"
data-testid="layers-panel">`, each row a `button` named by its label, `aria-pressed` when selected,
`data-testid="layer-row"` `data-shape-id`, holding an `aria-hidden` swatch `data-testid="layer-swatch"`
`data-fill`; palette `role="group"` `aria-label="Fill"`, shown only with a selection, 8 buttons named
by colour, `data-testid="fill-swatch"` `data-fill`; text box `<textarea aria-label="Text">`; status
`role="status"` `aria-label="Canvas connection"` `data-testid="canvas-status"` `data-status`
`data-joined-document`; banner "Offline — changes will sync" (`canvas-offline`); notice `role="alert"`
"That change was too large and was undone" with a **Dismiss** button (`canvas-notice`); the Konva
container `data-testid="canvas-stage"` inside `CanvasStage`. Tools and rows share names — scope with
`within(getByRole('toolbar'))` and `within(getByRole('complementary', { name: 'Layers' }))`.

`DesignEditor({ accessToken, documentId, enabled })` renders all of it; `DesignView` renders it in the
Canvas region with `enabled = sameWorkspace`.

| File | Tests | Expected red |
|---|---|---|
| `LayersPanel.test.tsx` (`LayersPanel({ doc, selectedId, onSelect })`) | rows frontmost first, with two shapes of equal `z`; labels; each row's swatch has the fill as its background (`toHaveStyle`); `aria-pressed` on the selected row only; a click calls `onSelect(id)`; an update applied from a second doc adds a row with no prop change — `useShapes`'s subscription, which the panel and the editor both read through | load failure |
| `DesignEditor.test.tsx` (stub stage via `stageProps()`, `latestCanvasSocket()`) | Rectangle: `onDrawStart(10,10)`, `onDrawMove(110,60)`, `onDrawEnd()` → one rect `{10,10,100,50}`, one transaction, a "Rectangle" row; Escape between move and end → nothing, and the draft is gone from the stage props; Ellipse the same; Text: `onPlaceText` opens a focused text box, typing "Hello" writes **nothing** (zero transactions), Enter writes one text shape; blur commits too; Escape writes nothing; `onEditText(id)` opens the box with the current text, Enter writes it once; select from a row and from `onSelect` — the palette shows 8 colours and Red sets the fill and the row's swatch; `onMove` writes x/y; `onTransformEnd` with scale 2 × 0.5 writes width × 2, height × 0.5; **keys go where a browser sends them** (decision 31): after `stageProps().onSelect(id)` the test asserts `document.activeElement === document.body`, then `fireEvent.keyDown(document.activeElement, …)` — Delete removes the selection, and in a second test Backspace does; Escape the same way between `onDrawMove` and `onDrawEnd` cancels the draft (each fails a listener on the editor root); **Backspace in the text box** edits the text and the shape stays; Backspace in an `<input>` outside the editor (rendered beside it, focused) leaves the shape, while Delete from `body` afterwards removes it; a wheel through `onWheel` changes the stage's `view` and emits nothing, writes nothing; an unknown-type entry reaches neither the stage nor the panel; the banner appears on `serverDisconnect()` and not while first connecting; the status element's `data-status`/`data-joined-document` follow the socket; a 413 ack to a `sync_update` shows the notice, and Dismiss hides it | load failure |
| `DesignView.test.tsx` | rewrite *shows an empty canvas area with no placeholder text* as *the canvas area holds the editor*: the region contains the Tools toolbar and an empty Layers panel | `AssertionError` (region is empty) |
| `App.designs.test.tsx` (real routes) | opening `/d/:id` opens one canvas socket; navigating to `/d` emits `leave_document(id)` on it and closes it; a workspace switch while open closes it and opens **no** canvas socket for the new token | `Error: connectCanvas() has not been called` — the file loads, its other tests run |

## Task 5: The journey (RED)

```gherkin
@bdd
Feature: Drawing together on a design

  Everyone with a design open draws on it together and sees each other's changes
  without reloading. What the server has acknowledged survives a reload, and what
  someone draws while their network is down reaches everyone once it is back.

  Background:
    Given Ada is signed in

  Scenario: Grace recolours the rectangle Ada draws, and Ada's reload keeps it
    When Ada creates a new design
    And Ada renames the design to "Homepage"
    And Grace opens "Homepage" from her Designs page
    Then Grace's canvas is connected
    When Ada draws a rectangle
    Then Grace's layers panel lists "Rectangle" without reloading
    When Grace fills "Rectangle" with "#e03131"
    Then Ada's layers panel shows "Rectangle" filled with "#e03131" without reloading
    When Ada reloads CollabHub
    And Ada opens "Homepage" from her Designs page
    Then Ada's layers panel shows "Rectangle" filled with "#e03131"

  Scenario: The ellipse Grace draws offline reaches Ada when she is back
    When Ada creates a new design
    And Ada renames the design to "Homepage"
    And Grace opens "Homepage" from her Designs page
    Then Grace's canvas is connected
    When Grace's network drops
    Then Grace's canvas is offline
    When Grace draws an ellipse
    And Grace's network comes back
    Then Grace's canvas is connected
    And Ada's layers panel lists "Ellipse" without reloading
```

- **Moved, unchanged in wording, to `steps/conftest.py`** (a step isn't reachable from a sibling
  module): `Grace's network drops` / `comes back` from `test_realtime_steps.py`; `Ada creates a new
  design` and `Ada renames the design to "{name}"` from `test_design_steps.py`; `Grace opens "{name}"
  from her Designs page` becomes `parsers.re(r'(?P<who>Ada|Grace) opens "(?P<name>[^"]*)" from her
  Designs page')`, still matching `designs.feature`.
- New steps in `test_canvas_steps.py`: `{who}'s canvas is connected` (waits for `data-joined-document`
  to equal the id in the URL, 30 s), `Grace's canvas is offline` (`data-status="disconnected"`, 60 s,
  **and** the banner), `{who} draws a rectangle|an ellipse`, `{who}'s layers panel lists "{label}"
  without reloading`, `Grace fills "{label}" with "{hex}"`, `Ada's layers panel shows "{label}" filled
  with "{hex}"[ without reloading]`. "Without reloading" holds because no step here navigates.
- `ChatPage` gains `wait_for_canvas_joined`, `wait_for_canvas_disconnected`, `has_canvas_offline_banner`,
  `draw_shape(kind)` (press the tool, then `page.mouse` down at (100, 100) and up at (260, 200) of the
  `canvas-stage` box, moving in steps, and wait for one more `layer-row`), `has_layer(label)`,
  `fill_layer(label, hex)`, `has_layer_fill(label, hex)` — every answer through retrying `expect`.
- Red: the scenarios collect and every step binds (`--generate-missing` prints nothing); they cannot
  run before GREEN. At run time the first canvas step fails on a missing `canvas-status`.

## Task 6: Dependencies, settings and the shared helpers (GREEN)

- [ ] `uv add --package collabhub-canvas "python-socketio>=5.16" "pycrdt>=0.12,<0.13"`;
  `npm --prefix src/frontend install yjs@^13.6 konva@^9.3 react-konva@^19`. Record the resolved
  versions in *Found while building*.
- [ ] Before relying on them, check in the installed source and record file:line: `pycrdt.Doc`'s
  `apply_update`, `get_update(state)` and `get_state()`, and what it raises on garbage (decision 9);
  Konva's `Transformer` writing `scaleX`/`scaleY` rather than width/height.
- [ ] `shared/realtime.py` (moved bodies) and its exports; `messaging/realtime.py` imports them under
  its old private names. Messaging's integration tests still pass unchanged.
- [ ] Settings: the two ping fields; `canvas_snapshot_interval_seconds` removed; the R1 comment
  corrected (no hot-document cache). Task 1's settings and shared tests pass.

## Task 7: Tables, rules, fold and store (GREEN)

```python
# 0002_document_log.py — one identity for every design: no max()+1 race between pods,
# and Yjs updates commute, so a gap or an out-of-order commit is harmless (decision 11).
op.create_table("document_updates",
    sa.Column("document_id", UUID(as_uuid=True), sa.ForeignKey("documents.id"), nullable=False),
    sa.Column("seq", sa.BigInteger(), sa.Identity(always=True), nullable=False),
    sa.Column("update", sa.LargeBinary(), nullable=False),     # reserved word: SQLAlchemy quotes it
    sa.Column("created_at", TIMESTAMPTZ, nullable=False, server_default=sa.func.now()),
    sa.PrimaryKeyConstraint("document_id", "seq"))
# document_state exactly as doc 03 §4: yjs_state, state_vector bytea; snapshot_at; update_seq bigint 0
```

- [ ] Models, migration, `rules.py` additions, `crdt.py`, `updates.py` to Task 1–2's interfaces. The
  lock reads `Document` with `deleted_at IS NULL` (CH009) and `.with_for_update(key_share=True)` —
  `FOR NO KEY UPDATE`, never plain `FOR UPDATE` (decision 12); the function's docstring says why.
- [ ] Task 1's rule and crdt tests pass; `test_migrations.py` passes.

## Task 8: The namespace (GREEN)

- [ ] `canvas/realtime.py`: `build_server` to Task 2's contract — `AsyncRedisManager(R2,
  channel="canvas")`, `socket_allowed_origins`, `transports=["websocket"]`, the ping settings,
  `max_http_buffer_size=MAX_FRAME_BYTES`; `connect` as Messaging's, session `principal` saved with
  `namespace=NAMESPACE`; the four handlers under `acked`, in decision 14's and Task 2's orders.
  Membership for decision 15 is `doc_room(id) in server.rooms(sid, namespace=NAMESPACE)`.
- [ ] `main.py`: `build_asgi_app(settings, *, key_source=None)` returning `socketio.ASGIApp(sio,
  other_asgi_app=app, socketio_path=SOCKETIO_PATH)` and nothing else (Messaging's docstring says why);
  `asgi_factory()` replaces `app_factory`. The module docstring loses "not implemented". Dockerfile CMD
  `canvas.main:asgi_factory`.
- [ ] Task 2's Python tests pass. Canvas integration: 653 + Task 2's or more across the layer.

## Task 9: Reachable (GREEN)

- [ ] `ingress.yaml`: `/canvas/socket.io` in Canvas's prefix list; the comment says it is routed.
- [ ] `templates/canvas/configmap.yaml`: `CORS_ALLOWED_ORIGINS` from the required `origin`, copied
  from Messaging's ConfigMap with its comment (decision 32).
- [ ] `values.yaml` canvas env: the two ping keys at 25/20, `CANVAS_SNAPSHOT_INTERVAL_SECONDS` gone.
  `values-k3d.yaml`: canvas `replicaCount: 2`, commented like Messaging's ("so real-time crosses pods").
- [ ] `docker-compose.test.yml` canvas: both ping values `"2"`, commented as Messaging's. `.env.example`:
  the two ping lines, the interval line removed. Task 2's chart tests pass.

## Task 10: The SPA's rules and sync (GREEN)

- [ ] `uuid7.ts`, `shapes.ts`, `useShapes.ts` (`useSyncExternalStore` over `doc.on('update')`, a
  cached snapshot per update), `view.ts`, `keys.ts`, `stageProps.ts`, `connectCanvas` in `socket.ts`
  (the namespace on the URL, the path as `path` — the module's header explains why both).
- [ ] `canvasSync.ts`: remote updates applied with the instance as origin, so the local `update`
  listener skips them; `new Uint8Array(payload)` for every binary arrival; `pending` and the window
  as decision 18; every outgoing byte array — window or diff — checked with `tooLarge` before `emit`
  (decision 10); `destroy()` removes every listener it added with `off(event, listener)` and clears
  the window. The header notes decision 19's extra row per handshake once a doc holds a delete.
- [ ] `useCanvasDoc.ts`: the doc keyed on `documentId` and a refusal generation, created and destroyed
  in one effect (StrictMode-safe); the socket effect keyed on `[accessToken, enabled]`, as
  `useChannelSocket`'s on the token; `connect_error` disconnects as there.
- [ ] Task 3's tests pass.

## Task 11: The editor (GREEN)

- [ ] `Toolbar`, `LayersPanel`, `FillPalette`, `TextEditor` and `DesignEditor` to Task 4's markup.
  The editor holds tool, selection, editing id, draft and view in `useState`; every write goes
  through `shapes.ts`. Keys on a `document` `keydown` listener added in an effect and removed on
  unmount (decision 31), via `keyAction`, `inField` from the event target (`input`, `textarea`,
  `select`, `contenteditable`).
- [ ] `CanvasStage.tsx` — the only Konva importer: `Stage` with the view's position and scale, one
  `Layer`, `Rect`/`Ellipse`/`Text` per shape (an `Ellipse` is positioned by its centre: `x + width/2`),
  a `Transformer` on the selection; on `transformend` report the raw box and scale, then reset the
  node's scale to 1. The editing shape is not drawn. `onWheel` calls `preventDefault`.
- [ ] `DesignView` mounts `DesignEditor` in the Canvas region. Task 4's tests pass; `npm --prefix
  src/frontend run typecheck` is clean.

## Task 12: The record

- [ ] Register: D10, D11, D21 → 🟢 with what was built against them; **D50** — the Canvas socket path
  and backplane channel, 🟢. ADRs (`adr-writer`): server-side folding with `pycrdt` (D11); the path
  (D50).
- [ ] Doc 03: §2 (`pycrdt` adopted, for folding only), §3.2 (path, the acks and codes from Task 2,
  binary payloads, the not-joined 404), §4 (`seq` identity), §4.1 (no R1 cache yet), §5 (the triggers
  as built, decision 12–13), §6 (ping settings in, interval out), §8 (append-then-relay-then-ack), §9
  closed. Doc 06: §2's real-time row and renderer row (Konva), §5.1 (the canvas socket's lifetime,
  decision 17), §5.3 (the schema, the provider's rules, decisions 18–19), §9 renderer closed.
  Conventions §6: Canvas's `channel="canvas"` and `/canvas/socket.io`, and that the chart now sets
  Canvas's `CORS_ALLOWED_ORIGINS` as it does Messaging's. The vocabulary doc: a ruling
  for the new phrases and the moved ones.
- [ ] Sweep `grep -rn "not routed until real-time\|Real-time editing is not built\|SNAPSHOT_INTERVAL\|app_factory" src docs/design charts docker README.md`
  and the NetworkPolicy and `config.ts` comments.

## Task 13: Verification

- [ ] `scripts/test.sh lint unit integration`, then `scripts/test.sh e2e` — each once; the whole e2e
  layer is the journey's first run (`-- -k canvas` only to iterate). Counts at or above the baseline.
- [ ] `python3 .claude/hooks/checks/conventions.py $(git diff --name-only HEAD)` and
  `.claude/hooks/security.sh`.
- [ ] **First real run** on `docker compose up -d --build`, two browsers: draw, move, resize, recolour
  and type in one, watch the other; reload; drop the network and draw; zoom to both limits; paste a
  3 MB string into a text box (above the 2 MiB frame limit) and read the notice, with the socket
  still `connected`. Fix what it finds with a test, and record it.
- [ ] If `main` moved, merge it and rerun the above. Fill in *Found while building*.

## Found while building

- **Versions resolved:** `pycrdt>=0.12,<0.13`, `python-socketio>=5.16` (`canvas/pyproject.toml`, `uv.lock`); `yjs ^13.6.33`, `konva ^9.3.22`, `react-konva ^19.3.2` (`package.json`).
- **`pycrdt` and `yjs` calls** the test-writer left unrun all work as written: `test_crdt.py`, `test_sync.py` and `test_snapshots.py` pass against them, and the journey's reload (a browser's updates folded by `pycrdt`, served back) passes — yjs↔pycrdt v1 interop is proven there.
- **`is_update`** catches `BaseException` (waived with a reason): the Rust core can report malformed input as a panic that is not an `Exception`. Pinned by `test_garbage_is_not_an_update`.
- **Two tests can't pass against any correct build** (sent back to the test-writer, `reviews/code-writer-sendback-3.md`): `canvasSync.test.ts` applies a *diff* alone onto an empty `Y.Doc` and expects its keys, but Yjs parks a struct whose predecessor clock is missing as pending, so the doc stays empty (2 tests); `App.designs.test.tsx` reads `sockets` from a module re-imported after `vi.resetModules()`, while the mocked `connectCanvas` stays bound to the first instance (3 tests; the first passes alone).
- Departures from the plan: none in the code.

## Not in this plan

- Everything under the issue's *Not in this issue*, and doc 03 §7's metrics.

## Self-review

- **Requirements:** 1 → Tasks 4, 5, 11 · 2 → 3, 4, 11 · 3 → 3, 10 · 4 → 3, 4 · 5 → 3 · 6 → 3, 4 · 7 → 4, 5 · 8 → 2, 3, 5 · 9 → 2, 5 · 10 → 2, 7 · 11 → 3, 4, 5 · 12 → 1–4 · 13 → 2 · 14 → 3–5 · 15 → 1, 2, 9.
- **Where the rules meet:** fold and append → `test_an_update_appended_during_a_fold…`,
  `test_two_folds_at_once…`; join and read → `test_a_joiner_is_in_the_room…`; refusal → the hook's
  refusal test; Delete while editing → the editor; concurrent edits → `shapes.test.ts`; list →
  `test_a_fold_moves_the_design_up_the_list`.
- **Paths:** first joiner, late joiner, two pods, restart, second tab → `test_sync.py`; rotation,
  offline → `useCanvasDoc`/`canvasSync`; leaving, switching → `App.designs.test.tsx`. **Ripple:** the
  chart's `/canvas` assertion and DesignView's empty-region test are RED work; no GREEN task writes a test.

## Review responses

Round 1 (`reviews/plan-reviewer-1.md`):

1. Fixed — decision 32, a RED chart test (Task 2), the ConfigMap line (Task 9), Task 12's §6 line.
2. Fixed — `FOR NO KEY UPDATE` (decision 12, Task 7); the concurrent-append test times out on a
   `FOR UPDATE` build instead of hanging.
3. Fixed — the provider never sends over `MAX_UPDATE_BYTES` and treats it as a 413 (decision 10);
   canvasSync tests for `tooLarge`'s boundary, a 3,000,000-character edit live and offline; Task 13 at 3 MB.
4. Fixed — a `document` listener (decision 31, Task 11); the editor tests fire keys at `body`.
5. Fixed — `pending` survives until the ack (decision 18); a canvasSync test edits inside that window.

Left-for-later minors: decisions 13, 19 and 27 now carry the 500 note, the duplicate-row note and E14;
`connectCanvas` is under *What no test covers*. Not taken: the yjs-bytes fixture (making it needs
`yjs`, a GREEN dependency) and a destroy assertion through `App` (the doc isn't reachable there; the
hook's unmount test asserts it).
