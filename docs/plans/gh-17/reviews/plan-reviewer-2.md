# Plan review — gh-17, round 2: approved

All eight round-1 findings are fixed in the plan, and I checked each fix against the installed
libraries and the repo. The three majors were the frozen cursor during a drag, the re-sends that
reach a joiner before its ack, and the heartbeat flipping the outline colour. Each now has a
decision row and tests that a wrong build would fail. The new pointer path through the DOM
wrapper holds up in Konva's and Testing Library's source. No critical or major finding is open.

## Responses checked

| Earlier finding | Writer's response | Outcome |
|---|---|---|
| 1. Konva sends no stage `mousemove`/`mouseleave` during a drag or transform (major) | Dec. 27 rewritten: React `onPointerMove`/`onPointerLeave` on the editor's wrapper div (`role="group" aria-label="Canvas"`). `CanvasStage` gets no pointer prop. Editor test fires real pointer events with a stubbed rect and a panned view. A real drag is listed under *What no test covers* | **resolved.** Checked `konva/lib/Stage.js:303-311`: plain `addEventListener`, `passive: false`, no DOM `stopPropagation` anywhere in `konva/lib`. The only `cancelBubble` writes (`Transformer.js:386-442`) set it on Konva's own event objects. `DragAndDrop.js:105-112`: the drag listens on `window` `mousemove`/`touchmove`, so the pointer events on the content div still bubble to the wrapper. Konva's `setPointerCapture` (`PointerEvents.js`) is internal, not DOM capture. jsdom ships `PointerEvent` (`living/interfaces.js:178`), so `fireEvent.pointerMove(…, {clientX})` carries the coordinates (`@testing-library/dom` `events.js:56-60`). `@testing-library/react` `fire-event.js:37-39` adds `pointerOut` to `pointerLeave`, as claimed. Arithmetic: wheel pan (−20, −10) → `applyWheel` gives view (20, 10, 1) (`view.ts:42`); client (130, 80) − rect (100, 50) = (30, 30) → `toCanvasPoint` (10, 20). Right. The new `group` name "Canvas" collides with no existing query: all three existing `group` queries name "Fill" (`DesignEditor.test.tsx:50,282,301`) |
| 2. Re-sends reach the joiner before its join ack, and no test keeps them (major) | Dec. 32: incoming events are never gated on `joined`. An `awarenessClient` test (heard before the ack → kept, nothing sent, one send after the ack) and an editor test with the ack held | **resolved.** The held ack works as described: `test/socket.ts:117-123` resolves a responder's promise before acking. The client test fails a build that gates incoming events, and also one that answers `peer_joined` before the ack |
| 3. "Whichever selection arrived last" against the heartbeat, read silently (major) | Dec. 33 (**assumed**): the outline goes to whoever's selection *changed* last, tracked by `selectedAt`. Store tests pin when it advances. The editor test shows a heartbeat repeating `['a']` leaving the outline as it was | **resolved.** It is a decision row with a stated alternative and the cost of switching. Both directions are pinned, including order counting (`['a','b']` → `['b','a']`) and the `selectionsByShape` test that puts array order opposite to `selectedAt` |
| 4. Heartbeat clock after other sends (minor) | Dec. 28: a fixed `setInterval` from the ack. Tests: a move at 10 000 still gives a beat at 15 000, and a rejoin at 50 000 gives the next beat at 65 000, not 60 000 | resolved |
| 5. `peer_left` on disconnect has no `skip_sid` (minor) | `skip_sid=sid` on leave and disconnect (contract, Task 5) | resolved |
| 6. Verification commands outside the code-writer's scope (minor) | `conventions.py` is given the files by name, with no `$(…)`. The Compose walkthrough goes to the acceptance-reviewer's preview | resolved |
| 7. Re-render cost (minor) | Guidance in Task 7, the code-writer's call | resolved as guidance. The code-reviewer checks it (below) |
| 8. Stale "doc 06 §11" (minor) | doc 06 §8 | resolved. `06-frontend-spa.md:578-580` |

## Findings

None open.

## Left for later stages

- **Length.** The plan is 617 lines before *Review responses*, over the 600 limit; it grew with the
  round-1 fixes. I'm not raising it as a finding: it is minor and new, and in round 2 a new
  finding is at least major. Noted for the record.
- **Touch (assumed in dec. 27).** A pointer event on touch ends with `pointercancel`, not
  `pointerleave`, if the browser takes the gesture for a scroll. Konva's content div may not set
  `touch-action: none` everywhere. A peer's touch cursor could then linger until the next send or
  the timeout. Acceptance-reviewer: worth a glance on a phone if there is time. Not a blocker.
  Touch is assumed and D20 (mobile) is out of scope.
- **Code-reviewer:**
  - Check that `awareness_update` has no `@acked`, and that the handler reads no Postgres and logs
    nothing per event.
  - Check that cursor-only events don't re-render the stage and the layers panel (Task 7's
    re-render guidance).
  - Check that the component that calls `nameFor` for cursors also calls `useWorkspaceMembers`
    (dec. 20).
- **Assumed rows for the human at the end:**
  - 9: a 64-character cap per id; extra keys are stripped, not dropped.
  - 16: a repeat join is announced again.
  - 17: the SPA's constants mirror the env var, which Canvas doesn't read.
  - 23: initials.
  - 24: you count inside the 5.
  - 25: your other tab is drawn as a cursor.
  - 26: peers are cleared when your own socket disconnects.
  - 27: the pointer is heard on the DOM wrapper; touch.
  - 28: a fixed heartbeat clock.
  - 31: the journey leaves by navigation.
  - 33: the outline follows the last change of selection.

## Checked and sound

- Base commit: `main` and the plan header both at `b2345cd`. HEAD is the runner's commit of the
  round-2 plan.
- The diff from round 1 to round 2 touches only the plan's decision rows 27–28 and 32–33, Task 3's
  interfaces, markup and tests, Task 5's `skip_sid`, Task 7's `CanvasStage`/wrapper/re-render
  bullets, Task 9, *What no test covers*, the self-review and *Review responses*. Nothing else in
  the plan was rewritten.
- The new expected reds are real. The editor tests fail at `Unable to find role "group" and name
  "Canvas"`, because the wrapper has no role today (`DesignEditor.tsx:191`). The store and client
  tests fail on a module that isn't found, which is right for files where every test needs that
  module.
- The cursor pan test's numbers check out: view (30, 40, 1) → (10 + 30, 20 + 40) = (40, 60).
- Everything else carries over from round 1's *Checked and sound*.
