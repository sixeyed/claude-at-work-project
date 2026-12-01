# Green — gh-17, round 1

Canvas relays and announces presence, the SPA draws cursors, outlines, chips and the header, and the record is written. Every unit, Vitest, integration and end-to-end test is green. Round 1 was sent back once (`reviews/code-writer-sendback-3.md`: `_chip` defined twice in the page object); the test pair renamed it to `_selection_chip`, and the whole e2e layer now passes.

## Baseline
I did not run a separate baseline before building. The red report's *Observed red* was read, and the tree matched it: the Canvas unit file failed to load and the SPA files failed to import. Nothing contradicted it while building.

## Built
| Task | Files | Tests now | Notes |
|---|---|---|---|
| 5 Canvas | `canvas/presence.py` (new), `realtime.py`, `rules.py`, `settings.py` | `test_presence.py` unit + integration, `test_sync.py`: 108 passed together | `awareness_update` has no `@acked` and returns `None`; `_register_presence` holds it |
| 6 Rules, store, client | `features/presence/presence.ts`, `presenceStore.ts`, `awarenessClient.ts`, `useAwareness.ts` | 76 passed (the three test files) | Incoming events are never gated on `joined` |
| 7 Editor, overlay, header | `RemoteCursors.tsx`, `PresenceBar.tsx`, `usePresence.ts` (new), `CanvasStage.tsx`, `stageProps.ts`, `DesignEditor.tsx`, `LayersPanel.tsx`, `useCanvasDoc.ts`, `DesignView.tsx`, `App.tsx` | Vitest whole suite 955 passed | |
| 8 Record | register D51, ADR `261201-presence-is-server-stamped-json.md`, doc 03 §3.2/§4.1/§6, doc 06 §3/§5.3, vocabulary §39 | lint | The sweep found no other "unbuilt" or "bytes" wording |
| 9 Verification | see below | | |

## What ran
- `uv run pytest` Canvas unit + `test_presence.py` + `test_sync.py`: 108 passed.
- `npm --prefix src/frontend test`: 81 files, 955 passed. `run typecheck`: clean. `run lint`: clean. `run build`: built.
- `scripts/test.sh lint unit integration`: passed. Unit 2521, integration 703 (baseline 2391 and 685).
- **After the send-back: `scripts/test.sh e2e` (whole layer): passed, 31 passed, 0 failed.** Only a page object changed since the unit/lint/integration runs, so those were not rerun.
- Earlier e2e run (before the send-back): **30 passed, 1 failed**: `presence.feature` at `Then Ada's layers panel shows Grace's initials on "Rectangle"`: `AssertionError: no chip for 'grace' on 'Rectangle'`. The baseline was 30 end-to-end; the journey is the 31st.
- The failure was diagnosed with a throwaway console and DOM dump in `build/sketch/` (not part of the tree). The chip, the avatar and the status were all in Ada's DOM; no page error. A filtered run with the three renamed methods patched in memory: `1 passed`.
- `python3 .claude/hooks/checks/conventions.py` on the four Canvas files: no findings. `.claude/hooks/security.sh`: clean (it printed two `mktemp` template warnings, then "Security pass clean").

## Beyond the tests
- Module docstring of `realtime.py` on presence; `rules.presence_room` and `settings.py` comments (Task 5).
- `RemoteCursors` is `pointer-events-none` and draws nothing for a `null` cursor; names come from the directory (`RemoteCursors.tsx`).
- Outlines are `Rect`s around the box, `strokeWidth 2 / scale`, `listening={false}`, under the `Transformer` (`CanvasStage.tsx`).
- The re-render split (Task 7's guidance): `usePresence.ts`' `useSelections` is stable across cursor-only events; `RemoteCursors` and `PresenceBar` call `useWorkspaceMembers` themselves (decision 20).
- `DesignView` creates one `PresenceStore` and passes it to both the header and the editor.

## Departures from the plan
- A new file, `features/presence/usePresence.ts` (`usePeers`, `useSelections`), for the re-render split.
- `selectionsByShape` takes a `Selecting` (a `Pick` of `Peer`), so the selection slice can feed it.
- `AWARENESS_TIMEOUT_MS` is defined in `presence.ts` and re-exported from `awarenessClient.ts`.
- `_register_presence(server)` has no `context` argument.
- Chip names are recomputed on each editor render, not memoised, so a late directory names them.
- `awareness_update` handler lives in `_register_presence` rather than inside the join/leave function, which kept it under the complexity limit.

## Picked up from earlier reviews
- **Code-reviewer items from plan-reviewer-2:** no `@acked` on `awareness_update`; no Postgres read, no per-event log; cursor-only events don't reconcile stage or layers (`useSelections`); the component that names cursors calls `useWorkspaceMembers`.
- **Test-reviewer-2:** cursor colour is `colourFor(userId)` for the cursor, the avatar and the chip. Shared BDD steps stay in `steps/conftest.py`.
- **Touch and `pointercancel`**: not handled; left for the acceptance-reviewer.

## Review responses
Round 2 review (`reviews/code-reviewer-2.md`) and the round-1 findings it checked:
- **1. Huge-integer coordinate (major):** fixed in `presence.py` (`try/except OverflowError` in `_is_coordinate`); Canvas unit 72 passed.
- **2. Doc 03 join sequence (minor):** `peer_joined` added between entering rooms and the fold / `sync_step1`.
- **3. Vocabulary §39 (minor):** heading says "seven phrases".
- **4. Own avatar tooltip (minor):** `PresenceBar.tsx` uses `title={name}`; `aria-label` keeps "(you)".
- **Review finding 1 (reruns and report):** reran every layer after the last change. `scripts/test.sh lint unit integration`: passed, unit 2524 (+3), integration 703. `scripts/test.sh e2e` (whole layer): passed, 31 passed, 0 failed. `docs/test-report.md` now shows both at `e35b47b6fb07`. Round 1's counts in *What ran* above are superseded by these.

## Left for the human
- Touch: `pointercancel` is not handled — check on a phone on the preview. Token rotation: cursors and the header blink empty briefly.
- The two-browser walkthrough (pan and zoom while watching, a dragged shape's cursor following, a closed tab, a late third joiner) is the acceptance-reviewer's, on the preview.
- The assumed rows in the plan (9, 16, 17, 23–28, 31, 33) are read by the human at the end.
