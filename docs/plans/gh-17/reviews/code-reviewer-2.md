# Code review — gh-17, round 2: changes_requested

The code is now right. All four round-1 findings are fixed in the tree, and every check I can run
passes. But the rework is not finished, for two reasons. The green report has no *Review responses*
and still describes round 1. And the committed `docs/test-report.md` was not rerun, even though two
of its layers' inputs changed: Canvas's `presence.py` is on the presence journey's path, and the
unit layer's count doesn't include the three new tests. Neither needs a test or a code change: the
code-writer reruns the scripts and writes the report.

## Responses checked

The green report has **no Review responses section**. The code-writer tried to append one with a
heredoc, which was refused (`run/refused.log`, step 16), and did not write it with Edit afterwards.
So I checked each finding against the diff `887ac30..e8de7a4` instead.

| Earlier finding | Writer's response | Outcome |
|---|---|---|
| 1. A huge-integer coordinate raises in `_is_coordinate` (major) | `presence.py:39-43` adds `try: return math.isfinite(value)` / `except OverflowError: return False`, with a comment | **Resolved.** The send-back's fix, exactly. The test-reviewer saw the 10**400 cases red at round 4; all 72 Canvas unit tests pass now |
| 2. Doc 03's join sequence and as-built item 5 leave out `peer_joined` (minor) | Both now put "emit `peer_joined` to the others" between entering the rooms and the fold / `sync_step1` | **Resolved.** Matches `realtime.py`'s order as read in round 1 |
| 3. Vocabulary §39 says "six phrases" (minor) | Heading says "seven phrases" | **Resolved** |
| 4. Your own avatar's tooltip is "{name} (you)" (minor) | `PresenceBar.tsx:34` is `title={name}`; `aria-label` keeps "(you)" | **Resolved.** As the plan's markup gives it. The journey's `_avatar` looks for `title="{name}"` on peers only, so it is unaffected |

## What ran

- `uv run pytest src/services/canvas/tests/unit -q`: **72 passed**. That is 69 plus the round-4
  test pair's 3. `uv run ruff check src/services/canvas`: all checks passed.
- `npm --prefix src/frontend test`: **81 files, 955 passed**. `run typecheck`: clean. `run lint`:
  clean. `run build`: built (only the usual chunk-size warning).
- `python3 .claude/hooks/checks/conventions.py` on `presence.py` and `PresenceBar.tsx`: no
  findings.
- **Evidence for `scripts/test.sh`:** `docs/test-report.md` is unchanged since round 1. Lint, unit
  (2521) and integration (703) are recorded at `4ccd64f3c975-dirty`, and e2e (31) at
  `5667b12e91e3`. Since then, `git diff --name-only 5667b12 HEAD` includes
  `src/services/canvas/canvas/presence.py`, `src/services/canvas/tests/unit/test_presence.py` and
  `src/frontend/src/features/presence/PresenceBar.tsx`. All three are inputs to unit. `presence.py`
  and `PresenceBar.tsx` are also inputs to the Canvas and frontend images that integration and e2e
  run. See finding 1.
- **No mutants or probes this round.** The change is a single `try/except` in a pure function. The
  test pair's round-4 cases pin it both ways: 10**400 dropped on each axis (red before the fix),
  and 10**300 kept (that test catches an over-reaching fix that drops every large int). The title
  change is one attribute. No round-1 mutant reaches either change.
- `git status --short` before writing this review: clean. Nothing was sketched, so there is nothing
  to clean.

## Findings

### 1. The rework reran no `scripts/test.sh` layer, and the green report wasn't updated — major
**Where:** `docs/test-report.md`, `docs/plans/gh-17/03-green-report.md` · **Checked:** the git
diff and the report's revisions above; `run/history.log` step 16; `run/refused.log` step 16.

*A rework pass* says the code-writer reruns each of the plan's `scripts/test.sh` layers whose
inputs it changed, so the committed report shows each layer's result for the tree it last depended
on. This pass changed Canvas code and SPA code, and the test pair added Canvas unit tests. None of
the layers was rerun:

- **Unit** still shows 2521 at `4ccd64f3c975-dirty`. That tree has neither the fix nor the three
  new tests.
- **Integration** builds nothing from the SPA, but `presence.py` is Canvas code, and
  `integration/test_presence.py` reaches it.
- **End-to-end** is the plan's Task 9 journey. The writer's summary says no journey reaches the
  changed code. That is wrong: every time Grace points in `presence.feature`, Canvas's
  `awareness_update` calls `clean_awareness` → `_is_coordinate`. The SPA image also rebuilds with
  the `PresenceBar` change.
- **Lint** doesn't show the two changed files either.

The green report also has no *Review responses*. The shared context says the reviewer checks that
section first, and nothing is skipped silently. Its *What ran* still gives round 1's numbers (69
Canvas unit, 108, 2521).

I expect every layer to pass, because the change is small and I ran unit by hand. But the
committed record doesn't show it, and the acceptance-reviewer and the human read that record.

**What settles it:**
- Run `scripts/test.sh lint unit integration`, then `scripts/test.sh e2e`, so that
  `docs/test-report.md` shows each layer at this tree's revision. The unit count should go up by 3.
- Add a *Review responses* section to `03-green-report.md` with one line per round-1 finding, using
  Edit, not a heredoc.
- Update *What ran* with this round's results.

## Unpinned

Round 1's list still stands. It covers selection on a new socket, cursor colour,
`pointer-events-none`, the Konva outline, the re-render split, and rejoining on one socket. One
thing is added this round:

- **The `title` on your own avatar.** No Vitest test reads it. The journey reads only peers'
  titles. Only reading protects it. It is `title={name}` today.

## Left for the human

- Round 1's items still stand. **Touch:** `pointercancel` isn't handled, so check it on a phone on
  the preview. **Token rotation:** cursors and the header blink empty briefly. **Assumed plan
  rows:** 9, 16, 17, 23–28, 31 and 33.

## Checked and sound

- `_is_coordinate` refuses `bool`, then non-numbers, then non-finite and overflowing values. The
  comment says why. `clean_awareness`'s other paths are unchanged.
- Doc 03's join sequence and as-built list now agree with §3.2's table and with the code's order.
- Vocabulary §39's heading matches its list.
- `PresenceBar`: `title={name}` on every avatar, and `aria-label` "(you)" only on yours, as the
  plan's markup gives them.
- No file outside the three findings' targets changed in the code-writer's pass, apart from the
  run files. No test or helper was touched by the code-writer.
