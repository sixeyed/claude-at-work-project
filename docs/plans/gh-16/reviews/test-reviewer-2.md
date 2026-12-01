# Test review — gh-16, round 2: approved

Both round-1 major findings are fixed with the assertions I asked for. Nothing else changed, and the changed files fail
where they did in round 1. `yjs` and `pycrdt` are still installed nowhere, so the two new assertion sets are **unverified
by running**. I checked them by reading and walked the wrong builds through the fixtures.

## Responses checked

| Earlier finding | Writer's response | Outcome |
|---|---|---|
| 1. Provider handshake test passes a whole-state send | `canvasSync.test.ts`: "sends the diff the server lacks" now applies `sent()` to an empty `Y.Doc` via `applyAll` and expects `['two']`. The offline-delete test expects `[]`. | **Resolved.** A full-state build carries `one`, or `stays` plus its tombstone, so both fail. `applyAll` exists at line 37 of the file. |
| 2. Server handshake can't tell a diff from the full state or the real vector | New `test_the_handshake_sends_only_what_the_other_side_lacks`. The log is seeded with `a`. The client already holds `a` and adds `b`. `YClient.handshake` keeps `server_vector` and `received`. | **Resolved.** An empty `sync_step1` vector fails `server_vector == seed.get_state()`. A full-state `sync_step2` carries `a` and fails `_held(received) == {}`. Storing the client's full state fails `{"b": …}`. |
| 3. Report count | Corrected to 21 tests. | Resolved |
| 4. `is_update` and a panic | Left for the code pair. | Accepted. It stays under *Left for later stages* below. |

## What ran

- `uv run pytest src/services/canvas/tests/integration/test_sync.py -q -x` → first error is setup `ImportError: cannot
  import name 'build_asgi_app' from 'canvas.main'`. Same as round 1.
- `npm --prefix src/frontend test -- src/features/canvas/canvasSync.test.ts` → 1 file failed, "no tests". This is the
  load failure on the missing `yjs`. Same as round 1.
- `git show 11a4fed -- src` shows the only changes are the two assertion pairs, the `YClient` fields and the new test. No
  production code, and no existing assertion changed.
- No sketch. The change can't reach a pure module, and `yjs` and `pycrdt` are not installed.

## Findings

None new. Fixture check for the new server test, by reading:
- The seed update for `a` is inserted as a log row.
- The client applies the same bytes and edits `b`, so its vector holds `a` and `b`.
- The server's diff for that vector is empty, so applying it to an empty doc gives `{}`.
- The client's diff against the server vector holds only `b`, so the stored row is `{"b": …}`.
- All three assertions can pass against a correct build.

## Left for later stages

- **Code-writer:** `is_update` must treat a `pycrdt` decode failure that is not an ordinary exception as `False` (round 1,
  finding 4).
- **Code-writer:** the `pycrdt` and `yjs` API names are unrun (round 1, *Left for later stages*). Check them first once the
  libraries are installed. A wrong name is a test fix.
- Carried from round 1: the Compose ping override and `.env.example` lines are untested config. The journey's offline
  scenario needs the 2 s Canvas ping.

## Checked and sound

Everything in round 1's *Checked and sound* stands. The changes are additive, so nothing it listed is reached.
