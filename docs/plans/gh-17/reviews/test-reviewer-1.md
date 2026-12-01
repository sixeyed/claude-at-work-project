# Test review — gh-17, round 1: changes_requested

The red is real for 16 of 18 Canvas integration tests, the unit file, the four new Vitest files and the editor, layers and view tests. Two tests fail for a reason no correct build removes. `test_a_disconnect_tells_each_joined_design_once` and `test_presence_crosses_pods` read `client.sid` after the client has disconnected, and it is `None` by then. The seven-person header test in `PresenceBar.test.tsx` reads names before the directory has loaded. A sketch of the plan's build turned every other test green, and the wrong builds I tried were caught. Two critical findings and one minor.

## Expectations

Written from the issue, the plan and `realtime.py` as it stands, before opening the red report or any test.

**Canvas payload rule (Task 1).** Today `canvas.presence` doesn't exist: every test fails at collection with `ModuleNotFoundError`, right for the whole file. Vacuous versions: a 100/101 boundary pinned on one side; a 64/65 cap pinned on one side (and the empty id); the wrong-shape list covering only some shapes, or run on a payload where two faults coincide; `bool` coordinates and `nan`/`inf` skipped; "extra keys stripped" asserted on the top level only; `relayed` checked for keys but not for values. Wrong builds: `<` for `<=`, `isinstance(x, (int, float))` (accepts `True`), relaying the payload dict, merging payload keys into `relayed`.

**Socket protocol (Task 2).** Today there is no handler: `awareness_update` gets python-socketio's "unhandled event" nothing, so a positive half times out (`TimeoutError`). Vacuous versions: every "dropped" test passes at red unless anchored by a positive; a "skip sender" test that never has the sender listening; `peer_left` asserted once without a repeat leave/disconnect; a "once per design" check that waits too briefly; a pod test where both clients sit on one pod; "stores nothing" counting rows after the first join, or with no relay performed. Wrong builds: relaying to the whole room (sender echoed); reading `userId` from the payload; `peer_joined` before the rooms are entered or on a refused join; `peer_left` twice (leave then disconnect); a disconnect handler that emits no `peer_left`; an ack returned. `test_sync.py` must still pass with the changed `YClient`.

**SPA rules, store, client (Task 3).** Today modules are missing: load failures, right for files where all tests need the module. Vacuous versions: a throttle test with all events at one instant, or a trailing send not distinguished from the leading; timers advanced by an imported constant (NaN at red); the heartbeat restarted on every send; the 29 999/30 000 boundary one-sided; header cut-off tested at 6 but not 5; `selectedAt` tested only in array-order-coincident fixtures; a payload `userId` assertion on a fixture where the directory and the payload agree. Editor tests import existing modules only and must fail on their own assertions, not a setup error.

**Journey (Task 4).** Every step must bind; the last `Then` must be one only `peer_left` passes.

**Clauses to pin:** "at most once every 50 ms", the first move "at once", "the latest position in each window"; "within 30 s"; "once per design"; "one chip per person"; "up to 5, the rest as +N"; "you first, then others in the order their first connection was seen".

## What ran

- `uv run pytest src/services/canvas/tests/unit/test_presence.py` → collection error `ModuleNotFoundError: No module named 'canvas.presence'`. Right for the whole file.
- `uv run pytest …/integration/test_presence.py …/integration/test_sync.py` → 18 failed, 21 passed. All 18 fail with `socketio.exceptions.TimeoutError` on a positive read. The 21 `test_sync.py` tests pass through the changed `YClient`.
- `npm --prefix src/frontend test -- src/features/presence DesignEditor.presence LayersPanel DesignView DesignView.rename DesignEditor` → 14 tests failed, 60 passed. The four new presence files fail at `Failed to resolve import`. The 14 failing tests in existing files and `DesignEditor.presence` fail on `Unable to find role="img"/"group"/"list"` or `expected undefined to deeply equal …`. The report matches. `DesignEditor.test.tsx` and the existing tests in the three edited files still pass.
- `npm --prefix src/frontend run typecheck` → only missing modules and the missing props the report lists (`workspaceId`, `remoteOutlines`, `userId`, `chips`), plus the `TS7006` they cause.
- `uv run pytest tests/bdd --collect-only -q` → 31 collected. `--generate-missing` prints nothing, so every step binds. The journey can't run here.
- **Sketch, frontend, correct build** (the plan's interfaces; `presence.ts`, `presenceStore.ts`, `awarenessClient.ts`, `PresenceBar`, and the editor, layers panel and view wiring) → 106 of 107 green across the presence files, `DesignEditor.presence`, `LayersPanel`, `DesignView`, `DesignView.rename` and `DesignEditor`. The one red is `PresenceBar › shows five of seven people` (finding 2), run twice.
- **Sketch, frontend, wrong builds**, each run over the client or store tests:
  - heartbeat restarted on every send → fails *keeps its own clock*
  - trailing send opens no next window → fails the throttle test
  - `null` leaves the pending position → fails *sends null at once*
  - incoming events gated on `joined` → fails *keeps what it hears*
  - `peer_joined` answer held by the throttle → fails *answers a peer_joined at once*
  - `select` not carrying the pending cursor → fails *carrying the latest cursor*
  - store timeout armed once, not re-armed → fails two timeout tests
  - `selectedAt` bumped on every event → fails *stays when the same selection comes again*
  - header limit applied to others, array-order sort, array-order outline, UTF-16 initials → five tests fail, including the editor's *two people on a shape*
- **Sketch, Canvas** (`presence.py`, `awareness_update`, `peer_joined`, `peer_left` on leave and disconnect) → unit file 40/40 and `test_sync.py` 21/21 green; integration `test_presence.py` **16 passed, 2 failed** (finding 1). Wrong builds: the relay without `skip_sid`, and `peer_left` sent on every leave. They fail 11 tests, among them the sender-silence ones and *leaving tells the others once* and *never joined*.
- `.claude/delivery/sketch.sh clean` run. `git status` shows only this file.

## Coverage

| Plan test or expectation | Test as written | Outcome |
|---|---|---|
| Task 1, all 9 rows | `unit/test_presence.py`, 40 cases, both sides of 100 and 64, every wrong shape on its own against a valid control | present |
| Task 2 relay, spoofing, second tab, not joined, malformed, join, refused join, leave once, disconnect once, pods, stores nothing | 11 plan rows as 18 tests; the report adds repeat join and never-joined leave | present; two cannot pass (finding 1) |
| `test_sync.py` untouched and green | 21 pass before and after | present |
| `presence.test.ts` rows | `colourFor` pinned on four ids, `initials`, `headerPeople` (5, 6, 7, array order), `selectionsByShape` both ways round, guards | present |
| `presenceStore.test.ts` rows | `selectedAt`, 29 999/30 000, moved deadline, snapshot identity, `clear` | present |
| `awarenessClient.test.ts` rows | throttle timeline, null, selection, before-joined, heartbeat (fixed clock, new interval), heard before ack, payload with no ack, events, destroy | present |
| `PresenceBar.test.tsx` rows | order, two connections, 5 and 7 people, tooltip, colour | present; seven-person test broken (finding 2) |
| `DesignEditor.presence.test.tsx`, 9 rows plus one added | pointer, name from directory, pan/zoom, null/`peer_left`, own pointer, held ack, outline and chip, two people, delete, late directory | present |
| `LayersPanel` chips, `DesignView` header | present | present |
| Journey | every step binds; ends on avatar and chip gone, past the 5 s `expect` and before the 30 s timeout | present |
| Departure: shared steps moved into `steps/conftest.py` | not in the plan's file map; reason sound (pytest-bdd resolution); `canvas.feature` still collects and binds | accepted |

## Findings

### 1. Two Canvas tests read `sid` after the client has closed — critical
**Where:** `integration/test_presence.py`, `test_a_disconnect_tells_each_joined_design_once` (`left = peer_event("peer_left", tokens.GRACE, leaver)` after `await leaver.close()`) and `test_presence_crosses_pods` (`peer_event("peer_left", tokens.GRACE, remote)` after `await remote.close()`) · **Checked:** sketch run, verified.
`YClient.sid` is `self.client.sid`, and python-socketio's simple client sets `sid` to `None` on disconnect. The sketch's correct `disconnect` handler relays the real sid, so the tests compare it with `connectionId: None` and fail: `'connectionId': None` expected, `'Mr4CQBQsIxbzPKybAAAB'` received. No correct build passes them. The disconnect half of Req 5 and the two-pod `peer_left` would be unproven and unreachable. Fix: take `sid = leaver.sid` before `close()` and build the expectation from that. Do the same for `remote`. The other tests that close a client don't use its sid afterwards.

### 2. The seven-person header test reads names before the directory loads — critical
**Where:** `PresenceBar.test.tsx`, `shows five of seven people, and "2 more" for the rest` · **Checked:** sketch run twice with the pure rules correct, verified.
`await screen.findByRole('listitem', { name: '2 more' })` resolves as soon as the overflow item renders, which is straight after the `act` joins. The directory fetch hasn't landed, so `people()` returns short ids (`user-ada (you)`, `user-gra`, …) and the `toEqual` of display names fails. Any build that renders the strip while the directory is loading fails here. The other tests await a named item before reading names. Fix: await a named item first (for example `findByRole('listitem', { name: 'Person p2' })`), as the five-person test does, then assert `2 more`, its `+2` text and the list.

### 3. A cursor's colour is asserted nowhere — minor
**Where:** `DesignEditor.presence.test.tsx` · **Checked:** read; the sketch drew cursors with no colour at all and every test still passed.
Req 8 says "an arrow and a name tag in that person's colour". Outlines and chips are pinned to `#f59f00` and `#ae3ec9`. A cursor drawn in one fixed colour passes everything. The plan leaves the cursor's DOM open, so this is minor: the code-reviewer should check the colour is `colourFor(userId)`. A cheap pin is the cursor element's or tag's inline `backgroundColor` or `color` for Grace and Alan, if the test-writer wants one.

## Left for later stages

- **Finding 3** (cursor colour): code-reviewer, and acceptance on the preview.
- **Departure 1** (shared BDD steps moved to `steps/conftest.py`): accepted. The code-writer must not move them back.
- **The held-ack editor test** asserts `sentAwareness(socket)` equals exactly one send after the ack. That matches plan decisions 28 and 32. A build that sends twice at the ack would fail it, which is intended. The code-writer should know it is exact.
- **Touch and `pointercancel`**, **re-render cost**, **no `@acked` on `awareness_update`**: still the code-reviewer's, as plan-reviewer-2 left them. Vitest can't see them.
- Plan-reviewer-2's assumed rows (9, 16, 17, 23–28, 31, 33) are built as recorded and are for the human at the end.

## Checked and sound

- Red for the right reason: unit and the four new Vitest files fail at import, right for files where every test needs the module. The 18 integration tests fail on the relay's missing positive half. Editor tests import only existing modules and fail on their own assertions.
- No file outside the plan's map changed except the `steps/conftest.py` move, which the report records with its reason. No production code, config or docs written.
- Existing assertions untouched. `test_sync.py` and `DesignEditor.test.tsx` pass, and the edits in `LayersPanel`, `DesignView` and `DesignView.rename` only add tests and the `userId`/`chips` props.
- Time is literal, never an imported constant. Boundaries are pinned on both sides: 100/101, 64/65/empty, 49/50 ms, 14 999/15 000, 29 999/30 000, and 5/6/7 people.
- Negatives are anchored by a positive: a third client receiving the relay, or the next valid event arriving first. Every malformed case is run with the same valid control.
- The hash values pinned in `presence.test.ts` and the editor tests agree with the sketch's FNV-1a. The wrong builds listed above all fail.
- Report matches the tree and my runs; the *Observed red* lines are what I saw.
