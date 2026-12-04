# gh-41 — acceptance proof: accepted

## Summary
- On a wide screen the sidebar's right edge and the right-hand column's left edge are drag handles. Ada dragged the sidebar from 16rem to 20rem and it was still 20rem after a reload.
- The same handle works by keyboard: Tab reaches it, Right Arrow widens it 16px (256 → 272) and Enter puts it back to 256 (16rem).
- The thread panel and the member panel share one width: widened to about 30rem for a thread, the member panel was 480px too once the thread closed.
- "Hide sidebar" gives `<main>` the whole 1280px window. Ctrl+\ shows it again, with focus on Hide. Hidden survives a reload. A new mention while the sidebar was hidden turned Show sidebar's dot lime ("Show sidebar, new mentions").
- PageDown scrolls the focused thread replies, PageUp from the thread composer scrolls them back, PageUp from the channel composer scrolls the messages. At 600px there are no handles and no hide button, ☰ opens the drawer, and back at 1280px the width and the hidden state return.

## Try it
- On GitHub, the PR's own preview: its origin is in the preview comment on the PR, and it stays up until the PR is approved or closed. Sign in as ada@collabhub.example (grace@collabhub.example too) with the preview password, which goes to the delivery's Slack thread — `collabhub` where Slack isn't set up
- Locally: `BRANCH=feature/gh-41 scripts/deploy.sh preview up`, then `preview url`; `preview down` when you're done

## Acceptance criteria
| # | Criterion | Proven by | Result | Screenshot |
|---|---|---|---|---|
| 1 | Ada drags the sidebar edge to about 20rem; after a reload it is still about 20rem | `test_gh_41.py::test_1_…` (drag +64 from the 256 default → 320 ±2, reload, 320 ±2) | proven | [shot](../../../build/acceptance/feature/screenshots/test-1-dragging-the-sidebar-edge-to-20rem-survives-a-reload-chromium-sidebar-about-20rem-after-reload.png) |
| 2 | Keyboard only: Tab to the sidebar handle, Right widens it 16px, Enter returns it to 16rem | `test_2_…` (Tab until the separator is focused; `aria-valuenow` 256 → 272 → 256; width measured) | proven | [shot](../../../build/acceptance/feature/screenshots/test-2-the-sidebar-handle-by-keyboard-chromium-enter-reset-to-16rem.png) |
| 3 | Thread open, right column widened to about 30rem, thread closed so members show: same width | `test_3_…` (thread 320 → 480 by drag; member panel 480 ±3) | proven | [shot](../../../build/acceptance/feature/screenshots/test-3-the-right-column-keeps-its-width-from-thread-to-members-chromium-member-panel-the-same-30rem.png) |
| 4 | Hide: `<main>` fills the window; Ctrl/Cmd+\ shows it; hide + reload: still hidden | `test_4_…` (main ≥ 1270px of 1280; Control+Backslash shows it and focuses Hide; hide, reload, hidden) | proven | [shot](../../../build/acceptance/feature/screenshots/test-4-hide-show-with-the-chord-and-a-reload-chromium-still-hidden-after-reload.png) |
| 5 | Sidebar hidden, Grace posts `@ada look`: Show sidebar's dot turns lime | `test_5_…` (Ada's `data-dot="mention"` span and the name "Show sidebar, new mentions", within 45s, after Grace's post) — see *For the human* for the channel Ada had open | proven | [shot](../../../build/acceptance/feature/screenshots/test-5-a-mention-turns-the-show-dot-lime-chromium-lime-dot-on-show-sidebar.png) |
| 6 | 40 replies: Tab to the replies, PageDown scrolls them; PageUp in the thread composer scrolls up | `test_6_…` (scrollTop set to 1000, PageDown → 1000 + 0.875 × client height ±2; from the composer, PageUp → back to 1000) | proven | [shot](../../../build/acceptance/feature/screenshots/test-6-page-keys-in-the-thread-replies-chromium-replies-scrolled-back-up-by-pageup-from-the-thread-composer.png) |
| 7 | PageUp from the channel composer scrolls the messages up | `test_7_…` (list set mid-way, PageUp from the composer → one page up ±2) | proven | [shot](../../../build/acceptance/feature/screenshots/test-7-pageup-from-the-channel-composer-scrolls-messages-chromium-messages-scrolled-up-by-pageup-from-the-composer.png) |
| 8 | At 600px: no handles, no hide button, ☰ opens the drawer; back at 1280px the widths and hidden state return | `test_8_…` (width 320 and hidden both checked after a 600px round trip) | proven | [shot](../../../build/acceptance/feature/screenshots/test-8-narrow-has-no-handles-and-wide-restores-the-layout-chromium-back-at-1280-width-320-and-hide-state-restored.png) |

All eight are visible criteria; there are no internal ones. Each fails on `main`: it has no `sidebar-resize`, `panel-resize` or `sidebar-hide`/`sidebar-show` controls, the replies box can't be tabbed to, and a textarea's PageUp doesn't scroll the list outside it. State is set so only the change decides each test: every test signs Ada in to a fresh browser context (nothing stored), and tests 6 and 7 set the scroll position first.

## Preview
- Branch `feature/gh-41`, commit `77be182` (worktree clean at this pass), namespace `preview-feature-gh-41`.
- Deploy outcome: up. Origin `https://feature-gh-41-collabhub.claude-at-work.com` (object storage on `…-collabhub-s3.claude-at-work.com`); the workflow's log ends "preview preview-feature-gh-41 is up". The standard pack's routing tests (app loads, JWKS, internal API not routed) are the origin checks.

## Standard smoke pack
6 passed, 0 failed, 0 skipped (step 3; the six passed again beside the feature pack).

## Feature smoke pack
`build/acceptance/smoke/test_gh_41.py` — 8 passed, plus the 6 standard ones in the same run (14 passed, 33s). A module fixture has Ada create `#<run_id>-panels`, post 30 messages and a root with 40 replies; Grace is a second signed-in context. Per test, see the table. First run: 7 of 8 passed; test 5 failed because **my test** had Ada reading the very channel Grace mentioned her in (the server reads a mention in the open channel at once, so it never counts as new); I fixed the test so Ada reads a second channel, and it passed. A rerun against the same preview needs Ada to have no unseen mentions from earlier runs (the test opens Mentions first and asserts the count is 0).

## Screenshots
**1 — sidebar at about 20rem (320px) after a reload.**
![sidebar about 20rem after reload](../../../build/acceptance/feature/screenshots/test-1-dragging-the-sidebar-edge-to-20rem-survives-a-reload-chromium-sidebar-about-20rem-after-reload.png)

**2 — after Right then Enter by keyboard: back at 16rem; the lime focus ring on the handle is visible on the sidebar's edge.**
![enter reset to 16rem](../../../build/acceptance/feature/screenshots/test-2-the-sidebar-handle-by-keyboard-chromium-enter-reset-to-16rem.png)

**3 — the member panel at the same 30rem (480px) the thread had.**
![member panel the same 30rem](../../../build/acceptance/feature/screenshots/test-3-the-right-column-keeps-its-width-from-thread-to-members-chromium-member-panel-the-same-30rem.png)

**4 — still hidden after a reload: only the Show sidebar button, `<main>` across the window.**
![still hidden after reload](../../../build/acceptance/feature/screenshots/test-4-hide-show-with-the-chord-and-a-reload-chromium-still-hidden-after-reload.png)

**5 — Show sidebar with the lime dot after Grace's mention.**
![lime dot on Show sidebar](../../../build/acceptance/feature/screenshots/test-5-a-mention-turns-the-show-dot-lime-chromium-lime-dot-on-show-sidebar.png)

**6 — the thread's replies scrolled back up by PageUp from the thread composer (focus ring on the composer).**
![replies scrolled back up by PageUp](../../../build/acceptance/feature/screenshots/test-6-page-keys-in-the-thread-replies-chromium-replies-scrolled-back-up-by-pageup-from-the-thread-composer.png)

**7 — messages scrolled up by PageUp from the channel composer.**
![messages scrolled up by PageUp](../../../build/acceptance/feature/screenshots/test-7-pageup-from-the-channel-composer-scrolls-messages-chromium-messages-scrolled-up-by-pageup-from-the-composer.png)

**8 — at 600px: the drawer open, no handles and no hide button.**
![600px wide drawer](../../../build/acceptance/feature/screenshots/test-8-narrow-has-no-handles-and-wide-restores-the-layout-chromium-600px-wide-drawer-open-no-handles-no-hide-button.png)

**8 — back at 1280px: the 320px sidebar and its hide control return.**
![back at 1280](../../../build/acceptance/feature/screenshots/test-8-narrow-has-no-handles-and-wide-restores-the-layout-chromium-back-at-1280-width-320-and-hide-state-restored.png)

## For the human
**Assumed decisions** (plan, decisions 10–12a, 14–18, 21 and others marked *assumed*): right column gives way first, then the sidebar; a drag or key goes only as far as fits and saves nothing if the width didn't change; `pointercancel` is Escape; the 44px handle lies on the scrollbar-free side (so a press in the first 42px of `<main>` or the right column starts a drag); the Show button is `fixed` with a 56px `<main>` inset that counts as taken room; the chord moves focus only when it would otherwise be lost; Ctrl or Cmd + `\` on any platform; the dot ignores the channel being read; last-write-wins across tabs.

**Departures** (green report): the sidebar handle sits between `<nav>` and `<UserPanel>`; the narrow→wide focus move uses a flag; Show sidebar is `fixed`, not absolute; `setRightColumn` runs in a layout effect.

**Open, from the record:**
- Test 5 differs from the issue's wording: Ada must **not** have `#panels-<n>` open when Grace mentions her, because a mention in the open channel is read at once. With Ada in it, the dot stays off. That is the existing mention rule, not this branch's, but the issue's check 5 as written can't be met that way.
- Code review, unpinned (nothing holds them): the right handle's `right − 44` offset, `shrink-0` on both panels, the handle offsets, `touch-none`, Show not taking focus on a load where the sidebar was stored hidden, and the inset being subtracted while hidden at narrow widths (no visible effect).
- Code review, minor, unverified: Ctrl/Cmd+\ while a sidebar-owned `Dialog` is open hides the aside behind it, and focus on close drops to `<body>`.
- Green report, left for the human: a by-hand pass for scrollbars (dragging the sidebar `<nav>`'s or the message list's scrollbar, Channels `+`), the canvas following a hidden sidebar on a design page, the paper (unread) dot on the paper button, and the chord in Firefox and Safari. **This pass covered Chromium only** and didn't test those, nor Home/End, the mention picker's keys, 1000px-wide fitting, or a design page — Vitest holds them (`ChatLayout.panels`, `ChannelView.panels`, `*.keys`).
- `docs/test-report.md`'s Unit row is red on five Python script tests this branch doesn't touch (four `test_cloudflare_script.py`, always; one `test_preview_script.py`, flaky) and has no Vitest figure because the run stopped after pytest.

**Found on the preview:**
- Rough edge: with the sidebar handle focused (screenshot 2), the focus ring is the 44px target's outline, so a lime vertical line is drawn about 44px into `<main>`, across its first words. It is the plan's recorded cost (decision 14), but a person will see it.
- Plan assumption about Ctrl+\: Chromium takes it as the app's (it showed and hid the sidebar); Firefox and Safari weren't checked.
- Doc 06 §4's "no `localStorage`" sentence was narrowed by the plan (Task 9) to "no token or secret".

## The run
1. plan-writer done (opus, 76 turns) — plan for the SPA only: a layout store, pure rules, one `ResizeHandle`.
2. plan-reviewer changes_requested — 3 major: live drag saved by other commits, handles over scrollbars, a `ChannelView.keys` fixture no build could pass.
3. plan-writer done — all seven findings answered.
4. plan-reviewer approved.
5. test-writer done — 10 new Vitest files, a helper and the BDD journey; 16 runnable tests red as planned.
6. test-reviewer changes_requested — 2 major (narrow test with a never-hidden sidebar; other-tab test).
7. test-writer done — both fixed.
8. test-reviewer approved.
9. code-writer done — Vitest 1399, e2e 35, four unrelated Python failures.
10. code-reviewer send_back — chord from Show drops focus to `<body>`; hidden sidebar's 56px inset not counted in the fit.
11. test-writer send_back — focus test added; the inset needs a plan decision.
12. plan-writer done — option (a): count the inset.
13. plan-reviewer approved.
14. test-writer done — the hidden-sidebar tests changed and added.
15. test-reviewer approved.
16. code-writer done — both fixed; Vitest 1401, e2e passed.
17. code-reviewer approved — 0 findings.
