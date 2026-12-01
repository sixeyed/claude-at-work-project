# Code review — gh-17, round 3: approved

The writer has resolved round 2's only finding. Every `scripts/test.sh` layer was rerun after the
last code change, and `docs/test-report.md` shows all four layers passing at `e35b47b6fb07`. That
includes the presence journey. The green report now has *Review responses*. Nothing that feeds a
test layer has changed since that revision, and no critical or major finding is open.

## Responses checked

| Earlier finding | Writer's response | Outcome |
|---|---|---|
| R2-1. No layer was rerun, and the green report wasn't updated (major) | Reran `lint unit integration` and then `e2e`. Unit is 2524 (+3), integration 703, e2e 31/0. Added *Review responses* covering round 1's four findings and round 2's one | **Resolved.** `docs/test-report.md` shows Lint, Unit 2524, Integration 703 and End-to-end 31 all passed at `e35b47b6fb07`. That matches the report's numbers. "Ada sees where Grace points and what she selects, and sees her go" is passed, both in the report and in `build/test-results/e2e.xml` |
| R1-1 to R1-4 | Already resolved in round 2. Now listed in *Review responses* | Resolved (checked in round 2) |

## What ran

- `git diff --name-only e35b47b HEAD` lists only `03-green-report.md`, `run/history.log`,
  `run/state.json` and `docs/test-report.md`. None of them is an input to any layer. So the
  report's revision has the same code as this tree.
- `uv run pytest src/services/canvas/tests/unit -q`: **72 passed**. That matches round 2.
- I sketched nothing and ran no mutants this round. No code changed, so no mutant could reach
  anything new.

## Findings

None.

## Unpinned

Round 1's and round 2's lists still stand:

- selection on a new socket;
- cursor colour;
- `pointer-events-none`;
- the Konva outline;
- the re-render split;
- rejoining on one socket;
- the `title` on your own avatar.

## Left for the human

- **Touch:** nothing handles `pointercancel`. Check it on a phone on the preview.
- **Token rotation:** cursors and the header go blank for a moment when the token rotates.
- **Assumed plan rows:** 9, 16, 17, 23–28, 31 and 33.
- **Green report title and *What ran*:** the title still says "round 1", and *What ran* still gives
  round 1's counts. *Review responses* says those counts are superseded. This is wording only.

## Checked and sound

- The test report is at one revision for all four layers, and no layer's input has changed since.
- *Review responses* covers every finding from rounds 1 and 2.
