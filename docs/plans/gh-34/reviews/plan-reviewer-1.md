# Plan review — gh-34, round 1: changes_requested

A careful plan. It settles nearly every open reading in a decision row, and its library and code
claims hold when checked against the repo. One major finding blocks approval: an existing Vitest
test that the change breaks, `ChatLayout.attachments.test.tsx`, is in no RED task. A GREEN stage
can't edit it, so the unit layer would go red at verification. The minor findings below can wait
for later stages.

## Expectations

Written from the issue, `ChatLayout.tsx`, `WorkspaceSwitcher.tsx`, `SearchBox.tsx`,
`SearchPage.tsx`, `CreateChannelDialog.tsx`, `TextField.tsx`, `Popover.tsx`, `IconButton.tsx`,
`MessageActions.tsx`, `DirectMessageList.tsx`, `MentionsLink.tsx`, `index.css`,
`designSystem.test.ts`, doc 08, register D48/D52/D55, and `tests/bdd/pages/*.py` +
`tests/bdd/conftest.py` — before the plan was opened.

### Decisions any plan must make

- E1. Req 9 "Pop's 2px outline" vs Acceptance 6 "a 2px border and a violet ring": is the 2px a
  `border` (beside the global ring) or a CSS `outline` (which would replace the 3px violet focus
  ring on focus)? At rest "borderless" — a transparent 2px border kept for size, or none?
- E2. Req 5 "a duplicate or invalid name … the message under the field, through `TextField`'s
  `error` state": today a 409 duplicate has no field error and goes to the `create-channel-error`
  banner. Does the duplicate move under the field? What happens to `create-channel-error` and
  `create-channel-name-error` testids (TextField's error `<p>` carries no testid, and the issue
  says no testid is removed)? What of a non-field, non-duplicate error (500, network)?
- E3. Req 2 "the current one marked selected": disabled as today, `aria-current`/`aria-checked`,
  or both? Is choosing the current one a no-op or a `changeWorkspace` call? Menu role
  (`menu`/`menuitemradio` vs listbox vs plain list of buttons), its keyboard model, closing on
  choice / outside press / Escape.
- E4. Req 4 "Submitting behaves as the sidebar box does today": the sidebar box from another route
  starts fresh, on `/search` keeps the URL's filters (D52 dec. 18). With the box only on `/search`,
  is the "start fresh" branch dropped? Does the Search row go to bare `/search` or carry the last
  query? What replaces "Type in the search box to find messages." copy, and is the field rendered
  in every SearchPage branch (empty, pending, error, results)?
- E5. Req 4 "focused on arrival": once per navigation to `/search`, or on every `?q=` change (the
  box remounts by `key` on query string change)? What about arriving on `/search` from the drawer
  on a phone (drawer close moves focus to ☰ — who wins)?
- E6. Req 3 Mentions as current row vs doc 08 "violet … plus … the Mentions entry" and
  `MentionsLink`'s always-violet class: is Mentions violet at rest and paper/lime when current?
- E7. Req 10 "the composer box": `MessageComposer` only, or `ThreadComposer` too (same
  `has-[:focus-visible]` ring)?
- E8. Req 12 "inside the ink sidebar and drawer … on paper and card it stays violet": the
  workspace `Popover` and the new-channel dialog are card surfaces that may sit inside the
  `<aside>` in the DOM — which ring do their controls get? How is the lime ring implemented given
  doc 08's "one global rule, no outline utility"?
- E9. Req 8 the dot: size/position left to the plan; but what is the accessible form —
  visually-hidden text, `role="status"`, `aria-label` on a non-interactive span? Does
  "Connecting…" stay?
- E10. Req 1 "Nothing else is in the sidebar": where does the DM picker (`dm-pick`) live, and does
  anything else (e.g. empty-state text, loading) remain?
- E11. Modal dialog: native `<dialog>.showModal()` (jsdom support?), or a built one (focus trap,
  `aria-modal`, inert background)? Portalled or inside the `<aside>`?

### Conflicts

- C1. "Exactly three page-object changes" vs the code: `workspace-option` is clicked in both
  `chat_page.py:354` and `sign_in_page.py:62`; `create-channel-name` is filled outside
  `create_channel` in the 360px scroller check (`chat_page.py:1181`), which then presses `dm-new`
  — behind a modal dialog after this change; `search()` opens the drawer before typing and before
  each resubmit (`_ensure_drawer_open` at 945/956) — with the field in `<main>`, an open drawer
  makes `<main>` inert. "Three" as three *kinds* of change, or three edits?
- C2. Req 12 lime rings / Req 9 ⋯ outline / Req 10 composer ring vs doc 08 "components never set
  an `outline-*` utility" and `designSystem.test.ts` "no suppressed focus ring" (only
  `has-[:focus-visible]` and `focus-visible:outline-none` with a replacement are allowed) and
  "the focus ring is one global rule". Which existing tests change, at RED?
- C3. Req 5 duplicate under the field vs today's banner and "no testid removed" (E2).
- C4. Req 2 "as today" vs today's switch being inside the drawer and `conftest.py:396`'s note
  that the phone sign-in leans on the drawer opening at `/` and a visible `workspace-option`.

### Tests that must exist

- Order by role and name at wide and narrow (drawer), including "no text field in the sidebar"
  with a positive (the field exists on `/search`).
- Wordmark: one workspace → not a button, no menu; two → button, menu lists both, current
  selected, choosing other calls `changeWorkspace` once, menu closes; Escape returns focus to the
  wordmark.
- Current row per route: `/mentions`, `/search?q=x`, `/search`, `/d`, `/d/<id>` — and a non-current
  route for each (a test where every row is current would pass a constant class).
- `/search?q=x` field filled and focused, on direct load; submit keeps filters (D52).
- Dialog: closed at rest (no `create-channel-name` in DOM/visible), opens on +, creates → closes,
  navigates, `onNavigate` closes the drawer; field error keeps it open with `aria-invalid`; 409
  placement; Escape closes dialog only and focus returns to +; next Escape closes the drawer.
- DM avatar 24px from `dmPartnerId`; user panel email, 28px avatar, Settings button → `/settings`,
  `sign-out`, `current-user`.
- Status dot: accessible text per status, `data-status` and `data-joined-channel` kept, not
  focusable.
- ⋯ at rest vs focus vs open vs hover classes; composer single ring (box ring only from the
  textarea; buttons own); jump-to `bg-you…` not `bg-accent/15` — guarded with the positive class.
- Lime ring classes in the sidebar, violet elsewhere; `designSystem.test.ts` updated.

### Risks

- R1. Escape bubbling: the drawer's `onKeyDown` on `<aside>` catches Escape from anything inside it
  in the React tree — including a portalled dialog/menu — so one Escape could close both.
- R2. The drawer's Tab wrap queries every focusable in the `<aside>`; a dialog or menu inside it
  changes first/last, and a modal dialog needs its own trap.
- R3. Switching workspace from the menu: the menu's open state across the switch (the shell
  re-renders under a new workspace); a double choice spends two token exchanges.
- R4. `useNarrow` crossing while the dialog or menu is open (drawer closes → dialog in a hidden
  aside).
- R5. Removing `SearchBox` from the shell drops its `useWorkspaceMembers`/`useChannels` warm-up;
  name resolution on `/search` must still work on a cold load.
- R6. Wide sidebar "user panel at the bottom of the viewport": the nav must scroll while the panel
  stays pinned.

## Coverage

| Issue item or expectation | Plan | Outcome |
|---|---|---|
| Req 1 order, "nothing else", panel pinned | Task 2 `ChatLayout.sidebar` (order, no searchbox/textbox/combobox + positive, last child); geometry → acceptance | covered |
| Req 2 wordmark, one/two workspaces, menu, current selected, switch as today | dec. 20; `WorkspaceSwitcher.test`, `ChatLayout.test`, `App.narrow` | covered |
| Req 3 rows, icons, current per route (/mentions, /search any query, /d and under) | dec. 16, 17, 30; five-route `it.each` + channel neighbour | covered (NavLink rule checked) |
| Req 4 field on /search, label, focused, filled, D52 merge, no sidebar field | dec. 18; `SearchPage.test`, `App.test`, `App.narrow` | covered — see finding 2 on "on arrival" |
| Req 5 + dialog, testids, create closes + navigates + drawer, errors under the field | dec. 10, 21–25; `CreateChannelDialog.test`, `Dialog.test`, `App.narrow` | covered |
| Req 6 headings, DM avatar by hash | `SECTION_HEADING`; avatar test with differing tones | covered |
| Req 7 user panel, email, Settings button | dec. 26, 28; sidebar tests | covered |
| Req 8 sign-out row, dot, sr text, attributes kept | dec. 27; `it.each` over three statuses | covered |
| Req 9 quiet ⋯ | dec. 14 (a border, not an outline — matches acceptance 6) | covered |
| Req 10 one composer ring | dec. 13 (thread composer too, assumed) | covered |
| Req 11 lime jump-to | dec. 15 | covered |
| Req 12 lime on ink, violet on paper/card | dec. 12 (`--focus-ring`, `focus-on-ink/paper`) | covered |
| Where the rules meet ×6 | Escape order (dec. 11, App.narrow ×2), create on phone, Search current + focused (dec. 19), dot not focusable, ⋯ opacity | covered |
| Paths table | Self-review maps each | covered |
| Assumptions ×4 | Popover, changeWorkspace, `Profile.email`, page objects — each checked | covered |
| Decided already 1–8 | decision rows 1–8 | covered |
| Tests (Vitest list; no new journey; three page-object changes) | Tasks 1–5; Correction on "three" | covered |
| Record (doc 08, doc 06, D55) | Task 10; Correction adds assumption 16 | covered |
| Not in this issue | *Not in this plan* | covered |
| E1 ⋯ border vs outline | dec. 14 | settled |
| E2 / C3 duplicate under field, testids | dec. 22, 23 | settled |
| E3 current workspace, menu semantics | dec. 20 (assumed) | settled |
| E4 Search row target, field in every branch | dec. 18 (bare `/search`) | settled |
| E5 focus "on arrival" vs remount; drawer close | dec. 19 for the drawer; remount not addressed | partly — finding 2 |
| E6 Mentions violet | dec. 16 (assumed) | settled |
| E7 thread composer | dec. 13 (assumed) | settled |
| E8 / C2 ring mechanism, paper islands, designSystem test | dec. 12, Task 1 modifications | settled |
| E9 dot accessibility | dec. 27 | settled |
| E10 DM picker in the sidebar | kept, paper island | settled |
| E11 dialog build | dec. 10 (jsdom has no `showModal`, checked) | settled |
| C1 page-object edits beyond three | Correction + Task 5 (both files, the 360 tour, search loop) | settled |
| C4 phone sign-in via menu | Task 5 item 2, conftest docstring | settled |
| R1 / R2 Escape and Tab across portal | dec. 11; Tab wrap analysed below | settled |
| R3 double switch | menu closes on a choice | settled |
| R4 narrow crossing with dialog/menu open | — | missing — finding 3 (minor) |
| R5 name lookup on cold `/search` | `SearchBox` keeps its own warm-up and lookup-again | settled |
| R6 panel pinned | structure test; geometry declared for acceptance | settled |

## Findings

### 1. `ChatLayout.attachments.test.tsx` breaks, and no RED task changes it — major
**Where:** File map; Task 2 *Modifications*; Self-review *Known ripple* · **Checked:** Grep of
`src/frontend/src/**/*.test.tsx` for `name: 'Away'`; read `ChatLayout.attachments.test.tsx:106-123`.
`clears every channel's chips and stops the upload on a workspace switch` switches with
`user.click(screen.getByRole('button', { name: 'Away' }))` (line 115). After Task 7, Away is a
`menuitemradio` inside a closed menu, so the query throws. The plan changes the same pattern in
`ChatLayout.test.tsx`, but not here. The code-writer may not edit a test, so Task 7's "Task 2
passes" holds while Task 11's `scripts/test.sh unit` fails. That means a send-back from the GREEN
stage. **Settles it:** add the file to the file map and Task 2's modifications: open the **Home**
button, then choose `menuitemradio` **Away**, with the same expected red as `ChatLayout.test.tsx`.
List it under *Known ripple*. Other test files that switch workspace (`App.settings`,
`App.designs`) call `session.changeWorkspace` directly and are unaffected (checked).

### 2. "Focused on arrival" vs `autoFocus` on a box that remounts on every query-string change — minor
**Where:** dec. 18, Task 8 · **Checked:** `SearchBox.tsx:134` (`key` changes with `search`), `SearchPage.tsx:54-58`.
`autoFocus` fires on every remount, not only on arrival. Focus therefore moves to the field when
someone removes a chip, and when a workspace switch on `/search` makes `SearchPage` drop the
filters with a `replace` navigate. In that second case it takes focus off the wordmark button,
which is where dec. 20 returns it. Each case is defensible, but neither is written down. A line in
dec. 18 saying which reading the plan takes would settle it.

### 3. Crossing to narrow with the dialog or the workspace menu open — minor
**Where:** dec. 10, 20; Task 7 · **Checked:** `ChatLayout.tsx:118-127, 247`.
The dialog is portalled, so it stays open over a closed drawer. Its Escape then returns focus to
the **+** inside a `hidden` aside, so focus lands on `<body>`. The workspace menu stays open inside
the hidden aside and is still open when the drawer is next opened. Closing both on a `narrow`
change, or recording that it is left alone, would settle it.

### 4. The name error loses `role="alert"` — minor
**Where:** dec. 22–23 · **Checked:** `CreateChannelDialog.tsx:88-91` vs `TextField.tsx:32-36`.
Today `create-channel-name-error` is `role="alert"`, so a screen reader announces it on submit.
`TextField`'s error `<p>` is only tied to the field through `aria-describedby`. That is heard when
the field next takes focus, not when the error appears, which happens while focus is already in
the field. Either accept this in a decision row or give the `<p>` a live role.

## Left for later stages

- Findings 2–4 above, if the writer leaves them.
- **Test-writer:** the `Channels`/`Direct messages` heading test should assert the literal classes
  from the Interfaces block (`text-xs font-bold uppercase tracking-[0.12em] text-muted-on-ink`). It
  should not import `SECTION_HEADING`, which is `undefined` at red (shared context: *nothing from a
  missing module drives the test*).
- **Test-writer:** in the status-dot `it.each`, set the store after the shell has rendered. The
  fake socket stays unconnected until `serverConnect()` (`test/socket.ts`), so the shell won't
  overwrite it. `useChannelSocket` sets `connecting` on mount, though (`useChannelSocket.ts:120`).
- **Code-writer:** `workspace-name` is a `<p>` today. Inside the new `<button>` it must become
  phrasing content (`<span>`).
- **Human:** assumed decisions 13, 15, 16, 20, 21, 24–27 and 31 are user-visible readings: the
  thread composer included, `bg-you/40`, Mentions no longer violet, the current workspace sending
  nothing, "Channel name", focus back on +, the form reset, Settings as a button, the dot's look,
  and other forms' errors left as they are.

## Checked and sound

- Base commit `b8a1ebb` is the parent of the branch head (`git log`), and `git worktree list` shows no sibling branches.
- jsdom 29.1.1 has no `showModal` anywhere in `lib/` (grep in the primary checkout), so dec. 10 holds.
- NavLink's `isActive` matches pathname only, with prefix matching under `/` (`chunk-KS7C4IRE.mjs:10609`), so dec. 17 holds.
- Tailwind 4.3.3 is installed and `@utility` exists. `focus-on-ink` trips none of `designSystem.test.ts`'s palette or outline scans, and `parseToken` keeps `has-[textarea:focus-visible]` as one variant.
- React portal events bubble through the React tree, so dec. 11's `stopPropagation` is needed. With it, Tab from the portalled dialog reaches the aside's handler without effect.
- Dec. 19's ordering holds: `autoFocus` runs in the commit before the parent's passive effect, and no channel screen focuses on mount (`ChannelView.tsx:66-71` only on return from a thread).
- `Profile.email` exists (`lib/auth/api.ts:28`). `useSession`, `setConnectionStatus`, `aSession`, `theme.contrast.test.ts`, `ThreadComposer.test.tsx` and `MessageItem`'s `highlighted` prop all exist.
- Both corrections to the issue hold: there are two page-object files, and D55's assumption 16 says "not on DM rows".
- The page-object analysis matches the code: `workspace-option` is used in both files, `create-channel-name` at `chat_page.py:1181`, `search()` opens the drawer at 945/956, and no step reads either error testid.
- `App.narrow` gets three tests deleted and the rest rewritten, and the Tab-wrap test still ends on Sign out. `App.designs:171`, `App.test:104` and `MentionsLink.test` are all modified.
- Workflow: 506 lines; the exemplar's sections and header are there; RED 1–5 come before GREEN 6–9, gated by the test-reviewer; *Found while building* is empty; no task commits; no 🔴 is touched; the record covers doc 08, doc 06 and D55; verification runs `lint unit` then `e2e`; the code-writer's commands (`conventions.py`, `security.sh`) are allowed by `rules.py`.
- Expected reds are plausible: a load failure only for `Dialog.test.tsx`, where every test needs the module; elsewhere an assertion or a role lookup failure. `theme.contrast`'s pass at red is declared as a guard.
