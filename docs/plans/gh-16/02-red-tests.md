# Red tests — gh-16, round 1

TDD with one two-scenario journey on top, as the plan recommends. Python (unit, integration, chart), Vitest and BDD
tests are written. **No new test passes.** Every new test fails or errors at the red the plan names, apart from
guards that need no new module and passed before the change (listed under *Baseline*). `pycrdt` and `yjs` are not
installed (GREEN's Task 6), so I could not run any code that calls either: the `pycrdt`/`yjs` calls are written
from their documented API and unverified until GREEN installs them (see *For the code-writer*).

## Baseline
Run before any change.

| File | Before | After (red) |
|---|---|---|
| `testkit/tests/unit/test_canvas_chart.py` | 3 pass | 3 pass, 4 new fail (`test_the_ingress_routes_documents_to_canvas` loses its `not … startswith("/canvas")` line, as the plan says; it still passes) |
| `canvas/tests/integration/*` (existing) | 20 pass | the same 20 pass; 2 new in `test_migrations.py` fail; 27 new in `test_sync.py`/`test_snapshots.py` error or fail |
| `DesignView.test.tsx` | 6 pass | 5 pass, 1 rewritten test fails |
| `App.designs.test.tsx` | 10 pass | 10 pass, 3 new fail |
| Whole Vitest suite | — | 706 pass, 4 fail, 8 files fail to load; nothing else changed (`test/setup.ts` mocks a module that does not exist yet and the suite still loads — the plan's check) |
| `tests/bdd` collect | 28 | 30 (the 2 scenarios) |

## Tests
Observed red = the first line printed. "Load" = the file does not load; every test in it needs the missing module.

| File · tests | Layer | Task | Wrong build it fails | Observed red | Match |
|---|---|---|---|---|---|
| `canvas/unit/test_sync_rules.py` (6) | unit | 1 | limit at 1,000,000 or `>=`; fold at 199/201; wrong room names | `ImportError: cannot import name 'MAX_UPDATE_BYTES' from 'canvas.rules'` (load) | yes |
| `canvas/unit/test_crdt.py` (8) | unit | 1 | fold drops an update; vector of the wrong doc; diff that repeats what the client has; `is_update` true for garbage or a string | `ModuleNotFoundError: No module named 'canvas.crdt'` (load) | yes |
| `canvas/unit/test_settings.py` (4) | unit | 1 | ping settings missing/other defaults; interval setting kept; wrong backplane channel, path, frame limit, transports | `AttributeError: 'Settings' object has no attribute 'canvas_socket_ping_interval_seconds'`; `assert not True` (interval exists); `ImportError: cannot import name 'build_asgi_app' from 'canvas.main'` | yes |
| `shared/unit/test_realtime.py` (8) | unit | 1 | a helper that changed in the move; token from the query before `auth` | `ModuleNotFoundError: No module named 'shared.realtime'` (load) | yes |
| `testkit/unit/test_canvas_chart.py` +4 | unit (chart) | 2 | no `/canvas/socket.io` route (or a broader `/canvas` one); k3d at 1 pod; no ping keys or interval kept; empty CORS list | `assert 0 == 1`; `assert 1 == 2`; `KeyError: 'CANVAS_SOCKET_PING_INTERVAL_SECONDS'`; `KeyError: 'CORS_ALLOWED_ORIGINS'` | yes |
| `canvas/integration/test_migrations.py` +2 | integration | 2 | no FK on the log; `seq` not generated | `ProgrammingError … relation "document_updates" does not exist` | yes |
| `canvas/integration/test_sync.py` (21; review 1 miscounted 19/20 — now +1 handshake test) | integration | 2 | see below | every one: setup `ImportError: cannot import name 'build_asgi_app' from 'canvas.main'` | yes |
| `canvas/integration/test_snapshots.py` (8) | integration | 2 | see below | setup `ImportError … 'build_asgi_app'` (all use `canvas_url`/`serve_canvas`) | yes, but see Departures 4 |
| `lib/uuid7.test.ts` (5) | Vitest | 3 | `randomUUID()` (v4); time not in the first 48 bits; ids that don't sort | `Failed to resolve import "./uuid7"` (load) | yes |
| `shapes.test.ts` (30) | Vitest | 3 | see below | `Failed to resolve import "yjs"` (load) | yes |
| `view.test.ts` (13) | Vitest | 3 | pan adds instead of subtracts; one of ctrl/meta; no clamp or clamp that overshoots; pointer not fixed | `Failed to resolve import "./view"` (load) | yes |
| `keys.test.ts` (7) | Vitest | 3 | Delete in a field; Delete with nothing selected; Escape when not drawing | `Failed to resolve import "./keys"` (load) | yes |
| `canvasSync.test.ts` (26) | Vitest | 3 | see below | `Failed to resolve import "yjs"` (load) | yes |
| `useCanvasDoc.test.tsx` (12) | Vitest | 3 | see below | `Failed to resolve import "./useCanvasDoc"` (load) | yes |
| `LayersPanel.test.tsx` (10) | Vitest | 4 | insertion-order rows; a panel that doesn't subscribe; unknown types listed | `Failed to resolve import "yjs"` (load) | yes |
| `DesignEditor.test.tsx` (27) | Vitest | 4 | see below | `Failed to resolve import "yjs"` (load) | yes |
| `DesignView.test.tsx` (rewritten) | Vitest | 4 | region left empty | `Unable to find an accessible element with the role "toolbar" and name "Tools"` | yes (plan said AssertionError; same cause) |
| `App.designs.test.tsx` +3 | Vitest | 4 | socket opened in the wrong place; not left on navigation; opened for the new token | `Error: connectCanvas() has not been called` ×3 | yes |
| `tests/bdd/features/canvas.feature` (2 scenarios) | BDD | 5 | — | cannot run; see BDD | — |

**What the heavier files pin** (each is a wrong build that fails them):
- *test_sync*: a handler that acks before the append (`test_the_ack_waits_for_the_append`, under a table lock); a relay to the sender; a join that reads state before entering the rooms (`…room_before_the_state_is_read`, under a `document_state` lock); a write to an unjoined design; `max_http_buffer_size` left at 1,000,000 (the 1.04 MB update); an update stored before the size/decode checks; relay not crossing pods; a log lost on restart.
- *test_snapshots*: delete-all fold (row 4 lost); `FOR UPDATE` (the append times out in 5 s); no lock (second fold returns `True`); fold on every append; `updated_at` touched by an append.
- *shapes*: `moveShape` that re-sets the shape's map (resurrected after a concurrent delete); `z` ignoring an unknown type; UTF-16 slicing of the label (emoji at position 30); insertion-order paint on equal `z`.
- *canvasSync*: debounce instead of a 50 ms window (the 0/10/40 test); dropping edits until joined, or sending before the ack (the held-ack test); comparing state vectors (the offline delete); sending the 3 MB text; echoing a remote update; a leaked listener after `destroy`.
- *useCanvasDoc*: a new doc on token rotation; no `leave_document`; a refusal that keeps the old doc/provider (second edit's window still fires).
- *DesignEditor*: writing on every keystroke; a `keydown` listener on the editor root (keys are fired at `body`, with focus blurred and asserted); Delete in a field; writing on pointer-down; a wheel that writes or sends.

## Types
`npm --prefix src/frontend run typecheck` prints 20 errors, all the missing modules the tests import: `Cannot find module 'yjs'` (DesignEditor, LayersPanel, canvasSync, shapes tests), `'./DesignEditor'`, `'./LayersPanel'`, `'./canvasSync'`, `'./keys'`, `'./shapes'`, `'./useCanvasDoc'`, `'./view'`, `'./uuid7'`, and `'../features/canvas/stageProps'` (from `test/canvasStage.tsx`, which imports `CanvasStageProps`). Seven further `TS7006 implicit any` errors (in `shapes.test.ts` ×6 and `DesignEditor.test.tsx` ×1) are fallout of the same missing `./shapes` types and go when it exists. Nothing else.

## BDD
`uv run pytest tests/bdd --collect-only -q`: 30 collected (28 + `test_grace_recolours_the_rectangle_ada_draws_and_adas_reload_keeps_it`, `test_the_ellipse_grace_draws_offline_reaches_ada_when_she_is_back`); `--generate-missing` prints nothing, so every step binds, including the three moved to `steps/conftest.py` and `designs.feature`'s own.
Expected red at run time (cannot run before GREEN):
1. *Grace recolours…* — `Then Grace's canvas is connected` times out on `canvas-status` (missing `data-testid`), or earlier: `Grace opens "Homepage"…` passes (existing).
2. *The ellipse Grace draws offline…* — the same first canvas step.

## Departures from the plan
1. **`test_the_ack_waits_for_the_append`** holds the ack with an `asyncio` task on the `YClient`, not a raw `socketio.AsyncClient` and a callback. It proves the same two things (no ack and no relay for 1 s under `LOCK TABLE document_updates IN EXCLUSIVE MODE`; both after release).
2. **Added tests** (each a requirement or an input flipped alone): `test_a_token_in_the_query_string_connects`; `test_folding_an_empty_log_writes_nothing`; `test_a_payload_that_is_not_an_update_is_refused` is parametrised over bytes and a string (plan: "garbage bytes and a string"); `test_the_ping_is_configurable`; `test_folding_an_empty_state…`/`…for_an_empty_client…` in `test_crdt.py`; keys: Delete/Backspace with nothing selected; `canvasSync`: sends at 49/50, a second window, rejoin on reconnect, `onJoined('owner')`, 404/400 acks not refusing, and an ordinary ack not refusing; `useCanvasDoc`: `enabled` going false closes the socket; `DesignEditor`: under-2-unit drags (each dimension alone), empty text creates nothing, `Delete` with nothing selected, a palette-button count of 8 and each name; `LayersPanel`: a row dropped and a recolour arriving live. None changes what the plan builds.
3. **`normaliseTransform` with a negative scale** asserts only the positive `width`/`height` (200, 25). The plan names the case but not where `x`/`y` end up; I did not invent that.
4. **`test_snapshots.py` store-level tests error at setup** (`build_asgi_app`) rather than `ModuleNotFoundError: canvas.updates`, because they use `canvas_url`/`make_design` to create the design over REST. Either way red; the code-writer sees `canvas.updates` fail only after Task 8.
5. **`DesignView.test.tsx`'s rewrite** asserts the toolbar and an empty Layers panel inside the Canvas region, as the plan says; the red message differs from the plan's `AssertionError` only because the query throws.
6. **`App.designs.test.tsx`** reads the socket helpers through `await import('./test/socket')` after `App`, because `vi.resetModules()` gives `App` a fresh `test/socket` instance (probed: the mocked `connectCanvas` records into the instance imported after the reset; probe file removed).
7. **Not written**: a StrictMode double-mount test for `useCanvasDoc` (`renderHookWithProviders` has no StrictMode option and I may not change it); the plan's *What no test covers* stands.

## Picked up from earlier reviews
- plan-reviewer-2 minor 2 (Escape mid-draw must start with focus on `body`): `DesignEditor.test.tsx` calls `focusBody()` — blurs the tool button, asserts `document.activeElement === document.body` — before `fireEvent.keyDown(document.activeElement, { key: 'Escape' })`, for both tools. The Delete/Backspace tests do the same.
- Carried: the yjs-made-bytes fixture stays an option for the code pair, as the review says.

## For the code-writer
- **`pycrdt` and `yjs` calls are unrun.** I used `Doc()`, `doc.get("shapes", type=Map)`, `get_state()`, `get_update(sv)`, `apply_update()` and `dict(map.items())` in Python, and `Y.encodeStateAsUpdate/encodeStateVector/applyUpdate` in TS. If a name differs in the pinned version, fix the helper in the test and say so — the reviewer's sketch will find it first.
- **`canvas.updates.LogRow` has `.seq` and `.update`** (the plan names the type, not its fields); `test_snapshots.py` reads both. **`fold_document` commits** (`test_two_folds_at_once…` needs it).
- **`CanvasStage` is a named export** of `features/canvas/CanvasStage.tsx` (`test/setup.ts` mocks it that way). `DesignEditor`, `LayersPanel`, `CanvasSync`, `useCanvasDoc`, `uuidv7` etc. are named exports too.
- **`transact` is counted on `Y.Doc.prototype.transact`**: every shape operation must call `doc.transact(...)` (the method) exactly once, and a draft, a keystroke, a wheel and a selection must call it zero times. The editor tests read the document through `stageProps().shapes` and the panel, never the doc.
- **After `onRefused` the provider sends and refuses nothing more** (a 3 MB offline edit calls it once even though both the handshake's diff and the ack's flush hold it). `useCanvasDoc` also replaces the provider and doc on a refusal, and its second join's ack is awaited before `joinedDocumentId` returns.
- **Join, `sync_step1` and `sync_update` are `emit`ted with an ack**; `FakeSocket.onEmit` works for a plain `emit` and for `timeout(ms).emit`, so either is fine. `sync_update` is `emit('sync_update', documentId, bytes, ack)`; `leave_document` is `emit('leave_document', documentId)`.
- **`status`** element: `role="status"` named "Canvas connection", with `data-status` and `data-joined-document` (Vitest) and the same `data-testid="canvas-status"` (BDD). `data-joined-document` must differ from the id (absent or empty) until the ack.
- **Test-writer helpers added** (in `src/test/`): `fakeConnectCanvas`, `latestCanvasSocket`, `openedCanvasSockets` in `socket.ts` (`resetSockets` clears both); `canvasStage.tsx` (`CanvasStage`, `stageProps`, `resetStage`); `setup.ts` mocks `connectCanvas` and `../features/canvas/CanvasStage`. Canvas integration `conftest.py`: `serve_canvas`, `canvas_url`, `yclient` (a `YClient` with `join`, `handshake`, `edit`, `send`, `next_event`, `silent`), `make_design`, `hopper`.
- The BDD page object expects `data-testid`s: `canvas-status`, `canvas-offline`, `canvas-stage`, `tool-rect`, `tool-ellipse`, `layer-row` (text is exactly the label), `layer-swatch` (`data-fill`), `fill-swatch` (`data-fill`).
- Existing test files I touched as RED work: `test_canvas_chart.py`, `DesignView.test.tsx`, `test_migrations.py` (additions), and the three step modules (steps moved to `steps/conftest.py`, wording unchanged, `Grace opens "…"` generalised to `(Ada|Grace)`). `docs/plans/ch06/gherkin/00-scenario-vocabulary.md` is Task 12's.

## Review responses

Round 2, answering `reviews/test-reviewer-1.md`. Reran `test_sync.py` (all error at setup, `build_asgi_app`, as before) and `canvasSync.test.ts` (load failure, `yjs` missing, as before). `yjs`/`pycrdt` are still not installed, so the changed assertions are unrun.

1. **Fixed.** `canvasSync.test.ts`: "sends the diff the server lacks" also applies the sent bytes to an empty `Y.Doc` and expects only `['two']`; the offline-delete test expects `[]` there (a full-state resend would carry `stays`). Wrong build: the whole state sent.
2. **Fixed.** New `test_the_handshake_sends_only_what_the_other_side_lacks`: log seeded with `a`; the client already holds `a` and adds `b`. It asserts the `sync_step1` vector equals the seed doc's state (not empty), the `sync_step2` bytes applied to an empty doc hold nothing, and the stored row holds only `b`. `YClient.handshake` now keeps `server_vector` and `received`. Wrong builds: an empty-vector `sync_step1`; a full-state `sync_step2`; the client's full state stored.
3. **Fixed** (count in the table).
Round 3, answering `reviews/code-writer-sendback-3.md` (code exists, so these now run against it). Reran `canvasSync.test.ts` and `App.designs.test.tsx`: 42 pass. Typecheck is clean.

S1. **Fixed.** `canvasSync.test.ts` reads the sent bytes with `Y.decodeUpdate` instead of applying them to an empty doc (Yjs parks a struct whose predecessor is missing). A new `keysIn` helper returns the `parentSub` of each `Item`. "Sends the diff the server lacks" and the second-window test (`sent()[1]`) expect `['two']` and `['b']`. The offline delete expects zero structs. Wrong builds are unchanged: a whole-state send carries `one` / `stays`, so each still fails one.
S2. **Fixed.** `App.designs.test.tsx` keeps the first `test/socket` instance (`sockets ??= await import(...)`), which is the one the mock is bound to, and calls `sockets.resetSockets()` in `afterEach`. The assertions are unchanged.

Round 4, answering `reviews/code-reviewer-sendback-4.md`.

R1. **Added** `test_a_state_read_across_a_concurrent_fold_keeps_every_update` to `test_snapshots.py`, as the send-back gave it. It fails against the current code, and the other 8 tests in the file pass (`1 failed, 8 passed`). Observed red: `AssertionError: assert {} == {'a': 1, 'b': 1, 'c': 1}`. Wrong build: `load_state` reads the snapshot, then the log, in separate statements. It passes when the log is read first, or with a single REPEATABLE READ transaction whose snapshot is taken before the lock wait. For the code-writer: read `_log` before `_snapshot` in `load_state`, with a docstring line saying why, and a note in doc 03 §5.

4. **Left for the code pair**: `is_update` must handle a decode failure that is not an ordinary exception; the tests demand `False`.
