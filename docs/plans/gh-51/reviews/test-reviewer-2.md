# Test review — gh-51, round 2: approved

The round-1 critical finding is fixed. `a_new_cycle_drops_the_cache…` now finds the notice with `getByText(NOTICE)`, so gh-50's `role="status"` banner no longer clashes with it. The two other test-side findings are fixed as well. The stray probe file is still there, which is minor.

## Responses checked
| Earlier finding | Writer's response | Outcome |
|---|---|---|
| 1 `getByRole('status')` clash (critical) | `getByText(NOTICE)` at `App.cycle.test.tsx:238`, with a comment. Grep finds no other `role` query in the file. | Resolved. In round 1 the same line change took my correct sketch from 8/9 to 9/9, and that run is the evidence. I did not re-sketch. |
| 2 null read at App level (minor) | After the null read the test sends `c2` directly and expects the notice (lines ~330–334). | Resolved. A build that nulls the held cycle would read `c2` as a first cycle and show no notice, so this test now fails that build. I checked it by reading and did not re-sketch it. |
| 3 report sentence (minor) | The sentence under *For the code-writer* is corrected. | Resolved |
| 4 stray `test_zz_probe.py` (minor) | `rm` was refused again. | Still open. It is inert, holds a docstring only and collects nothing. The runner or a person deletes it. |

## What ran
- `npm --prefix src/frontend test -- src/App.cycle.test.tsx`: 8 failed, 1 passed. The failures are `never happened: <anchor>` and the pass is `demo_off_never_polls`, by design. This matches the report and round 1.
- No new sketch was run. The only change since round 1 is a query line and the `c2` step, and the round-1 sketch results cover the first. `sketch.sh clean` is not needed.

## Findings
None new.

## Left for later stages
- Delete `tools/seed/tests/integration/test_zz_probe.py`: it is not in the plan's file map, so the runner or a human removes it.
- Code-writer, from `plan-reviewer-2`: commit after `pg_try_advisory_lock` in `seed_lock`; delete concrete index names, never wildcards; Auth's R1 client has no socket timeout.
- Code-writer: gh-50's `role="status"` banner stays beside the new notice. Don't change it to make a test pass.
- Code-reviewer: nothing in `test_reset.py` has run past import. If something fails on the first green run, look at `planted`, the `query_to_xml` count and the MONITOR sequence first.
- Known limit, accepted (departure 1): a build that invalidates on every unchanged poll passes `an_unchanged_cycle_keeps_the_cache`. A reset on every poll is caught.

## Checked and sound
- Everything round 1 listed as sound is untouched. Only `App.cycle.test.tsx` and the report changed.
- The red is real and matches the report.
