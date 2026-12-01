# gh-17 — acceptance proof: accepted

## Summary
- In an open design, each other person's pointer shows as a cursor tagged with their display name; Ada saw Grace's tag read "grace" (her directory name).
- A shape another person has selected gets an outline and a layers-panel chip in that person's colour with their initials.
- The page header shows who is here as initials (you first). When Grace closed her tab, her cursor and avatar left Ada's page inside 5 s.
- A late joiner (Alan) saw Grace's cursor within 2 s of his join, though Grace had stopped moving.
- Canvas stamps `userId` and `connectionId` itself, drops bad events silently, and stores nothing. All four visible criteria passed on the preview, and the standard pack passed 6/6.

## Try it
- On GitHub, the PR's own preview: its origin is in the preview comment on the PR, and it stays up until the PR is approved or closed. Sign in as ada@collabhub.dev (grace@collabhub.dev too) with the preview password, which goes to the delivery's Slack thread — `collabhub` where Slack isn't set up
- Locally: `BRANCH=feature/gh-17 scripts/deploy.sh preview up`, then `preview url`; `preview down` when you're done
- To see it: sign in as Ada and as Grace in two browsers, open the same design from the Designs page, and move a pointer or select a shape.

## Acceptance criteria
All four issue criteria are visible. The issue's Requirements 1–13 are internal and are covered by tests listed below.

| # | Criterion | Proven by | Result | Screenshot |
|---|---|---|---|---|
| 1 | Ada and Grace open a new design; Grace moves her pointer; Ada sees a cursor labelled with Grace's display name | `test_gh_17.py::test_grace_moving_her_pointer_shows_a_cursor_with_her_name_on_adas_page` | proven | [shot](../../../build/acceptance/feature/screenshots/test-grace-moving-her-pointer-shows-a-cursor-with-her-name-on-adas-page-chromium-graces-named-cursor.png) |
| 2 | Grace selects a rectangle; Ada's layers row for it shows Grace's initials chip | `test_grace_selecting_a_rectangle_chips_its_row_on_adas_layers` | proven | [shot](../../../build/acceptance/feature/screenshots/test-grace-selecting-a-rectangle-chips-its-row-on-adas-layers-chromium-graces-chip-on-rectangle.png) |
| 3 | Ada's header shows both; Grace closes her tab; within 5 s her cursor and avatar are gone from Ada's page | `test_the_header_shows_both_and_graces_leaving_clears_her_within_5s` | proven | [both](../../../build/acceptance/feature/screenshots/test-the-header-shows-both-and-graces-leaving-clears-her-within-5s-chromium-header-with-both.png) · [gone](../../../build/acceptance/feature/screenshots/test-the-header-shows-both-and-graces-leaving-clears-her-within-5s-chromium-grace-gone-after-closing-tab.png) |
| 4 | Late joiner: Grace moves once then stays still; Alan, who has not opened the design before, sees her cursor within 2 s | `test_a_late_joiner_sees_a_still_cursor_within_2s` | proven | [shot](../../../build/acceptance/feature/screenshots/test-a-late-joiner-sees-a-still-cursor-within-2s-chromium-late-joiner-sees-graces-cursor.png) |
| R1–3 | Event shape, ids filled in by the server, silent drops, nothing stored | `canvas/tests/unit/test_presence.py`; `canvas/tests/integration/test_presence.py` (`test_awareness_reaches_the_others_with_the_servers_ids`, `test_ids_and_names_in_the_payload_are_ignored`, `test_a_design_not_joined_is_dropped`, `test_a_malformed_update_is_dropped_and_nothing_comes_back`, `test_presence_stores_nothing`) | internal — test named | — |
| R4–5 | `peer_joined` / `peer_left` on join, leave and disconnect, once per design; across pods | `test_presence.py` integration: `test_a_join_tells_the_others_who_joined`, `test_leaving_tells_the_others_once`, `test_a_disconnect_tells_each_joined_design_once`, `test_presence_crosses_pods` | internal — test named | — |
| R6–7 | Heartbeat 15 s, 30 s timeout, 50 ms throttle | `features/presence/awarenessClient.test.ts`, `presenceStore.test.ts` (fake time) | internal — test named | — |
| R9–13 | Names from the directory, outlines/chips, colour hash, two tabs, header limits | `presence.test.ts`, `PresenceBar.test.tsx`, `DesignEditor.presence.test.tsx`, `LayersPanel.test.tsx`, `DesignView.test.tsx` | internal — test named | — |

Each visible test fails on `main`: no `remote-cursor`, `selection-chip` or `design-presence` test id exists there, so Ada's first expectation would time out. In criterion 4, a build without the `peer_joined` re-send would show Grace's cursor only at her next 15 s heartbeat, so the 2 s window decides it.

## Preview
- Branch `feature/gh-17`, commit `8df770a`, nothing uncommitted at the time of the run.
- Namespace `preview-feature-gh-17`. Deploy outcome: up (`build/acceptance/preview-up.log`).
- Origin checked: https://texas-bracelets-possibly-find.trycloudflare.com (the tunnel is gone by the time you read this).

## Standard smoke pack
6 passed, 0 failed, 0 skipped: the app loads, the signing keys are published, the internal API isn't routed, Ada signs in, a message survives a reload, an image round-trips. It ran again beside the feature pack (6 passed in that run too).

## Feature smoke pack
4 passed. Each test makes its own design named with `run_id` and uses Ada, Grace and (for the last) Alan in separate browser contexts.
1. Grace opens Ada's design and points over the canvas; Ada's page shows a `remote-cursor` tagged "grace".
2. Ada draws a rectangle; Grace selects it in her layers panel; Ada's row has a `selection-chip` for Grace, and the rectangle is outlined in Grace's green.
3. Ada's header shows A and G, with Grace's cursor and chip. Grace closes her tab (the disconnect path, no `leave_document`). Ada's page has no cursor and no Grace avatar within the 5 s timeout, and the elapsed time was under 5 s.
4. Grace creates a design, moves once and then stays still. Alan opens it for the first time and sees her cursor within 2 s of his join. Alan was used so that no state from the other tests counts.

## Screenshots
**1. Ada's page: Grace's cursor, tagged "grace", in green; header shows A and G**

![Grace's named cursor](../../../build/acceptance/feature/screenshots/test-grace-moving-her-pointer-shows-a-cursor-with-her-name-on-adas-page-chromium-graces-named-cursor.png)

**2. Ada's layers panel: the "Rectangle" row carries Grace's "G" chip, and the rectangle is outlined in green**

![Grace's chip on Rectangle](../../../build/acceptance/feature/screenshots/test-grace-selecting-a-rectangle-chips-its-row-on-adas-layers-chromium-graces-chip-on-rectangle.png)

**3a. Header with both people, Grace's cursor over the rectangle and her chip**

![Header with both](../../../build/acceptance/feature/screenshots/test-the-header-shows-both-and-graces-leaving-clears-her-within-5s-chromium-header-with-both.png)

**3b. After Grace closes her tab: only Ada's avatar remains; no cursor, outline or chip**

![Grace gone](../../../build/acceptance/feature/screenshots/test-the-header-shows-both-and-graces-leaving-clears-her-within-5s-chromium-grace-gone-after-closing-tab.png)

**4. Alan's page, seconds after joining: Grace's cursor is shown though she is still**

![Late joiner sees Grace's cursor](../../../build/acceptance/feature/screenshots/test-a-late-joiner-sees-a-still-cursor-within-2s-chromium-late-joiner-sees-graces-cursor.png)

## For the human
Not checked by me and for a person to look at on the preview:
- **Touch.** `pointercancel` isn't handled, so a phone user's cursor could linger until the next send or the 30 s timeout (plan-reviewer-2, code-reviewer-1/2/3).
- **Token rotation.** The old client's `destroy()` clears the store, so cursors and the header go blank briefly until peers answer the new `peer_joined` (code-reviewer-1/2/3).
- **Not exercised in my run:** pan/zoom while watching, a shape being dragged while its cursor is watched, a real pod crash, the "+N" overflow and the 5-person cap, and one person in two tabs (these are covered by Vitest/integration tests, per the plan's *What no test covers*).

Assumed plan decisions (rows 9, 16, 17, 23–28, 31, 33; the human reads them at the end):
- 9: ids capped at 64 characters; extra keys stripped rather than dropping the event.
- 16: a repeat `join_document` on the same connection sends `peer_joined` again.
- 17: the 15 s heartbeat and 30 s timeout are constants in the SPA, not read from `CANVAS_AWARENESS_TIMEOUT_SECONDS`, which Canvas keeps but reads nowhere.
- 23: initials come from the first and last word of the name.
- 24: the header counts you inside the 5, and shows you even when alone.
- 25: your own other tab is drawn as a cursor and appears once in the header.
- 26: a client that goes offline clears all peers at once.
- 27: the pointer is heard on a DOM wrapper, not Konva (touch and leave assumed).
- 28: the heartbeat is a fixed 15 s interval from the join ack.
- 31: the BDD journey ends by Grace going back to her Designs page, not by closing her browser.
- 33: the shared-shape outline goes to whoever changed their selection last, not to the latest heartbeat.

Departures (green report): a new `features/presence/usePresence.ts`; `selectionsByShape` takes a narrower type; `AWARENESS_TIMEOUT_MS` is defined in `presence.ts` and re-exported; `_register_presence(server)` takes no `context`; chip names are not memoised. Red report: shared BDD steps moved into `steps/conftest.py`; extra tests added.

Corrections to the issue the plan made: the register entry is **D51**, not "D49 (new)"; the visibility rule it calls D48 is D49; the Konva stage-transform assumption wasn't needed.

Unpinned by any test (code-reviewer 1–3): selection resent on a new socket, cursor colour, `pointer-events-none` on the cursor layer, the Konva outline's pixels, the re-render split, rejoining on one socket, and the `title` on your own avatar. The outline's green stroke is visible in screenshots 2 and 3a.

Record notes: the green report's title still says "round 1", and its *What ran* section has round 1's counts, which its *Review responses* supersedes. The plan is 617 lines, over its limit.

Surviving mutants (code-reviewer-1): dropping `socket` from the selection effect's dependencies (a probe shows the real code is right) and a constant cursor colour (the code reads `colourFor`); neither is covered by a test.

## The run
```
01 plan-writer done · 02 plan-reviewer changes_requested · 03 plan-writer done · 04 plan-reviewer approved
05 test-writer done · 06 test-reviewer changes_requested · 07 test-writer done · 08 test-reviewer approved
09 code-writer send_back (page-object `_chip` defined twice) · 10 test-writer done · 11 test-reviewer approved
12 code-writer done (e2e 31/31) · 13 code-reviewer send_back (huge-integer coordinate raised OverflowError)
14 test-writer done · 15 test-reviewer approved · 16 code-writer done · 17 code-reviewer changes_requested (reports not rerun)
18 code-writer done (all layers rerun: unit 2524, integration 703, e2e 31) · 19 code-reviewer approved
```
