# See each other in a design — implementation plan

> **For agentic workers:** this plan is executed by `scripts/deliver.sh`: the test-writer does every
> RED task, the code-writer every GREEN one. Three project rules override the superpowers skills.
> **Never commit** — every task ends with the worktree dirty. **Red first** — no production code
> until the test-reviewer has approved the failing tests. **Plans live in `docs/plans/`.**

**Goal:** In an open design everyone sees everyone else: a named cursor where each connection
points, an outline and an initials chip on what each has selected, and who is here in the page
header — joined late or leaving, on any pod.

**Architecture:** Canvas gets one new client event and two server facts on `/canvas`.
`awareness_update(documentId, {cursor, selection})` is validated by a pure function, stamped with
the handshake principal's `userId` and the socket's `sid` as `connectionId`, and relayed to
`presence:{id}` skipping the sender. `join_document` sends `peer_joined` and `leave_document` /
`disconnect` send `peer_left`. Nothing is stored. The SPA keeps the peers in a small
external store (`PresenceStore`), fed by an `AwarenessClient` bound to the design's socket, which
throttles the pointer, sends heartbeats, answers `peer_joined` and times peers out. The editor
draws cursors in a DOM layer over the stage, outlines through Konva, and chips beside the layers
rows. The header reads the same store.

**Tech Stack:** Python 3.12, python-socketio 5.16.4 (`AsyncRedisManager` on R2), pytest +
testcontainers · React 19, Konva/react-konva, Vitest · pytest-bdd + Playwright.

**Issue:** `docs/plans/gh-17/00-issue.md` — read it first. This plan argues from it and does not
repeat it.

**Worktree:** `/home/runner/work/claude-at-work-project/caw-gh-17`, branch `feature/gh-17`, from
`main` at `b2345cd` (gh-16 merged, gh-12 before it).

## Decisions

Decided by the issue:

| # | Question | Answer |
|---|---|---|
| 1 | Scope | Req 1–13; *Not in this issue* stays out |
| 2 | Awareness format | JSON `{cursor, selection}`; the server fills in `userId` and `connectionId`; no Yjs awareness, no `y-protocols` (doc 03 §3.2's "opaque bytes" goes) |
| 3 | What presence keys on | The connection; the header on the person |
| 4 | State | None on the server, no R1; the 30 s timeout is a client rule |
| 5 | Who sees whom | Whoever may join the design (gh-12's rule, register **D49** — see *Corrections*) |
| 6 | Drops | Not joined, wrong shape, > 100 ids: dropped, nothing sent back (doc 02 §3.2's `typing` rule) |
| 7 | Timings | Pointer ≤ 1 per 50 ms, leading + trailing; heartbeat 15 s; timeout 30 s; selection at once |

Taken in this plan — each needs the plan-reviewer's yes or no:

| # | Question | Answer | Why, and the alternative |
|---|---|---|---|
| 8 | The register entry's number | **D51**, 🟢 | D49 (gh-12) and D50 (gh-16) are taken (register lines 176–177). The issue's "D49 (new)" is a collision, as gh-16's "D47" was |
| 9 | A valid payload — **assumed** in part | A dict with both keys. `cursor` is `null` or a dict whose `x` and `y` are finite `int`/`float` and **not `bool`**. `selection` is a `list` of 0–100 `str`, each 1–64 characters. Any other key, top-level or in `cursor`, is **stripped**, never relayed, and does not drop the event | The issue fixes 100 and "wrong shape". The 64-character cap per id is assumed: shape ids are UUID v7 (36), and without a cap one event could carry 100 × 1 MB. Changing it is one constant and two unit tests. Stripping instead of dropping is what *Spoofing* asks for: a payload carrying `userId` has it *ignored* |
| 10 | Wrong arity | The handler is `awareness_update(sid, *args)` and drops anything but two arguments | A fixed signature raises `TypeError` inside python-socketio and logs an error per bad event |
| 11 | An ack a client asks for anyway | python-socketio itself answers an empty ack when the handler returns `None` (`socketio/async_server.py:619-632`); Canvas never emits anything back | "No ack" is a protocol rule the SPA keeps by never asking; making the server refuse an ack would need python-socketio internals |
| 12 | `connectionId` | The **namespace** `sid` (the handler's `sid`), never engine.io's `eio_sid` | 96 random bits plus a sequence (`engineio/base_server.py:199-204`, `socketio/base_manager.py:51-53`): unique across pods. Knowing it lets no one do anything — the server never reads a sid from a payload. The issue's first assumption, checked |
| 13 | `skip_sid` across pods | Used as on one pod | `AsyncPubSubManager.emit` puts `skip_sid` in the published message and every pod applies it (`socketio/async_pubsub_manager.py:91-94`, `:184`). The issue's second assumption, checked, and proven by Task 2's two-pod test |
| 14 | `peer_left` on disconnect | The `disconnect` handler lists `server.rooms(sid)` and the session's principal; both are still there | `pre_disconnect` only marks the sid; rooms go in `basic_disconnect`, after the handler (`socketio/base_manager.py:83-110`, `async_server.py:586-597`); engine.io marks the socket `closed` only after the handler returns (`engineio/async_socket.py:116-126`), so `get_session` still works. The issue's third assumption, checked. Rooms are read **before** the session, and nothing is read for a connection with no `presence:` room |
| 15 | "Once per design" | `leave_document` sends `peer_left` only if the connection was in that `presence:` room, then leaves it; a later `disconnect` finds no room and sends nothing for it | Leaving twice, or leaving then closing the tab, would otherwise tell peers twice |
| 16 | `peer_joined` timing | Emitted right after both rooms are entered, before the fold and `sync_step1`; on **every** authorized join, a repeat join on the same connection included (the SPA rejoins after a 413, `useCanvasDoc.ts:11-16`) — **assumed** for the repeat | The issue's order. A repeat only prompts a re-send, which *Where the rules meet* calls harmless. Suppressing it would need per-connection state |
| 17 | The timeout's value in the SPA — **assumed** | Constants in the SPA: `HEARTBEAT_MS = 15_000`, `AWARENESS_TIMEOUT_MS = 30_000`, mirroring `CANVAS_AWARENESS_TIMEOUT_SECONDS`, which Canvas keeps but reads nowhere (as `MAX_UPDATE_BYTES` is written twice, `canvasSync.ts:30-31`) | The SPA cannot read Canvas's environment. The alternative — the join ack carries `awarenessTimeoutSeconds` — changes the ack every client parses (`test_joining_acks_the_role`, `canvasSync.ts`'s `onJoined`), and lets an operator set a timeout under the fixed 15 s heartbeat, so peers would flicker. Switching later: one ack field, one `onJoined` argument, three tests |
| 18 | Where the SPA keeps peers | `PresenceStore`, a plain class read through `useSyncExternalStore`, one per `DesignView` (keyed per design, `App.tsx:165-170`) | Not TanStack Query: there is no server state to fetch — the server holds none (decision 4). Not Zustand (D24: client state only, and this is other people's). Not React state in the editor: the header in `DesignView` reads it too |
| 19 | How the header gets the store | `DesignView` creates it and passes it to `DesignEditor` as an optional prop; the editor makes its own when none is given | Lifting `useCanvasDoc` into `DesignView` would rewrite every `DesignEditor` test's setup |
| 20 | Names in the editor | `DesignEditor` takes an optional `workspaceId` and calls `useWorkspaceMembers` itself | `nameFor` reports unknown ids from the effect of the component that called the hook (`useWorkspaceMembers.ts:74-79`). Cursors re-render the editor alone, so a `nameFor` passed down from `DesignView` would never report a newcomer — the *Paths* row "a peer who joined after the directory loaded" would fail. Same query key, so no second fetch |
| 21 | The overlay's transform | The editor's own `View`: `left = x × scale + view.x`, `top = y × scale + view.y` (`view.ts:3`), as `TextEditor` is placed (`DesignEditor.tsx:198-199`) | The issue's fourth assumption is answered by the code: the stage's position and scale *are* `view` (`CanvasStage.tsx:177-183`). Konva is never asked |
| 22 | Colour | `PRESENCE_COLOURS`, 12 hex values, none in the fill `PALETTE` (`shapes.ts:46-55`): `#c2255c #e8590c #5c940d #0c8599 #3b5bdb #7048e8 #d6336c #f59f00 #37b24d #1098ad #4263eb #ae3ec9`. `colourFor(userId)` = FNV-1a 32-bit over the id's UTF-16 code units (`h = 0x811c9dc5`; per unit `h ^= c; h = Math.imul(h, 0x01000193) >>> 0`), index `h % 12` | Deterministic on every client and visit, and the algorithm is written down so a test can pin a value. The issue leaves the hash and palette to the plan |
| 23 | Initials — **assumed** | Words split on whitespace: one word → its first character; two or more → first character of the first and the last; upper-cased; by code point (`Array.from`) | "grace" → `G`, "Grace Hopper" → `GH`, a short id `0199a000` → `0`. One function, one unit test to change |
| 24 | The header — **assumed** in part | You first, labelled "{name} (you)", always — even alone. Others in order of their earliest **live** connection's first sighting. At most 5 people including you; the rest as `+N`, labelled "{N} more" | The issue says "you first … up to 5". Counting you inside the 5 is the reading that keeps the strip's width fixed |
| 25 | Your own other tab — **assumed** | Drawn as a cursor (it is another connection); in the header you appear once | Req 12 draws a person's two tabs to others; "your own cursor" is this connection's, which the server never echoes anyway |
| 26 | When this client goes offline — **assumed** | On the socket's `disconnect` every peer is cleared at once and the heartbeat stops; on the next join ack the state is sent and the heartbeat restarts | Stale cursors for 30 s from a client that cannot hear anyone would be wrong. Keeping them until the timeout instead is one listener |
| 27 | Where the pointer is heard — **assumed** for touch and leaving | React `onPointerMove` / `onPointerLeave` on the editor's canvas wrapper — the `relative` div around `CanvasStage`, which becomes `<div role="group" aria-label="Canvas">` — **not** Konva's stage events. The point is `toCanvasPoint(view, {x: clientX − rect.left, y: clientY − rect.top})` (`view.ts:30`) with `rect = currentTarget.getBoundingClientRect()`; the stage div fills the wrapper (`CanvasStage.tsx:176`, `absolute inset-0`). `pointerleave` sends `cursor: null` **at once** and drops any trailing position still waiting (else the trailing send would bring the cursor back). Pointer events are mouse and touch alike, and a touch ends in `pointerleave` | Konva fires no stage `mousemove`/`mouseleave` while a shape is dragged or transformed (`konva/lib/Stage.js:350`, `:425-428`; `hitOnDragEnabled: false`, `Global.js:29`), so a stage listener would freeze the cursor of whoever drags. The DOM events still bubble: Konva binds its content div with plain `addEventListener` and never stops propagation (`Stage.js:303-311`). The alternatives — turning on `Konva.hitOnDragEnabled` (global hit-testing on every drag move) or feeding `onDragMove`/transform callbacks too (three paths to keep in step) — cost more. Visible to Vitest, unlike a Konva prop |
| 28 | When the joiner sends, and the heartbeat's clock — **assumed** for the clock | Once its join is acknowledged (`joinedDocumentId` set): its current state at once, and a **fixed** `setInterval` of 15 s starts then. Other sends (moves, selections, re-sends) do not reset it. `setJoined(false)` or the socket's `disconnect` stops it; the next ack starts a new one. Nothing is sent before the ack — the server would drop it — including the answer to a `peer_joined` heard before it; the ack's own send covers that | "While joined" read as "after the ack", the same moment the provider starts sending edits. "15 s since the last send" would also meet Req 6 with less traffic for a moving pointer; switching is one timer reset in `send()` and one test |
| 29 | Chips' place | Beside the row's button, never inside it | The row's accessible name and the BDD page object's exact-text match on `layer-row` (`chat_page.py:211-215`) would both break with initials inside |
| 30 | The relayed event has no `documentId` | As the issue gives it | One socket per open design (`useCanvasDoc.ts:4-9`), so the socket says which design |
| 31 | The journey's leaving | Grace goes back to her Designs page (→ `leave_document`) | Grace's browser context lives for the whole run (vocabulary §1), so closing it would break every later scenario. The disconnect path is Task 2's |
| 32 | What the joiner hears before its ack | **Incoming presence is never gated on `joined`.** `awareness_update`, `peer_joined` and `peer_left` reach the store from the moment the client is bound to the socket; only *sending* waits for the ack (decision 28) | `peer_joined` goes out before the fold and `sync_step1` (decision 16), and the ack is the handler's return after both (`realtime.py:179-189`), so on any design with a log the peers' re-sends land **before** the joiner's ack. Gating them would show idle peers only at their next heartbeat, up to 15 s — against the *Paths* row "within 2 s" |
| 33 | "Whichever selection arrived last" against the heartbeat (Req 10, Req 6) — **assumed** | The outline goes to the person whose selection **changed** last. Each peer carries `selectedAt`, taken from a counter when an event's selection differs from that connection's previous one (as an ordered list), or when a connection is first heard with a non-empty one. A heartbeat or a re-send repeating the same selection, or a move, leaves it | "Latest message" would swap the outline's colour every few seconds as two people's heartbeats land, with nobody doing anything. Switching to it is one line in `heard` and one test |

Nothing here touches a 🔴 entry. The nearest are **D12** (canvas search) and **D19** (export
rendering): both read the document, and presence never enters it. **D20** (mobile) is untouched —
touch only feeds the same throttle.

## Corrections to the issue

- **"D49 (new)"** — D49 is gh-12's "who may open and rename a design", D50 is gh-16's socket path.
  This slice adds **D51** (decision 8).
- **"D48 (every member may join any design in their workspace, from gh-12)"** — that is **D49**; D48
  is the phone layout. The rule is unchanged; only the number.
- **Assumption 4 (Konva's stage transform)** — not needed; decision 21.

## Test approach — recommendation to the test pair

**BDD outside-in, one journey.** This is a new capability people see, and only two real browsers
prove that what Grace's mouse does reaches Ada's page through Canvas and R2, named from the
directory. Write the journey first; every rule under it goes down the pyramid.

| Behaviour | Layer | File |
|---|---|---|
| Ada sees Grace's named cursor, her chip and her avatar; Grace leaves and Ada sees her gone | **BDD** | `tests/bdd/features/presence.feature` |
| The payload rule, the relayed shape, which rooms are presence rooms | unit | `canvas/tests/unit/test_presence.py` |
| Relay with the server's ids, sender skipped; drops with no ack; `peer_joined`; `peer_left` on leave and disconnect, once per design; across two pods; nothing stored | integration | `canvas/tests/integration/test_presence.py` |
| Colour, initials, the header's list, selections by shape, incoming-event guards | Vitest | `features/presence/presence.test.ts` |
| Peers in first-seen order, the 30 s timeout, a stable snapshot | Vitest | `features/presence/presenceStore.test.ts` |
| Throttle, heartbeat, `peer_joined` re-send, `peer_left`, offline, the payload sent | Vitest | `features/presence/awarenessClient.test.ts` |
| The header strip | Vitest | `features/presence/PresenceBar.test.tsx` |
| Cursors over the stage, names, pan/zoom, outlines, chips, delete, your selection untouched | Vitest | `features/canvas/DesignEditor.presence.test.tsx` |
| Chips beside a row | Vitest | `features/canvas/LayersPanel.test.tsx` (added to) |
| The header in the real page | Vitest | `features/canvas/DesignView.test.tsx` (added to) |

**What no test covers:** the Konva outline's pixels (the stage is a stub in Vitest — plan gh-16
decision 28 — and the journey does not read canvas pixels; only the `remoteOutlines` prop is
proven); a real pod crash (the client timeout is proven with fake time, the server sends nothing
by construction); 60 fps with many cursors (doc 06 §8 is a target, not a test); a pointer during
a real Konva drag (Vitest proves the DOM wrapper hears it; that Konva lets it bubble is read from
its source — decision 27).

**Baseline**, from `docs/test-report.md` at `3d376bd2958c-dirty`: unit 2391 passed (pytest and
Vitest together), integration 685, end-to-end 30. Expected counts are "N or more".

## Global constraints

- The principal comes from the handshake session only; nothing in a payload names a user or a
  connection (CH001's spirit on a socket). A design the connection has not joined is dropped,
  never a 404 — there is no ack to carry one.
- **No store.** No Postgres write, no R1 key, no in-process dict of presence on the server.
- Every emit names `namespace=NAMESPACE`; every presence emit is `room=presence_room(id), skip_sid=sid`.
- No new environment variable: `CANVAS_AWARENESS_TIMEOUT_SECONDS` is already in `.env.example:282`,
  `settings.py:37` and `charts/collabhub/values.yaml:159` (checked). No chart or Ingress change: the
  socket path is already routed (D50). No migration. No OpenAPI change, so no regeneration.
- D24: no peer in Zustand or the query cache; no shape copied into presence state.
- Vitest never reads or adds a `data-testid`; the BDD suite reads only `data-testid`.

## File map

| File | Change | Responsibility | Task |
|---|---|---|---|
| `canvas/tests/unit/test_presence.py` | create | the payload rule | 1 |
| `canvas/tests/integration/conftest.py` | modify | `YClient` keeps presence events apart from sync events | 2 |
| `canvas/tests/integration/test_presence.py` | create | the socket protocol | 2 |
| `features/presence/presence.test.ts` · `presenceStore.test.ts` · `awarenessClient.test.ts` · `PresenceBar.test.tsx` | create | the SPA's rules | 3 |
| `features/canvas/DesignEditor.presence.test.tsx` | create | presence through the real editor | 3 |
| `features/canvas/LayersPanel.test.tsx` · `DesignView.test.tsx` | modify | chips; the header; `userId` prop | 3 |
| `features/canvas/DesignView.rename.test.tsx` | modify | `userId` prop only (`tsc`) | 3 |
| `tests/bdd/features/presence.feature` · `steps/test_presence_steps.py` · `pages/chat_page.py` | create · create · modify | the journey | 4 |
| `canvas/canvas/presence.py` | create | `clean_awareness`, `relayed`, `peer`, `presence_rooms_of` | 5 |
| `canvas/canvas/realtime.py` | modify | `awareness_update`; `peer_joined`; `peer_left` on leave and disconnect; docstring | 5 |
| `canvas/canvas/rules.py` · `settings.py` | modify | `presence_room` docstring ("will go"); the timeout's comment | 5 |
| `features/presence/presence.ts` · `presenceStore.ts` · `awarenessClient.ts` · `useAwareness.ts` | create | rules, store, socket client, hook | 6 |
| `features/presence/RemoteCursors.tsx` · `PresenceBar.tsx` | create | the overlay; the header strip | 7 |
| `features/canvas/stageProps.ts` · `CanvasStage.tsx` | modify | `remoteOutlines` | 7 |
| `features/canvas/DesignEditor.tsx` · `LayersPanel.tsx` · `useCanvasDoc.ts` | modify | wiring; chips; return `socket` | 7 |
| `features/canvas/DesignView.tsx` · `App.tsx` | modify | the store, the header, `userId` | 7 |
| `docs/design/03-canvas-service.md` · `06-frontend-spa.md` · `07-open-decisions-register.md` · `docs/adr/…-presence-is-server-stamped-json.md` · `docs/plans/ch06/gherkin/00-scenario-vocabulary.md` | modify ×4 · create | the record | 8 |

Paths shorten `src/services/` and `src/frontend/src/`. **Deliberately unchanged:**
`src/frontend/src/test/canvasStage.tsx` (it records whatever props arrive, so the new ones are
there for free); `tests/bdd/conftest.py` (no table); `canvasSync.ts` and its test (presence does
not ride the provider); `useCanvasDoc.test.tsx` (adding `socket` to the return breaks nothing it
reads); `charts/`, `.env.example`, `docker-compose*.yml`.

**The ripple — existing tests this change breaks:** after Task 5 an earlier joiner receives
`peer_joined` (and `peer_left`) that `test_sync.py`'s `next_event()`/`silent()` would read as the
next sync event — e.g. `test_an_update_reaches_others_not_the_sender` (`:264-278`) and
`test_leaving_stops_the_relay` (`:411-422`). Task 2 fixes this in `conftest.py`, so `test_sync.py`
is not edited and passes before and after. `DesignView.test.tsx`/`.rename.test.tsx` fail `tsc` on
the new required `userId` — Task 3.

## How this plan runs

| Phase | Tasks | Who | Ends with |
|---|---|---|---|
| **RED** | 1–4 | test-writer | failing unit, integration, Vitest tests and the journey, each for the reason given; `test_sync.py` still green — **test-reviewer gate** |
| GREEN — Canvas | 5 | code-writer | Tasks 1–2 pass |
| GREEN — SPA | 6–7 | code-writer | Task 3 passes, `tsc` clean |
| Finish | 8–9 | code-writer | the record, then verification; the journey's first run |

---

## Task 1: The payload rule (RED)

**Files:** `src/services/canvas/tests/unit/test_presence.py` (create)

**Interfaces** — `canvas.presence`, which Task 5 creates:
- `MAX_SELECTION: int = 100`, `MAX_SHAPE_ID: int = 64`
- `@dataclass(frozen=True) class Awareness: cursor: dict[str, float] | None; selection: tuple[str, ...]`
  — `cursor` holds exactly `{"x", "y"}`.
- `clean_awareness(payload: object) -> Awareness | None` — decision 9; `None` means drop.
- `relayed(user_id: uuid.UUID, connection_id: str, state: Awareness) -> dict` →
  `{"userId": str(user_id), "connectionId": connection_id, "cursor": …, "selection": [...]}`,
  exactly those four keys.
- `peer(user_id: uuid.UUID, connection_id: str) -> dict` → `{"userId", "connectionId"}`.
- `presence_rooms_of(rooms: Iterable[str]) -> list[str]` — those starting `presence:`.

| Test | Proves | Wrong build it fails |
|---|---|---|
| `test_a_cursor_and_a_selection_are_kept` | `{cursor: {x: 1.5, y: -2}, selection: ["a"]}` → that state | a rule that drops everything |
| `test_integer_coordinates_are_kept` | `x: 3` is a number | a `float`-only check |
| `test_a_null_cursor_and_an_empty_selection_are_kept` | the "pointer left" and "nothing selected" state | a rule requiring a cursor |
| `test_a_hundred_ids_are_kept_and_a_hundred_and_one_are_not` | both sides of 100 | `<` for `<=`, or no limit |
| `test_an_id_of_64_characters_is_kept_and_65_or_empty_are_not` | both sides of the id cap | no cap |
| `test_a_payload_of_the_wrong_shape_is_dropped` (parametrized) | `None`; a list; a string; missing `cursor`; missing `selection`; `cursor` a list; `cursor` without `y`; `x` a string; `x` `True`; `x` `nan`; `x` `inf`; `selection` a string; `selection` a dict; an id that is an `int` | each one alone, the rest valid — a check that misses any one |
| `test_extra_keys_are_stripped_not_dropped` | `userId`, `connectionId`, `name` at the top and `name` in `cursor` → kept state has none of them | a rule that relays the dict as given, or drops it |
| `test_relayed_carries_the_server_ids_and_nothing_else` | `relayed(...)` keys and values | a build that merges the payload |
| `test_presence_rooms_of_lists_only_presence_rooms` | `["abc-sid", "doc:1", "presence:1", "presence:2"]` → the last two | a build that also returns `doc:` |

Expected red, every test: collection error `ModuleNotFoundError: No module named 'canvas.presence'`
— right for the whole file, since every test needs it. House docstring per test.

## Task 2: The socket protocol (RED)

**Files:** `src/services/canvas/tests/integration/conftest.py` (modify), `test_presence.py` (create)

**Wire contract** — what Tasks 5–7 build:

```
client → server  awareness_update(documentId: str, {cursor: {x, y} | null, selection: str[]})   no ack
server → client  awareness_update {userId, connectionId, cursor, selection}   to presence:{id}, skip sender
server → client  peer_joined      {userId, connectionId}   to presence:{id}, skip joiner; after rooms entered
server → client  peer_left        {userId, connectionId}   to presence:{id}, skip leaver; on leave_document
                                                           if it was in the room, on disconnect for each
                                                           presence: room
```

**`YClient` change** (conftest, keeping every `test_sync.py` test green before and after Task 5):
- `SYNC_EVENTS = {"sync_step1", "sync_step2", "update"}`; `PRESENCE_EVENTS = {"awareness_update", "peer_joined", "peer_left"}`.
- `next_event(wait=5)` returns the next **sync** event; presence events met on the way are kept,
  in order, for `next_presence`. `silent(wait=1)` asserts no **sync** event arrives.
- New: `next_presence(wait=5)`, `presence_silent(wait=1)` — the same with the roles swapped; sync
  events met on the way are kept for `next_event`.
- New: `say(design_id, payload)` → `self.client.emit("awareness_update", (design_id, payload))` —
  no ack; `say_raw(*args)` for arity tests. `sid` → `self.client.sid` (the namespace sid,
  `socketio/async_simple_client.py:93-99`).
- Both readers share one deadline across skipped events, so `wait` is the total wait.

**Tests** — every negative is anchored by a positive in the same test (a third client receiving the
same event, or the next valid event arriving), and every one has a positive half that times out
at red. `ada`/`grace`/`hopper` are the existing fixtures; ids are `tokens.ADA`, `tokens.GRACE`.

| Test | Proves | Expected red |
|---|---|---|
| `test_awareness_reaches_the_others_with_the_servers_ids` | Ada says; Grace and Hopper each get `("awareness_update", ({userId: ADA, connectionId: ada.sid, cursor, selection},))`; Ada `presence_silent` | `socketio.exceptions.TimeoutError` in Grace's `next_presence` |
| `test_ids_and_names_in_the_payload_are_ignored` | a payload with `userId: GRACE`, `connectionId: "forged"`, `name`, and `cursor.name` → relayed is exactly the four keys with Ada's ids, `cursor == {x, y}` | same |
| `test_a_second_tab_is_its_own_connection` | Ada's two tabs: Grace receives both, same `userId`, different `connectionId` | same |
| `test_a_design_not_joined_is_dropped` | Ada joined A; she says to B, where Grace is → then says to A (Hopper receives: anchor) → Grace `presence_silent`; then Ada joins B and says → Grace's next presence event is `peer_joined` then that update | timeout on Hopper's anchor |
| `test_a_malformed_update_is_dropped_and_nothing_comes_back` (parametrized: 101 ids; not a dict; one argument only) | the bad one, then a valid one: Grace's next presence event is the valid one, then `presence_silent`; Ada receives nothing (sync or presence) | timeout on the valid one |
| `test_a_join_tells_the_others_who_joined` | Ada and Hopper joined; Grace joins → both get `peer_joined {GRACE, grace.sid}`; Grace's own queue has no `peer_joined` (anchored by Hopper) | timeout |
| `test_a_refused_join_tells_no_one` | Grace joins another workspace's design (404 ack) → then joins Ada's: Ada's **first** presence event is that `peer_joined` | timeout |
| `test_leaving_tells_the_others_once` | Grace leaves → Ada gets `peer_left {GRACE, grace.sid}`; Grace leaves again and disconnects; Hopper joins → Ada's next presence event is Hopper's `peer_joined`, not a second `peer_left` | timeout |
| `test_a_disconnect_tells_each_joined_design_once` | Grace joined A and B; Ada in A, Hopper in B; Grace disconnects → each gets one `peer_left` for Grace; a newcomer joins A → Ada's next is `peer_joined` | timeout |
| `test_presence_crosses_pods` | two `serve_canvas()`: Ada and Hopper on pod 1, Grace on pod 2. Grace's join → Ada gets `peer_joined` across pods; Ada says → Grace (pod 2) gets it with Ada's ids, Hopper too, and Ada `presence_silent` (skip_sid held across the backplane); Grace disconnects → Ada gets `peer_left` | timeout |
| `test_presence_stores_nothing` | after a relay, a leave and a disconnect: R1 (`redis_cache`) has no keys, and `documents`, `document_updates`, `document_state` row counts are unchanged (the join's own rows counted before the first `say`) | timeout on the relay half |

`test_sync.py` is **not** edited. Run it at red: all pass (proves the conftest change is neutral).

## Task 3: The SPA's red (RED)

**Files:** see the file map's Task 3 rows. Vitest, beside the source. Timers: fake
`['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date']`, advanced with
`advanceTimersByTimeAsync` inside `act`; no `waitFor` under fake time (the one directory test uses
real timers). Sockets: `new FakeSocket('token')` through `asSocket`, or `latestCanvasSocket()`
through the editor.

**Interfaces** — `features/presence/presence.ts`:
```ts
export const PRESENCE_COLOURS: readonly string[]          // decision 22, in that order
export const HEADER_LIMIT = 5
export function colourFor(userId: string): string
export function initials(name: string): string
export interface Peer { connectionId: string; userId: string; cursor: Point | null;
  selection: readonly string[]; firstSeen: number; selectedAt: number }   // decision 33
export function headerPeople(selfId: string, peers: readonly Peer[]):
  { shown: string[] /* userIds, you first */; overflow: number }
export function selectionsByShape(peers: readonly Peer[], shapeIds: ReadonlySet<string>):
  Map<string, { people: string[] /* distinct userIds */; outlineBy: string /* userId, largest selectedAt */ }>
export function isRelayedAwareness(v: unknown): v is { userId: string; connectionId: string;
  cursor: Point | null; selection: string[] }
export function isPeerEvent(v: unknown): v is { userId: string; connectionId: string }
```
`features/presence/presenceStore.ts`:
```ts
export class PresenceStore {
  constructor(timeoutMs?: number)                      // default AWARENESS_TIMEOUT_MS
  subscribe: (listener: () => void) => () => void      // arrow fields: passed unbound to
  getSnapshot: () => readonly Peer[]                   // useSyncExternalStore; same array until a change
  heard(event: RelayedAwareness): void                 // upsert; re-arm timeout; selectedAt = next
                                                       // counter only if the selection changed (dec. 33)
  joined(event: PeerEvent): void                       // add (cursor null, selection []) if absent; re-arm
  left(connectionId: string): void
  clear(): void                                        // every peer and timer
}
```
`features/presence/awarenessClient.ts`:
```ts
export const CURSOR_INTERVAL_MS = 50, HEARTBEAT_MS = 15_000, AWARENESS_TIMEOUT_MS = 30_000
export class AwarenessClient {
  constructor(socket: Socket, documentId: string, store: PresenceStore)
  setJoined(joined: boolean): void      // true: send state now, start heartbeat; false: stop it
  moveCursor(point: Point | null): void // throttled; null at once, cancelling a trailing send
  select(ids: readonly string[]): void  // at once (if joined), carrying the latest cursor
  destroy(): void                       // listeners off, timers cleared, store.clear()
}
```
Sends `socket.emit('awareness_update', documentId, { cursor, selection })` — never an ack
function. Listens to `awareness_update` → `store.heard` (guarded), `peer_joined` →
`store.joined` + send now (if joined), `peer_left` → `store.left`, `disconnect` → `store.clear()` +
stop. The listeners go on in the constructor and **never check `joined`** (decision 32); only
sending does.
`useAwareness(socket: Socket | null, documentId: string, joined: boolean, store: PresenceStore):
{ moveCursor, select }` — stable functions; one client per `(socket, documentId, store)`.

`CanvasStageProps` gains `remoteOutlines: readonly { shapeId: string; colour: string }[]` — and
**no** pointer prop: the pointer is heard on the editor's DOM wrapper (decision 27). `LayersPanel` gains `chips?: ReadonlyMap<string, readonly
{ userId: string; name: string; colour: string }[]>`. `DesignEditor` gains `workspaceId?: string |
null` and `presence?: PresenceStore`. `DesignView` gains `userId: string`. `useCanvasDoc` also
returns `socket: Socket | null`.

**Markup** (what both suites query):
- The canvas wrapper: the existing `relative` div around `CanvasStage` gains `role="group"
  aria-label="Canvas"`, `onPointerMove` and `onPointerLeave`. (Every existing `group` query names
  "Fill", so nothing else matches it.)
- Header: `<ul aria-label="People here" data-testid="design-presence">`, each person
  `<li aria-label="{name}" title="{name}" data-testid="presence-avatar" data-user-id>` with the
  initials as text and the colour as background; yours `aria-label="{name} (you)"`; overflow
  `<li aria-label="{N} more" data-testid="presence-overflow">+N</li>`.
- Cursors: `<div role="group" aria-label="Other people's cursors">` over the stage, each
  `<div role="img" aria-label="{name}" data-testid="remote-cursor" data-connection-id style={{left, top}}>`
  holding an `aria-hidden` arrow SVG and a name tag with `{name}` as text, both in the colour.
- Chips: beside each row's button, `<span role="img" aria-label="{name} has {layerLabel} selected"
  title="{name}" data-testid="selection-chip" data-shape-id data-user-id>` with the initials.

**Tests — `presence.test.ts`** (expected red for all: `Failed to resolve import "./presence"`):
`colourFor` returns a `PRESENCE_COLOURS` entry, the same for the same id twice, and the FNV-1a
index for two pinned ids (the test-writer computes them from decision 22); 24 distinct ids hit more
than one colour (a constant fails); no entry is in `PALETTE`; there are 12 distinct. `initials`:
"grace" → `G`, "Grace Hopper" → `GH`, "Ada King Lovelace" → `AL`, "  ada  " → `A`, an emoji first
name by code point. `headerPeople`: you first even with no peers; two connections of one person →
one entry; others by earliest live `firstSeen`, given out of order in the array; 5 people → no
overflow, 6 → 5 and 1, 7 → 5 and 2 (both sides of the cut); your own other tab doesn't add you
twice. `selectionsByShape`: two people on one shape → both, `outlineBy` the larger `selectedAt`
(tested both ways round, with the array order opposite to the `selectedAt` order so array order
can't pass it); one person's two tabs on one shape → one person; an id not in
`shapeIds` absent. Guards: a relayed event missing `connectionId`, a cursor with a string `x`,
a non-array selection → false; a valid one → true.

**`presenceStore.test.ts`** (red: module not found): `heard` adds, a second `heard` from the same
connection replaces cursor and selection and keeps `firstSeen`; **`selectedAt`** (decision 33):
a first `heard` with `['a']` sets it; a second `heard` with `['a']` and a different cursor keeps
it; `['a', 'b']` then `['b', 'a']` advances it (order counts); `['a']` then `[]` advances it; a
first `heard` with `[]` and a `joined` peer leave it at 0; `joined` adds a peer with no
cursor and does not wipe one already heard; `left` removes only that connection;
**timeout** — heard at t, still there at t + 29 999, gone at t + 30 000; heard again at t + 20 000
moves the deadline (there at t + 49 999, gone at t + 50 000); `joined` arms it too;
`getSnapshot()` returns the same reference twice with no change and a new one after; a listener is
called on each change and not after unsubscribing; `clear` leaves nothing and no timer fires
afterwards (advance 60 s, listener not called).

**`awarenessClient.test.ts`** (red: module not found):
- *Throttle (Req 7's timeline):* joined, then moves at 0, 10, 30 → one send at 0 with the t=0
  point; nothing at 49; at 50 one send with the t=30 point; move at 60 → nothing at 60, sent at
  100; nothing between 100 and 200; move at 200 → sent at once.
- *Null:* move at 0, move at 20, `moveCursor(null)` at 30 → `null` sent at 30, and nothing at 50
  (the t=20 point is not sent after it).
- *Selection:* `select(['a'])` at 10 inside a window → sent at once with the latest cursor.
- *Before joined:* moves and a selection before `setJoined(true)` send nothing; `setJoined(true)`
  sends the latest state once.
- *Heartbeat:* joined at 0 → one send; none at 14 999; one at 15 000 and at 30 000 with the same
  state; `setJoined(false)` → none at 45 000. *Fixed clock* (decision 28): joined at 0, a move at
  10 000 (sent at once) → the heartbeat still lands at 15 000, not 25 000 — fails a build that
  restarts the timer on every send. `setJoined(true)` again at 50 000 → sends at once, next at
  65 000 and not at 60 000 (a new interval, not the old one resumed).
- *Heard before the ack* (decision 32): not joined, `awareness_update` from Grace and a
  `peer_joined` from Alan arrive → the store has both and **nothing is sent**; `setJoined(true)` →
  both still there and exactly one send. Fails a build that ignores events until joined, and one
  that answers `peer_joined` before the ack.
- *Payload:* every emitted `args` is exactly `[DOC_ID, { cursor, selection }]`; a responder
  registered with `onEmit('awareness_update', spy)` is never called (no ack function passed).
- *Events:* `peer_joined` → store has the peer and a send happens at once, inside a throttle
  window; `awareness_update` → `store.heard`; a malformed one → store unchanged; `peer_left` →
  removed; `disconnect` → store empty and no heartbeat at 15 000; `destroy()` → listener counts
  for all four events are 0, store empty.

**`PresenceBar.test.tsx`** (red: module not found) — `PresenceBar({ store, selfId, accessToken,
workspaceId })`, names from `auth.members`: alone → one item "Ada Lovelace (you)"; Grace's
`peer_joined` then Alan's → "Ada Lovelace (you)", "Grace Hopper", "Alan Turing", in that order
even when Alan's connection is heard again later; Grace with two connections → once; one closes →
still there; the other closes → gone; 7 people → 5 items and "2 more"; 5 people → 5 items, no
overflow; an item's `title` is the display name and its text the initials; colour is
`colourFor(userId)`.

**`DesignEditor.presence.test.tsx`** — renders `DesignEditor` with `workspaceId` and
`auth.members(...)`; connects and acks the join on `latestCanvasSocket()`. Imports **only**
existing modules, so each test runs at red and fails on its own:

| Test | Expected red |
|---|---|
| `a pointer over the canvas is sent as canvas units` — the "Canvas" group's `getBoundingClientRect` stubbed to `{left: 100, top: 50, …}`, the view panned with `onWheel` by (−20, −10) so `view = {x: 20, y: 10, scale: 1}`; `fireEvent.pointerMove(group, {clientX: 130, clientY: 80})` → an `awareness_update` with `cursor {x: 10, y: 20}` (fails a build that ignores the rect or the view); then `fireEvent.pointerLeave(group)` → `cursor: null` (`@testing-library/react`'s `pointerLeave` also fires `pointerout`, which React's `onPointerLeave` listens to — `dist/fire-event.js:37-39`) | `Unable to find role "group" and name "Canvas"` |
| `another connection's cursor is drawn with the directory's name, not the payload's` — relayed `{userId: GRACE, …, cursor, name: 'Mallory'}` → one cursor named "Grace Hopper", none named "Mallory" | `Unable to find role="group"` |
| `the cursor follows the viewer's pan and zoom` — cursor at (10, 20): `left: 10px, top: 20px`; after `onWheel` pan by (−30, −40) → `40px, 60px`; after a zoom → `x × scale + view.x` | same |
| `cursor: null hides it; peer_left removes it` | same |
| `your own pointer draws no cursor` — after a `pointerMove` on "Canvas" is sent (the positive), the cursors group has no cursor | `Unable to find role "group" and name "Canvas"` |
| `peers heard before the join ack are drawn once it lands` (decision 32) — the join ack held by a promise responder (`onEmit('join_document', () => held)`, `test/socket.ts:118-122`); Grace's `awareness_update` with a cursor arrives; then the ack resolves → Grace's cursor is drawn, and an `awareness_update` from this client was sent only after the ack | same (group absent) |
| `a remote selection outlines the shape and chips its row, and yours is unchanged` — Grace selects `a` → `remoteOutlines` has `{shapeId: 'a', colour}` equal to the chip's background; layers row "Rectangle" not pressed; no fill palette | `remoteOutlines` undefined → assertion |
| `two people on one shape: two chips, the outline in the latest change's colour` (decision 33) — Grace then Alan select `a` → Alan's colour; Grace's heartbeat re-sends `['a']` with a new cursor → **still Alan's**; Grace selects `b`, then `a` again → Grace's. Pick ids whose colours differ and assert that first | same |
| `a deleted shape loses its outline and chip; an unknown id is ignored` | same |
| `a peer who joined after the directory loaded is named after the refresh` — `scriptDirectory`: call 1 lacks Grace, call 2 has her; real timers; her cursor is named by her short id, then "Grace Hopper" | group absent |

**`LayersPanel.test.tsx`** (add): with `chips` for `a` → one img "Grace Hopper has Rectangle
selected" whose text is `GH`; the row's button is still named "Rectangle"; two people → two chips;
existing tests untouched. Red: `Unable to find role="img"`.

**`DesignView.test.tsx`** (add, and pass `userId={ADA}` in `renderView`): alone → the header list
is ["Ada Lovelace (you)"]; after the fake canvas socket's `peer_joined` for Grace → ["Ada Lovelace
(you)", "Grace Hopper"]. Red: `Unable to find role="list"`. `DesignView.rename.test.tsx`: the
`userId` prop only. Check the existing "names an owner who joined after the directory loaded" test
still counts its directory calls right with your id in the header — pass the id of a member its
directory already holds.

## Task 4: The journey (RED)

**Files:** `tests/bdd/features/presence.feature`, `steps/test_presence_steps.py`,
`pages/chat_page.py`

```gherkin
@bdd
Feature: Seeing each other in a design

  Everyone with a design open sees everyone else there: a cursor with their name where they
  point, their initials on the layers they have selected, and their initials in the header.
  Someone who leaves is gone from the others' pages at once.

  Background:
    Given Ada is signed in

  # Two browsers and one design, because only a real pointer, a real socket through Canvas and R2,
  # and the real directory prove the whole path. Every rule — the payload, the throttle, the
  # timeout, the header's order and cut-off, the colours — is proven lower down.
  Scenario: Ada sees where Grace points and what she selects, and sees her go
    When Ada creates a new design
    And Ada renames the design to "Team board"
    And Ada draws a rectangle
    Then Ada's canvas is connected
    When Grace opens "Team board" from her Designs page
    Then Grace's canvas is connected
    When Grace points at the canvas
    Then Ada sees Grace's cursor on the canvas
    When Grace selects "Rectangle" in her layers panel
    Then Ada's layers panel shows Grace's initials on "Rectangle"
    And Ada sees Grace in the design's header
    When Grace goes back to her Designs page
    Then Ada no longer sees Grace in the design
```

Reused verbatim: `Ada is signed in`, `Ada creates a new design`, `Ada renames the design to
"{name}"`, `{Ada|Grace} draws a rectangle`, `{Ada|Grace}'s canvas is connected`, `{Ada|Grace}
opens "{name}" from her Designs page`. New phrases, in `test_presence_steps.py`: the six other
lines. Names come from `GRACE_NAME` (`steps/conftest.py:31`), never a literal.

Page objects (selectors only here): `point_at_canvas()` — two `mouse.move`s over
`canvas-stage`, the second in steps; `select_layer(label)` — press `_layer_row(label).first`;
`go_to_designs()` — public wrapper of `_go_to_designs`; `has_remote_cursor(name)` —
`remote-cursor` with exact text `name`; `has_selection_chip(label, name)` — the row's
`data-shape-id`, then `selection-chip[data-shape-id=…][title=name]`; `has_presence_avatar(name)` —
`design-presence` → `presence-avatar[title=name]`; `lacks_presence_of(label, name)` — avatar and
chip `to_have_count(0)` (default expect timeout, well under 30 s, so only `peer_left` passes it).
The cursor is already hidden by then — Grace's pointer left the stage to click the row — so the
last step rests on the avatar and the chip, each seen positively earlier.

Expected red: collection passes and every step binds
(`uv run pytest tests/bdd --generate-missing --feature tests/bdd/features` prints nothing); run by
the code-writer, it fails at `Then Ada sees Grace's cursor on the canvas` on an `expect` timeout
for `remote-cursor`.

## Task 5: Canvas (GREEN)

**Files:** `canvas/presence.py` (create), `realtime.py`, `rules.py`, `settings.py`

- [ ] `presence.py` to Task 1's interface. `bool` is checked before `int` (it is one);
  `math.isfinite` for both coordinates. Run Task 1: all pass.
- [ ] `realtime.py`, a fourth `_register_presence(server, context)` from `build_server`:
  ```python
  @server.event(namespace=NAMESPACE)
  async def awareness_update(sid: str, *args: Any) -> None:  # no @acked: there is no ack (decision 11)
      if len(args) != 2 or not isinstance(args[0], str):
          return
      room = presence_room(args[0])
      if room not in server.rooms(sid, namespace=NAMESPACE):   # joined, or dropped
          return
      state = clean_awareness(args[1])
      if state is None:
          return
      principal = await _principal(server, sid)
      await server.emit("awareness_update", relayed(principal.user_id, sid, state),
                        room=room, skip_sid=sid, namespace=NAMESPACE)
  ```
- [ ] `join_document`: after the two `enter_room`s, emit `peer_joined` (`peer(principal.user_id,
  sid)`) to the presence room with `skip_sid=sid`; then the fold and `sync_step1` as now.
- [ ] `leave_document`: if `isinstance(document_id, str)` and the presence room is in
  `server.rooms(sid)`, leave both rooms and emit `peer_left` with `skip_sid=sid`; else leave as
  now, emit nothing.
- [ ] `disconnect`: `rooms = presence_rooms_of(server.rooms(sid, namespace=NAMESPACE))`; none →
  return before touching the session; else one `peer_left` per room (decision 14), each with
  `skip_sid=sid` — the closing sid is still in the room while the handler runs
  (`async_server.py:595-597`), and every presence emit skips its subject.
- [ ] Module docstring: a paragraph on presence (server-stamped, relayed, never stored, dropped
  silently); `rules.presence_room`'s "will go" → what goes there; `settings.py:37` comment: the
  SPA mirrors the value (decision 17), Canvas reads it nowhere.
- [ ] Run Task 2 and `test_sync.py`: all pass. Leave uncommitted.

## Task 6: The presence rules, store and client (GREEN)

**Files:** `features/presence/presence.ts`, `presenceStore.ts`, `awarenessClient.ts`, `useAwareness.ts`

- [ ] To Task 3's interfaces. `PresenceStore` keeps one `setTimeout` per connection, re-armed on
  every `heard`/`joined`; `firstSeen` from a counter set once per connection; `getSnapshot` builds
  a new array only on change (else `useSyncExternalStore` loops).
- [ ] `AwarenessClient` throttle: the first move with no window open sends and opens a 50 ms
  window; moves inside it replace one pending point; at the window's end a pending point is sent
  **and opens the next window**, none pending closes it. `null` and `select` send at once; `null`
  also discards the pending point. Nothing is sent unless joined.
- [ ] `useAwareness`: an effect on `[socket, documentId, store]` creates/destroys the client; a
  second effect on `joined` calls `setJoined`. Returned functions stable across renders (refs).
- [ ] Task 3's `presence`, `presenceStore`, `awarenessClient` tests pass. Leave uncommitted.

## Task 7: The editor, the overlay and the header (GREEN)

- [ ] `useCanvasDoc` returns `socket`. `stageProps.ts`: `remoteOutlines`.
- [ ] `CanvasStage`: its pointer handlers are **unchanged** (decision 27). After the shapes, one
  `Rect` per `remoteOutlines` entry around the
  shape's box (`x, y, width, height`; ellipses by their box too), `stroke` the colour,
  `strokeWidth={2 / view.scale}`, `listening={false}`; under the `Transformer`.
- [ ] `RemoteCursors({ peers, view, nameFor })` — Task 3's markup; `pointer-events: none`; a peer
  with `cursor: null` draws nothing.
- [ ] `DesignEditor`: `const store = props.presence ?? ownStore` (`useState`), `const peers =
  useSyncExternalStore(store.subscribe, store.getSnapshot)`, `useWorkspaceMembers(accessToken,
  workspaceId ?? null)`, `useAwareness(socket, documentId, joinedDocumentId === documentId,
  store)`. The `relative` canvas div gets Task 3's wrapper markup: `onPointerMove` →
  `moveCursor(toCanvasPoint(view, clientX/Y − currentTarget rect))`, `onPointerLeave` →
  `moveCursor(null)`. An effect on `selectedId` → `select(selectedId ? [selectedId] : [])`.
  Outlines and chips from `selectionsByShape(peers, ids of shapes)`. `RemoteCursors` inside that
  div, after `CanvasStage`.
- [ ] **Re-render cost** (doc 06 §8's 60 fps): a moving peer sends ~20 events a second. Prefer
  `RemoteCursors` subscribing to the store itself (and calling `useWorkspaceMembers`), with the
  editor's outlines and chips derived from a snapshot that changes only when some `selectedAt`
  or the peer set does, so cursor-only events don't reconcile the stage and the layers panel.
  The code-writer's call — but decision 20's reason (the component that calls `nameFor` reports
  unknown ids) holds for whichever component names the cursors. The code-reviewer checks it.
- [ ] `LayersPanel`: each row becomes a flex wrapper holding the unchanged `<button
  data-testid="layer-row">` and, after it, that shape's chips (decision 29).
- [ ] `PresenceBar({ store, selfId, accessToken, workspaceId })` — `headerPeople`, Task 3's
  markup. `DesignView`: `userId` prop; `const [store] = useState(() => new PresenceStore())`;
  `PresenceBar` in the `<header>`; `presence={store}` and `workspaceId` to `DesignEditor`. `App.tsx`
  `DesignRoute`: `userId={state.session.profile.id}`.
- [ ] Task 3 passes; `npm --prefix src/frontend run typecheck` clean. Leave uncommitted.

## Task 8: The record

- [ ] Register: **D51** 🟢 — "Presence in a design is a JSON event the server stamps", with what
  is built against it (`canvas/presence.py`, `realtime.py`, `features/presence/`).
- [ ] ADR with the `adr-writer` skill: server-stamped JSON over Yjs awareness, and no server state.
- [ ] Doc 03 §3.2: replace the `awareness_update … bytes` rows (both tables) with Task 2's
  contract; add `peer_joined`; `peer_left`'s payload `{userId, connectionId}` and when it is sent;
  the dropping rule; delete "`awareness_update` and `peer_left` are not built". §4.1: awareness lives
  in no store, R2 carries it only as relayed events. §6: `CANVAS_AWARENESS_TIMEOUT_SECONDS` is a
  client rule the SPA mirrors (decision 17). §8: the lossy line stands.
- [ ] Doc 06 §3 (`:79-85`): `/features/presence` exists, cursors and presence built. §5.3's
  awareness bullet: JSON `awareness_update`, `peer_joined` re-send, `peer_left`, heartbeat and
  timeout, the throttle, colours (decision 22).
- [ ] Vocabulary: a §39 for this feature's phrases, as §37–38 do.
- [ ] Sweep: `grep -rn "awareness\|peer_left\|presence" docs/design src/services/canvas
  src/frontend/src/features` for anything still saying it is unbuilt or bytes.

## Task 9: Verification

- [ ] `scripts/test.sh lint unit integration`, then `scripts/test.sh e2e` — each once, counts at or
  above the baseline. `integration` because Canvas's socket changes; `e2e`, the whole layer,
  because a journey is added and the canvas journeys' page changes. `-- -k presence` only to
  iterate on a failure.
- [ ] `python3 .claude/hooks/checks/conventions.py src/services/canvas/canvas/presence.py
  src/services/canvas/canvas/realtime.py src/services/canvas/canvas/rules.py
  src/services/canvas/canvas/settings.py` — the files named, no `$(…)`; then
  `.claude/hooks/security.sh`.
- [ ] **The first real run** is the e2e layer above, which drives two real browsers through the
  journey. The rest of the two-browser walkthrough — pan and zoom while watching, a dragged shape's
  cursor following, a closed tab, a late third joiner — is the acceptance-reviewer's, on the
  branch's preview (the issue's *Acceptance*); this stage does not start a stack of its own.
- [ ] Fill in *Found while building*. Leave the worktree dirty and report.

## Found while building

Filled in by the code-writer, round 1.

- **Re-render split (Task 7's guidance, taken).** `RemoteCursors` and `PresenceBar` each read the
  store (`usePeers`) and call `useWorkspaceMembers` themselves; the editor reads only
  `useSelections` (`features/presence/usePresence.ts`, new, not in the file map), a slice that is
  the same array until the peer set or a `selectedAt` changes, so a cursor-only event reconciles
  neither the stage nor the layers panel. `selectionsByShape` takes `Selecting` (a `Pick` of
  `Peer`), which every `Peer` satisfies. Pinned by: `DesignEditor.presence.test.tsx` (names, outlines,
  chips). The re-render saving itself has no test.
- **Chip names are not memoised** in `DesignEditor` (a directory landing changes a name with no
  selection changing); outlines are. Pinned by: `name a peer who joined after the directory loaded`
  covers the cursor; the chip half has no test.
- **`AWARENESS_TIMEOUT_MS` lives in `presence.ts`** and is re-exported by `awarenessClient.ts`, so
  `presenceStore.ts` need not import the client (which imports it).
- **`disconnect` on the client** clears the store and calls `setJoined(false)`, so a later
  `setJoined(true)` after a reconnect starts a fresh interval. Pinned by `awarenessClient.test.ts`
  (`beats again after a disconnect`).
- **Canvas `_register_presence(server)`** takes no `context` (it needs none); `awareness_update`
  is there, `peer_joined`/`peer_left` are in the join/leave/disconnect handlers.
- **Bug found by the first e2e run — a test fault, sent back.** `tests/bdd/pages/chat_page.py`
  defines `_chip` twice (selection chip at `:304`, reaction chip at `:657`); the later one
  shadows the first, so `has_selection_chip` and `lacks_presence_of` look for a reaction chip.
  The journey fails at `Then Ada's layers panel shows Grace's initials on "Rectangle"` although
  the chip is in the DOM. With the helper renamed (proven in a throwaway, in-memory patch) the
  whole journey passes. See `reviews/code-writer-sendback-3.md`.

## Not in this plan

- Following someone's view or jumping to their cursor; photo avatars; away/idle; presence outside
  an open design; roles (the issue's *Not in this issue*).
- `canvas_awareness_msgs_total` (doc 03 §7) — no metric is built for Canvas yet.

## Self-review

- **Issue coverage:** Req 1 → Tasks 1, 2, 3 (`awarenessClient` payload); 2 → Task 2 relay and
  spoofing; 3 → Tasks 1, 2 (drops, no ack, `test_presence_stores_nothing`); 4 → Task 2
  `peer_joined`, Task 3 re-send; 5 → Task 2 leave/disconnect once, Task 3 `peer_left`; 6 → Task 3
  heartbeat (fixed clock) and store timeout; 7 → Task 3 throttle and null, the pointer heard on the
  DOM wrapper so a drag doesn't freeze it (decision 27); 8 → editor cursor tests; 9 → payload
  name ignored, directory refresh; 10 → outline, chips, unknown id, yours unchanged; 11 →
  `colourFor`; 12 → second tab (Task 2), two connections one avatar (Task 3); 13 → `headerPeople`,
  `PresenceBar`, `DesignView`.
- **Where the rules meet:** re-send + heartbeat → idempotent `heard`; reconnect → disconnect clears,
  new join, `peer_left` on the old; select + delete → editor test; two on one shape → both ways
  round, and a heartbeat doesn't flip it (decision 33); two tabs, one closes → `PresenceBar`;
  spoofing → Tasks 1, 2, 3.
- **Paths:** first person → `DesignView` alone; idle joiners → `peer_joined` + re-send, and the
  joiner keeps re-sends landing before its ack (decision 32, two tests); leaving
  the page → journey; closing/network → disconnect test + timeout; pod crash → timeout (and *what
  no test covers*); two pods → `test_presence_crosses_pods`; pan/zoom → editor test; late directory
  → `scriptDirectory` test.
- **Names and ripple:** one spelling of every event and testid throughout; the ripple (`YClient`,
  `DesignView` tests' `userId`) is RED work.

## Review responses

Round 1 (`reviews/plan-reviewer-1.md`):

1. **Fixed.** Decision 27 rewritten: the pointer is heard by `onPointerMove`/`onPointerLeave` on the editor's DOM wrapper (`role="group" aria-label="Canvas"`), which Konva lets bubble (`Stage.js:303-311`) even while it suppresses its own stage events during a drag (`:350`, `:425-428`). `CanvasStage` gains no pointer prop; the editor test fires real pointer events with a stubbed rect and a panned view, and `pointerLeave` → `null`. A real drag is named under *What no test covers*.
2. **Fixed.** Decision 32: incoming presence is never gated on `joined`. Two tests: `awarenessClient` (events heard before the ack are kept, nothing is sent until it, one send after) and `DesignEditor` (`peers heard before the join ack are drawn once it lands`, ack held by a promise responder).
3. **Fixed.** Decision 33 (**assumed**): the outline follows the latest *change* of selection. `Peer.arrived` became `selectedAt`; store tests pin when it advances and when not; the editor test shows a heartbeat repeating the selection leaving the outline alone.
4. **Fixed.** Decision 28 (**assumed** for the clock): a fixed 15 s interval from the ack, not reset by other sends, restarted by a new ack; two tests pin it.
5. **Fixed.** `peer_left` is emitted with `skip_sid=sid` on leave and disconnect (contract, Task 5).
6. **Fixed.** Task 9 names the files to `conventions.py` with no `$(…)` and drops the Compose walkthrough; the e2e layer is the first real run, the rest is the acceptance-reviewer's preview.
7. **Fixed** as guidance in Task 7 (cursors subscribe on their own; outlines and chips from a selection-only snapshot), left to the code-writer and the code-reviewer.
8. **Fixed.** doc 06 §8.
