# gh-29 — acceptance proof: accepted

## Summary
- Typing `@` in the message box, the thread reply box or the edit box opens a picker; picking a person stores `<@userId>` in the body, and every reader sees it as a styled `@name`.
- The person mentioned sees a live `@N` pill on that channel and a **Mentions** total at the top of the sidebar, with no reload, while looking at a different channel.
- **Mentions** opens a newest-first list (channel, author, time, text, **New** marker). Clicking an entry lands on the highlighted message and marks it seen, and the entry stays in the list.
- A mention in a thread reply stays new when the reader opens the channel, and clears only when they open the thread.
- Editing a mention out of a message removes it live from the person's pill, total and list; the other mention in that channel stays.

## Try it
- On GitHub, the PR's own preview: its origin is in the preview comment on the PR, and it stays up until the PR is approved or closed. Sign in as ada@collabhub.example (grace@collabhub.example and alan@collabhub.example too) with the preview password, which goes to the delivery's Slack thread (where Slack isn't set up, the default in `docs/delivery/prerequisites.md`).
- Locally: `BRANCH=feature/gh-29 scripts/deploy.sh preview up`, then `preview url`; `preview down` when you're done.

## Acceptance criteria
Each check fails on `main`, which has no picker, pill, Mentions entry or list.

| # | Criterion | Proven by | Result | Screenshot |
|---|---|---|---|---|
| 1 | Ada picks Grace with `@gr` in a public channel and sends; Grace, in another channel, sees `@1` there and Mentions +1 without reloading | feature pack `test_picking_grace_with_the_picker_shows_her_a_live_count` | proven | [shot](../../../build/acceptance/feature/screenshots/test-picking-grace-with-the-picker-shows-her-a-live-count-chromium-grace-sees-1-on-the-channel-and-in-mentions.png) |
| 2 | Grace opens Mentions, clicks the entry: lands on the highlighted message, counts go back down, entry stays as seen | `test_following_the_mention_lands_on_the_highlighted_message` | proven | [landed](../../../build/acceptance/feature/screenshots/test-following-the-mention-lands-on-the-highlighted-message-chromium-landed-on-the-highlighted-message.png), [list](../../../build/acceptance/feature/screenshots/test-following-the-mention-lands-on-the-highlighted-message-chromium-mentions-list-keeps-the-entry-as-seen.png) |
| 3 | Ada replies in a thread mentioning Alan: his count rises; opening the thread (not just the channel) clears it | `test_a_thread_mention_clears_when_alan_opens_the_thread` | proven | [rise](../../../build/acceptance/feature/screenshots/test-a-thread-mention-clears-when-alan-opens-the-thread-chromium-alan-sees-1-for-the-thread-reply.png), [cleared](../../../build/acceptance/feature/screenshots/test-a-thread-mention-clears-when-alan-opens-the-thread-chromium-thread-open-and-the-total-is-back.png) |
| 4 | Ada edits the mention out: Grace's count falls live and the entry leaves her list | `test_removing_the_mention_by_edit_takes_it_from_grace_live` | proven | [list](../../../build/acceptance/feature/screenshots/test-removing-the-mention-by-edit-takes-it-from-grace-live-chromium-removed-entry-gone-kept-entry-stays.png) |
| R3, R4 | Self/invisible mentions create none; more than 20 people refused (REST and socket) | `messaging/tests/integration/test_mentions.py`: `test_mentioning_yourself_creates_nothing`, `test_a_non_member_of_a_private_channel_gets_nothing_and_the_text_is_kept`, `test_twenty_one_people_are_refused_and_nothing_is_saved`, `test_an_edit_past_twenty_is_refused_and_keeps_the_old_mentions`; `test_mentions_realtime.py`: `test_a_socket_send_past_twenty_is_refused` | internal | — |
| R8, R9 | Seen rules, re-add is new again, delete removes | `test_reading_the_channel_leaves_a_reply_mention_new`, `test_a_mention_removed_and_added_back_is_new_again`, `test_deleting_a_message_removes_every_mention`, `test_the_marker_is_inclusive_and_an_older_read_leaves_it_new` | internal | — |
| R10, R11 | Event goes to the person's room, never the channel's; lost access hides mentions and they return | `test_a_rest_mention_tells_grace_in_every_tab_and_not_the_room`, `test_removed_from_a_private_channel_her_mentions_leave_and_come_back`, `test_archiving_hides_the_channels_mentions` | internal | — |

Not exercised on the preview: the picker's Escape/Tab, `@unknown`, a DM mention, a 21-person paste, a rename showing in old mentions, reconnect refetch. Vitest and integration tests in the plan hold them; nothing here ran them again.

## Preview
Branch `feature/gh-29`, commit `491abe3` (worktree clean at the time of the run), namespace `preview-feature-gh-29`. Deploy outcome: up, per `build/acceptance/preview-up.log`. Origin at this pass: `https://mask-arcade-earl-start.trycloudflare.com` (a tunnel, gone by the time this is read); the standard pack's app-load, JWKS and internal-API checks all passed against it.

## Standard smoke pack
6 passed, 0 failed, 0 skipped (step 3, and again beside the feature pack).

## Feature smoke pack
4 passed. Grace and Alan sign in once into their own browser contexts; each test makes its own channels named with `run_id`, and reads the Mentions total as a baseline first, so a preview that has seen earlier runs gives the same result.
1. Ada makes a channel to park Grace in, then another; Ada picks Grace with `@gr` + Enter (the page object waits for the option named `grace`). Grace, still in the first channel, shows `@1` on the target and total +1.
2. Same set-up; Grace opens Mentions, clicks the entry, sees the message with `data-highlighted`, total back to baseline; after moving away the pill is gone and the list shows the entry without **New**.
3. Ada posts a root and replies in its thread, picking Alan in the thread box. Alan's pill is 1. He opens the channel: total unchanged (a reply mention is not cleared by reading). He opens the thread: total back to baseline.
4. Ada mentions Grace twice in one channel, edits one out. Grace's pill goes 2 → 1 and total drops by one without leaving her channel; her list still shows the kept message and not the edited one. (The kept entry is the positive anchor: an earlier version of this test passed against a "Loading mentions…" page, and was rewritten.)

Each test would fail on `main`: there is no picker, pill, Mentions entry or list to find.

## Screenshots
**1. Grace, in another channel, sees `@1` on the target channel and Mentions 1.**

![Grace sees @1 and Mentions 1](../../../build/acceptance/feature/screenshots/test-picking-grace-with-the-picker-shows-her-a-live-count-chromium-grace-sees-1-on-the-channel-and-in-mentions.png)

**2a. After following the entry: the message is highlighted in the target channel, `@grace` shown as a styled mention.**

![Landed on the highlighted message](../../../build/acceptance/feature/screenshots/test-following-the-mention-lands-on-the-highlighted-message-chromium-landed-on-the-highlighted-message.png)

**2b. The Mentions list after the click: the clicked entry has no New marker (it stays listed); an older one still has it.**

![Mentions list keeps the entry as seen](../../../build/acceptance/feature/screenshots/test-following-the-mention-lands-on-the-highlighted-message-chromium-mentions-list-keeps-the-entry-as-seen.png)

**3a. Alan, in a different channel, sees `@1` on the channel with the thread reply.**

![Alan sees 1 for the thread reply](../../../build/acceptance/feature/screenshots/test-a-thread-mention-clears-when-alan-opens-the-thread-chromium-alan-sees-1-for-the-thread-reply.png)

**3b. Alan with the thread open: the reply shows `@alan` and the Mentions total has no pill.**

![Thread open, total back](../../../build/acceptance/feature/screenshots/test-a-thread-mention-clears-when-alan-opens-the-thread-chromium-thread-open-and-the-total-is-back.png)

**4. Grace's Mentions list after the edit: the kept `m4 stays mentioned` entry is listed; the edited-out one is not.**

![Removed entry gone, kept entry stays](../../../build/acceptance/feature/screenshots/test-removing-the-mention-by-edit-takes-it-from-grace-live-chromium-removed-entry-gone-kept-entry-stays.png)

## For the human
Open items, each with its source:
- **Register D54 row is outside every table** (code review, finding 1, minor) — `docs/design/07-open-decisions-register.md:187-188`; move it into the Messaging or Frontend table.
- **`messaging.json` was written by hand** (green report, code review) because a `>` redirect was refused. Run `python -m messaging.openapi > src/frontend/openapi/messaging.json && npm --prefix src/frontend run generate:api` and check `git diff` is empty.
- **Assumed plan decisions** (plan; listed in D54): 9 public-channel eligibility without an Auth check (a mention row can exist for any id; every read is scoped by `wsp` and visibility), 11 the 20-limit counts distinct tokens including the author, 13 token grammar, 15 a mention added by an edit behind the read marker stays new until the next read, 16 the thread panel re-marks seen while open, 19 list order by message not by mention time, 22 uncached list, 23 `@Name` in the boxes encoded on send (a typed exact name also becomes a mention), 24–25 picker matching and candidates (private channels: first member page only), 27–28 entry placement and list page details, 31 an edit re-checks eligibility.
- **Departures** (green report): `mentions_changed` is published before `message_received` on a send; `seen_one` returns `(channel_id, changed)`; `restoreText` on the send variables; `mentionKeys.ts` split out; `useChannelMembers` gained `enabled`.
- **Unpinned** (code review): thread-seen scoped to the reader and a click needing current visibility (both mutants survived); a refused click still refreshes; REST mark-read publishing is untested (only the socket twin is); archive holders read before commit; `mentions-link` `data-count` absent until the count loads.
- **Known limit** (green report): a token for a member who joined after the directory loaded reads `@unknown` until the directory refetches.
- **Seen while running:** a full-page screenshot of Grace's Mentions page taken after the checks passed once showed "Loading mentions…" with a total of 2, while an assertion that "Loading" was absent had passed a moment earlier. I could not tell whether it is a brief refetch flash or screenshot timing; the final run's list loaded normally. Worth a glance when you click through.
- Not run by me: the plan's 21-person paste and a DM mention on the preview.

## The run
- 01 plan-writer done (opus, 104 turns)
- 02 plan-reviewer changes_requested (1 major, 3 minor)
- 03 plan-writer done (answered all four)
- 04 plan-reviewer approved (round 2)
- 05 test-writer done (sonnet, 148 turns)
- 06 test-reviewer approved
- 07 code-writer done (sonnet, 284 turns; Vitest 1141, integration 795, e2e 34 passed)
- 08 code-reviewer approved (0 critical, 0 major, 1 minor; 3 surviving mutants recorded)
- 09 acceptance-reviewer: standard pack 6/6, feature pack 4/4 — accepted
