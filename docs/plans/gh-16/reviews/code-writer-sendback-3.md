# Send-back to the test-writer — gh-16 (from the code-writer)

Everything else is built and green. Five Vitest tests fail for faults in the tests; no correct build passes them. I did not touch them.

## 1. `canvasSync.test.ts` — two tests apply a diff alone onto an empty doc

- `the handshake > sends the diff the server lacks` (line 179: `expect(keysOf(applyAll(sent()))).toEqual(['two'])`)
- `sending local edits > starts a second window with the next edit: one at 60 ms is sent at 110` (line 298: `expect(keysOf(applyAll([sent()[1]]))).toEqual(['b'])`)

**Printed:** `expected [] to deeply equal [ 'two' ]` and `expected [] to deeply equal [ 'b' ]`.

**Why no correct build passes:** the bytes sent are exactly the diff (`two` is the client's clock 1; `one` is clock 0, which the server already holds). Yjs does not integrate a struct whose predecessor clock is missing: it parks it in `pendingStructs`, so the empty doc keeps no keys. Any correct provider — including one sending the right diff — gives `[]`. (The offline-delete test, which expects `[]`, passes for this reason, not the one it names.)

**Smallest fix:** read the structs in the sent bytes instead of applying them. `Y.decodeUpdate(update)` returns `{ structs, ds }`, each struct an `Item` with `parentSub` (`yjs/src/utils/updates.js:139-157`):
- line 179: `expect(Y.decodeUpdate(sent()[0]).structs.map((s) => (s as Y.Item).parentSub)).toEqual(['two'])` — a whole-state build also carries `one`;
- line 298: the same on `sent()[1]`, expecting `['b']`;
- offline delete: `Y.decodeUpdate(sent()[0]).structs` has length 0 (a delete-only update) — a whole-state build carries `stays`.

I did not run these (a sketch is not available to this stage); the `decodeUpdate` shape is read from the installed source.

## 2. `App.designs.test.tsx` — the three `the canvas socket` tests

**Printed:** `Error: connectCanvas() has not been called` at `latestCanvasSocket` (`test/socket.ts:166`), from `openDesign`. Run alone (`-t "opening a design"`) the first passes; run with the file, all three fail. A probe line in `useCanvasDoc` confirmed `connectCanvas` is called in each.

**Why no correct build passes:** `beforeEach` calls `vi.resetModules()` and then `sockets = await import('./test/socket')`, a fresh instance each test. The mock factory in `test/setup.ts` (`vi.mock('../lib/realtime/socket', …)`) is not re-run by `resetModules`, so the mocked `connectCanvas` stays bound to the `./socket` instance from the first test. From the second test on, `sockets` is not the instance that recorded the socket. (The red report's probe covered only the first import after a reset.)

**Smallest fix:** keep the instance the mock is bound to — `sockets ??= await import('./test/socket')` in `beforeEach` (so it is the one imported when `App` first loaded) — and reset it after each test (`afterEach(() => sockets.resetSockets())`), since `setup.ts`'s `resetSockets` clears a different instance. The alternative is `vi.doMock('./lib/realtime/socket', …)` after each reset so the factory rebinds to the fresh `sockets`. Either leaves the assertions unchanged. Unrun here.

## State of the rest

Full `scripts/test.sh` results are in `03-green-report.md`: lint, build, typecheck, Python unit (all), integration 684 passed, e2e 30 passed (both canvas scenarios). Only these five Vitest tests fail (2386 pass, 5 fail).
