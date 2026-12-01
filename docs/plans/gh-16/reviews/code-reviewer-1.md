# Code review — gh-16, round 1: send_back

The build matches the plan task for task, every suite I ran is green, and the record is written.
One major bug remains, and no approved test covers it. `load_state` reads the snapshot and then the
log in two statements, so a fold that commits between them serves a state missing everything it
folded. A probe against the real code fails. That goes back to the test pair for a red test
(`code-reviewer-sendback-4.md`), and then to the code-writer for a one-line reorder. Everything else
is minor.

## Expectations                 (round 1 — written before the code was opened)

Note: the plan's *Found while building* was on the page I read with the plan (the plan file is read
whole). It says only versions, `is_update` catching `BaseException`, and the send-back. Nothing else
of the writer's was opened.

**Task 6–7 — settings, shared helpers, tables, fold, store.**
- *Unpinned:* the R1 comment corrected in `settings.py`; the move to `shared/realtime.py` keeping
  bodies unchanged and Messaging keeping its private names (`realtime_writes.py` unchanged); the
  lock reading `Document` with `deleted_at IS NULL`; `.with_for_update(key_share=True)` with a
  docstring saying why; `updated_at = clock_timestamp()` (not `now()`, which would be the
  transaction's start); `update_seq += len(seqs)`; the migration's comment on the identity.
- *Takes for granted:* that **`load_state` reads the snapshot and the log consistently**. Under READ
  COMMITTED, two statements (snapshot first, then log) let another pod's fold commit in between.
  The snapshot read is the old one and the log read finds the folded rows gone, so the state served
  to `sync_step2` (and the join's state vector) **loses the folded updates**. Log-then-snapshot (a
  duplicate, harmless), one statement, or REPEATABLE READ is right. No test runs a fold between the
  two reads. The same holds for the join's fold → read sequence when another pod folds concurrently.
- *Could go wrong:* `is_update` is the only `BaseException` catch; `diff()` on a garbage
  *state vector* (`sync_step1`) can raise a pycrdt panic too — a `BaseException` that `acked`'s
  `except Exception` lets through, so the client's callback never fires (plan says 400 there). A
  fold that writes `updated_at` when it folded nothing (too much). A delete-all fold (too little —
  pinned).
- *Wrong build, test?* snapshot-then-log `load_state` — no test. `now()` for `updated_at` — no test
  distinguishes within a short transaction. Missing `deleted_at` filter on the lock/authorize —
  no test of a soft-deleted design.
- *Record:* doc 03 §4 (`seq` identity), §5 (triggers, locks).

**Task 8 — the namespace.**
- *Unpinned:* entering **and leaving** `presence:{id}` (only `doc:` is observable); `namespace=` on
  every session/room call; `sensitive=False`; disconnect handler; the 500-after-commit comment
  (decision 13); `asgi_factory` replacing `app_factory`, Dockerfile CMD; module docstring losing
  "not implemented"; authorization filtering `deleted_at` and the token's `wsp` (CH001); role
  `owner` iff `owner_id == user`.
- *Takes for granted:* `server.rooms(sid, namespace)` is local state — true for the sid's own pod,
  which is where the handler runs. `enter_room` with a Redis manager is local. `skip_sid` on emit
  through `AsyncRedisManager` skips across pods (only the sender's pod has it).
- *Could go wrong:* `sync_step1` from a joined client computing the diff from a stale read (above);
  a fold raising inside `join_document` after the rooms were entered (joined but acked 500 — the
  client never sets joined; acceptable). Relay before commit (pinned). Bytes arriving as `str`
  (size of a str vs bytes).
- *Wrong build:* `skip_sid` omitted (pinned); `to=sid` omitted on `sync_step1` (would broadcast —
  test? the joiner-in-room test might not catch a broadcast to the room); `presence:` never left.

**Task 9 — reachable.** Unpinned: Compose test ping `"2"` with a comment; `.env.example` lines; the
NetworkPolicy comment; values-k3d comment. Chart tests pin the rest.

**Task 10 — the SPA's rules and sync.**
- *Unpinned:* `connectCanvas`'s URL/`path`/transports (mocked everywhere); remote updates applied
  with the provider as origin (pinned by "never echoes"); `useShapes` caching a snapshot per update
  (an uncached `getSnapshot` loops `useSyncExternalStore`); the header note for decision 19 and the
  plan-reviewer's "a dropped window drops the small edits merged into it" note.
- *Takes for granted:* that a new `CanvasSync` built on an **already connected** socket (the
  refusal path) joins at once — the `connect` event will not fire again. Pinned by the hook's
  refusal test. That `doc.destroy()` on a refusal and on unmount happens once and that the **doc is
  StrictMode-safe**: created and destroyed in one effect, not in `useState` with an effect cleanup
  (StrictMode's mount-unmount-mount would destroy the live doc). Not tested.
- *Could go wrong:* the unmount `leave_document` emitted on a disconnected socket goes into
  socket.io-client's send buffer (harmless once closed). A `sync_step1`/`sync_step2` from an old
  socket after rotation reaching the new provider (each provider owns its socket's listeners).
  The refused flag stopping a second `onRefused` (pinned).
- *Wrong build:* a provider keyed into the socket effect (so a refusal opens a new socket — pinned
  by the 1-socket assertion).

**Task 11 — the editor.**
- *Unpinned (Konva, stubbed in Vitest):* **an `Ellipse` positioned by its centre** — its
  `dragmove` reports the centre, so `onMove` must be given `x − width/2`, and its `transformend`
  likewise; a build that forwards `node.x()` moves every dragged ellipse by half its size, on every
  client. The Transformer's scale reset to 1 after `transformend`; `preventDefault` on wheel; the
  editing shape not drawn; Stage position/scale from the view; pointer positions converted with
  `toCanvasPoint`; the `data-testid="canvas-stage"` container.
- *Takes for granted:* that a selection still names a shape — after **another user deletes the
  selected shape**, the palette and Transformer refer to nothing (ops are no-ops, so harmless,
  but the palette stays up).
- *Could go wrong:* **text committed twice** — Enter commits and closes the box; the focused
  textarea's removal or a later blur can fire `onBlur` and commit again (a second text shape for a
  new text). Escape then blur likewise commits what Escape cancelled. Needs a one-shot guard.
- *Wrong build:* listener on the editor root (pinned); Delete in a field (pinned); keystroke writes
  (pinned).

**Task 12 — the record.** Register D10/D11/D21 🟢 with what is built; D50 new 🟢; two ADRs; doc 03
§2, §3.2 (path, acks 404/400/413, binary, not-joined 404), §4, §4.1, §5 (triggers, `FOR NO KEY
UPDATE`), §6 (ping in, interval out), §8, §9; doc 06 §2, §5.1, §5.3, §9; conventions §6 (`canvas`
channel, path, chart CORS); the vocabulary doc; nothing left by the sweep
(`SNAPSHOT_INTERVAL`, `app_factory`, "not routed until real-time").

## What ran

- `npm --prefix src/frontend test` → 76 files, **857 passed**. `run typecheck` → clean. `run lint`
  → clean. `run build` → built (the usual >500 kB chunk warning).
- `uv run pytest src/services/canvas/tests/unit src/services/shared/tests/unit
  src/services/messaging/tests/unit src/services/testkit/tests/unit/test_canvas_chart.py -q` →
  **287 passed**. `uv run ruff check` on canvas, shared and messaging → all checks passed.
- `python3 .claude/hooks/checks/conventions.py` over the ten changed Python files → no findings.
- **`scripts/test.sh` evidence:** `docs/test-report.md` has Lint and Unit (2391) passed at
  `011c34ba8b91`, and Integration (684) and E2E (30) passed at `0506efbe5642`.
  `git diff --name-only 0506efb HEAD` lists only plan/report/review files, the run state, and two
  Vitest test files. None of them is an input to the integration or e2e layer. The report's
  *Drawing together on a design* journey shows 2 of 2 passed, and `build/test-results/e2e.xml`
  names both canvas scenarios. The counts match the green report.
- No test, helper or fixture was touched by a code-writer commit (`git log --name-only a7ceca3..HEAD`).
  Only the test-writer's round 3 (`9c7f165`) changed tests, as the send-back asked.
- **Probes and mutants** (sketch copies, all reverted, sketch cleaned):
  - *Probe, `canvas/updates.py` `load_state`:* a fold committed between its snapshot read and its
    log read (held with `LOCK TABLE document_updates IN ACCESS EXCLUSIVE MODE`, reader asserted
    blocked) → **failed**: `assert {} == {'a': 1, 'b': 1, 'c': 1}`. With the reads swapped (log
    first), the probe passed and `test_sync.py` and `test_snapshots.py` (29) passed.
  - *Mutant, `canvas/realtime.py`:* `sync_step1` emitted to `doc:{id}` instead of `to=sid` →
    **caught**, 3 failures in `test_sync.py` (`…second_tab…`, `…leaving_stops_the_relay`, one more).
  - *Mutant, `canvas/realtime.py`:* `presence:` room never entered → **survived**
    (`test_sync.py` and canvas unit, 58 passed).
  - *Mutant, `TextEditor.tsx`:* one-shot `done` guard removed → **survived**
    (`DesignEditor.test.tsx`, 33 passed).
  - *Probe, `useCanvasDoc` under `<StrictMode>`:* one live socket, doc not destroyed, joined, an
    edit reaches one `sync_update` and one `join_document` → **passed**. The same probe also passed
    against a mutant without the `isDestroyed` branch, because Yjs's destroyed doc re-takes
    listeners on StrictMode's re-mount. The branch is defensive, not load-bearing.

## Conformance

| Plan task or decision | Code | Outcome |
|---|---|---|
| T6 deps, versions recorded | `pyproject.toml`, `uv.lock`, `package.json` | as planned |
| T6 `shared/realtime.py`, Messaging keeps private names | `shared/realtime.py`; `messaging/realtime.py:67-69` | as planned; `shared/__init__.py` not changed (minor 3) |
| T6 settings: pings in, interval out, R1 comment | `settings.py` | as planned |
| T7 migration, models, rules, crdt, updates | as listed | as planned |
| D12 `FOR NO KEY UPDATE`, delete exactly `seqs`, `clock_timestamp()` | `updates.py:93-143` | as planned |
| D9 `is_update` (and a garbage vector on `sync_step1` → 400) | `crdt.py:53-71`, `realtime.py:212-218` | as planned |
| D13 fold after relay, before ack, with the 500 note | `realtime.py:245-254` | as planned |
| D14 join order; D15 not-joined 404 | `realtime.py:160-189, 93-106` | as planned |
| D10 `max_http_buffer_size`; client pre-check | `realtime.py:69,123`; `canvasSync.ts:159-168` | as planned |
| T8 `build_asgi_app`, `asgi_factory`, Dockerfile CMD, docstring | `main.py`, `Dockerfile` | as planned |
| T9 ingress, CORS, values, k3d 2, Compose ping 2, `.env.example`, NP comment | as listed | as planned |
| D18/D19 pending window, diff rule, header notes | `canvasSync.ts` | as planned |
| D17 socket lifetime; doc per design + generation | `useCanvasDoc.ts` | as planned |
| T11 editor, document key listener (D31), Konva-only stage, ellipse centre, scale reset, wheel `preventDefault` | `DesignEditor.tsx`, `CanvasStage.tsx` | as planned |
| D20–27 assumed decisions | editor, shapes, TextEditor | as planned |
| T12 register, ADRs, docs 03/06, conventions §6, vocabulary, sweep | docs | as planned; doc 03 §8 one stale line (minor 2) |
| T13 first real run | — | not done; left for the human (green report) |

## Findings

### 1. A state read that straddles a concurrent fold serves a document missing the folded updates — major
**Where:** `src/services/canvas/canvas/updates.py:53-59` · **Checked:** probe failed (*What ran*).
`load_state` runs `_snapshot` and then `_log` as two READ COMMITTED statements. A fold on any pod
(the join trigger or the 200-row trigger) that commits between them deletes rows the reader has not
yet read, and puts them into a snapshot the reader has already passed. `sync_step1`'s `sync_step2`
then leaves those updates out, and for a design never folded before that is the whole document.
The client (a late joiner or a reconnect) shows a partial or empty canvas, and later relayed updates
that depend on the missing structs are parked by Yjs. It stays diverged until a reload. This breaks
Req 8 and the "late joiner: nothing missed" path. Storage is unaffected. Joins fold whenever they
find a log, so two people opening the same design at once is enough to hit the window. **Fix:**
read the log before the snapshot (verified in the sketch). It needs a red test first:
`code-reviewer-sendback-4.md`.

### 2. Doc 03 §8 still says the document cap is "enforced on snapshot" — minor
**Where:** `docs/design/03-canvas-service.md` §8, the `CANVAS_MAX_DOC_BYTES` line · **Checked:**
read. The rest of §8 now describes what is built, but no fold checks `CANVAS_MAX_DOC_BYTES`, and the
issue puts the cap out of scope. Mark it as not built yet (gh-16).

### 3. `shared/__init__.py` does not re-export the moved helpers, and the report says "no departures" — minor
**Where:** plan file map (Task 6) vs `shared/__init__.py` (unchanged) · **Checked:** `git diff`.
Every caller imports from `shared.realtime`, so nothing breaks. Either export them or record the
departure in the report.

## Unpinned

- **TextEditor's one-shot guard** (`done`): its removal survives. Reading says Enter/Escape followed
  by the blur of the unmounting textarea commits once, because the guard is there. jsdom fires no
  blur on removal, so only the first real run can show it.
- **`presence:{id}`** entered and left: its removal survives. Nothing reads the room in this issue.
- **Konva** (`CanvasStage.tsx`): the ellipse centre ↔ top-left conversion on drag and transform,
  the scale reset, `preventDefault` on wheel, the editing shape hidden, and pointer → canvas units.
  All read right (`CanvasStage.tsx:114-153, 192-203, 206`). The journey drives only a rect/ellipse
  draw and the palette, never a move or a resize.
- **`useCanvasDoc` in StrictMode:** the probe passes. No approved test mounts in StrictMode.
- `connectCanvas`'s URL, `path` and transports are proven only by the journey, which passed.

## Left for the human

- Minor 2 and 3 above. Each is a one-line doc or export change.
- **The plan's first real run (Task 13)** has not been done. In two browsers: move and resize a
  rect, an ellipse and a text; type, then press Enter and Escape in a text box and check there is
  exactly one write; zoom to both limits; paste 3 MB into a text box and look for the notice with
  the socket still connected.
- Assumed decisions 7, 20–25, 27 and 31 are for you to read.

## Checked and sound

- Append → commit → relay (`skip_sid`) → fold → ack, in that order. Not-joined → 404. Size before
  decode. A garbage state vector → 400 through a `BaseException` catch with its reason.
- Authorization: `documents.get_document` filters on the token's workspace and `deleted_at`.
  Malformed ids → the same 404. `sensitive=False`. `namespace=` on every session and room call.
- `lock_and_read`: `FOR NO KEY UPDATE`, live row, reads the log after the lock; `write_fold`
  deletes `seq IN seqs`, `update_seq +=`, `clock_timestamp()`; an empty fold rolls back.
- `build_asgi_app` passes only `other_asgi_app` and `socketio_path`; `app_factory` is gone and
  the Dockerfile uses `asgi_factory`.
- Provider: remote updates applied with its own origin; refused flag; `destroy()` removes every
  listener and the window; joins at once on an already-connected socket.
- Hook: rotation keeps the doc; `leave_document` only on a connected socket; `connect_error`
  disconnects. Editor: `document` key listener removed on unmount; `inField` covers
  input/textarea/select/contenteditable; a selection deleted elsewhere drops out
  (`DesignEditor.tsx:84`). The broadcast `sync_step1` mutant was caught.
- Record: register D10, D11 and D21 are 🟢 with what is built, and D50 is new; both ADRs exist;
  docs 03 and 06 and conventions §6 match the code; the sweep grep is clean; the chart CORS line
  matches Messaging's.
