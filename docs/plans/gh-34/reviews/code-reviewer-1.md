# Code review — gh-34, round 1: approved

The build does what the plan says, task by task and decision by decision. The whole Vitest suite
(1299), typecheck, lint and the build are green as I ran them. The e2e evidence shows 34 of 34 on
code unchanged since that run, and the record says what the code does. I found two minor findings
and no critical or major one. Three mutants survived; for each, the real code is right on reading or
by a passing probe.

## Expectations

These were written from the issue, the plan, the red report, the earlier reviews and the pre-build
code. One caveat: I looked up "the code before the writer" with `git show 4d51564:`, and that
commit already holds the code-writer's first pass, from before its send-back. So I read the
writer's `ChatLayout`, `WorkspaceSwitcher`, `CreateChannelDialog` and `SearchBox`, plus the diff of
the shared pieces and `SearchPage`, before writing this. The true pre-build tree is `50b60ba`. This
section still records what I set out to check, not what that code told me.

**Task 6: shared pieces.**
- *No test pins:* the `index.css` comment update; that `Dialog`'s backdrop is not an ancestor of
  the card; `Close` is an `IconButton`; focus goes back on **unmount** as well as on `open → false`;
  `preventDefault` on Escape; the six icons are stroke SVGs in the `Icon` wrapper.
- *Takes for granted:* that React bubbles a portal's synthetic events up the React tree, so the
  dialog's Escape `stopPropagation` keeps it from reaching the aside's `onDrawerKeyDown`. I also
  expect a Tab inside the portalled dialog to bubble to `onDrawerKeyDown`, which should do nothing
  there because `activeElement` is never the aside's first or last control.
- *Could go wrong:* the focus-return target is recorded on every render rather than at `open`
  turning true, so the dialog's own field gets recorded. Too little: focus is never returned, or
  it lands on `<body>`. Too much: the trap swallows Tab even when it is not at an end. A plausible
  wrong build is a backdrop that wraps the card, so a press inside the card closes the dialog;
  `Dialog.test` covers that.

**Task 7: the sidebar.**
- *No test pins:* `bg-ink-raised` on the panel; the email in `text-xs text-muted-on-ink truncate`;
  the dot's colour per status and its size and position; `data-joined-channel` kept on the dot (the
  e2e live-delivery scenarios wait on it); `CheckIcon` on the checked item; `ChevronDownIcon`; the
  Designs link leaving `ChatLayout`; `onClick={onNavigate}` on every row; Settings calling
  `onNavigate`; Sign out calling `session.signOut()` exactly as before (D38); `create-channel-open`,
  `workspace-menu`, `search-link` and `workspace-switcher` as test ids (only e2e reads them).
- *Takes for granted:*
  - `session.changeWorkspace` is safe from a menu item.
  - `profile.email` exists.
  - The drawer's `[shown]` effect runs after the child's `autoFocus`. That holds in one commit. If
    React Router's navigate commits in a transition after `closeDrawer`, ☰ takes focus first and the
    field takes it back.
  - The workspace menu and the DM picker are DOM descendants of the aside, so `focus-on-paper`
    must be set on them.
- *Could go wrong:*
  - Decision 19's narrowed rule leaves focus stranded when a close finds it neither in the sidebar
    nor on body. For example, in the portalled dialog: is the focus return to **+** done before or
    after `closeDrawer`?
  - The menu's outside-press listener is not removed on close or unmount.
  - A choice of the current workspace still sends a switch request.
  - Escape in the menu reaches the drawer.
  - The menu stays open after a switch and lists the new workspace's state.
  - The 409's `detail` appears both under the field and in the banner.
  - A `mutate` `onSuccess` fires after the dialog has been closed mid-request (the form is
    unmounted, so it should not).
- *Plausible wrong builds:* the DM avatar hashed from the channel id (caught); the status words
  `aria-hidden` (caught); `data-joined-channel` dropped (e2e only).

**Task 8: search on its page.**
- *No test pins:* the field staying mounted (not remounted) across the pending → results → failed
  branches. If each branch nests the box differently, a result arriving remounts it, and the
  user's half-typed text and focus are lost on every refetch.
- *Takes for granted:* `SearchBox`'s `key` remount is the only remount.
- *Could go wrong:* an early return in `SearchPage` with no box (no workspace, the warnings
  path). The narrow drawer's Search row has to leave focus on the field.

**Task 9: the message pieces.**
- *No test pins:* `hover:text-ink` on the quiet tone; the comments on both composers.
- *Could go wrong:* a wrong build leaves the attach and Send buttons with an outline class, or
  uses `bg-you` at full strength. Tests catch both.

**Decisions 12 and 14:** `focus-on-paper` on every paper island inside the aside (the `Popover`,
the DM picker), and `aria-expanded:border-2` being a real Tailwind v4 variant.

**Record (Task 10):** doc 08 needs the lime/violet principle, `--focus-ring`, the quiet tone,
`Dialog`, the icons and a sidebar section. Doc 06 needs §3's `onNavigate` list, the Escape order,
decision 19's ☰ rule, §5.4's box on `/search`, and workspace switching from the wordmark. D55 needs
16 and 24 marked superseded and the follow-ups listed. The sweep must leave no "search box is the
first" / `bg-accent/15` / `has-[:focus-visible]` text behind.

## What ran

- **Vitest, whole suite** (`npm --prefix src/frontend test`): 116 files, **1299 passed**, 0 failed.
- **Typecheck, lint, build** (`run typecheck`, `run lint`, `run build`): clean. The build prints
  only the usual chunk-size warning.
- **Convention checks** (`conventions.py`) over the eight new or rewritten `.tsx` files: no
  findings.
- **Nothing else changed:** `git diff --stat 50b60ba HEAD -- tests/ .github .claude charts
  src/services` is empty. The only test file changed since the approved red,
  `SearchBox.test.tsx`, is the test pair's send-back fix, gated in `test-reviewer-2`.
- **`scripts/test.sh` evidence:**
  - `docs/test-report.md` shows Lint and Unit (2992) passed at `4d5156473f6b`;
    `git diff --name-only 4d51564 HEAD` lists only plan-dir files and the report.
  - End-to-end shows 34 passed at `50b60bafe051-dirty`. `build/test-results/e2e.xml`:
    `tests="34" failures="0" errors="0"`, timestamp 10:58. The tree it ran on was committed as
    `708d293` at 11:01. `git diff --name-only 708d293 HEAD` shows no SPA source or `tests/bdd`
    file, only `SearchBox.test.tsx`, which is not an e2e input. So the e2e result stands for
    this code.
- **Mutants and probes** (all in `build/sketch/`, now cleaned):

| # | File · change | Tests run | Result |
|---|---|---|---|
| 1 | `ChatLayout.tsx` · decision 19's guard removed (☰ always takes focus on close) | `App.narrow` | **survived** (37/37) |
| 2 | `UserPanel.tsx` · Settings button no longer calls `onNavigate` | `App.narrow`, `ChatLayout.sidebar` | **survived** (54/54) |
| P1 | probe in `App.narrow`: on a phone, Settings closes the drawer, lands on `/settings`, ☰ focused | real code | passed |
| P2 | probe in `SearchPage.test`: text typed into the field while a search is held, and its focus, survive the results arriving (same element) | real code | passed |
| 3 | `SearchPage.tsx` · the pending branch wraps the box in `<section>` (remounts on results) | `SearchPage`, `SearchBox`, `App` | caught by `submitting from the page keeps the URL's filters` (and P2) |
| 4 | `ChatLayout.tsx` · `focus-on-ink` dropped from the narrow (drawer) branch only | `App.narrow`, `ChatLayout.sidebar` | **survived** (55/55) |
| 5 | `WorkspaceSwitcher.tsx` · Tab in the menu no longer closes it | `WorkspaceSwitcher`, `App.narrow`, `ChatLayout` | survived. This is a recorded departure with "no test" |
| 6 | `WorkspaceSwitcher.tsx` · choosing the current workspace sends a switch | `WorkspaceSwitcher` | caught |
| 7 | `Dialog.tsx` · Escape no longer `stopPropagation` | `App.narrow`, `CreateChannelDialog` | caught by two shell tests (Escape order; typing leaves the drawer open) |

## Conformance

| Plan task or decision | Code | Outcome |
|---|---|---|
| 6 · `index.css` `--focus-ring`, two utilities, the rule, comment | `index.css:65-93` | as planned |
| 6 · six icons; quiet tone; `Popover` paper; `TextField` `errorTestId` + `role="alert"` | `icons.tsx`, `IconButton.tsx`, `Popover.tsx`, `TextField.tsx` | as planned |
| 6 · `Dialog`: portal, backdrop `fixed inset-0 z-40 bg-ink/40`, card classes, `aria-modal`, `aria-labelledby`, Close, focus in/back (recorded at open, returned on close and unmount), Escape prevent+stop, Tab wrap | `Dialog.tsx` | as planned. The backdrop is a sibling and the card has `tabIndex=-1`; both are recorded departures |
| 7 · `SECTION_HEADING`, `partnerOf` exported | `sidebarRow.ts`, `directMessages.ts` | as planned |
| 7 · `SidebarNav`: gapless `<ul>`, three `sidebarRow` rows, icons, test ids, `onNavigate` | `SidebarNav.tsx`, `MentionsLink.tsx` | as planned |
| 7 · `WorkspaceSwitcher` per decision 20 (one workspace: text; more: menu button, `menuitemradio`, `CheckIcon`, capture `pointerdown`, current sends nothing) | `WorkspaceSwitcher.tsx` | as planned; Tab closes the menu (recorded departure) |
| 7 · `CreateChannelDialog`: ink **+**, `aria-haspopup`, `create-channel-open`, `Dialog`, `initialFocus`, form mounted only while open, "Channel name", 409 → field, banner for the rest, close then `onCreated` | `CreateChannelDialog.tsx` | as planned |
| 7 · DM avatar of the partner; picker `focus-on-paper` | `DirectMessageList.tsx:96,128` | as planned (the avatar is the link's first child, a recorded departure) |
| 7 · `UserPanel` (decisions 26–28): `bg-ink-raised`, 28px avatar + dot with `data-status`/`data-joined-channel`, `sr-only` words, name link, email, Settings, Sign out last | `UserPanel.tsx` | as planned |
| 7 · `ChatLayout` composition, `focus-on-ink`, decision 19 guard | `ChatLayout.tsx:98-111,251-308` | as planned |
| 8 · `SearchBox` `autoFocus`, ink label, docstring; `SearchPage` box in every branch | `SearchBox.tsx`, `SearchPage.tsx:77-136` | as planned |
| 9 · quiet ⋯; `has-[textarea:focus-visible]` ×2 with comments; `bg-you/40` | `MessageActions.tsx:243`, both composers, `MessageItem.tsx:157` | as planned |
| 10 · docs 06, 08, D55; sweep | the three docs | as planned (see finding 1 for one stale comment in code) |
| 11 · `lint unit`, whole `e2e`, security hook, *Found while building* | `docs/test-report.md`, plan | as planned |

## Findings

### 1. `SearchBox`'s `onNavigate` is now dead, and its comment says the drawer uses it — minor
**Where:** `src/frontend/src/features/search/SearchBox.tsx:49-55,114`. **Checked:** I read the
file and grepped for callers. `SearchPage` is the only one, and it passes no `onNavigate`.
The prop's comment still says "the narrow shell closes its drawer either way". No caller has
passed it since the box left the sidebar. The fix is either to drop the prop and its call, or to
reword the comment as "for a host that must react to a submit". This is the Task 10 sweep's kind of
staleness.

### 2. The name link in the user panel lost its 40px target — minor
**Where:** `UserPanel.tsx:63-70`. **Checked:** read against `git show
50b60ba:…/WorkspaceSwitcher.tsx`. Before, the link was `flex min-h-10 items-center`. Now it is
`block truncate text-sm`, about 20px tall. Doc 08's principle is "Everything you click or tap is at
least 44px tall", with 40px allowed for list rows. This is not major, because the Settings icon
button beside it (44px) goes to the same place. On a phone, though, the name is now a small target
for a common tap. The fix is one class (`min-h-10` or `min-h-11` with the email kept below), or
recording it as an exception.

## Unpinned

- **Decision 19's guard (mutant 1).** With the guard removed, `App.narrow`'s "picking the Search
  row…" still passes. In this harness the drawer's `[shown]` effect does not run after the field's
  `autoFocus`, as the plan assumed. The field mounts after ☰ has already taken focus, and takes it
  back. So the guard is not what keeps focus on `/search`'s field, and no test reaches it. On
  reading it is harmless: with the drawer open, `<main>` and the top bar are inert. The only focus
  outside the sidebar is the portalled dialog, and its close returns focus first. If a future
  change makes the guard wrong, nothing will say so.
- **Settings closes the drawer (mutant 2).** No approved test covers it. Probe P1 passes on the
  real code.
- **Lime rings in the drawer (mutant 4).** Only the wide `<aside>`'s `focus-on-ink` is tested. The
  narrow class string carries it too (`ChatLayout.tsx:254`), which I read.
- **Tab closes the workspace menu (mutant 5).** This is a recorded departure with no test. jsdom
  performs no default Tab move, so only the preview shows where focus goes next.
- **The `/search` field survives a result arriving.** It is pinned indirectly by mutant 3's catch,
  and directly by probe P2, which is not in the suite.
- **Styling no test sees:** the panel's `bg-ink-raised`, the email's classes, the dot's colours and
  position, `hover:text-ink` on the quiet tone, and `CheckIcon`/`ChevronDownIcon`, all of which I
  read. `data-joined-channel` is read only by the e2e suite, which passed.

## Left for the human

- **Finding 1:** drop `SearchBox`'s `onNavigate`, or reword its comment so it no longer names
  the drawer.
- **Finding 2:** give the user panel's name link a 40–44px target, or accept the Settings button
  as the large target and say so in doc 08.
- **On the preview:**
  - On a wide screen with many channels, check the user panel stays at the viewport's foot. The
    wide grid has no explicit rows, so a long channel list could grow the row instead of
    scrolling `nav`. This is unverified, since jsdom has no layout, and acceptance check 5 uses
    Alan's short list.
  - Lime rings in the drawer at 360px.
  - The workspace menu overlapping the nav.
  - The quiet ⋯ on touch.
- **A process note:** I read four of the writer's files before writing *Expectations* (see its
  caveat), because `4d51564` already held the first code pass.
- **The plan's assumed decisions** for a person to confirm: 13, 15, 16, 18, 20, 21, 24–27, 31–33.

## Checked and sound

- Escape order at both layers: the menu and the dialog stop the key, and the next press reaches
  the drawer (mutant 7 caught, and `WorkspaceSwitcher.test`).
- Choosing the current workspace sends nothing (mutant 6 caught). Another choice calls
  `session.changeWorkspace` exactly as before and closes the drawer.
- The 409 shows under the field only; other problems go to the banner. The form unmounts on
  close, so no `onCreated` fires after an Escape mid-request (TanStack drops `mutate`'s callbacks
  once the observer unmounts). The submit button is disabled while pending.
- `Dialog` records the opener once, at open, and returns focus on close and on unmount. Its
  layout effect depends on `[open, initialFocus]` with a stable ref.
- The menu's outside listener is added only while open and removed in cleanup (capture,
  `pointerdown`).
- `SearchPage` returns a `div` with the box first in every branch, so the box is never remounted
  by a state change (P2, mutant 3).
- No server state was copied into Zustand (D24); no `md:`; no `data-testid` read in Vitest; no
  test, helper, page object, chart, CI or service file was touched by the code stage.
- The record: doc 08's principle, focus ring, components and sidebar sections, and doc 06's drawer
  paragraph (decision 19, Escape order, `onNavigate` list), workspace switching and §5.4, all
  match the code. D55 marks 16 and 24 superseded and lists the follow-ups and new files. The
  sweep's Grep finds the old phrases only in test files.
- *Found while building* lists every departure I found, each with its test or "no test".
