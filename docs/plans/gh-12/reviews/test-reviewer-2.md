# Test review — gh-12, round 2: approved

All four round-1 findings are fixed, and the diff since round 1 touches only the three test files they named. The rework changed nothing else.

## Responses checked
| Earlier finding | Writer's response | Outcome |
|---|---|---|
| 1 (major) heading assertion fails an editor-in-`<h1>` build | `Enter saves…` now asserts no button named "Homepage", input still present and `readonly`. | resolved. An optimistic build closes the editor and shows that button, so it fails. A correct build with the input inside the heading passes, because the assertion no longer reads the heading's name. I read the diff. I did not re-sketch it. |
| 2 (minor) Escape/unmount-blur claim overstated | Report wording corrected. | resolved |
| 3 (minor) owner name needs its own element | `{ exact: false }` on both `findByText('Grace Hopper')` calls. | resolved |
| 4 (minor) PATCH on a missing or malformed id | `test_renaming_a_missing_or_malformed_id_is_the_same_404` added. It uses a fresh `uuid7()` and `not-a-uuid` and asserts problem+json and the detail. | resolved |

## What ran
- `git diff HEAD~1 -- src/`: three test files changed, with no assertion removed or loosened. The one swap in the first file moves from the heading to the button, and keeps the input checks.
- `uv run pytest src/services/canvas/tests/integration/test_documents.py -q`: 19 errors, all `No module named 'canvas.migrations'` in setup. This is the planned red, and the new test fails the same way.
- The helpers the new test uses (`uuid7`, `PROBLEM`, `NOT_FOUND`, `rename`) are all defined in the file.
- I ran no new sketch. The round-1 sketches (Canvas 38/38, frontend 82/82 on the correct builds) are unaffected. The only changed assertions are the ones above, plus one new request for the missing and malformed ids, which the correct sketch's shared `None` branch answers with the same 404.

## Findings
None open.

## Left for later stages
- `DesignView` must not add a second **Designs** link on an open design (`App.designs` uses `getByRole`).
- The unmount-blur on Escape is covered only by reasoning and the journey. jsdom fires no blur on unmount.
- Plan review findings 3–5 stay with the code-writer: the typecheck gate, create in flight across a workspace switch, and doc 06's D48 paragraph.

## Checked and sound
- Everything round 1 listed as sound is untouched by the diff.
- The report matches the tree: the changed files are in the plan's file map and the report.

**Verdict: approved.** No critical or major finding is open.
