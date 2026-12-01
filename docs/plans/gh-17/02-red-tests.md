# Red tests — gh-17, round 1

BDD outside-in as the plan recommends: one journey, with every rule under it written lower down. Written: 1 unit
file (Python), 1 integration file and a conftest change (Python), 5 Vitest files plus 3 edited, and 1 feature.
All 18 Canvas integration tests, all 4 new Vitest suites' files, and 14 new/changed Vitest tests in existing files
fail as planned; the Python unit file fails to load, right for the whole file. No test passes by accident.

## Baseline
| File | Before | After |
|---|---|---|
| `canvas/tests/integration/test_sync.py` (untouched, runs through the changed `conftest.py`) | 21 passed | 21 passed |
| `canvas/tests/unit/*` (existing) | 37 passed (58 with `test_sync`) | unchanged |
| `LayersPanel.test.tsx` · `DesignView.test.tsx` · `DesignView.rename.test.tsx` | 27 passed (together) | 24 pass, 3 new fail (chips ×2, header ×1) |
| `DesignEditor.test.tsx` (untouched) | passes | passes |
| BDD collection | 30 tests | 31 (the new scenario); every step binds |

## Tests
| File · test | Layer | Plan task | Proves | Observed red (verbatim first line) | Match |
|---|---|---|---|---|---|
| `unit/test_presence.py` (all 40 cases: the payload rule, `relayed`, `peer`, `presence_rooms_of`) | unit | 1 | the rule and the shapes | `ModuleNotFoundError: No module named 'canvas.presence'` (collection error) | yes |
| `integration/test_presence.py` × 18 (relay with server ids, spoofing ignored, second tab, not joined, 6 malformed cases, join, refused join, repeat join, leave once, leave never joined, disconnect once per design, two pods, stores nothing) | integration | 2 | the socket protocol | `socketio.exceptions.TimeoutError` at the first positive read of each (`next_presence`) | yes |
| `presence/presence.test.ts` | Vitest | 3 | colour, initials, header list, selections, guards | `Failed to resolve import "./presence"` | yes |
| `presence/presenceStore.test.ts` | Vitest | 3 | store, `selectedAt`, timeout | `Failed to resolve import "./presenceStore"` | yes |
| `presence/awarenessClient.test.ts` | Vitest | 3 | throttle, heartbeat, events | `Failed to resolve import "./awarenessClient"` | yes |
| `presence/PresenceBar.test.tsx` | Vitest | 3 | header strip | `Failed to resolve import "./PresenceBar"` | yes |
| `DesignEditor.presence.test.tsx` · pointer sent in canvas units; your own pointer draws no cursor | Vitest | 3 | pointer path | `Unable to find an accessible element with the role "group" and name "Canvas"` / `Unable to find role="img" and name "Grace Hopper"` | yes (second: waits on Grace's cursor first) |
| · selection sent at once and cleared | Vitest | 3 (added) | Req 7 | `AssertionError: expected undefined to deeply equal { cursor: null, …(1) }` | added |
| · named from the directory; follow pan and zoom; hidden/null/peer_left | Vitest | 3 | Req 8, 9 | `Unable to find role="img" and name "Grace Hopper"` | yes |
| · heard before the ack are drawn once it lands | Vitest | 3 | decision 32 | `Unable to find … role "group" and name "Canvas"` | yes |
| · peer joined after the directory loaded | Vitest | 3 | Req 9 | `Unable to find an accessible element with the role "img" and name "user-gra"` | yes |
| · outline + chip, yours untouched; two on a shape; deleted shape / unknown id | Vitest | 3 | Req 10 | `expected undefined to deeply equal []` (first); `Unable to find role="img" and name "Grace Hopper has Rectangle selected"` | yes |
| `LayersPanel.test.tsx` · chip beside the row; one chip per person | Vitest | 3 | decision 29 | `Unable to find an accessible element with the role "img" and name "Grace Hopper has Rectangle selected"` | yes |
| `DesignView.test.tsx` · header: you alone, then Grace after `peer_joined` | Vitest | 3 | Req 13 | `Unable to find role="list" and name "People here"` | yes |
| `DesignView.rename.test.tsx` | Vitest | 3 | `userId` prop only (`tsc`) | still passes | yes |
| `presence.feature` · the journey | BDD | 4 | whole path | cannot run here | see BDD |

## Types
`npm --prefix src/frontend run typecheck` reports only what the code-writer must create:
- `Cannot find module './presence'`, `'./presenceStore'`, `'./awarenessClient'`, `'./PresenceBar'` (Task 6, 7), plus the `TS7006` implicit-`any` that follow from them in two test files;
- `workspaceId` not on `DesignEditor`'s props, `remoteOutlines` not on `CanvasStageProps` (+ `TS7006` on its `find` callbacks), `userId` not on `DesignView`'s props (two files), `chips` not on `LayersPanel`'s props (Task 7).
Nothing else.

## BDD
`uv run pytest tests/bdd --collect-only -q` → 31 tests collected, no error. `uv run pytest tests/bdd --generate-missing --feature tests/bdd/features` prints nothing: every step binds.
Expected red when the code-writer runs it: `Then Ada sees Grace's cursor on the canvas` times out in `has_remote_cursor` (no `remote-cursor` test id exists). If that passed, the next stops are `selection-chip` and `presence-avatar` (and `design-presence`).
Testids the page objects need, from the plan: `remote-cursor` (exact name text), `selection-chip` with `data-shape-id` and `title`, `design-presence` containing `presence-avatar` with `title`.

## Departures from the plan
1. **Shared steps moved.** `{Ada|Grace} draws a rectangle|an ellipse` and `{Ada|Grace}'s canvas is connected` could not be "reused verbatim": pytest-bdd resolves a step only from the module that calls `scenarios()` or from `conftest.py`, and they lived in `test_canvas_steps.py`. Moved unchanged into `tests/bdd/steps/conftest.py` (as gh-16 moved others), added `import pytest` there; `canvas.feature` still collects and binds. Neither file was in the plan's file map.
2. **Added:** `DesignEditor.presence` "sends the selection at once, and an empty one when it is cleared" (Req 7's selection half the plan table lacked); `test_a_repeat_join_is_announced_again` (decision 16); `test_leaving_a_design_never_joined_tells_no_one` (decision 15's other half); `test_the_limits_are_the_issues` and `test_relayed_keeps_a_null_cursor` (unit); three extra malformed cases (no selection key, three arguments, a non-string design id).
3. **`YClient.next_presence`/`presence_silent` take `only=`**, which reads and discards the other presence events. Relay tests use it so a `peer_joined` caused by setup cannot mask the relay's red; join/leave tests read everything and so count every event. The plan's `SYNC_EVENTS`/`PRESENCE_EVENTS`, `say`, `say_raw`, `sid` are as written (`SYNC_EVENTS` is documentation only).
4. **`test_a_refused_join_tells_no_one`** sits a member inside the foreign design and asserts *that* member hears nothing — the only place a build that announces before authorizing would be seen. Both a foreign and a missing id are refused.
5. **`test_presence_crosses_pods`** reads Ada's `peer_joined` for Hopper before Grace joins, so on red it times out in setup rather than at Grace's join; every step after it is the plan's.
6. **`test_presence_stores_nothing`** compares R1 keys and row counts *before and after* the activity rather than asserting R1 is empty, and proves the relay, leave and disconnect happened (positive reads) first.
7. **Colours** pin `user-alan`, `user-linus`, `user-1`, `user-6` (FNV-1a → 11, 0, 4, 5, computed with the plan's algorithm); the editor tests use `user-grace` `#f59f00` and `user-alan` `#ae3ec9`, which differ (`user-ada` and `user-grace` collide, so Ada is only ever "you").
8. **Latest cursor for a selection** is read as the latest *given* point, pending or sent (the plan says "the latest cursor"): the client test moves to (5,5) while (0,0) is the last sent, then selects, and expects (5,5).

## Picked up from earlier reviews
`plan-reviewer-2` left items for later stages; those that concern tests:
- *Touch / `pointercancel`*: not testable in Vitest (jsdom); left for the acceptance-reviewer as the review says.
- *Code-reviewer items* (no `@acked`, re-render cost, `useWorkspaceMembers` in the cursor component): the last is pinned by the `scriptDirectory`-style test (`peer who joined after the directory loaded`), which fails if the component naming cursors does not report unknown ids. The other two are not testable here.
- Plan-reviewer-1's findings were folded into the round-2 plan and are tested as listed there (heard-before-ack ×2, `selectedAt`, fixed heartbeat clock, `skip_sid` on leave/disconnect).

## Review responses (round 2, to test-reviewer-1)
1. **Fixed.** `test_a_disconnect_tells_each_joined_design_once` and `test_presence_crosses_pods` build the `peer_left` expectation (and assert its `connectionId` is non-empty) *before* `close()`, since `sid` is `None` afterwards. Still red at the first positive read (`TimeoutError`); all 18 integration tests fail as before. The reviewer's sketch verified the build that passes them.
2. **Fixed.** The seven-person test awaits the named item `Person p2` (directory loaded) before `2 more` and the name list. Red unchanged (load failure: `./PresenceBar` missing).
3. **Left for a later stage** (minor): cursor colour is not pinned; the plan leaves the cursor DOM open. Code-reviewer to check it uses `colourFor(userId)`.

## Review responses (round 3, to code-writer-sendback-3)
**Fixed.** `ChatPage._chip` was defined twice (selection chip at :304, reaction chip at :657), so the later one
won and `has_selection_chip` / `lacks_presence_of` looked for a reaction chip. Renamed the new method to
`_selection_chip` and its two callers; the reaction `_chip` and its callers are untouched. `pytest tests/bdd
--collect-only -q` still collects 31 tests. The journey can't run here; the code-writer's patched run passed
with these same three renames, so the code-writer reruns `scripts/test.sh e2e`.

## Review responses (round 4, to code-reviewer-sendback-4)
**Fixed.** In `unit/test_presence.py`, `test_a_payload_of_the_wrong_shape_is_dropped` gains two cases: `x` = `10**400` and `y` = `-(10**400)`, with the rest valid. I also added `test_a_huge_integer_that_fits_a_float_is_kept` (`x` = `10**300`), which guards a fix that drops every big int. Run against the current code: 2 fail and 33 pass. The first line of both failures is `OverflowError: int too large to convert to float` at `presence.py:39`. The expected fix is `except OverflowError: return False` in `_is_coordinate`. The positive test and all earlier cases pass today and stay green with that fix. The two new red cases fail the current build, which raises instead of dropping.

## For the code-writer
- **Initial send.** The tests assume `setJoined(true)` sends the state once, and do not assume it opens a throttle window (the throttle tests wait 100 ms after it before timing moves).
- **`selectedAt`** is a counter shared across connections, starting at 1 for the first change; 0 means "never selected". `firstSeen` must be strictly increasing per new connection even when `Date` does not move.
- **Store timers**: `clear()` must leave `vi.getTimerCount()` at 0; the client's `destroy()` too (heartbeat included).
- **Listeners**: exactly one each for `awareness_update`, `peer_joined`, `peer_left`, `disconnect`, none after `destroy()`.
- **Chips** are role `img` named "{name} has {label} selected", beside the row's button (not inside it); the cursors are role `img` named for the person, inside a `group` named "Other people's cursors". The header `ul` is named "People here", items are `li` with `aria-label` (yours "… (you)") and `title`, overflow `li` named "N more" with text `+N`.
- **`DesignEditor`** exposes `remoteOutlines` always (an empty array with no one selecting: a test asserts `[]` first), takes `workspaceId`, and does *not* need `userId`.
- **Pointer** is `fireEvent.pointerMove`/`pointerLeave` on the `group` named "Canvas", with `getBoundingClientRect` stubbed; `clientX − rect.left` through `toCanvasPoint(view, …)`.
- **Integration**: `awareness_update` must be a handler that returns `None` (no ack); presence events sent to a joiner's queue before its sync events are fine, `YClient` separates them.
- **BDD** step modules import shared steps from `steps/conftest.py` now; add the page-object test ids listed above.
