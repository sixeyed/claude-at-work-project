# Test review — gh-16, round 3: approved

The code-writer's send-back named five Vitest tests that no correct build could pass. All five are fixed, and both files now pass against the built code (42 of 42). The assertions still reject the wrong builds they were written for.

## Responses checked

| Earlier finding | Writer's response | Outcome |
|---|---|---|
| S1. Two `canvasSync` tests applied a diff alone onto an empty doc, and Yjs parks a struct whose predecessor is missing | A new `keysIn` helper reads the `parentSub` of each decoded struct with `Y.decodeUpdate`. The handshake test expects `['two']`, the second-window test expects `['b']` on `sent()[1]`, and the offline delete expects zero structs. | **Resolved.** A whole-state send carries `one`, or `stays`, so each assertion still fails it. Reading the bytes through `decodeUpdate` doesn't depend on integration. |
| S2. `App.designs.test.tsx` socket tests: `vi.resetModules()` left `sockets` bound to a different instance from the mock's | `sockets ??= await import('./test/socket')` keeps the first instance, and `afterEach` calls `sockets.resetSockets()`. The assertions are unchanged. | **Resolved.** The three tests pass together with the whole file. |

## What ran

- `npm --prefix src/frontend test -- src/features/canvas/canvasSync.test.ts src/App.designs.test.tsx` → 2 files passed, 42 tests passed.
- Grepped the changed lines: `keysIn` is used at lines 188 and 307, and the zero-structs check is at line 226. The `sockets ??=` and `resetSockets` lines are at 114 and 118. The assertions were not loosened.
- No sketch. The probes are already settled by the green build, and `sketch.sh` doesn't apply to a tree that has code.

## Findings

None.

## Left for later stages

- Carried from round 1: the Compose ping override and the `.env.example` lines are untested config. The journey's offline scenario needs the 2 s Canvas ping.

## Checked and sound

- Round 1's and round 2's *Checked and sound* stand. The only changes since round 2 are these two test files and the report.
- The offline-delete test no longer passes for the wrong reason: `[]` came from a parked struct before, and now it comes from the decoded struct count.
