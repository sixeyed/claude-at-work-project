# gh-59 — acceptance proof: accepted

## Summary
- A reader at the bottom of a channel's message list stays at the bottom when a row above the fold grows. Seen running: Ada reacts to the newest message, and Grace's list, which she never scrolls, shows the chip and is within 1px of the bottom.
- The same holds in the thread panel. Ada reacts to the last reply, and Grace's panel shows the chip and is at the bottom.
- It works by keying on the content's size (a `ResizeObserver` on the scroller and its rows), not on a list of causes. It holds off during a jump, in a detached window and while an older page is being anchored.
- Doc 06 §5.2 records the rule. Vitest has 1598 passing, and the 36 end-to-end journeys pass.
- The standard smoke pack passes, which is acceptance check 3.

## Try it
- On GitHub, the PR's own preview: its origin is in the preview comment on the PR, and it stays up until the PR is approved or closed. Sign in as ada@collabhub.example (grace@collabhub.example too) with the preview password, which goes to the delivery's Slack thread — `collabhub` where Slack isn't set up.
- Locally: `BRANCH=feature/gh-59 scripts/deploy.sh preview up`, then `preview url`; `preview down` when you're done.
- By hand: as Ada, post about 30 messages in a new channel. As Grace, open it and don't scroll. As Ada, react to the newest message. Grace's list should follow the chip down.

## Acceptance criteria
| # | Criterion | Proven by | Result | Screenshot |
|---|---|---|---|---|
| 1 | Message list: Grace at the bottom, Ada reacts to the newest message, and the chip is in view with the list within 1px of the bottom, without Grace scrolling | `test_acceptance_1_message_list_stays_at_the_bottom_when_a_reaction_lands` | **proven** | [shot](../../../build/acceptance/feature/screenshots/test-acceptance-1-message-list-stays-at-the-bottom-when-a-reaction-lands-chromium-grace-sees-the-chip-list-at-the-bottom.png) |
| 2 | Thread panel: Grace at the bottom, Ada reacts to the last reply, and the chip is in view with the panel at the bottom | `test_acceptance_2_thread_panel_stays_at_the_bottom_when_a_reaction_lands` | **proven** | [shot](../../../build/acceptance/feature/screenshots/test-acceptance-2-thread-panel-stays-at-the-bottom-when-a-reaction-lands-chromium-grace-s-panel-shows-the-chip-at-the-bottom.png) |
| 3 | `scripts/smoke.sh` passes | standard pack, run twice | **proven** (7 passed, 3 skipped) | — |
| Req 1–2, 6, *Where the rules meet* | Re-scroll on any content growth, measured again, one scroll per new message | `MessageList.growth.test.tsx` (the causes, one write), `MessageList.reading.test.tsx`, `useStickToBottom.test.tsx` | internal — the Vitest tests named | — |
| Req 3 | A reader scrolled up is never moved | `MessageList.growth` *a reader scrolled up is not moved…*; `ThreadPanel.test.tsx` *scrolled up, a reaction…* | internal | — |
| Req 4 | No pull during a jump or in a detached window | `MessageList.jump.test.tsx`; `MessageList.window.test.tsx` | internal | — |
| Req 5 | A prepend keeps its anchor | `MessageList.growth` and `ThreadPanel.test.tsx` *a prepend keeps its anchor…* | internal | — |
| Req 7 | Shrinking needs nothing | nothing added, by design | internal — no test | — |

Acceptance 1 and 2 were run on fresh channels named with `run_id`, not on the shared `#general`, so the pack stays non-destructive. The test would fail on `main`: the issue records that the chip is below the fold and the list is about one chip above the bottom there, and both assertions check exactly those two things. I did not run the pack against `main`, so that is not measured.

## Preview
- Branch `feature/gh-59`, commit `290b67c`, with nothing uncommitted.
- Preview `preview-feature-gh-59`, deployed by the workflow. The log ends "preview preview-feature-gh-59 is up".
- Origin: https://feature-gh-59-collabhub.claude-at-work.com. The standard pack's app-load, jwks and internal-API checks all passed against it.

## Standard smoke pack
- Run alone: **7 passed, 3 skipped, 0 failed**. The skips are the three demo-mode checks, which don't apply to an ordinary preview.
- Run again beside the feature pack: the same, 7 passed and 3 skipped.

## Feature smoke pack
- **`test_acceptance_1_…`** passed. Ada creates `<run_id>-list` and posts 30 messages. Grace signs in fresh at 1280×800 and opens the channel. The test asserts the list scrolls (more than 300px), that it is within 1px of the bottom, and that Grace never scrolls. Ada reacts with tada to the newest message. The test then asserts the chip is visible and wholly inside the list's box, and the gap is under 1px.
- **`test_acceptance_2_…`** passed. Ada posts a root and 22 replies. Grace opens the thread from the summary. The test asserts the panel scrolls and is at the bottom. Ada reacts to the last reply. The chip is wholly inside the Replies log, and the log is at the bottom.
- The pack is first-time-state independent: it only creates new channels each run.

## Screenshots
**1 — Grace's list after Ada's reaction: the 🎉 chip under message 29 is fully in view, above the composer.**

![Grace sees the chip, list at the bottom](../../../build/acceptance/feature/screenshots/test-acceptance-1-message-list-stays-at-the-bottom-when-a-reaction-lands-chromium-grace-sees-the-chip-list-at-the-bottom.png)

**2 — Grace's thread panel after Ada's reaction: the chip under reply 21 is fully in view, above the reply composer.**

![Grace's panel shows the chip, at the bottom](../../../build/acceptance/feature/screenshots/test-acceptance-2-thread-panel-stays-at-the-bottom-when-a-reaction-lands-chromium-grace-s-panel-shows-the-chip-at-the-bottom.png)

## For the human
Assumed decisions (plan):
- **9:** the scroller's own height is observed too, so the composer growing or a root gaining a chip also holds the bottom.
- **16:** no catch-up when a jump ends. A growth during the highlight isn't acted on later.
- **18:** the thread panel's reply-link jump does not hold the rule off.

Departures: none in the red or green reports. The red report lists test-level departures only: the window test uses real timers, and the prepend test's anchor value is 390.

Corrections to the issue (plan): jsdom has no `ResizeObserver`, so a fake went into `setup.ts`; there is no content wrapper, so the rows and the scroller are observed; and the scroller's box does change.

Left open from reviews:
- **First real run by hand** (green report, code review): an image arriving at the bottom, and a reaction while scrolled up where nothing should move. The preview run here covers reactions at the bottom only, not those two. Watch the console for "ResizeObserver loop". I did not read the console.
- **Re-observing the scroller each commit** (code review): unverified in a browser. It is harmless by reading, since decision 10 turns the extra notification into a no-op.
- **A scroll to the top during a thread refetch is dropped** (plan-reviewer 3, test-reviewer 2). `MessageList` remembers it (`olderWanted`), and the panel doesn't. A later scroll still loads.
- The window test's real 2.1 s sleep (green report).

Unpinned by any test (code review; probes pass on the real code):
- Viewport-only height changes (`clientHeight` compare).
- Recording the height while suspended.
- Disconnecting on unmount.
- The panel's prepend suspension.
- "Same frame, before paint" is a browser property. The preview run shows its effect, but a frame-level check was not made.

Rough edge: the lint hook flags `assert` (S101) in the scratch pack under `build/`. The pack is ignored and thrown away.

## The run
- 01 plan-writer done · 02 plan-reviewer changes_requested · 03 plan-writer done · 04 plan-reviewer changes_requested · 05 plan-writer done · 06 plan-reviewer approved
- 07 test-writer done · 08 test-reviewer changes_requested · 09 test-writer done · 10 test-reviewer approved
- 11 code-writer done · 12 code-reviewer approved
