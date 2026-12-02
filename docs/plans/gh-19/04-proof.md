# gh-19 — acceptance proof: accepted

## Summary
- Every message now has **Copy link** in its "⋯" menu (tombstones too). It copies an absolute URL: `/c/{channelId}?message={id}`, or `/c/{channelId}?thread={rootId}&message={replyId}` for a reply.
- Opening a link loads the history *around* the message. On the preview, a link to the first of 600 messages lands on that message, highlighted, with **Jump to latest** showing. `main` gives up after 10 pages (about 500 messages).
- Grace, in a fresh signed-in session, opens Ada's link and lands on the same message.
- A reply link opens the channel and the thread panel, paged back past the thread's newest page (71 replies), with the reply highlighted.
- A made-up message id in a visible channel opens the channel at the present with "That message isn't here any more."

## Try it
- On GitHub, the PR's own preview: its origin is in the preview comment on the PR, and it stays up until the PR is approved or closed. Sign in as ada@collabhub.dev (grace@collabhub.dev too) with the preview password, which goes to the delivery's Slack thread — `collabhub` where Slack isn't set up
- Locally: `BRANCH=feature/gh-19 scripts/deploy.sh preview up`, then `preview url`; `preview down` when you're done

## Acceptance criteria
| # | Criterion | Proven by | Result | Screenshot |
|---|---|---|---|---|
| 1 | Ada posts 600 messages in a new channel, copies a link to the first; opening it shows that message highlighted, Jump to latest showing | `test_gh_19.py::test_ada_opens_a_link_to_the_first_of_600_messages` | proven (fails on `main`: no Copy link, and 599 messages back is past the 10-page cap) | [link](../../../build/acceptance/feature/screenshots/test-ada-opens-a-link-to-the-first-of-600-messages-chromium-first-of-600-highlighted-with-jump-to-latest.png) |
| 2 | Grace opens Ada's link in a fresh session and lands on the same message | `test_gh_19.py::test_grace_opens_adas_link_in_a_fresh_session` | proven | [link](../../../build/acceptance/feature/screenshots/test-grace-opens-adas-link-in-a-fresh-session-chromium-grace-lands-on-the-same-message.png) |
| 3 | Ada copies a link to a thread reply; opening it opens the thread with the reply highlighted | `test_gh_19.py::test_ada_opens_a_link_to_a_thread_reply` | proven (the reply is older than the thread's newest page, so paging back is exercised) | [link](../../../build/acceptance/feature/screenshots/test-ada-opens-a-link-to-a-thread-reply-chromium-thread-open-with-the-reply-highlighted.png) |
| 4 | A made-up message id in a visible channel reads "That message isn't here any more." | `test_gh_19.py::test_a_made_up_message_id_says_it_isnt_here` | proven | [link](../../../build/acceptance/feature/screenshots/test-a-made-up-message-id-says-it-isnt-here-chromium-made-up-id-notice-at-the-present.png) |

The issue's *Acceptance* section has these four checks. The requirements that no browser check reaches are covered by the branch's own tests and are not separate acceptance items: `around`/`newer`/`prevCursor` and the 404/400s by `messaging/tests/integration/test_history_window.py` and `tests/unit/test_history_window.py`; tombstone links by `MessageList.jump.test.tsx` · `highlights a tombstone` and the integration tombstone test; live-while-detached and read markers by `MessageList.window.test.tsx`; the journey by `tests/bdd/features/message_links.feature` (e2e 33 of 33 per `docs/test-report.md`).

## Preview
- Branch `feature/gh-19`, commit `97a282d` (worktree clean at the start of this pass).
- Namespace `preview-feature-gh-19`; deploy outcome: up, origin `https://estimated-dating-into-airline.trycloudflare.com` (a quick tunnel, gone by the time this is read). Object-store origin was also up.
- Origin checks: the standard pack below (app loads, JWKS published, internal API not routed).

## Standard smoke pack
6 of 6 passed (run 1, before the feature pack), and passed again beside the feature pack (6 of 6). No failures, no skips.

## Feature smoke pack
`build/acceptance/smoke/test_gh_19.py` — 4 of 4 passed (10 of 10 with the standard pack, 37 s).
1. **First of 600:** Ada creates a channel, says one message, copies its link through the real menu and clipboard, then 599 more messages are posted through the API. She opens the link fresh: the message is highlighted, **Jump to latest** shows, message 600 is not loaded; pressing Jump to latest loads message 600. Also asserts the link is `{origin}/c/{id}?message={id}`, no workspace, no extra parameters.
2. **Grace:** signs in fresh as grace@collabhub.dev, moves to the shared workspace, opens Ada's link: same message highlighted, Jump to latest showing.
3. **Thread reply:** Ada replies in a thread through the UI, copies the reply's link from the thread panel's "⋯" (asserted `/c/{id}?thread={rootId}&message={replyId}`), 70 more replies are posted, she opens the link fresh: thread panel open, the reply row `data-highlighted="true"`.
4. **Made-up id:** `/c/{channel}?message={random uuid}`: the notice shows, the newest message (600) is in view, no Jump to latest.

Each test fails on `main` (no Copy link; the criterion 1 and 2 state is 599 messages back, past the cap). The pack posts through the origin with the bearer token the SPA itself used, and every name carries `run_id`, so a rerun on the same preview is fine. Not covered by a browser test: signed-out link (covered by `App.links.test.tsx`, a regression check), Back after a jump (D17), a send from a window (D18), Copy link at phone width.

## Screenshots
**1. Ada's link to the first of 600 messages: the message is highlighted, Jump to latest is under the list.**

![first of 600, highlighted, Jump to latest](../../../build/acceptance/feature/screenshots/test-ada-opens-a-link-to-the-first-of-600-messages-chromium-first-of-600-highlighted-with-jump-to-latest.png)

**2. Grace's fresh session: the same message highlighted (the open channel's badge reads "99+" while the window is detached).**

![Grace lands on the same message](../../../build/acceptance/feature/screenshots/test-grace-opens-adas-link-in-a-fresh-session-chromium-grace-lands-on-the-same-message.png)

**3. The reply link: the thread panel is open with the first of 71 replies highlighted; the root in the channel is highlighted too (decision 20).**

![thread open with the reply highlighted](../../../build/acceptance/feature/screenshots/test-ada-opens-a-link-to-a-thread-reply-chromium-thread-open-with-the-reply-highlighted.png)

**4. A made-up id: "That message isn't here any more." above the list, which is at the present (message 600 at the bottom).**

![made-up id notice at the present](../../../build/acceptance/feature/screenshots/test-a-made-up-message-id-says-it-isnt-here-chromium-made-up-id-notice-at-the-present.png)

## For the human
**Assumed decisions** (plan, rows marked *assumed*): 9 window split (25 older, anchor, 24 newer; a short side is not filled); 12 parameter combinations that are refused with a 400; 18 a send from a detached window returns to the present, with no optimistic row (shows "Loading messages…", then the confirmed message); 20 a reply link also highlights the root in the channel; 22 a reply the thread doesn't hold shows the notice in the panel; 23 menu order react, reply, Copy link, edit, delete, and the copy notices; 24 Jump to latest has no count (the sidebar badge carries it — visible in screenshot 2 as "99+" on the open channel). The issue's own assumptions (no workspace in the link; `around` extends the existing route; replies linked through the root) stand. Plan decision 17 (leaving a channel drops a detached window, so Back returns to the present) is also visible behaviour.

**Departures** (`Found while building`, red and green reports): `openapi/messaging.json` was hand-edited because the output redirect was refused; `startOf()` types the first param; the 404 swallow in the list is narrower than "any 404"; `useThreadJump` also returns `missing`; `MessageList.actions.test.tsx` and `ThreadPanel.test.tsx` had extra tests updated; the carried-over `keeps a page fetched across a reconnect` test was dropped; `follows only the latest target` pins one order only; the `Back after a jump` test fails at an earlier precondition than the plan names.

**Open, from the reviews:**
- Regenerate the OpenAPI JSON before merging so it matches the generator byte for byte (code review 1 finding 2, code review 2): `uv run python -m messaging.openapi > src/frontend/openapi/messaging.json && npm --prefix src/frontend run generate:api`. Same content, different parameter order and a literal "—".
- The green report (`03-green-report.md`) describes round 1 only; its round-2 update was refused. Round 2 added `wasAtBottom.current = true` to `returnToPresent` (code review 2, finding 1). Current state: Vitest 1059, lint/unit/e2e green at this tree.
- A narrow race with no test: a send still in flight when a link opens a window in the same channel returns that window to the present (code review 1).
- The first real run by hand (Back after a jump; Copy link at phone width; a send from a window) is still the human's; this pack covers the 600-message link, a reply link and a made-up id, not those three.

**Unpinned (code review 1, mutants that survived or are held only by reading):** M2 the narrow 404 skip (a build treating every 404 as loading passes every test); M3 the newer-page replay after a refetch (a probe passes on the real code, no approved test holds it); the reset effect's order after `useMessages` (decision 15); the stale `anchor` surviving a jump (harmless only because nothing else resets the history query); the copy timer's cleanup; `windowAnchor` answering the old anchor after pinning.

**Found in this pass:**
- The standard pack ran 6 of 6 twice; nothing environmental to report.
- Criteria 1–2 were read at 1280×800. Layout at phone width is not seen here (plan: same components at every width, `ChannelView.narrow.test.tsx`).
- Highlight lasts 2 s and the screenshots caught it; a screenshot taken later would not show it.
- The `ruff` hook flags `assert` (S101) in the throwaway pack under `build/acceptance/`; it is the smoke-pack style and not a finding for the branch.

## The run
```
01 plan-writer done [14m 104 turns $5.42 · opus · default]
02 plan-reviewer changes_requested [6m 71 turns $2.95 · opus · default]: 1 critical, 3 major, 4 minor
03 plan-writer done [5.7m 82 turns $2.73 · opus · default]
04 plan-reviewer changes_requested [2m 20 turns $1.09 · opus · default]: 1 major
05 plan-writer done [0.6m 14 turns $0.57 · opus · medium]
06 plan-reviewer approved [0.5m 14 turns $0.4 · opus · medium]
07 test-writer done [17.4m 135 turns $3.78 · sonnet · default · 3 refused]
08 test-reviewer changes_requested [13.4m 166 turns $2.99 · sonnet · default · 1 refused]: 3 critical, 5 major, 1 minor
09 test-writer done [2.4m 41 turns $0.58 · sonnet · default · 1 refused]
10 test-reviewer approved [2.9m 22 turns $0.32 · sonnet · default · 1 refused]
11 code-writer send_back [23.3m 176 turns $3.89 · sonnet · default · 2 refused]: one test no correct build can pass
12 test-writer done [0.3m 10 turns $0.19 · sonnet · default · 1 refused]
13 test-reviewer approved [0.3m 11 turns $0.15 · sonnet · default]
14 code-writer done [3.1m 13 turns $0.23 · sonnet · default · 1 refused]
15 code-reviewer send_back [11.2m 110 turns $4.87 · opus · default · 1 refused]: 1 major (return to the present opened at the oldest row)
16 test-writer done [0.7m 13 turns $0.3 · sonnet · default · 1 refused]
17 test-reviewer approved [0.8m 19 turns $0.24 · sonnet · default · 1 refused]
18 code-writer done [5.6m 14 turns $0.17 · sonnet · default · 1 refused]
19 code-reviewer approved [2.2m 23 turns $0.66 · opus · default]: 0 critical, 0 major, 1 minor
```
