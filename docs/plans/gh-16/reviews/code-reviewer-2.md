# Code review — gh-16, round 2: approved

The major finding from round 1 is fixed. `load_state` now reads the log before the snapshot, with a
docstring that says why, and doc 03 §5 records it. The red test the test pair added now passes, and
nothing beside the fix has broken. One minor finding stays open (3) and is left for the human. No
critical or major finding is open.

## Responses checked

| Earlier finding | Writer's response | Outcome |
|---|---|---|
| 1. `load_state` drops whatever a concurrent fold commits between its reads (major; send-back 4) | Log read first, then snapshot. A docstring explains why, and doc 03 §5 item 4 says so | **Resolved.** `updates.py:53-65` reads `_log` and then `_snapshot`. `test_a_state_read_across_a_concurrent_fold_keeps_every_update` passes. This is the same fix I ran in round 1's sketch |
| 2. Doc 03 §8 says the cap is "enforced on snapshot" (minor) | Marked as not built yet, out of scope for gh-16 | **Resolved.** |
| 3. `shared/__init__.py` doesn't re-export the moved helpers, and the report says "no departures" (minor) | Recorded in Review responses as a departure, left for a later stage | **Let go** (minor). The response line is the only record. The round-1 *Departures from the plan* still says "None in the code", and the plan's *Found while building* doesn't mention it. Left for the human |

## What ran

- `uv run pytest src/services/canvas/tests/integration/test_snapshots.py src/services/canvas/tests/integration/test_sync.py -q`
  → **30 passed**. This includes the new concurrent-fold test.
- `uv run pytest src/services/canvas/tests/unit -q` → **37 passed**.
- `uv run ruff check src/services/canvas` → all checks passed.
- `python3 .claude/hooks/checks/conventions.py src/services/canvas/canvas/updates.py` → no findings.
- `git diff 3d376bd db79af0 --name-only` (the test-reviewer's approval → the code-writer's commit):
  `docs/design/03-canvas-service.md`, the green report, the run state, `docs/test-report.md`, and
  `src/services/canvas/canvas/updates.py`. No test, helper or fixture changed.
- **`scripts/test.sh` evidence:** `docs/test-report.md` shows Lint, Unit (2391), Integration (685)
  and E2E (30) all passed at `3d376bd2958c-dirty`. That is the test-reviewer's approved tree with
  the writer's uncommitted `updates.py` and doc changes on top, which are the only differences from
  HEAD. So every layer ran against the code as it stands. The canvas integration count went from
  51 to 52, which is the new test. *Drawing together on a design* shows 2 of 2 passed. These counts
  match the green report.
- No sketch, mutant or probe this round. Round 1's probe already ran this exact fix (log first),
  and the approved test now pins it. Nothing else changed that a mutant could reach.

## Findings

None new.

## Unpinned

Round 1's list stands unchanged:
- the TextEditor one-shot `done` guard, which survived its mutant;
- `presence:{id}` being entered and left, which survived its mutant;
- Konva's ellipse-centre conversion, scale reset, wheel `preventDefault` and pointer conversion;
- `useCanvasDoc` under StrictMode, where the probe passed;
- `connectCanvas`'s URL, path and transports, which only the journey covers.

The `load_state` read order is now pinned by an approved test.

## Left for the human

- **Minor 3:** the moved real-time helpers aren't re-exported from `shared/__init__.py`. Every
  caller imports `shared.realtime`, so nothing breaks. The departure is recorded only in the green
  report's Review responses. If you want it in the plan's *Found while building* or in the export
  list, it's a one-line change.
- **The plan's first real run (Task 13)** is still to do. In two browsers:
  - move and resize a rect, an ellipse and a text;
  - press Enter and then Escape in a text box, and check each makes exactly one write;
  - zoom to both limits;
  - paste 3 MB into a text box, and look for the notice with the socket still connected;
  - open the same design in two tabs at once, and check both show the full canvas. This is the
    join/fold race that finding 1 fixed.
- Assumed decisions 7, 20–25, 27 and 31 are yours to read.

## Checked and sound

- `load_state` reads log then snapshot. Both its callers (`realtime.py:186` join, `:211`
  `sync_step1`) go through it. `lock_and_read` is unchanged and still reads after taking the lock.
- Doc 03 §5 and §8 now say what the code does.
- Round 1's *Checked and sound* stands. None of its files changed apart from `updates.py`.
