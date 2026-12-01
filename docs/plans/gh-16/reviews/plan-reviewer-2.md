# Plan review — gh-16, round 2: approved

All five round-1 findings are fixed in the plan, each with a decision row and a RED test that fails the build
the finding described. I checked the two library claims the fixes rely on (SQLAlchemy's lock clause, the chart's
rendered origin) against the installed code and the templates. No critical or major finding is open. Two new
minors go to the test pair.

## Responses checked

| Earlier finding | Writer's response | Outcome |
|---|---|---|
| 1. No Canvas CORS list in the chart (critical) | Decision 32; Task 2 `test_the_canvas_socket_checks_the_configured_origin`; Task 9 ConfigMap line copied from Messaging's; Task 12 Conventions §6 | **resolved.** Checked: `templates/messaging/configmap.yaml:19-22` renders `{{ list (required … .Values.origin) \| toJson \| quote }}`. `test_canvas_chart.py:51` renders with `origin=http://a.localhost`, so the asserted `'["http://a.localhost"]'` is the value a copy of that line produces. `templates/canvas/configmap.yaml` has no such key today, so the red is genuine. Canvas `Settings` already has `cors_allowed_origins` (`canvas/settings.py:26`), and Task 8 feeds it through `socket_allowed_origins` as Messaging does |
| 2. `FOR UPDATE` blocks appends, test hangs (major) | Decision 12 → `FOR NO KEY UPDATE` via `.with_for_update(key_share=True)`; the test wraps the append in `wait_for(…, 5)` | **resolved.** Checked: the installed `sqlalchemy/dialects/postgresql/base.py:2181-2182` emits `FOR NO KEY UPDATE` for `key_share=True` without `read`. In PostgreSQL's row-lock table, `FOR KEY SHARE` (the FK check) conflicts only with `FOR UPDATE`, and `FOR NO KEY UPDATE` conflicts with itself. So folds still serialize with each other, appends pass through, and a `FOR UPDATE` build fails the test on `TimeoutError` instead of hanging. `test_two_folds_at_once_fold_once` still holds under READ COMMITTED: the second fold reads the log in a statement after its lock wait, so it sees an empty log |
| 3. Over 2 MiB still closes the socket (major) | Decision 10: the provider never sends bytes over `MAX_UPDATE_BYTES`, whether a merged window or a handshake diff, and treats it as a 413. canvasSync tests: the `tooLarge` boundary pair, and a 3,000,000-character edit both live and offline | **resolved.** The rule now covers every size from the SPA. The non-SPA case is declared under *What no test covers*, and the manual check is at 3 MB, above the frame limit. A client-side pre-check is a departure from "the server refuses", and it is recorded in a decision row, so it is settled |
| 4. Keys on an unfocused root (major) | Decision 31: a `document` listener with `inField` from the target. The editor tests fire at `document.activeElement` after asserting it is `body` | **resolved.** A key event fired on `body` never passes through the editor root, so a root listener fails these tests. See minor 2 for the Escape case |
| 5. Edit between the diff and the ack (major) | Decision 18: `pending` is kept until the ack, which flushes it. The canvasSync test holds the ack, edits after `sync_step1`, and sees exactly one send after release | **resolved.** The test fails both a drop-until-joined build and a send-before-ack build. Decision 18 records that duplicates are harmless |
| Left-for-later minors | 13/19/27 notes added; `connectCanvas` declared; the yjs fixture and the destroy-through-`App` assertion declined, with reasons | **let go.** Both reasons are sound: `yjs` is a GREEN dependency, and the hook's unmount test asserts the destroy |

## Findings

### 1. Decision rows 31 and 32 sit between 27 and 28 — minor
**Where:** Decisions table, lines 65–66. **Checked:** read the table. The numbering is out of order, but each
row is referenced by its number and nothing is ambiguous. Presentation only.

### 2. The Escape-mid-draw key test must start with focus on `body` — minor
**Where:** Task 4, `DesignEditor.test.tsx` ("Escape the same way between `onDrawMove` and `onDrawEnd`").
**Checked:** the markup puts the Tools toolbar inside the editor. If the test chooses Rectangle with
`userEvent.click`, focus stays on the tool button. A key fired at `document.activeElement` would then bubble
through the editor root, and a root listener would pass. In a browser, the mousedown on the non-focusable stage
moves focus to `body`. So that test needs the same `activeElement === body` assertion as the Delete test, with a
blur first if needed. The test-writer can do this without a plan change.

## Left for later stages

- **Test pair:** minor 2 — before firing Escape mid-draw, assert that focus is on `body`, or blur the tool button.
- **Code pair:** when decision 10's pre-check drops a window, it also drops the small edits merged into that
  window. That matches Req 12's "discards its `Y.Doc`", so nothing changes; it is worth a line in
  `canvasSync.ts`'s header.
- Carried from round 1 and declined with reasons: yjs↔pycrdt v1 interop is proven only by the journey. A
  committed fixture of yjs-made bytes, read by `canvas.crdt`, stays an option for the code pair once `yjs` is
  installed.
- Assumed decisions for the human at the end: 7, 20–25, 27, 31.

## Checked and sound

- The changes since round 1 are limited to decisions 10, 12, 13, 18, 19, 27, 31 and 32, Tasks 2, 3, 4, 7, 9,
  11, 12 and 13, and *What no test covers*. Nothing beside them was broken.
- New RED tests are all in RED tasks (2, 3, 4), and their GREEN counterparts are in Tasks 7, 9, 10 and 11. The
  file map has the Canvas ConfigMap row.
- Length: 600 lines including *Review responses* (17 lines), so 583 lines count. In range.
- Base commit `31c3e75` is `main` in the primary checkout (`git worktree list`). The branch head is `b86a74b`,
  the plan-writer's round-2 commit.
