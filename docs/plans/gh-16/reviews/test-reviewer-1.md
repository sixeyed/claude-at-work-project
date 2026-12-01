# Test review — gh-16, round 1: changes_requested

The red is real and for the right reasons: every new file fails at the missing module, export or element the plan
names, and the 20 existing Canvas integration tests, 3 chart tests and the other Vitest files still pass. Two
major findings, both the same shape: the handshake tests, client side and server side, pass a build that sends
the *whole* state instead of "what the other lacks". Fixing them is two extra assertions. `yjs` and `pycrdt` are
installed nowhere, so every test that calls them is **unverified** by running (see *What ran*).

## Expectations

Written before opening the red report or any test file. Code read: `canvas/main.py` (no `build_asgi_app`, no
socket), `settings.py` (has `canvas_snapshot_interval_seconds`, no ping fields), `rules.py` (no limits or rooms).
Canvas has no `crdt.py`, `updates.py` or `realtime.py`; `shared` has no `realtime.py`.

| Behaviour | What fails today | Vacuous version | Issue clause to pin | Wrong build |
|---|---|---|---|---|
| Rules (limit, fold threshold, rooms) | `ImportError` on `MAX_UPDATE_BYTES` for the whole file | limit tested on one side only | "over 1 MB refused" — exactly-limit accepted AND +1 refused; "reaches 200" — 199/200 | `>=` for `>`; `>` for `>=` |
| `crdt` fold/diff/is_update | `ModuleNotFoundError: canvas.crdt` | diff test where client lacks nothing, or both updates present anyway | diff holds only what client lacks | diff returns full state |
| Settings | `AttributeError`; interval still present | `hasattr` on a class not instance | interval removed; ping 25/20 | |
| Backplane/path | `ImportError build_asgi_app` | no check of `channel` | `/canvas/socket.io`, `channel="canvas"` | Messaging's channel reused |
| Shared helpers | `ModuleNotFoundError: shared.realtime` | | | |
| Protocol (integration) | setup errors: `build_asgi_app`/`pycrdt` import | ack-after-append tested only by row-exists-after-ack (passes with ack before append) | "acknowledges only after appended" — needs a held lock so ack-before-append fails; relay excludes sender anchored by a later positive event | ack before append; relay to sender; no room-membership check; 404 vs 403 |
| Folds | setup errors | fold test without a concurrent append | "deletes exactly those rows"; second fold finds nothing | delete-all; FOR UPDATE blocks append |
| Join folds / updated_at | | updated_at test on a design already at the top | "moves to top of Designs" | fold at every update |
| Chart | AssertionError on Ingress prefix, replicas, ping, CORS | | | |
| SPA rules (shapes, view, keys, uuid7) | `Failed to resolve import` | z test without gap/unknown shape; tie-break with ids in insertion order | "ties broken by shapeId"; "25%–400%"; scale normalised | move re-sets map (fails concurrent delete) |
| Provider | load failure (yjs missing) | window tests that only count sends, not bytes; timers advanced by an imported constant | "at most one every 50 ms"; handshake both ways; offline both ways | drop-until-joined; send before ack; echo remote |
| Hook | load failure | | rotation keeps same Y.Doc; refusal gives new doc | |
| Editor | load failure | Delete via userEvent on a focused element | Delete/Backspace except while editing text; text written once on commit | listener on root |
| BDD | steps bind, cannot run | | last Then shows server state (reload) | |

Additional: existing tests (`DesignView.test.tsx` placeholder, chart `/canvas` assertion) must be changed
only as the plan says; `setup.ts` mock of a non-existent module must not break the suite.

## What ran

- `uv run pytest src/services/canvas/tests/unit/test_settings.py src/services/testkit/tests/unit/test_canvas_chart.py`
  → 8 failed, 3 passed. Failures: `AttributeError … canvas_socket_ping_interval_seconds` ×2; `assert not True`
  (interval exists); `ImportError build_asgi_app`; `assert 0 == 1` (no `/canvas/socket.io`); `assert 1 == 2`
  (k3d replicas); `KeyError CANVAS_SOCKET_PING_INTERVAL_SECONDS`; `KeyError CORS_ALLOWED_ORIGINS`. As planned. The
  3 passes are the existing chart tests.
- `test_crdt.py`, `test_sync_rules.py`, `shared/test_realtime.py` (load failures, each its own missing
  module): `ModuleNotFoundError canvas.crdt`, `ImportError MAX_UPDATE_BYTES`, `ModuleNotFoundError
  shared.realtime`. Right: every test in each needs the missing module.
- `uv run pytest src/services/canvas/tests/integration` → 5 failed, 25 errors, 20 passed. The 20 are the existing
  tests. `test_migrations.py` ×2 fail with `UndefinedTableError document_updates`; every `test_sync.py` /
  `test_snapshots.py` test fails at setup with `ImportError: cannot import name 'build_asgi_app'`. Docker works.
- `npm --prefix src/frontend test -- src/features/canvas src/lib/uuid7.test.ts src/App.designs.test.tsx` → 8 files
  fail to load (`Failed to resolve import` of `yjs`, `./keys`, `./view`, `./uuid7`, `./useCanvasDoc`); `DesignView`
  rewrite fails with `Unable to find an accessible element with the role "toolbar"`; `App.designs` ×3 with
  `connectCanvas() has not been called`; 42 other tests pass. Matches the report.
- `npm --prefix src/frontend run typecheck` → 20 errors, all missing modules (matches *Types*).
- `uv run pytest tests/bdd --collect-only -q` → 30 collected; `--generate-missing` prints nothing: every step binds.
- **Sketches (frontend, `sketch.sh`):** correct `uuid7.ts`, `view.ts`, `keys.ts` to the plan's interfaces →
  `uuid7.test.ts`, `view.test.ts`, `keys.test.ts`: 33 passed. These three files can go green.
- **Not sketchable:** `yjs`, `konva` and `pycrdt` are not installed in the worktree or the primary checkout, and
  I may not install them. So no run exists for `shapes`, `canvasSync`, `useCanvasDoc`, `LayersPanel`,
  `DesignEditor`, `test_crdt`, `test_sync`, `test_snapshots`. For those I read each body against its fixture and
  against the installed `FakeSocket` (read in full) — **unverified**, so nothing below about them is critical.
- `sketch.sh clean` run.

## Coverage

| Plan test / expectation | As written | Outcome |
|---|---|---|
| Limit, both sides; fold 199/200/201; rooms | `test_sync_rules.py`, literals | present |
| `canvas.crdt` fold, vector, diff (only what's lacking), `is_update` | `test_crdt.py` | present |
| Ping 25/20; interval gone; backplane channel, path, frame limit, transports | `test_settings.py` | present |
| Shared ack helpers | `shared/test_realtime.py` | present |
| Chart: socket prefix, k3d 2, ping keys, CORS | 4 new tests; `/canvas` assertion replaced | present |
| Log FK, `seq` identity (distinct across designs) | `test_migrations.py` | present |
| Protocol (plan rows), 404/400/413, two pods, restart, held-lock ack, room-before-read | `test_sync.py` | present; handshake **loose**, finding 2 |
| Folds: threshold, join, no-log, append vs `updated_at`, concurrent append, two folds, list | `test_snapshots.py` | present |
| uuid7, shapes (incl. concurrency with two docs), view, keys | four files | present |
| `canvasSync` incl. 50 ms window, held ack, offline delete, 3 MB live/offline, 413/404/400, destroy | `canvasSync.test.ts` | present; "diff only" **loose**, finding 1 |
| `useCanvasDoc`: rotation keeps doc, unmount leave+destroy, refusal, second edit dropped | present | present |
| Layers panel, editor (keys at `body`, Escape focus per plan-reviewer minor 2), DesignView, App routes | present | present |
| Journey: two scenarios, steps bind, last `Then` reads server state (reload) / recovered remote row | `canvas.feature` | present |
| Departures (held-ack via a task; added tests; no StrictMode test) | recorded with reasons | accepted |

## Findings

### 1. The provider's handshake test passes a build that sends the whole doc — major
**Where:** `canvasSync.test.ts`, "sends the diff the server lacks" (and the offline-delete test). **Checked:** read
against plan decision 19 and the issue ("both sides exchange what the other lacks"); **unverified by running**
(no `yjs`).
The doc holds `one` and `two`; the server copy holds `one`. The test applies the sent bytes to **the server's
copy** and expects keys `['one','two']`. A build that sends `Y.encodeStateAsUpdate(doc)` (the full state) passes
the same way, since re-applying `one` is a no-op. In production that build re-uploads the whole design on every
reconnect, and once a design's state passes 1 MB the resend is refused (413), the doc is reset, and the user's
drawing is undone on every reconnect. The window tests apply to a *fresh* doc and so do pin their content.
**Fix:** apply `sent()[0]` to an empty `Y.Doc` and expect only `['two']`.

### 2. The server handshake test cannot tell a diff from the full state, nor the server's real vector — major
**Where:** `test_sync.py::test_the_handshake_gives_each_side_what_it_lacks` (and `YClient.handshake` generally).
**Checked:** read against `crdt.diff`/`state_vector` and plan decision 14; **unverified by running** (no `pycrdt`).
The joining client holds only `mine`, and nothing the server holds. So (a) a server that emits `sync_step1` with an
*empty* state vector, and (b) one whose `sync_step2` is the full state rather than `diff(client_sv)`, both pass:
the client ends with `{seeded, mine}` and the stored row holds `{mine}` either way. The pure `diff` and
`state_vector` are tested in `test_crdt.py`, but nothing proves the socket handlers *use* them — the plausible
wrong build is "send `load_state` straight back". **Fix:** one more case where the client already holds a key the
server also holds (log seeded with `a`; client pre-loaded with the same update `a`, plus its own `b`): assert the
stored row holds only `b`, and that the `sync_step2` bytes, applied to an *empty* `pycrdt.Doc`, do not contain
`a`. (`YClient.handshake` would need to keep the diff it received.)

### 3. The report's count — minor
`test_sync.py` is "19" in the report; it has 20 tests. No effect on the review.

### 4. A garbage payload may not raise from `pycrdt` — minor, for the code pair
`test_garbage_is_not_an_update` and the 400 integration case assume `pycrdt.Doc.apply_update` raises on
`b"this is not a yjs update"`. If the pinned version surfaces a decode failure as a Rust panic
(`PanicException`, a `BaseException`) or accepts a truncated update, `is_update` must handle it. Not a test
fault; the test is right to demand `False`.

## Left for later stages

- **Code-writer:** `pycrdt` and `yjs` API names in the tests were never run (the report says so too): `Doc.get(name,
  type=Map)`, `get_update(sv)`, `get_state()`, `apply_update`, `Map.items()`; `Y.encodeStateAsUpdate/Vector`. A
  wrong name is a test fix, which is the test pair's through a send-back — check them first once the libraries
  are installed (Task 6).
- **Code-writer:** `LogRow.seq`/`.update` and `fold_document` committing are the writer's reading of an interface
  the plan left open; accepted.
- **Code-writer:** the Compose ping override and `.env.example` lines are untested config (the plan says so); the
  journey's offline scenario needs the 2 s Canvas ping, or "Grace's canvas is offline" times out at 60 s.
- Carried from plan review 2: a yjs-made-bytes fixture read by `canvas.crdt`; a header line on dropped windows in
  `canvasSync.ts`.
- `normaliseTransform` with a negative scale asserts only width and height (the plan names no `x`/`y` rule); the
  code-writer's choice stands.

## Checked and sound

- **Red for the right reason:** every failure above is a missing module, export, element or setting; none a typo,
  path or fixture error. Each load failure is right: every test in that file needs the missing module (the
  settings test imports `build_asgi_app` inside its test so its siblings run).
- **Existing tests:** the 20 existing integration tests, the 3 existing chart tests, `DesignView`'s other 5 and
  `App.designs`' 10 still pass; the `/canvas` assertion and the empty-region test are replaced as the plan says,
  and nothing else was loosened (`git diff HEAD~1` over the modified files).
- **Report matches the tree:** every changed file is in the plan's file map; no production code, config or docs
  written; `setup.ts` mocks a missing module and the suite still loads.
- **Boundaries:** 1,048,576 / 1,048,577 literals on both sides, in Python and in `canvasSync`; fold 199/200/201;
  25 %/400 % held and clamped from both directions; 1.9/2 units per dimension; 29/30/31 characters and an emoji.
- **Guards have positives:** `silent()` is always anchored by a peer's receipt or the next small update; the 413 and
  400 cases end with an accepted small update; `test_a_second_tab…` anchors on tab two.
- **Wrong builds walked through their fixtures:** ack before append (held `LOCK TABLE`), relay to the sender, state
  read before rooms (held `document_state` lock), default frame limit (1.04 MB update), delete-all fold (row 4),
  `FOR UPDATE` (5 s timeout), unlocked folds (`{True, False}`), a move that re-sets the shape map (concurrent
  delete), insertion-order paint, drop-until-joined and send-before-ack (held join ack), vector comparison for an
  offline delete, a root-level key listener (keys fired at `body` with focus asserted), writing per keystroke, a
  wheel that writes — each fails a named test.
- **Journey:** every step binds; no step navigates between the draw and the other person's row; scenario 1's last
  `Then` follows a reload and a fresh open; scenario 2 waits for the real drop and the banner before drawing.
