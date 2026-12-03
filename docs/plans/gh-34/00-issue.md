# Sidebar layout as Pop draws it

## Summary

gh-31 gave every screen Pop's look but kept the sidebar's old arrangement, on purpose: that issue ruled out a new layout, and its plan recorded "sidebar order and copy unchanged" as assumed decision 24 (register D55). This issue **does change the layout**: the sidebar is rearranged as Pop's mockup draws it — wordmark, then Mentions, Search and Designs as rows, then Channels and Direct Messages under headings, and the signed-in user pinned to the bottom. Making a channel moves into a dialog behind a **+**, switching workspace into a menu on the wordmark, and search onto the `/search` page. The ⋯ message button gets quieter, and four leftovers from gh-31's review are fixed.

## The design, attached

`pop-chat.png` is attached: the sidebar on the left is the target. Its people, channels, header buttons ("8 members", "Invite") and messages are placeholders. Where it and this issue disagree, this issue wins. `docs/design/08-design-system.md` (Pop) holds every token and component rule; nothing here changes a token.

## Services touched

**The SPA only** (`src/frontend`), plus three page objects in `tests/bdd/pages/`. No service, chart or API change. Read `docs/design/06-frontend-spa.md` (the drawer, D48, and §3's shared components) and `docs/design/08-design-system.md`.

## What exists already

- `features/channels/ChatLayout.tsx` renders `<aside data-testid="sidebar">` (around line 240), top to bottom: `drawer-close` (drawer only), `SearchBox`, `WorkspaceSwitcher`, a `<nav>` holding `MentionsLink`, `ChannelList`, `DirectMessageList` and an inline Designs `NavLink to="/d"` (`designs-link`), then a footer with `CreateChannelDialog`, the `sign-out` button and the `connection-status` text ("Live", "Connecting…", "Reconnecting…").
- One element tree at every width. Below the narrow breakpoint (`useNarrow`, never `md:`), a top bar (`drawer-open`, `Wordmark`, "CollabHub") and a backdrop are added, and the same `<aside>` becomes a modal drawer with a focus trap (`ChatLayout.tsx` ~129–152). Children get `onNavigate={closeDrawer}`.
- `WorkspaceSwitcher.tsx` renders the `Wordmark` and the workspace name (`workspace-name`), a user panel (24px `Avatar` and a `Link to="/settings"` with `data-testid="current-user"`, the display name only, no email), and — only for someone in more than one workspace — `<ul data-testid="workspace-switcher">` of `<button data-testid="workspace-option" data-workspace-name=…>` calling `session.changeWorkspace`; the active one is disabled. It is the only way to switch.
- `features/search/SearchBox.tsx` is a `form role="search"` with a `TextField` (`search-box`, label "Search messages"). Enter navigates to `/search?q=…&from=…&in=…`, merging filters already in the URL (D52). `SearchPage.tsx` has **no input of its own**: the sidebar box is the app's only search field.
- `CreateChannelDialog.tsx` is **not a dialog**: it is the always-visible inline form (`create-channel-form`, `create-channel-kind`, `create-channel-name`, `create-channel-submit`, `create-channel-name-error`, `create-channel-error`), used only in the sidebar footer.
- `DirectMessageList.tsx`: a "+" (`dm-new`) toggles an inline picker (`dm-pick`); rows (`dm-list-item`) show a name and badges, no avatar (D55 assumption 16).
- Settings is reached only through `current-user` (`/settings`). Sign-out is in the footer.
- Shared components in `src/frontend/src/components/`: `Avatar` (24/28/44), `Button`, `CountPill`, `IconButton`, `Popover`, `ProblemBanner`, `TextField`, `Wordmark`, `icons.tsx` (`MenuIcon`, `MoreIcon`, `PaperclipIcon`, `PlusIcon`, `CloseIcon`, `WarningIcon`, hand-written 20px stroke SVGs), `avatarTone.ts`. No icon library.
- `MessageActions.tsx`: the ⋯ is an always-visible bordered 44px `IconButton` (`message-actions`), its menu `message-actions-menu`. `tests/bdd/pages/chat_page.py` `_open_actions` waits for the button to be fully opaque up its ancestors **before any hover** (`_EFFECTIVELY_OPAQUE`); the steps never hover.
- gh-31's proof (`docs/plans/gh-31/04-proof.md`, "Open from the code review") left: the composer's `has-[:focus-visible]` drawing two rings; the jump-to highlight violet (`bg-accent/15`) where "your current place" is lime; field errors not using `TextField`'s `error` state; the violet focus ring about 2.4:1 against the ink sidebar.

## Requirements

1. **Order.** At every width the sidebar shows, top to bottom: the wordmark row; the **Mentions**, **Search** and **Designs** rows; a **CHANNELS** heading with a **+**, and the channel rows; a **DIRECT MESSAGES** heading with its existing +, and the DM rows; and the user panel pinned to the bottom. Nothing else is in the sidebar, apart from the drawer's existing close button (`drawer-close`) on a phone.
2. **Wordmark and workspaces.** The wordmark row shows the lime "C" tile and the **current workspace's name** (`workspace-name`). For someone in more than one workspace it is a button that opens a Pop menu (`Popover`) listing every workspace as a `workspace-option`, the current one marked selected; choosing another switches as today. For someone in one workspace it is not a button and there is no menu.
3. **Rows.** Mentions (its total pill as today), Search (to `/search`) and Designs (to `/d`, keeping `designs-link`) are rows with a stroke icon each. The row for the current route — `/mentions`, `/search` (any query), `/d` and anything under it — is styled as the current channel is: paper background, ink text, lime `pop-sm` shadow.
4. **Search on its page.** `/search` gains its own search field at the top of the page, `data-testid="search-box"`, label "Search messages", focused on arrival and filled from `?q=`. Submitting behaves as the sidebar box does today, filters in the URL kept (D52). The sidebar has no search field on any route.
5. **Making a channel.** A **+** icon button beside CHANNELS (accessible name "New channel") opens a Pop modal dialog holding the existing fields with their existing `data-testid`s. Creating closes the dialog and opens the new channel (closing the drawer on a phone). A duplicate or invalid name keeps the dialog open with the message under the field, through `TextField`'s `error` state.
6. **Headings and DMs.** CHANNELS and DIRECT MESSAGES are `label`-style headings (Pop: 12px, 700, uppercase, `muted-on-ink`). Each DM row starts with a 24px `Avatar` of the other person, coloured by the existing hash.
7. **User panel.** Pinned to the sidebar's foot, on `ink-raised`: a 28px avatar, the display name (`current-user`, still linking to `/settings`), the email in `small` `muted-on-ink`, and a settings icon button (accessible name "Settings") to `/settings`.
8. **Sign out and status.** Sign out is a plain row inside the user panel, keeping `sign-out`. The connection status becomes a small dot on the user panel's avatar, keeping `data-testid="connection-status"` and its `data-status` and other attributes, with its words ("Live", "Reconnecting…") still read by screen readers.
9. **A quiet ⋯.** The message ⋯ stays visible at all times but at rest is borderless, shadowless and `ink-muted`; it gets Pop's 2px outline on hover, keyboard focus and while its menu is open. Its size, keyboard behaviour and ARIA are unchanged.
10. **One composer ring.** The composer box shows the focus ring only when its textarea has keyboard focus; the attach and Send buttons show their own ring, never both at once.
11. **Lime jump-to.** The highlight on a message you jump to (from search or a mention) is lime, not violet.
12. **Rings on ink.** Inside the ink sidebar and drawer every focus ring is lime (3px, offset 2px); on paper and card it stays violet.

## Where the rules meet

- **Req 2 and Req 1 in the drawer:** the workspace menu and the new-channel dialog sit inside the drawer's focus trap. Escape closes the top layer only — menu or dialog first, the drawer on the next press — and focus returns to what opened that layer.
- **Req 5 and the drawer:** creating a channel on a phone closes the dialog and the drawer, through `onNavigate`.
- **Req 3 and Req 4:** on `/search` the Search row is current *and* the page's field has focus.
- **Req 8 and Req 12:** the status dot is not focusable and needs no ring; the user panel's links and buttons get the lime ring.
- **Req 9 and the e2e suite:** the ⋯ is never hidden or transparent, so `_EFFECTIVELY_OPAQUE` and `_CORNERS_HIT_THE_MENU` hold unchanged.
- **Req 11 and Pop's rule "lime is about you":** the jump-to target is your current place, so it is lime.

## Paths each rule holds on

| Path | What must be true |
|---|---|
| Wide screen | Req 1 order, user panel at the bottom of the viewport |
| Phone, drawer open | the same order; user panel at the drawer's foot; Escape order as above |
| Phone top bar | unchanged — its own wordmark and "CollabHub" |
| `/search?q=x` loaded directly or reloaded | the field shows `x` and has focus; the Search row is current |
| One workspace / two workspaces | no menu / a menu with both, current marked |
| Reconnecting | the dot and its screen-reader text change; `data-status` as today |
| Keyboard only | every sidebar control reachable, lime ring; ⋯ reachable with its outline |
| Touch screen | the ⋯ visible with no hover |

## What this assumes — check before building on it

- **`Popover` can serve the workspace menu, and a modal dialog can be built from Pop's pieces** without a headless library (gh-31 decided none).
- **`session.changeWorkspace` is safe to call from a menu item** exactly as from today's buttons.
- **The user's email is on the session's profile** the SPA already holds; if not, the plan finds it from Auth's `/users/me` without a new endpoint.
- **No page object depends on the sidebar's order** beyond the three changes allowed under Tests.

## Timing

n/a — nothing here has time or order beyond the Escape order above.

## Decided already

1. This issue changes the sidebar's layout; D55's assumed decision 24 is superseded.
2. The wordmark shows the current workspace's name, not "CollabHub".
3. Workspace switching moves into a menu on the wordmark, shown only to someone in more than one workspace.
4. Search moves to a field on `/search`; the sidebar gets a row, not a box.
5. Making a channel moves into a dialog behind a +.
6. The ⋯ stays always visible but quiet (not hover-only), so the e2e suite's opacity check holds.
7. Rings on ink are lime.
8. Out: the phone top bar, the Designs editor on a phone (the next issue), and the mockup's header buttons.

Left to the plan, on purpose: the icons' drawings (added to `icons.tsx`), the dialog's component name and API, and the dot's exact size and position.

## Tests

- **Vitest:** the sidebar's order by role and name; the wordmark menu for one and two workspaces; the current-row styling per route; `/search`'s field focused and filled from `?q=`; the + dialog's open, create, error and Escape; the user panel's settings button and email; the status dot's accessible text per status; the ⋯ at rest and on focus; the composer's single ring; lime jump-to; lime rings in the sidebar.
- **No new BDD journey.** The existing e2e suite passes with exactly three page-object changes: click **+** before the channel form's fields, click the wordmark before a `workspace-option`, and go to `/search` before `search-box`. No `data-testid` is renamed or removed, and no step definition changes.

## Record in this slice

- `docs/design/08-design-system.md`: the sidebar's order, the user panel, the quiet ⋯, and lime rings on ink.
- `docs/design/06-frontend-spa.md`: search lives on `/search`; making a channel is a dialog; workspace switching is the wordmark's menu; the new shared pieces in §3.
- Register D55: assumption 24 superseded by this issue; note the follow-ups fixed here.

## Not in this issue

- The phone top bar, and the Designs editor on a phone (the next issue).
- The mockup's "8 members" and "Invite" header buttons.
- Any token change, dark theme, or service change.

## Acceptance — on the branch's preview

Each check fails on `main`, where the search box is the sidebar's first item, the user panel is near the top, the channel form is always visible, workspaces are listed without a click, and the ⋯ is bordered. No check spends state another needs; check 3 uses Ada, checks 4 and 5 Alan, the rest Grace.

1. Signed in as Grace at 1280×800 in the demo workspace, the sidebar's first item is the wordmark row, followed in order by Mentions, Search, Designs, the CHANNELS heading, and there is no text field in the sidebar.
2. Grace opens `/search?q=launch`: a field labelled "Search messages" in the main column holds `launch` and has focus, and the Search row has the current-row lime shadow.
3. Ada clicks the **+** beside CHANNELS, makes a channel named `acceptance-<random>` in the dialog, and lands in it; before the click, no `create-channel-name` field is visible.
4. Signed in as Alan (two workspaces), no `workspace-option` is visible until he clicks the wordmark; then both workspaces are listed, and choosing his own switches `workspace-name`.
5. Alan's user panel's bottom edge is within 24px of the viewport's bottom, it shows his email, and it holds `sign-out` and a "Settings" button.
6. In Grace's channel, a message's ⋯ at rest has a 0px border; with Tab focus it has a 2px border and a violet ring. Tab focus on a sidebar row draws a lime (`#C8F25A`) ring.
7. Screenshots of the sidebar wide and in the drawer at 360px, `/search`, the new-channel dialog and the workspace menu are in the proof, to compare with `pop-chat.png` by eye.

## References

- Attached: `pop-chat.png`
- gh-31 (Pop), its proof `docs/plans/gh-31/04-proof.md`, and plan decision 24
- `docs/design/08-design-system.md`, `docs/design/06-frontend-spa.md`; register D48, D52, D55
