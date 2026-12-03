# gh-34 — acceptance proof: accepted

## Summary
- The sidebar now reads, top to bottom: the wordmark row showing the current workspace's name, then Mentions, Search and Designs rows with icons, a CHANNELS heading with a **+**, a DIRECT MESSAGES heading with its **+**, and the user panel pinned to the foot. There is no text field in it.
- Search lives on `/search`: a "Search messages" field at the top of the page, filled from `?q=` and focused on arrival, with the Search row drawn as the current row (paper background, lime shadow).
- The **+** beside CHANNELS opens a "New channel" dialog; creating a channel closes it and lands in the new channel. Before the click no name field is on the page.
- Someone in two workspaces gets a menu on the wordmark (current one ticked); no option shows until it is pressed. The user panel carries the avatar with the connection dot, name, email, a Settings button and Sign out.
- The message ⋯ is borderless at rest and gets a 2px border and violet ring on keyboard focus; a sidebar row gets a lime ring.

## Try it
- On GitHub, the PR's own preview: its origin is in the preview comment on the PR, and it stays up until the PR is approved or closed. Sign in as ada@collabhub.example (grace@collabhub.example too) with the preview password, which goes to the delivery's Slack thread — `collabhub` where Slack isn't set up
- Locally: `BRANCH=feature/gh-34 scripts/deploy.sh preview up`, then `preview url`; `preview down` when you're done

## Acceptance criteria
| # | Criterion | Proven by | Result | Screenshot |
|---|---|---|---|---|
| 1 | Grace, 1280×800: first item the wordmark row, then Mentions, Search, Designs, CHANNELS; no text field in the sidebar | `test_1_sidebar_order_and_no_text_field` — vertical order of the five elements, wordmark is the aside's first child, no input/textarea/searchbox inside it | proven | [sidebar wide](../../../build/acceptance/feature/screenshots/test-1-sidebar-order-and-no-text-field-chromium-sidebar-wide.png) |
| 2 | `/search?q=launch`: "Search messages" field holds `launch`, has focus; Search row has the lime shadow | `test_2_search_page_field_and_current_row` — value, focus, `aria-current`, computed `box-shadow` contains `rgb(200, 242, 90)`, no searchbox in the sidebar | proven | [search page](../../../build/acceptance/feature/screenshots/test-2-search-page-field-and-current-row-chromium-search-page.png) |
| 3 | Ada clicks **+**, makes `acceptance-<random>` in the dialog and lands in it; before the click no `create-channel-name` | `test_3_plus_opens_dialog_and_creates_channel` — name field count 0 before; dialog "New channel"; channel view of the new channel; dialog gone | proven | [dialog](../../../build/acceptance/feature/screenshots/test-3-plus-opens-dialog-and-creates-channel-chromium-new-channel-dialog.png), [landed](../../../build/acceptance/feature/screenshots/test-3-plus-opens-dialog-and-creates-channel-chromium-landed-in-the-new-channel.png) |
| 4 | Alan (two workspaces): no `workspace-option` until the wordmark is clicked; then both listed; choosing switches `workspace-name` | `test_4_workspace_menu_on_the_wordmark` — hidden before, exactly 2 after, chose the other workspace, name changed, switched back | proven | [menu](../../../build/acceptance/feature/screenshots/test-4-workspace-menu-on-the-wordmark-chromium-workspace-menu-open.png) |
| 5 | Alan's user panel bottom within 24px of the viewport bottom; shows his email; holds `sign-out` and a "Settings" button | `test_5_user_panel_at_the_foot` — bounding box gap, email text, `sign-out`, button "Settings" | proven | [user panel](../../../build/acceptance/feature/screenshots/test-5-user-panel-at-the-foot-chromium-user-panel.png) |
| 6 | ⋯ at rest 0px border; Tab focus 2px border and violet ring; Tab focus on a sidebar row draws lime `#C8F25A` | `test_6_quiet_more_and_lime_ring` — computed `border-top-width` 0px, then 2px with `outline` `rgb(91, 46, 229)` solid; Search row outline `rgb(200, 242, 90)` solid | proven | [⋯ focused](../../../build/acceptance/feature/screenshots/test-6-quiet-more-and-lime-ring-chromium-quiet-dots-keyboard-focus.png), [row ring](../../../build/acceptance/feature/screenshots/test-6-quiet-more-and-lime-ring-chromium-sidebar-row-lime-ring.png) |
| 7 | Screenshots: sidebar wide and drawer at 360px, `/search`, the dialog, the workspace menu | `test_7_drawer_at_360` plus the screenshots of 1–4 | proven (screenshots below; the comparison with `pop-chat.png` is the human's — see For the human) | [drawer 360](../../../build/acceptance/feature/screenshots/test-7-drawer-at-360-chromium-drawer-360.png) |

Each test fails on `main` as the issue says (search box first, panel near the top, form always visible, options listed, bordered ⋯); each asserts something the change alone decides, so none is a mere regression check.

## Preview
- Branch `feature/gh-34`, commit `git log -1 --format=%h` at the pass start plus the runner's later commits; the plan dir's `run/state.json` is the only uncommitted file.
- Namespace `preview-feature-gh-34`; deploy outcome: up (`build/acceptance/preview-up.log`: "preview preview-feature-gh-34 is up").
- Origin `https://spas-automotive-molecules-home.trycloudflare.com` (a quick tunnel, gone by the time this is read); the standard pack's app-load and JWKS tests passed through it, and the object-store origin was up too. The earlier pass's three 429s from Cloudflare were the environment's, and cleared.

## Standard smoke pack
6 passed, 0 failed, 0 skipped (step 3's run, and again beside the feature pack): the app loads, signing keys published, internal API not routed, Ada signs in, a message survives a reload, an image round-trips through object storage.

## Feature smoke pack
`build/acceptance/smoke/test_gh_34.py` — 7 tests, 7 passed (feature run: 13 passed with the standard six).
1. **Order and no text field** — Grace, 1280×800. Passed.
2. **Search page** — field `launch`, focused, Search row lime shadow. Passed.
3. **+ dialog** — Ada creates `<run_id>-accept`, lands in it. Passed.
4. **Workspace menu** — Alan, menu on the wordmark, switches and switches back. Passed.
5. **User panel at the foot** — Alan. Passed.
6. **Quiet ⋯ and lime ring** — Grace's own `<run_id>-quiet` channel with one message. Passed.
7. **Drawer at 360** — Grace, 360×740, drawer open, same order, panel at its foot. Passed.

Everything created is named with the run id. Alan and Grace had first-sign-in state spent only on sign-in itself; no test depends on it.

## Screenshots
**1. The wide sidebar: wordmark "CollabHub Demo", Mentions, Search, Designs, CHANNELS +, channel rows, DIRECT MESSAGES +, user panel at the foot.**

![sidebar wide](../../../build/acceptance/feature/screenshots/test-1-sidebar-order-and-no-text-field-chromium-sidebar-wide.png)

**2. `/search?q=launch`: the page's own field holds `launch` and is focused; the Search row is paper with a lime shadow. (The captured moment is "Searching…".)**

![search page](../../../build/acceptance/feature/screenshots/test-2-search-page-field-and-current-row-chromium-search-page.png)

**3. The "New channel" dialog open, with the name typed, over the dimmed page; then the new channel open after Create.**

![new channel dialog](../../../build/acceptance/feature/screenshots/test-3-plus-opens-dialog-and-creates-channel-chromium-new-channel-dialog.png)

![landed in the new channel](../../../build/acceptance/feature/screenshots/test-3-plus-opens-dialog-and-creates-channel-chromium-landed-in-the-new-channel.png)

**4. Alan's workspace menu open on the wordmark: both workspaces listed, his current one ticked.**

![workspace menu](../../../build/acceptance/feature/screenshots/test-4-workspace-menu-on-the-wordmark-chromium-workspace-menu-open.png)

**5. Alan's user panel at the foot: avatar with the status dot, name, email (truncated), Settings icon, Sign out.**

![user panel](../../../build/acceptance/feature/screenshots/test-5-user-panel-at-the-foot-chromium-user-panel.png)

**6. The ⋯ with keyboard focus (2px border, violet ring) in Grace's channel; then the Search row with its lime ring.**

![quiet dots, keyboard focus](../../../build/acceptance/feature/screenshots/test-6-quiet-more-and-lime-ring-chromium-quiet-dots-keyboard-focus.png)

![sidebar row lime ring](../../../build/acceptance/feature/screenshots/test-6-quiet-more-and-lime-ring-chromium-sidebar-row-lime-ring.png)

**7. The sidebar as a drawer at 360px: same order, user panel at the drawer's foot, lime ring on the close button.**

![drawer 360](../../../build/acceptance/feature/screenshots/test-7-drawer-at-360-chromium-drawer-360.png)

## For the human
**Seen on the preview**
- `pop-chat.png` is not in the worktree (the plan says so), so the comparison "by eye" in acceptance 7 is yours: open the screenshots beside the mockup.
- The email is truncated by an ellipsis in the 256px panel ("alan@collabhub.examp…"); the full address is in the DOM and fully shown at 360px in the drawer. Long workspace names are truncated the same way ("alan's Workspa…"). Rough edges, not failures.
- With six channels the user panel stayed at the foot (code-review's worry about a long list was not seen at this length; a much longer list is untested).
- On a phone the connection dot was grey (connecting) in the drawer screenshot; live/connected is lime in the wide ones.

**Assumed decisions (plan)** — 13 composer ring on the thread composer too; 15 jump-to is `bg-you/40`; 16 Mentions row plain ink at rest; 18 `/search`'s field takes focus on every remount; 20 choosing the current workspace closes the menu and sends nothing; 21 dialog title "New channel", field label "Channel name"; 24 after a create focus goes to the **+**; 25 the form resets on close; 26 Settings is a button; 27 the status dot's size and colours; 31 other forms' field errors untouched; 32 crossing the breakpoint with the menu or dialog open is left alone; 33 the record is a note on D55 only.

**Departures** — plan *Found while building*: the DM avatar is the link's first child; `Dialog`'s backdrop is a sibling of the card and the card has `tabIndex=-1`; Tab inside the open workspace menu closes it and puts focus on the button (no test); `SearchBox.test.tsx` needed fixing, since the plan's "passes untouched" was wrong (answered by the test pair, `reviews/code-writer-sendback-2.md`). Red report: `designSystem` `:root` expectation and DM `textContent` edited; the baseline count was inferred.

**Open from the code review (minor)** — (1) `SearchBox`'s `onNavigate` prop is dead and its comment still names the drawer; (2) the user panel's name link lost its 40px target (about 20px tall; the 44px Settings button goes to the same place) against doc 08's tap-target rule.

**Unpinned (code review)** — decision 19's guard (removing it leaves every test passing); Settings closing the drawer (probe passes, no test); `focus-on-ink` on the drawer's narrow branch; Tab closing the workspace menu; the `/search` field surviving a result arriving (pinned indirectly); panel `bg-ink-raised`, email classes, dot colours and position, `hover:text-ink` on the quiet tone.

**From the record** — the first `scripts/test.sh lint unit` run showed 3 unit failures, the third passed on rerun and was never identified (green report). The e2e result (34/34) is from the tree before the SearchBox test fix, which no e2e input touches. The code reviewer read four writer files before writing its expectations (its own note). The previous acceptance pass stopped for the preview's Cloudflare 429s; this pass's preview came up.

## The run
```
01 plan-writer done [10.8m 87 turns · opus]
02 plan-reviewer changes_requested [6.7m 83 turns · opus]
03 plan-writer done [1.4m 29 turns · opus]
04 plan-reviewer approved [0.6m 10 turns · opus]
05 test-writer done [8.8m 126 turns · sonnet]
06 test-reviewer approved [3.6m 51 turns · sonnet]
07 code-writer send_back [14.5m 137 turns · sonnet]
08 test-writer done [0.4m 11 turns · sonnet]
09 test-reviewer approved [0.4m 12 turns · sonnet]
10 code-writer done [3.5m 12 turns · sonnet]
11 code-reviewer approved [7m 78 turns · opus]
12 acceptance-reviewer needs_human [0.4m 12 turns · sonnet] — preview never came up (Cloudflare 429)
13 acceptance-reviewer (this pass) approved — preview up; standard 6/6, feature 7/7
```
