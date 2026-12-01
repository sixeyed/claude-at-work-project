# Code review — gh-17, round 1: send_back

The build matches the plan nearly line for line. Every layer the plan names is green, including the
journey, and the record is written. There is one major finding, and no approved test covers it: Canvas's payload
rule **raises** on a hostile but well-formed JSON payload, an integer coordinate too large for a
float, when it should drop it. A probe proves it. Under D32 a bug with no test is fixed test-first,
so this goes to the test pair (`code-reviewer-sendback-4.md`). The three minor findings below are for
the code-writer when the work comes back.

## Expectations                 (round 1 — written before the code was opened)

Read first: the issue, the plan (decisions 8–33, Tasks 5–9), the red report, the approved tests
(`awarenessClient`, `presenceStore`, `DesignEditor.presence`, `integration/test_presence.py`), the
plan- and test-reviews, and `realtime.py`, `DesignEditor.tsx`, `useCanvasDoc.ts`, `DesignView.tsx`,
`useWorkspaceMembers.ts`, `canvasSync.ts` at `b2345cd`. Note: the plan's *Found while building* is
in the plan file itself, so I read it with the plan; I have not opened any production file the
writer touched.

### Task 5 — Canvas
- **Not pinned:** no `@acked` on `awareness_update`; no DB read and no log line per event; the
  rooms check before `clean_awareness` and before `get_session`; `disconnect` reads rooms before the
  session and returns early with no `presence:` room; `leave_document`'s `isinstance(str)` guard;
  docstrings (module, `rules.presence_room`, `settings.py:37`). Nothing pins the order
  "`peer_joined` before the fold" vs "after" except the joiner-sees-idle-peers timing.
- **Takes for granted:** `server.rooms(sid)` still lists rooms inside `disconnect` (plan dec. 14,
  checked by the plan-reviewer in the installed source); `skip_sid` crosses R2 (Task 2 test).
- **Could go wrong:** `clean_awareness` raising instead of returning `None` on a hostile payload —
  e.g. `math.isfinite` on a 400-digit JSON integer raises `OverflowError`; an exception in a
  no-ack handler is logged by python-socketio, not "dropped silently". Too much: a `peer_left` on
  disconnect for a design already left (`leave_document` must leave the presence room).
- **Plausible wrong build:** `peer_left` without `skip_sid` (harmless, the leaver is gone);
  `peer_joined` emitted before authorization (Task 2's refused-join test catches).

### Task 6 — store, client, hook
- **Not pinned:** `useAwareness`' returned functions stable across renders. If `select` changes
  identity per render, the editor's `selectedId` effect (if it lists `select`) re-sends on every
  render. Store timer per connection removed on `left`; `getSnapshot` new array only on change.
- **Takes for granted:** the client is bound to the socket before `join_document`'s
  `peer_joined` re-sends arrive (the effect on `socket` runs before `connect` fires, which is
  async); `joined` flips false→true on every new join: on a socket change `useCanvasDoc` sets
  `joinedDocumentId(null)` in the same effect that sets the socket; on a 413 `onRefused` sets it
  null; on a reconnect `onDisconnect` sets it null — so the `joined` effect sees each new join.
  `CanvasSync.destroy` emits no `leave_document`, so a 413 rejoin is a repeat `peer_joined`, no
  `peer_left`.
- **Could go wrong:** the `joined` effect bound to a client the `socket` effect has since replaced
  (stale ref) — then a new client never hears `setJoined(true)` if `joined` stays true across the
  swap; `destroy()` calling `store.clear()` on token rotation (peers vanish until re-sent — fine,
  the new join prompts re-sends). Heartbeat/`select`/`peer_joined` sending the stale *sent* cursor
  rather than the latest, or the old cursor after a `null`. Too much: a trailing send after `null`.
- **Plausible wrong build:** a heartbeat reset on every send (pinned), incoming gated on joined
  (pinned), `select` unstable (not pinned).

### Task 7 — editor, overlay, header
- **Not pinned:** cursor colour `colourFor(userId)` (test-reviewer left it); `pointer-events: none`
  on the overlay (else a cursor under the pointer eats moves / fires `pointerleave`); the Konva
  outline `Rect` (stub), its `strokeWidth = 2/scale`, `listening={false}`, drawn from the shape's
  *current* box (follows a moved shape); `RemoteCursors` calling `useWorkspaceMembers` itself (dec.
  20 — pinned by the directory-refresh test only if cursors are named there); the re-render split.
  `App.tsx` passing `userId`. Chips' name updating after a directory refresh.
- **Takes for granted:** `toCanvasPoint(view, …)` is the inverse of the cursor placement; the stage
  div fills the wrapper; DesignView's `useState` store sits before its early returns.
- **Could go wrong:** the header's "you first" when you are also a peer (your other tab); header
  order by first live connection; chips one per person; outline on the latest *change*; the
  selection effect sending on mount before joined (must be held, not dropped).

### Task 8 — the record
D51 🟢 in the register with what is built against it; an ADR; doc 03 §3.2 (both directions,
`peer_joined`, `peer_left` payload, drop rule, "not built" removed), §4.1 (no store), §6 (client
rule); doc 06 §3 (`/features/presence`) and §5.3 (JSON event, re-send, heartbeat, timeout,
throttle, colours); vocabulary §39. Each must match the code, not the plan.

### Task 9 — verification
`docs/test-report.md` at this tree with unit, integration and e2e passed (31 e2e), and
`build/test-results/e2e.xml` naming the presence scenario passed.

## What ran

- `npm --prefix src/frontend test`: 81 files, **955 passed**. `run typecheck`: clean. `run lint`:
  clean. `run build`: built (only the usual chunk-size warning).
- `uv run pytest src/services/canvas/tests/unit`: **69 passed**. `uv run ruff check
  src/services/canvas`: all checks passed.
- `python3 .claude/hooks/checks/conventions.py`, run on all 18 changed production files by name:
  no findings.
- **Evidence for `scripts/test.sh`:** `docs/test-report.md` shows lint, unit (2521) and integration
  (703) passed at `4ccd64f3c975-dirty`. That is the tree with the code written but not yet
  committed. E2E shows **31 passed at `5667b12e91e3`**. `git diff --name-only becfc83 HEAD` lists
  only `tests/bdd/pages/chat_page.py` and the docs and run files. Neither is an input to unit or
  integration, so those results still hold for this code. `build/test-results/e2e.xml`:
  `tests="31" failures="0" errors="0"`, including
  `test_ada_sees_where_grace_points_and_what_she_selects_and_sees_her_go`. The counts match the
  green report's *What ran*.
- **Mutants (SPA, `sketch.sh`)**, one at a time:
  1. `useAwareness.ts`: `select` not wrapped in `useCallback`. **Caught** by
     `DesignEditor.presence` "drawn for peers heard before the join was acknowledged" (an extra
     send).
  2. `DesignEditor.tsx`: `socket` dropped from the selection effect's deps. **Survived**: 12 files
     and 189 tests in `features/canvas` all pass. Probed (below).
  3. `usePresence.ts`: `useSelections` ignores `selectedAt`. **Caught** by "give two people on a
     shape two chips…".
  4. `RemoteCursors.tsx`: cursor colour set to a constant. **Survived**: 95 tests pass. Reading
     shows the real code uses `colourFor(peer.userId)`, as the issue asks.
- **Probes (SPA)**, in `build/sketch/frontend/src/features/canvas/ReviewProbe.presence.test.tsx`:
  - *Token rotation:* select a shape, rerender with a new token so a new socket is made, join on
    it. Every send on the new socket carries the selection. **Fails against mutant 2 and passes
    against the real code.**
  - *Disconnect, then reconnect on the same socket:* after the rejoin ack the state is sent once
    more. **Passes against the real code.**
- **Probe (Canvas)**, in `build/sketch/services/canvas/tests/unit/test_probe_review.py`:
  - `clean_awareness({"cursor": {"x": 10**400, "y": 0}, "selection": []})` gives
    **`OverflowError: int too large to convert to float`** at `presence.py:39`. It should return
    `None`. **Failed: finding 1.**
  - `x = 10**300` is kept. Passed.
- `sketch.sh clean` was run. `git status --short` shows only this review and the send-back file.

## Conformance

| Plan task or decision | Code | Outcome |
|---|---|---|
| T5 `presence.py` to Task 1's interface; `bool` before `int`; `isfinite` | `presence.py` | as planned (but finding 1) |
| T5 `awareness_update(sid, *args)`: arity, rooms check, then clean, then session; no `@acked` | `realtime.py` `_register_presence` | departed (no `context` param; recorded) |
| T5 `peer_joined` after the rooms are entered, before the fold, `skip_sid` | `join_document` | as planned |
| T5 `leave_document`: `peer_left` only if it was in the room, `skip_sid`, `isinstance` guard | `leave_document` | as planned |
| T5 `disconnect`: rooms read first, an early return if there are none, one `peer_left` per room | `disconnect` | as planned |
| T5 docstrings and comments in the module, `rules.presence_room` and `settings.py` | all three | as planned |
| T6 store: one timer per connection, `firstSeen`/`selectedAt` counters, a stable snapshot | `presenceStore.ts` | as planned |
| T6 client: leading and trailing throttle, `null` at once dropping the pending point, a fixed heartbeat, hearing never gated | `awarenessClient.ts` | as planned |
| T6 `useAwareness`: stable functions; a client per `(socket, documentId, store)` | `useAwareness.ts` | as planned |
| T7 `useCanvasDoc` returns `socket`; `remoteOutlines` prop | as named | as planned |
| T7 outline `Rect`s: `2/scale`, `listening={false}`, under the `Transformer` | `CanvasStage.tsx` | as planned |
| T7 the wrapper `role=group "Canvas"`, pointer → `toCanvasPoint`, leaving → `null` | `DesignEditor.tsx` | as planned |
| T7 re-render split; cursors name through their own `useWorkspaceMembers` | `usePresence.ts` (new), `RemoteCursors.tsx` | departed (new file; recorded) |
| T7 chips beside the row button | `LayersPanel.tsx` | as planned |
| T7 `PresenceBar`, `DesignView` store, `App.tsx` `userId` | as named | as planned, except your own `title` (finding 4) |
| T8 D51, ADR, doc 03 §3.2/§4.1/§6, doc 06 §3/§5.3, vocabulary §39 | written | as planned, with findings 2 and 3 |
| T9 verification, *Found while building* | report, plan | as planned |
| Dec. 17, 22, 23, 24, 26, 28, 32, 33 | constants, palette, `initials`, `headerPeople`, `onDisconnect`, heartbeat, listeners, `selectedAt` | as planned |

## Findings

### 1. A coordinate too large for a float raises in `awareness_update` instead of being dropped — major
**Where:** `src/services/canvas/canvas/presence.py:36-39` (`_is_coordinate`) · **Checked:** probe
above. Read `engineio/async_server.py:521-524`.
Python's `json` reads a JSON integer at any size. `isinstance(10**400, int)` is true, so
`math.isfinite(10**400)` is reached, and it raises `OverflowError`. The handler doesn't drop the
event. It raises, and engine.io catches the error and logs it at ERROR with a traceback (`'message
async handler error'`). Nothing reaches peers and the socket stays open, so no user sees a
difference. But decision 9's rule ("finite `int`/`float`" or drop) is not what runs. And any member
can make Canvas log a traceback on every event, which is the per-bad-event error log that decision
10 was written to avoid. Req 3 says such a payload is dropped. No approved test sends a number this
large, so under D32 the fix is test-first: see `code-reviewer-sendback-4.md`. Smallest fix: refuse
the value when it can't be converted to a float (`try: return math.isfinite(value) except
OverflowError: return False`).

### 2. Doc 03's join sequence and its as-built join list leave out `peer_joined` — minor
**Where:** `docs/design/03-canvas-service.md:133` (*Join sequence*) and `:220` (as-built item 5,
"authorize → enter `doc:`/`presence:` → fold …") · **Checked:** read.
The code emits `peer_joined` between entering the rooms and the fold (`realtime.py:203-211`), and
§3.2's table says so. The two step lists still give the gh-16 order without it. Add the step to
both.

### 3. Vocabulary §39 says "six phrases" and then lists seven — minor
**Where:** `docs/plans/ch06/gherkin/00-scenario-vocabulary.md` §39 heading · **Checked:** read.
The plan also says "the six other lines", but the feature has seven new phrases. Fix the heading.

### 4. Your own avatar's tooltip is "{name} (you)", not the display name — minor
**Where:** `src/frontend/src/features/presence/PresenceBar.tsx:34` · **Checked:** read.
The plan's markup gives every `li` `title="{name}"` and only your `aria-label` "… (you)". The code
sets `title={label}` for you as well. The issue says "Hovering shows the display name". "(you)"
contains the name, so this is defensible, but it departs from the plan without a note. Either use
`title={name}` or record the departure.

## Unpinned

- **Selection restored on a new socket.** The `socket` dependency on `DesignEditor`'s selection
  effect is what tells peers your selection after a token rotation. Mutant 2 survived every
  approved test. My probe passes against the real code, so the code is right there, but only reading
  protects it.
- **Cursor colour** is not pinned (mutant 4). It reads `colourFor(peer.userId)` for the arrow and
  the tag.
- **`pointer-events-none` on the cursor layer** (`RemoteCursors.tsx:33`): it's CSS, which jsdom
  can't show. Without it, a cursor under your pointer would take your moves.
- **The Konva outline** (stub in Vitest): read only. It draws the shape's *current* box, so it
  follows a moved shape, with `strokeWidth={2 / view.scale}` and `listening={false}`, before the
  `Transformer`.
- **Re-render split**: `DesignEditor` reads only `useSelections`. That keeps the same array until
  a `selectedAt` or the connection set changes, so a moving cursor re-renders `RemoteCursors` and
  `PresenceBar` only. Read, not measured.
- **Disconnect then rejoin on one socket:** probed, and it passes. React's `joined` goes false on
  `onDisconnect` and true on the next ack, so `setJoined(true)` runs again.

## Left for the human

- Findings 2–4 (minor), for the code-writer when the work comes back.
- **Touch:** `pointercancel` isn't handled (plan-reviewer-2). A touch cursor can stay until the
  next send or the 30 s timeout. Check it on a phone on the preview.
- **On a token rotation** the old client's `destroy()` clears the store, so cursors and the
  header blink empty until peers answer the new `peer_joined`, usually well under a second.
  That follows from decision 26's reading. Worth watching on the preview.
- The assumed plan rows (9, 16, 17, 23–28, 31, 33) are for the human, as plan-reviewer-2 lists
  them.

## Checked and sound

- `awareness_update` has no `@acked`, returns `None`, makes no DB call and logs nothing per event.
  It checks the room before it validates or reads the session (plan-reviewer-2's items).
- `disconnect` reads the rooms before the session and returns early when there is no presence
  room. `leave_document` emits once only if the connection was in the room. Every presence emit
  has `namespace` and `skip_sid`.
- Mutants 1 and 3 were caught. Mutant 2 survived, and the probe shows the real code is right.
- `AwarenessClient.destroy` takes off all four listeners and clears both timers and the store.
  `PresenceStore.clear` clears every timer. Hearing is never gated, and sending always is.
- `useAwareness`: the `joined` effect is declared first and the ref carries `joined` into a client
  made in the same commit. `moveCursor` and `select` are stable.
- `headerPeople` drops your own other tab and orders others by their earliest live `firstSeen`.
  `selectionsByShape` gives one entry per person and the outline to the largest `selectedAt`.
- `RemoteCursors` and `PresenceBar` each call `useWorkspaceMembers`, so unknown ids get reported
  (decision 20). No name is read from a payload.
- `DesignView`'s `useState` store comes before its early returns. `App.tsx` passes
  `profile.id`.
- Rules: no presence in Zustand or the query cache (D24). No `data-testid` in Vitest. No new env
  var. No suppression comments.
- Record: D51 🟢 with what is built against it, the ADR, doc 03 §3.2/§4.1/§6, and doc 06 §3/§5.3
  all match the code (except findings 2 and 3). *Found while building* lists every departure.
- No file outside the file map was changed except `usePresence.ts`, which is recorded. No test or
  helper was touched by the code-writer. The send-back's page-object rename came through the test
  pair.
