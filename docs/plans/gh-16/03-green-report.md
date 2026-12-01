# Green — gh-16, round 2

## Review responses
- **Send-back 4 / finding 1 (major):** fixed. `canvas/updates.py` `load_state` now reads the log before the snapshot, with a docstring saying why; doc 03 §5 item 4 records it. The new `test_a_state_read_across_a_concurrent_fold_keeps_every_update` passes; canvas integration 52 passed.
- **Finding 2 (minor):** fixed — doc 03 §8 marks the `CANVAS_MAX_DOC_BYTES` cap as not built (out of scope).
- **Finding 3 (minor):** recorded as a departure: the moved helpers are not re-exported from `shared/__init__.py`; every caller imports `shared.realtime`. Left for a later stage.
- Rerun after the change: `scripts/test.sh lint unit integration` → passed (integration **685**); `scripts/test.sh e2e` → passed. Vitest and the frontend were not touched.

# Green — gh-16, round 1

The build is complete: Canvas's `/canvas` Socket.IO namespace, the append log and `pycrdt` fold, the chart/Compose changes, the SPA's provider, shape operations and editor, and the record. Everything is green. The five tests I sent back (`reviews/code-writer-sendback-3.md`) were fixed by the test pair; no production code changed, and they pass against the build as it stood.

## Round-trip after the send-back
Only `App.designs.test.tsx`, `canvasSync.test.ts` and the red report changed. I reran both files (42 passed), the whole Vitest suite (**857 passed, 0 failed**), typecheck (clean) and `scripts/test.sh lint unit` (**lint and unit passed**; coverage 94.57% lines), so `docs/test-report.md` holds a green unit layer. Integration (684) and e2e (30) were not rerun: no input to them changed (the only changes are Vitest test files), and their last results in the report stand.

This pass **resumed a build an earlier attempt left committed** (`0506efb`, "failed at code-writer": no report was written). I read and verified the code as it stood rather than rebuilding, and changed no production file.

## Baseline
The tree held the earlier attempt's code, so the red set could not be re-observed as red. Against the red report: the 706 pre-existing Vitest tests still pass; the new files now load and run.

## Built
| Task | Files | Tests now | Notes |
|---|---|---|---|
| 6 deps, settings, shared helpers | `canvas/pyproject.toml`, `uv.lock`, `package.json` + lock, `shared/realtime.py`, `messaging/realtime.py`, `canvas/settings.py` | pass | `pycrdt>=0.12,<0.13`, `python-socketio>=5.16`, `yjs ^13.6.33`, `konva ^9.3.22`, `react-konva ^19.3.2` |
| 7 tables, rules, fold, store | `0002_document_log.py`, `models.py`, `rules.py`, `crdt.py`, `updates.py` | pass | `FOR NO KEY UPDATE`; `is_update` catches `BaseException` (waived with reason) |
| 8 namespace | `canvas/realtime.py`, `main.py`, `docker/canvas/Dockerfile` | pass | `build_asgi_app`, `asgi_factory` |
| 9 reachable | `ingress.yaml`, canvas `configmap.yaml`, `values*.yaml`, `docker-compose.test.yml`, `.env.example`, `networkpolicy.yaml` | pass | chart tests pass |
| 10 SPA rules and sync | `uuid7.ts`, `shapes.ts`, `useShapes.ts`, `view.ts`, `keys.ts`, `stageProps.ts`, `canvasSync.ts`, `useCanvasDoc.ts`, `socket.ts`, `config.ts` | pass | |
| 11 editor | `DesignEditor`, `Toolbar`, `FillPalette`, `LayersPanel`, `TextEditor`, `CanvasStage`, `DesignView` | pass | |
| 12 record | register D10/D11/D21 🟢 + D50, two ADRs (`261201-…`), docs 03, 06, conventions §6, vocabulary doc | n/a | sweep grep is clean (remaining hits are other services' own `app_factory`, and doc 03's note that the interval was removed) |

## What ran
- `npm --prefix src/frontend test` (whole): **857 passed, 0 failed** (after the test fixes). `scripts/test.sh lint unit`: passed.
- `npm --prefix src/frontend run typecheck`: clean. `… run lint`: clean. `… run build`: built.
- `uv run pytest src/services/canvas src/services/shared src/services/testkit/tests/unit/test_canvas_chart.py`: 228 passed.
- `scripts/test.sh integration`: **684 passed** (baseline 653).
- `scripts/test.sh e2e` (whole layer): **30 passed** (baseline 28 + the two canvas scenarios) — the journey's first run is green, including the browser→`pycrdt`→reload round trip.
- `python3 .claude/hooks/checks/conventions.py` over every changed Python file: no findings. `.claude/hooks/security.sh`: clean.
- The report holds the last run of each layer; integration and e2e were run after the final code, unit after it too.

The five earlier failures (send-back 3) are fixed in the tests and pass.

## Beyond the tests
- Decision 12's lock and docstring: `updates.lock_and_read` (`with_for_update(key_share=True)`, CH009 filter).
- Decision 10's two parts: `canvasSync.tooLarge` pre-check before every `emit`; `MAX_FRAME_BYTES` in `canvas/realtime.py`.
- Decision 18/19 and the header note on small edits dropped with a refused window: `canvasSync.ts` header.
- Decision 31 (document-level key listener), 17 (socket lifetime), 32 (CORS list): `DesignEditor.tsx`, `useCanvasDoc.ts`, canvas `configmap.yaml`.
- Konva is imported only by `CanvasStage.tsx`.

## Departures from the plan
None in the code.

## Picked up from earlier reviews
- `is_update` and the Rust panic: `crdt.py` catches `BaseException` (the waiver sits above it, with its reason).
- `pycrdt`/`yjs` API names: all work as the tests wrote them; no test fix needed.
- Header note on dropped small edits (plan-reviewer-2): in `canvasSync.ts`.
- yjs-made-bytes fixture: not added; the journey's reload proves interop.

## Left for the human
- The plan's **first real run**: two browsers on `docker compose up -d --build` — draw, move, resize, recolour, type; reload; drop the network; zoom to both limits; paste 3 MB into a text box and look for the notice with the socket still `connected`. The journey drives one drag and the palette only.
- Assumed decisions to read: 7, 20–25, 27, 31.
- Merging `main` if it has moved.
