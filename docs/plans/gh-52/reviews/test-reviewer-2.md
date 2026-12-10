# Test review — gh-52, round 2: approved

Both round-1 fixes are in the tests and nothing beside them changed. No findings are open. The viewer-test margin (round-1 finding 3) was left for a later stage by the writer and stays there.

## Responses checked
| Earlier finding | Writer's response | Outcome |
|---|---|---|
| 1. Production values of Req 12 / Req 13 pinned nowhere (major) | Fixed: `test_replay_plan.py::test_default_timings_are_the_issues_numbers` pins `Timings()` to reaction 5–90, shape gap 2–3, retries 2/4/8, end pause 60, reset retry 30 | resolved — read the test (lines 236–243); it compares literals, not an imported constant. A build with other defaults fails it |
| 2. Cursor/gap order unpinned (minor) | Fixed: the draw unit test asserts each gap is waited before its own cursor and its shape, and after the previous shape | resolved — read `test_a_drawing_sends_a_cursor_before_each_shape…` (lines 319–343); the build `cursor, sleep(gap), shape` now fails |
| 3. Viewer test margin about 1.5 s (minor) | Left for a later stage | let go; it stays in Left for later stages |

## What ran
- `uv run pytest tools/seed/tests/unit/test_replay_plan.py tools/seed/tests/unit/test_replay_runner.py -q`: both files fail at collection with `ModuleNotFoundError: No module named 'seed.replay'`. That is the planned red, since every test in them needs the module.
- `git status` was clean, because the runner commits after each stage. I read the round-2 changes through the two files above and the report's Review responses.
- I did not re-run the other round-1 failures, which the round-2 changes can't reach.
- No sketch was run. `sketch.sh` can't copy `tools/seed`, so the round-1 walk-throughs stand unverified by running. The two new assertions were checked by reading.

## Findings
None.

## Left for later stages
- Viewer test margin (about 1.5 s before the first shape): a flake in `test_a_viewer_watching_sees_messages_and_shapes_arrive_live` is timing, not a bug. For the code pair.
- Round 1's other notes still stand: close an earlier `AsyncClient` before a `join` retry; the report's *For the code-writer* list (`WriteFailed` keyword-only, sync zero-arg `on_401`, `ApiWriter(settings, pkg)` with `aclose()`) is accurate and the tests need it.

## Checked and sound
- The round-1 checklist items still hold: red for the right reason, positives beside guards, both sides of each boundary, existing tests intact, and the report matching the tree.
- The changes since round 1 touch only test files and the report, so no production, config or docs file was written.
