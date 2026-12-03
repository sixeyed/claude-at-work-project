# Sidebar layout as Pop draws it — implementation plan

> **For agentic workers:** this plan is executed by `scripts/deliver.sh`: the test-writer does every
> RED task, the code-writer every GREEN one. Three project rules override the superpowers skills.
> **Never commit** — every task ends with the worktree dirty. **Red first** — no production code
> until the test-reviewer has approved the failing tests. **Plans live in `docs/plans/`.**

**Goal:** The sidebar reads, top to bottom, wordmark (with a workspace menu) → Mentions, Search,
Designs → CHANNELS + → DIRECT MESSAGES + → the user panel at the foot; search lives on `/search`,
making a channel is a dialog, the ⋯ is quiet, and gh-31's four leftovers are fixed.

**Architecture:** SPA only. `ChatLayout`'s `<aside>` is recomposed from five pieces — a reshaped
`WorkspaceSwitcher` (wordmark row + `Popover` menu), a new `SidebarNav` (three rows), a CHANNELS
section holding the reshaped `CreateChannelDialog` (a **+** that opens a new shared `Dialog`),
`DirectMessageList` (avatars), and a new `UserPanel` (avatar with the status dot, name, email,
Settings, Sign out). `SearchBox` moves, logic unchanged, to the top of `SearchPage`. Focus-ring colour
becomes one custom property, `--focus-ring`, read by the one global rule and set lime on ink.

**Tech Stack:** React 19, TypeScript, React Router, TanStack Query, Zustand, Tailwind v4 · Vitest +
Testing Library + MSW (jsdom 29.1.1) · pytest-bdd + Playwright page objects.

**Issue:** `docs/plans/gh-34/00-issue.md` — read it first. This plan argues from it and does not
repeat it. The mockup `pop-chat.png` is not in the worktree; the issue's words are the spec.

**Worktree:** `/home/runner/work/claude-at-work-project/caw-gh-34`, branch `feature/gh-34`, from
`main` at `b8a1ebb`.

Paths below are relative to `src/frontend/src/` unless they start with `tests/`, `docs/` or `src/`.

## Decisions

Decided by the issue:

| # | Question | Answer |
|---|---|---|
| 1 | Does the layout change | Yes; D55's assumed decision 24 is superseded |
| 2 | What the wordmark shows | The current workspace's name, not "CollabHub" |
| 3 | Where switching lives | A menu on the wordmark, only for someone in more than one workspace |
| 4 | Where search lives | A field on `/search`; the sidebar gets a row |
| 5 | Making a channel | A dialog behind a **+** |
| 6 | The ⋯ | Always visible, quiet at rest — the e2e opacity check holds |
| 7 | Rings on ink | Lime |
| 8 | Out | The phone top bar, the Designs editor on a phone, the mockup's header buttons |

Taken in this plan — each needs the plan-reviewer's yes or no:

| # | Question | Answer | Why, and the alternative |
|---|---|---|---|
| 9 | Component split | New `components/Dialog.tsx`, `features/channels/SidebarNav.tsx`, `features/channels/UserPanel.tsx`; `WorkspaceSwitcher` keeps only the wordmark row; `CreateChannelDialog` keeps its name and props and now renders the **+** and the dialog | The issue leaves the dialog's name and API to the plan. One file per sidebar block keeps `ChatLayout` the shell. Alternative: all inline in `ChatLayout` — a 500-line file |
| 10 | How the modal dialog is built | A `createPortal` into `document.body`: backdrop, `role="dialog"` `aria-modal`, its own focus trap, focus returned on close | Native `<dialog>.showModal()` is not implemented by the installed jsdom 29.1.1 (`node_modules/jsdom/lib/jsdom/living/nodes/HTMLDialogElement-impl.js` has no `showModal`), so no Vitest test could open it. `MessageActions` already portals its menu |
| 11 | Escape closes the top layer only | The workspace menu and the dialog handle Escape in their **own** `onKeyDown` and call `stopPropagation()` | React bubbles a portal's events through the React tree, so without it the aside's `onDrawerKeyDown` (`ChatLayout.tsx:129-135`) would close the drawer on the same press |
| 12 | How rings become lime on ink | `:root { --focus-ring: var(--color-accent) }`; the global rule reads `var(--focus-ring)`; utility `focus-on-ink` (lime) on the `<aside>`, `focus-on-paper` (violet) on `Popover` and the DM picker | Paper islands inside the ink sidebar (the workspace menu, the DM picker) must stay violet, and the nearest ancestor wins by inheritance. Alternative: two descendant-selector rules — order-dependent, and breaks "one global rule" |
| 13 | One composer ring — **assumed** for the thread composer | `has-[textarea:focus-visible]:outline-*` on **both** `MessageComposer` and `ThreadComposer` | The issue says "the composer"; `ThreadComposer.tsx:87` has the same `has-[:focus-visible]` box with a Send inside, so the same double ring. Leaving it costs a second fix later |
| 14 | The quiet ⋯ | A third `IconButton` tone, `quiet`: `border-0 border-ink bg-transparent text-ink-muted hover:border-2 hover:text-ink focus-visible:border-2 aria-expanded:border-2` | `aria-expanded` is already on the trigger, so "while its menu is open" needs no new state. Size stays `size-11`. Alternative: classes on `MessageActions` only — the tone is the shared component's job (doc 08) |
| 15 | Jump-to lime — **assumed** | `bg-you/40` in place of `bg-accent/15` (`MessageItem.tsx:157`) | Full-strength lime behind body text is loud for 2 s; 40% keeps ink text far above 4.5:1. One class to change |
| 16 | The Mentions row at rest — **assumed** | A plain ink row like Search and Designs (`text-muted-on-ink`), its total still the lime pill; current-row style on `/mentions` | Req 3 styles the current row as a channel's, which contradicts gh-31's "violet, current or not". Doc 08's "plus … the Mentions entry" is removed in Task 10. Reverting is one class string and one test |
| 17 | Which route makes a row current | `NavLink`'s own rule: pathname only, so `/search?q=…` matches `/search` and `/d/x` matches `/d` | `react-router/dist/development/chunk-KS7C4IRE.mjs:10609`: `isActive = locationPathname === toPathname \|\| !end && …startsWith(toPathname) && charAt(…) === "/"` |
| 18 | The `/search` field | `SearchBox` itself, rendered first in `SearchPage` in **every** state (no query, pending, error, results), with a new `autoFocus` prop and the default ink label. **Assumed:** "focused on arrival" is read as *focused whenever the field remounts* — its `TextField` is re-keyed on every query-string change (`SearchBox.tsx:134`), so a submit, a filter chip removed, and `SearchPage`'s filter-dropping `replace` after a workspace switch on `/search` all put focus in the field (the last takes it off the wordmark button decision 20 returned it to) | Its D52 merge, lookup-again and same-search refetch rules move with it untested-again. `SearchPage` today returns early for a blank query and for pending, which would drop the field. A removed chip's button vanishes, so focus would otherwise fall to `<body>`; the field is the better landing. Alternative: focus once per arrival (a ref in `SearchPage` passing `autoFocus` on its first render only) — one ref and one test. No test pins the remount cases, so either reading passes Task 3 |
| 19 | Focus after a navigation closes the drawer | `ChatLayout` puts focus on ☰ only if focus is in the sidebar or on `<body>` when the drawer has closed | Otherwise the drawer's effect (parent) runs after `SearchPage`'s `autoFocus` (child) and takes focus to ☰ — breaking Req 4's "focused on arrival" on a phone. Every existing close still lands on ☰, because focus is in the sidebar then. Corrects doc 06 §3 (Task 10) |
| 20 | The workspace menu's semantics — **assumed** in part | Button `aria-haspopup="menu"` `aria-expanded`, named by its content (the workspace name; the `Wordmark` is `aria-hidden`); a `Popover` `role="menu"` of `role="menuitemradio"`, `aria-checked` on the current one. Opening focuses the first item; ArrowDown/ArrowUp move and wrap; Escape, a choice or a pointer-down outside closes, focus back on the button. **Choosing the current workspace closes the menu and sends nothing** (assumed) | WAI-ARIA menu button, as `MessageActions` is. Today the current one is `disabled`; a disabled item in a menu can't be reached by arrow keys. Changing the assumed part is one branch |
| 21 | The new-channel dialog — **assumed** copy | Dialog title "New channel"; the name field's label becomes **"Channel name"** (was "New channel"); "Channel visibility" kept; initial focus on the name field | The **+**'s accessible name is "New channel" (Req 5), so the title matches it, and a field labelled the same would make `getByLabelText('New channel')` ambiguous with the dialog. One string |
| 22 | Which errors go under the field | `fieldError('name')`, else a **409**'s `detail` — both through `TextField`'s `error`; anything else stays in the `create-channel-error` banner | Req 5 names "a duplicate or invalid name". Today the 409 is a banner (`CreateChannelDialog.tsx:32-34`) |
| 23 | Keeping `create-channel-name-error` and its announcement | `TextField` gains `errorTestId?: string`, put on its error `<p>`; the `<p>` also gains `role="alert"` | "No `data-testid` is renamed or removed". No test reads the id (Vitest may not, no step uses it). Today's `create-channel-name-error` is `role="alert"` (`CreateChannelDialog.tsx:88-91`); `aria-describedby` alone is heard only when the field next takes focus, and focus is already in it on submit. No other caller passes `TextField` an `error` today (Grep of `error={` in `src/frontend/src`), so the role changes nothing elsewhere. Alternative: a live region in the dialog only — a second copy of the words |
| 24 | After a create — **assumed** | The dialog closes, focus goes back to the **+**, then `onCreated` navigates and closes the drawer (on a phone the drawer then moves focus to ☰, per 19) | The issue's Escape rule: focus returns to what opened the layer. Alternative: focus the new channel's composer — one line |
| 25 | Form state across opens — **assumed** | The form is a child mounted only while open, so closing drops the typed name, the kind and any error | A reopened dialog showing an old error reads as a new failure |
| 26 | The Settings control — **assumed** | `IconButton tone="ink" label="Settings"` that calls `navigate('/settings')` and `onNavigate` — a button, as Req 7 and acceptance 5 say | A link would be the more usual role for navigation; the issue says "icon button" twice. Swapping to a `Link` is one element and one query |
| 27 | The status dot — **assumed** | A 10px circle with a 2px ink ring at the avatar's bottom-right; `bg-you` connected, `bg-muted-on-ink` connecting, `bg-danger` disconnected; the words in an `sr-only` span inside it; not focusable. It is a sibling of `Avatar`, never inside it (`Avatar` is `aria-hidden`) | The issue leaves size and position to the plan. Colours are one map |
| 28 | The user panel's landmark | `<section aria-label="Your account">`, the `<aside>`'s last child, `mt-auto` not needed because the `<nav>` is `flex-1` | Gives tests a role to scope by without a test id |
| 29 | New test ids — for the page objects | `search-link` (Search row), `workspace-menu` (the wordmark button), `create-channel-open` (the **+**). `workspace-switcher` moves to the menu | Added, none renamed or removed |
| 30 | Nav rows' size | 40px `sidebarRow(isActive, false)` rows in a `<ul>` with no gap, an icon then the label | Pop allows 40px rows in a gapless list (doc 08); the same current style as a channel by construction |
| 31 | Other forms' field errors — **assumed** | Left as they are (`ChannelHeader` rename, `DesignTitle`, Settings) | Req 5 names the create dialog only. Each is a small follow-up |
| 32 | Crossing the narrow breakpoint with the menu or dialog open — **assumed**: left alone | Nothing closes them on a `useNarrow()` change. The portalled dialog stays open and usable over a closed drawer; on close its focus return targets the **+** inside the now-`hidden` aside, so focus falls to `<body>`. The workspace menu stays open inside the hidden aside and is still open when the drawer next opens | It needs a window resized mid-dialog; nothing is lost and every control still works. Alternative: each of `WorkspaceSwitcher` and `CreateChannelDialog` calls `useNarrow()` and closes on a change — an effect each and a test each with the matchMedia stub `App.narrow.test.tsx` already uses |
| 33 | The record — **assumed** | A note on D55 (assumptions 16 and 24 superseded; follow-ups fixed), docs 06 and 08; no new register entry, no ADR | The issue's *Record in this slice* asks for exactly these |

Nothing here touches a 🔴 entry. The nearest is **D20** (React Native vs PWA): untouched — no
manifest, no service worker, the drawer is still D48's responsive web layout. **D38** (sign-out on a
network failure) is near the moved Sign out: `session.signOut` is called exactly as today.

## Corrections to the issue

- **"Three page objects in `tests/bdd/pages/`"** — there are two files, `chat_page.py` and
  `sign_in_page.py`; the three are the *changes*. The workspace change lands in both files
  (`ChatPage.switch_workspace`, `SignInPage.use_workspace`), and the + change in two `ChatPage`
  methods (`create_channel`, `sideways_tour_at_360`, which also presses Escape to close the dialog
  before `dm-new`). `tests/bdd/conftest.py:396-399`'s docstring names the old click and is updated.
  No step definition and no feature changes.
- **D55's assumption 16** ("avatars … the signed-in user (24px), not on DM rows") is superseded too,
  not only 24: Req 6 puts avatars on DM rows and Req 7 makes the user's 28px.
- **Doc 06 §3** says every close of the drawer returns focus to ☰; decision 19 narrows that.

## Test approach — recommendation to the test pair

**TDD.** No new journey (the issue says so): the existing e2e suite must pass with the page-object
changes, and every rule here is a component's, provable in Vitest by role, label and class. Layout
geometry and colour are left to the preview (doc 08 *What a test can and cannot see*).

| Behaviour | Layer | File |
|---|---|---|
| `Dialog`: portal, name, focus in, trap, Escape stops, backdrop, focus back, paper ring | Vitest | `components/Dialog.test.tsx` |
| Quiet tone; Popover's paper ring | Vitest | `components/IconButton.test.tsx`, `components/Popover.test.tsx` |
| One `--focus-ring` rule, lime/violet utilities; composer exemption moves to `has-[textarea:focus-visible]` | Vitest (reads CSS/TSX as text) | `designSystem.test.ts` |
| Req 1 order and "nothing else"; Req 3 rows, icons, current per route; Req 6 headings; Req 7 panel; Req 8 dot; Req 12 ink ring | Vitest | `features/channels/ChatLayout.sidebar.test.tsx` |
| Req 2 wordmark and menu | Vitest | `features/channels/WorkspaceSwitcher.test.tsx` |
| Req 5 dialog | Vitest | `features/channels/CreateChannelDialog.test.tsx` |
| Req 6 DM avatars; picker stays violet | Vitest | `features/channels/DirectMessageList.test.tsx` |
| Mentions row restyled | Vitest | `features/mentions/MentionsLink.test.tsx` |
| Req 4 field on `/search` | Vitest | `features/search/SearchPage.test.tsx`, `App.test.tsx` |
| Drawer paths: Escape order, Search row focus, create, switch | Vitest | `App.narrow.test.tsx` |
| Req 9, 10, 11 | Vitest | `MessageActions.test.tsx`, `MessageComposer.test.tsx`, `threads/ThreadComposer.test.tsx`, `MessageItem.test.tsx` |
| The suite still drives create, switch, search | e2e (existing journeys) | `tests/bdd/pages/chat_page.py`, `sign_in_page.py` |

**What no test covers:** the panel really sitting at the viewport's foot, every ring's computed
colour, the ⋯'s computed border, the dot's look, and the match with `pop-chat.png` — jsdom has no
layout and Vitest blanks CSS; these are acceptance checks 1, 5, 6, 7 on the preview.
`errorTestId` reaches only the BDD suite, which no step reads.

**Baseline**, from `docs/test-report.md` at `74a763c9cdd9-dirty` (gh-31's branch, squashed into
`b8a1ebb`): Lint passed; Unit (pytest unit + Vitest) 2941 passed; End-to-end 34 passed; Integration
not run. Counts below are "N or more".

## Global constraints

- **TanStack owns server state, Zustand client state (D24).** Menu and dialog open-state is component
  state; nothing about channels or workspaces is copied into a store.
- **`useNarrow()` only (D48), no `md:` variants, one element tree.** The dialog is a portal leaf; the
  aside keeps its position; nothing an ancestor of `<main>`'s content changes type.
- **Pop (doc 08):** tokens only, 2px ink outlines, no soft shadow, icons in `icons.tsx` as stroke SVG,
  no outline utility except the composers' box ring. `designSystem.test.ts` holds this.
- **Vitest queries by role, label and text — never a `data-testid`** (CLAUDE.md). Test ids are added
  for `tests/bdd` only, and live only in page objects.
- No service, API, chart, env var or OpenAPI change. Nothing under `charts/`, `.github/` or `.claude/`.

## File map

| File | Change | Responsibility | Task |
|---|---|---|---|
| `components/Dialog.test.tsx` | create | the modal | 1 |
| `components/IconButton.test.tsx` · `Popover.test.tsx` · `TextField.test.tsx` | modify | quiet tone · paper ring · error announced | 1 |
| `designSystem.test.ts` · `theme.contrast.test.ts` | modify | ring rule and scan · lime-on-ink pairs | 1 |
| `features/channels/ChatLayout.sidebar.test.tsx` | create | order, rows, headings, panel, dot, ink ring | 2 |
| `features/channels/WorkspaceSwitcher.test.tsx` | create | wordmark and menu | 2 |
| `features/channels/CreateChannelDialog.test.tsx` | rewrite | the + dialog | 2 |
| `features/channels/DirectMessageList.test.tsx` · `features/mentions/MentionsLink.test.tsx` | modify | avatars, picker ring · Mentions row | 2 |
| `features/channels/ChatLayout.test.tsx` · `ChatLayout.attachments.test.tsx` · `App.designs.test.tsx` · `App.narrow.test.tsx` | modify | switch via the menu (both shell files) · Designs' place · drawer paths | 2 |
| `features/search/SearchPage.test.tsx` · `App.test.tsx` | modify | the page's field | 3 |
| `features/channels/MessageActions.test.tsx` · `MessageComposer.test.tsx` · `MessageItem.test.tsx` · `features/threads/ThreadComposer.test.tsx` | modify | Req 9–11 | 4 |
| `tests/bdd/pages/chat_page.py` · `tests/bdd/pages/sign_in_page.py` · `tests/bdd/conftest.py` (docstring) | modify | the three page-object changes | 5 |
| `index.css` | modify | `--focus-ring`, two utilities | 6 |
| `components/icons.tsx` · `IconButton.tsx` · `Popover.tsx` · `TextField.tsx` · `Dialog.tsx` | modify ×4 · create | shared pieces | 6 |
| `features/channels/sidebarRow.ts` · `directMessages.ts` | modify | `SECTION_HEADING` · export `partnerOf` | 7 |
| `features/channels/SidebarNav.tsx` · `UserPanel.tsx` | create | rows · user panel | 7 |
| `features/channels/WorkspaceSwitcher.tsx` · `CreateChannelDialog.tsx` · `DirectMessageList.tsx` · `features/mentions/MentionsLink.tsx` · `ChatLayout.tsx` | modify | the sidebar | 7 |
| `features/search/SearchBox.tsx` · `SearchPage.tsx` | modify | field on the page | 8 |
| `features/channels/MessageActions.tsx` · `MessageComposer.tsx` · `MessageItem.tsx` · `features/threads/ThreadComposer.tsx` | modify | Req 9–11 | 9 |
| `docs/design/08-design-system.md` · `06-frontend-spa.md` · `07-open-decisions-register.md` (D55) | modify | the record | 10 |
| `docs/test-report.md` | regenerate | verification | 11 |

Deliberately unchanged: `features/search/SearchBox.test.tsx` (renders `SearchBox` on its own on any
route; its rules hold wherever the box is mounted — its docstring's "sidebar's" goes stale and Task 3
may reword it); `ChannelList.tsx` (the heading and **+** sit around it in `ChatLayout`); `Avatar.tsx`
(24 and 28 exist); the phone top bar (`ChatLayout.tsx:211-229`); every `tests/bdd/features/*.feature`
and `steps/*`. Sweep results: no `charts/` Ingress, env var, OpenAPI or migration is touched; no
sibling branch is in flight (`git worktree list` shows only `main` and this branch).

## How this plan runs

| Phase | Tasks | Who | Ends with |
|---|---|---|---|
| **RED** | 1–5 | test-writer | failing Vitest tests, each failing for the reason given; page objects rewritten (cannot run before GREEN) — **test-reviewer gate** |
| GREEN — shared | 6 | code-writer | Task 1 passes |
| GREEN — sidebar, search, messages | 7–9 | code-writer | Tasks 2–4 pass; `typecheck` clean |
| Finish | 10–11 | code-writer | the record, then `lint unit` and the whole `e2e` layer |

One RED phase: every new module a test needs is either imported by a test that needs nothing else
from it (`Dialog.test.tsx`) or reached through an existing component (`ChatLayout`, `App`), so no
test file fails to load for a neighbour's sake.

---

## Task 1: Shared pieces (RED)

**Interfaces** — produced for Task 6:

```ts
// components/Dialog.tsx
export function Dialog(props: {
  open: boolean
  title: string                                   // a visible <h2>; the dialog's accessible name
  onClose: () => void                             // Escape, a press on the backdrop, its Close button
  initialFocus?: RefObject<HTMLElement | null>    // else the first focusable inside
  children: ReactNode
}): ReactPortal | null                            // null while closed

// components/IconButton.tsx — tone?: 'paper' | 'ink' | 'quiet'
// components/TextField.tsx  — errorTestId?: string  (data-testid on the error <p>); the <p> is role="alert"
// components/Popover.tsx    — adds the class `focus-on-paper`
```

| Test (file) | Proves | Expected red |
|---|---|---|
| `Dialog.test.tsx` · `renders nothing while closed; open, a modal dialog named by its title, in document.body outside the parent's node` | portal, `aria-modal`, name | `Failed to resolve import "./Dialog"` — the whole file, every test needs it |
| · `focuses initialFocus when given, else the first control` (two renders) | focus in | same |
| · `Tab from the last control goes to the first; Shift+Tab from the first to the last` | trap | same |
| · `Escape calls onClose once and never reaches a parent's onKeyDown; another key does` | decision 11, with its positive | same |
| · `a press on the backdrop calls onClose; a press inside the card does not` | dismiss | same |
| · `closing returns focus to what had it when it opened` (an opener button, focused, then `open` true → false) | focus back | same |
| · `the card carries focus-on-paper` | violet ring wherever it is | same |
| `IconButton.test.tsx` · `quiet: borderless, shadowless and ink-muted at rest; a 2px ink border on hover, focus-visible and aria-expanded; still 44px` — classes `border-0 border-ink bg-transparent text-ink-muted hover:border-2 focus-visible:border-2 aria-expanded:border-2 size-11`, and no unprefixed `border-2`, no `shadow-*` | the tone | assertion: the class is the string `undefined` (`TONES['quiet']`); `tsc` also refuses `tone="quiet"` |
| `Popover.test.tsx` · `sets the paper focus ring` | decision 12 | assertion: no `focus-on-paper` |
| `TextField.test.tsx` · `an error is text, described and marked invalid` (modify) — add: `getByRole('alert')` is the element holding the error, and is the input's `aria-describedby` target; the existing `with no error, nothing is invalid` adds `queryByRole('alert')` is null (the guard's positive is the first test) | decision 23, finding 4 of review 1 | `Unable to find role="alert"` — the `<p>` has no role |
| `designSystem.test.ts` · `the focus ring is one global rule` (modify) — the `:focus-visible` rule holds `outline: 3px solid var(--focus-ring)` and `outline-offset: 2px`; the plain `:root` block sets `--focus-ring: var(--color-accent)`; `@utility focus-on-ink` sets `--focus-ring: var(--color-you)` and `@utility focus-on-paper` sets `var(--color-accent)` | Req 12's mechanism | assertion: the rule holds `var(--color-accent)` |
| · `no suppressed focus ring without a replacement` (modify) — the replacement ring and the exempted variant become `has-[textarea:focus-visible]:outline-3 / outline-accent / outline-offset-2` | Req 10, held source-wide | assertion: `MessageComposer.tsx` and `ThreadComposer.tsx` listed — their `has-[:focus-visible]:outline-*` tokens and their textareas' `focus-visible:outline-none` |
| `theme.contrast.test.ts` · add pairs `['you', 'ink']`, `['you', 'ink-raised']` | the lime ring clears the ink it sits on | **green at red** — a guard on tokens this change leans on, as the file's other pairs are |

## Task 2: The sidebar (RED)

**Interfaces** — Task 7 implements:

```ts
SidebarNav({ accessToken, workspaceId, onNavigate? })        // <ul> of Mentions, Search, Designs rows
UserPanel({ current: Session, onNavigate? })                  // <section aria-label="Your account">
WorkspaceSwitcher({ current, onNavigate? })                   // unchanged props; wordmark row only
CreateChannelDialog({ accessToken, workspaceId, onCreated })  // unchanged props; renders + and Dialog
export const SECTION_HEADING: string    // sidebarRow.ts — 'text-xs font-bold uppercase tracking-[0.12em] text-muted-on-ink'
export function partnerOf(channel: Channel): string           // directMessages.ts, now exported
```

Markup the tests rely on: rows are links named **Mentions** (`/^Mentions/`, the pill follows),
**Search** (`href="/search"`), **Designs** (`/d`); headings `h3` **Channels** and **Direct messages**
(uppercased by CSS); the **+** is a button named **New channel** with `aria-haspopup="dialog"`; the
panel holds the link named by the display name (`/settings`), the email as text, a button
**Settings**, and the button **Sign out** as its last control.

**`ChatLayout.sidebar.test.tsx`** (create) renders `ChatLayout` wide with `aSession({ workspaces:
[{ name: 'Analytical Engines', … }], profile: { …, email: 'ada@collabhub.example' } })`, one channel
`general` and one DM with Grace, stubbing what the shell fetches (copy the setup of
`CreateChannelDialog.test.tsx`'s shell test, adding `/api/v1/mentions/count`). The `<aside>` is
`getByRole('link', { name: 'general' }).closest('aside')`.

| Test | Proves | Expected red |
|---|---|---|
| `the sidebar holds, in document order: the wordmark row, Mentions, Search, Designs, the Channels heading and its +, the channel, the Direct messages heading, the DM, then the user panel` — each pair by `compareDocumentPosition`; the aside's first element child holds the workspace name | Req 1 | `Unable to find role="link" and name "Search"` |
| `nothing else is in it: no searchbox, textbox or combobox inside the aside; pressing + opens the channel form outside it` | Req 1 "nothing else", Req 4's "no search field" | assertion: one `searchbox` in the aside (today's `SearchBox`) |
| `the user panel is the aside's last element child` | Req 1 "pinned to the bottom" (structure) | `Unable to find role="region" and name "Your account"` |
| `Mentions, Search and Designs each start with an aria-hidden svg` | Req 3 icons | the Search link is missing |
| `it.each(['/mentions', '/search', '/search?q=launch', '/d', '/d/doc-1'])` `on %s its row is current — aria-current="page", bg-surface-sunken text-ink shadow-pop-sm — and the other two rows are not` | Req 3, all five routes | the Search link is missing (and on `/mentions`, Mentions lacks `bg-surface-sunken`) |
| `on a channel none of the three rows is current` | the neighbour | the Search link is missing |
| `Channels and Direct messages are label headings: SECTION_HEADING's classes` | Req 6 | `Unable to find role="heading" and name "Channels"` |
| `the user panel: a 28px avatar (size-7), the name linking to /settings, the email, a Settings button, and Sign out as its last control` | Req 7, Req 8 sign out | no region "Your account" |
| `Settings goes to /settings` (location) | Req 7 | no region |
| `it.each([['connecting','Connecting…'],['connected','Live'],['disconnected','Reconnecting…']])` `with the socket %s the panel reads "%s" to a screen reader: the words are sr-only, under no aria-hidden ancestor, inside an element with data-status="%s" that is neither focusable nor a button` (set through `useChatStore.getState().setConnectionStatus`) | Req 8, Paths *Reconnecting* | no region "Your account" |
| `the aside draws lime rings (focus-on-ink) and nothing between it and the user panel sets focus-on-paper` | Req 12, Req 8 × 12 | assertion: no `focus-on-ink` |

**`WorkspaceSwitcher.test.tsx`** (create). Real session store with stubs, as `ChatLayout.test.tsx`'s
`beforeEach` does (workspaces **Home** and **Away**, `auth.switchWorkspace`), rendering
`WorkspaceSwitcher` from `useSession()`'s session inside a parent `<div onKeyDown={spy}>`. For one
workspace, a plain `aSession()` (**CollabHub**).

| Test | Proves | Expected red |
|---|---|---|
| `one workspace: the name as text, no button and no menu; two workspaces: a button named "Home" with aria-haspopup="menu" and aria-expanded="false"` | Req 2, Paths *one/two* | assertion: today's **Home** is a disabled option with no `aria-haspopup` |
| `no workspace option shows until the button is pressed; then a menu lists both as menuitemradio, Home checked, Away not` | Req 2, acceptance 4 | assertion: a button named **Away** is visible before any press |
| `opening focuses the first item; ArrowDown and ArrowUp move between items and wrap` | decision 20 | `Unable to find role="menuitemradio"` |
| `choosing the current one closes the menu and sends nothing; choosing Away sends one switch request with Away's id, calls onNavigate and closes the menu` (`requests()`) | Req 2 "switches as today", decision 20, with its positive | same |
| `Escape in the menu closes it, focus back on the button, and the parent never sees it; a second Escape, on the button, reaches the parent` | Where the rules meet *Escape*, decision 11 | same |
| `a pointer-down outside closes the menu; one inside does not` | dismiss | same |
| `the menu is paper: it sits inside focus-on-paper` | Req 12 on a paper island | same |

**`CreateChannelDialog.test.tsx`** (rewrite; keep its two `describe`s). Open with
`user.click(getByRole('button', { name: 'New channel' }))`; the field is `getByLabelText('Channel name')`.

| Test | Proves | Expected red |
|---|---|---|
| `nothing of the form shows until + is pressed; then a modal dialog named "New channel" holds Channel visibility and Channel name, with the name focused` | Req 5 | `Unable to find role="button" and name "New channel"` |
| `it.each(the eight server reasons, unchanged)` `shows the server's reason for %s under the name field: aria-invalid, described by the reason; the dialog stays open; sent as typed` | Req 5 via `TextField`'s `error` | same |
| `a name already in use (409) shows under the field, not in a banner` — exactly one `alert`, and it is the field's `aria-describedby` target (decision 23) | decision 22, 23 | same |
| `any other problem (500) shows in the banner role="alert", the field valid` | decision 22's neighbour | same |
| `creating closes the dialog, calls onCreated with the new id, and focus is back on +` | Req 5, decision 24 | same |
| `asks for a private channel when one is chosen` (kept) | kind | same |
| `Escape closes it with focus on +; reopening shows an empty field and no error` (after a 409) | decision 25, Escape | same |
| shell: `creates "%s" and lands the user in it` (kept, `it.each` of three) — through **+**, label **Channel name**, and the dialog is gone after | Req 5 end to end in the shell | same |

**Modifications:**

| File · test | Change | Expected red |
|---|---|---|
| `DirectMessageList.test.tsx` · `each DM row starts with a 24px avatar of the other person, toned by their id` — the link contains an `aria-hidden` span with `size-6` and `bg-avatar-${avatarTone(partnerId)}` (the real `avatarTone`); pick partner and channel ids whose tones differ, so a build that hashes the channel id fails; the link's name is still the person's | Req 6 | no `size-6` span in the row |
| · `the new-DM picker is paper: focus-on-paper` | Req 12 | assertion |
| `MentionsLink.test.tsx` · replace `the entry is violet and its total lime…` with `at rest a plain ink row (text-muted-on-ink, no bg-accent) with a lime total; on /mentions aria-current and bg-surface-sunken text-ink shadow-pop-sm` | decision 16, Req 3 | assertion: `bg-accent` present |
| `ChatLayout.test.tsx` · both tests: open the **Home** button, then choose `menuitemradio` **Away** | Req 2 in the shell's socket tests | `Unable to find role="menuitemradio"` |
| `ChatLayout.attachments.test.tsx:115` · `clears every channel's chips and stops the upload on a workspace switch`: the same — open the **Home** button, then choose `menuitemradio` **Away**; the rest unchanged | keeps the upload rule reachable through the new switch | `Unable to find role="menuitemradio"` (today **Home** is a disabled button that opens nothing) |
| `App.designs.test.tsx:171` · `Designs sits below Search and above the Channels heading, and opens the list` | Req 1 | `Unable to find role="link" and name "Search"` |
| `App.narrow.test.tsx` · **delete** `submitting a search closes it and shows /search`, `submitting the query already on /search closes it`, `a blank search leaves it open` (the box is no longer in the drawer; blank submit stays proven in `SearchBox.test.tsx`) | — | — |
| · `picking the Search row closes it and /search's field has focus, not ☰` | Paths *phone*, decision 19 | `Unable to find role="link" and name "Search"` |
| · `/search?q=zeppelin loaded on a phone: the drawer is closed, the page's field holds zeppelin and has focus` | Paths *loaded directly* | no visible searchbox (today's is in the hidden aside) |
| · `picking a search result opens the channel with the drawer still closed` — typing in the page's field on `/search` instead | kept rule | same |
| · `switching workspace from the wordmark menu closes it` — `within(dialog)`: button **Home**, then `menuitemradio` **Away**; the shell reconciled, as now | Req 2 × drawer | no `menuitemradio` |
| · `Escape closes the workspace menu, focus on its button, drawer open; a second Escape closes the drawer, focus on ☰` | Where the rules meet | same |
| · `creating a channel from + closes the dialog and the drawer, opens the channel, focus on ☰` | Req 5 × drawer | no button **New channel** |
| · `a refused create keeps the dialog and the drawer open, the reason under the field` | Req 5 × drawer | same |
| · `Escape closes the new-channel dialog, focus on +, drawer open; a second Escape closes the drawer` | Where the rules meet | same |
| · `typing in the dialog or opening the new-DM list leaves the drawer open` (modify the existing) | kept rule | same |

`Tab and Shift+Tab wrap inside it` stays as it is: Sign out is still the last control.

## Task 3: Search on its page (RED)

`SearchPage.test.tsx` (`renderPage` as it is; `field = getByRole('searchbox', { name: 'Search messages' })`):

| Test | Proves | Expected red |
|---|---|---|
| `the page has its own field, filled from ?q= and focused` (route `/search?q=launch`) | Req 4 | `Unable to find role="searchbox"` |
| `with no query the field is empty and focused, and the page says how to search` | Req 4, the Search row's landing | same |
| `the field stays while the search is pending and after it fails` (held response; then a 503) | decision 18 | same |
| `submitting from the page keeps the URL's filters` — `/search?q=launch&from=user-grace`, clear, type `rocket{Enter}` → `q=rocket` and `from=user-grace` (D52) | Req 4 "as the sidebar box does today" | same |
| `its label is ink on paper` — the `<label>` has `text-ink`, not `text-muted-on-ink` | contrast on paper | same |

`App.test.tsx` · `shows search results on /search for a signed-in user` (modify): after the result,
checked in this order — the **Search** row has `aria-current="page"`; the page's searchbox holds
`zeppelin` and is focused; the `<aside>` holds no searchbox (Where the rules meet *Req 3 and Req 4*).
Expected red: `Unable to find role="link" and name "Search"`.

## Task 4: The message pieces (RED)

| File · test | Proves | Expected red |
|---|---|---|
| `MessageActions.test.tsx` · `"⋯" is quiet at rest — border-0, bg-transparent, text-ink-muted — outlined on hover, focus-visible and aria-expanded, never opacity-0 or invisible, and still size-11` | Req 9, Where the rules meet *Req 9 × e2e*, Paths *touch* | assertion: `border-2` paper tone |
| `MessageComposer.test.tsx` · `draws the ring on the composer's box…` (modify): the box has `has-[textarea:focus-visible]:outline-3`, `…:outline-accent`, `…:outline-offset-2` and none of `has-[:focus-visible]:outline-*`; the attach and Send buttons set no outline class | Req 10 | assertion: `has-[textarea:focus-visible]:outline-3` missing |
| `ThreadComposer.test.tsx` · `draws its ring for the textarea's focus only` — the same, nearest `rounded-2xl` ancestor of `textbox` | decision 13 | same |
| `MessageItem.test.tsx` · `a message jumped to is lime, not violet; one not jumped to is neither` — render `highlighted` true then false: a class matching `/^bg-you(\/\d+)?$/`, none matching `/^bg-accent/` | Req 11 | assertion: `bg-accent/15` present |

## Task 5: The page objects (RED)

The three changes, and nothing else; `data-testid` only, in page objects:

1. **+ before the channel form.** `ChatPage.create_channel`: after `_ensure_drawer_open()`,
   `self._press(get_by_test_id("create-channel-open"))`, then the fields as now.
   `sideways_tour_at_360`: press `create-channel-open` before filling `create-channel-name`, record
   `"drawer"` with the dialog open, then `self.page.keyboard.press("Escape")` and
   `expect(get_by_test_id("create-channel-name")).to_have_count(0)` before pressing `dm-new` — the
   dialog is modal, and Escape must close it alone (the drawer stays open for `dm-new`).
2. **The wordmark before a `workspace-option`.** `ChatPage.switch_workspace` and
   `SignInPage.use_workspace`: press `workspace-menu`, then the option as now. Update
   `conftest.py:396-399`'s docstring to say the sign-in opens the wordmark menu in the drawer.
3. **`/search` before `search-box`.** `ChatPage.search`: `_ensure_drawer_open()`, press `search-link`,
   `expect(box).to_be_focused()`, fill, Enter. The retry loop drops both `_ensure_drawer_open()` calls
   — the box is on the page now, and an open drawer makes `<main>` inert.

Expected red: `uv run pytest tests/bdd --collect-only -q` still collects every scenario (no step or
feature changes). Run under e2e before Task 7, they would time out on `create-channel-open`,
`workspace-menu` and `search-link`. They first run in Task 11.

## Task 6: Shared pieces (GREEN)

```css
/* index.css — the ring's colour is one inherited property; the nearest surface sets it. */
:root { /* …existing… */ --focus-ring: var(--color-accent); }
@utility focus-on-ink { --focus-ring: var(--color-you); }
@utility focus-on-paper { --focus-ring: var(--color-accent); }
@layer base {
  :focus-visible { outline: 3px solid var(--focus-ring); outline-offset: 2px; }
}
```

- [ ] `index.css` as above; update its "one focus ring" comment.
- [ ] `icons.tsx`: `MentionIcon`, `SearchIcon`, `DesignsIcon`, `SettingsIcon`, `ChevronDownIcon`,
  `CheckIcon` — stroke paths in the existing `Icon` wrapper, no glyphs.
- [ ] `IconButton` `quiet` tone (decision 14); `Popover` adds `focus-on-paper`; `TextField`
  `errorTestId` and `role="alert"` on its error `<p>` (decision 23).
- [ ] `Dialog.tsx` to Task 1's interface: portal into `document.body`; a backdrop `div`
  (`fixed inset-0 z-40 bg-ink/40`) whose `pointerdown` on itself calls `onClose`; the card
  `fixed z-50`, `rounded-xl border-2 border-ink bg-surface shadow-pop-lg focus-on-paper`, `role="dialog"
  aria-modal="true" aria-labelledby={headingId}`, a `CloseIcon` `IconButton` "Close"; record
  `document.activeElement` when `open` turns true and focus it again when it turns false or unmounts;
  `onKeyDown`: Escape → `preventDefault`, `stopPropagation`, `onClose`; Tab wraps at the ends.
- [ ] Task 1 passes; `npm --prefix src/frontend run typecheck` clean so far. Leave uncommitted.

## Task 7: The sidebar (GREEN)

The aside, top to bottom (wide; `drawer-close` first when shown):

```tsx
<aside … className={`… focus-on-ink`}>               {/* lime rings on ink — decision 12 */}
  <WorkspaceSwitcher current={current} onNavigate={closeDrawer} />
  <nav className="flex-1 overflow-y-auto">
    <SidebarNav … onNavigate={closeDrawer} />
    <section aria-labelledby={channelsId}>            {/* h3 "Channels" + CreateChannelDialog, then ChannelList */}
    <DirectMessageList … />
  </nav>
  <UserPanel current={current} onNavigate={closeDrawer} />   {/* last child */}
</aside>
```

- [ ] `sidebarRow.ts`: `SECTION_HEADING`; `DirectMessageList`'s heading uses it.
- [ ] `SidebarNav`: a gapless `<ul>`; `MentionsLink` (row style from `sidebarRow(isActive, false)`,
  `MentionIcon`, its pill and `mentions-link`/`data-count` unchanged), Search `NavLink to="/search"`
  `data-testid="search-link"`, Designs `NavLink to="/d"` `data-testid="designs-link"`; each
  `onClick={onNavigate}`. The Designs link leaves `ChatLayout`.
- [ ] `WorkspaceSwitcher` per decision 20: one workspace → `Wordmark` + `workspace-name` in a `div`;
  more → the same inside a `button` (`data-testid="workspace-menu"`, `ChevronDownIcon`), and when
  open a `Popover role="menu" data-testid="workspace-switcher"` absolutely below it of
  `menuitemradio` buttons keeping `data-testid="workspace-option"` and `data-workspace-name`, a
  `CheckIcon` on the checked one. Outside-press listener on `document` (`pointerdown`, capture), as
  `MessageActions.tsx:137-153`. The user panel leaves this file.
- [ ] `CreateChannelDialog`: an ink `IconButton` "New channel", `aria-haspopup="dialog"`,
  `data-testid="create-channel-open"`, `PlusIcon`; `Dialog title="New channel"`, `initialFocus` the
  name field; an inner form component mounted only while open (decision 25) with the existing test
  ids, `TextField label="Channel name" error={nameError} errorTestId="create-channel-name-error"`,
  `nameError = fieldError('name') ?? (status === 409 ? message : undefined)`, the banner for the
  rest; on success close, then `onCreated(id)`.
- [ ] `DirectMessageList`: `Avatar userId={partnerOf(dm)} name={label} size={24}` first in each row;
  the picker `ul` gains `focus-on-paper`.
- [ ] `UserPanel` (decisions 26–28): `bg-ink-raised`, the 28px `Avatar` with the dot beside it in a
  `relative` wrapper — `<span data-testid="connection-status" data-status data-joined-channel>`
  (both attributes exactly as `ChatLayout.tsx:333-340` sets them) holding `<span className="sr-only">`
  the words; `current-user` link; the email `text-xs text-muted-on-ink truncate`; Settings
  `IconButton`; Sign out a plain row button keeping `sign-out`, last. `STATUS_LABEL` moves here.
- [ ] `ChatLayout`: compose as above; drop the `SearchBox` import; the `[shown]` effect's close
  branch focuses ☰ only when `document.activeElement` is `document.body` or inside `sidebar.current`
  (decision 19).
- [ ] Task 2 passes. Leave uncommitted.

## Task 8: Search on its page (GREEN)

- [ ] `SearchBox`: `autoFocus?: boolean` passed to the `TextField`; drop `labelClassName` (ink by
  default); docstring: the box is `/search`'s, not the sidebar's.
- [ ] `SearchPage`: render `<SearchBox accessToken workspaceId autoFocus />` above every branch
  (blank, pending, failed, results), the existing branches below it.
- [ ] Task 3 passes; `SearchBox.test.tsx` still passes untouched. Leave uncommitted.

## Task 9: The message pieces (GREEN)

- [ ] `MessageActions`: the trigger takes `tone="quiet"`.
- [ ] `MessageComposer.tsx:191` and `ThreadComposer.tsx:87`: `has-[:focus-visible]:` →
  `has-[textarea:focus-visible]:` on all three classes; update both comments.
- [ ] `MessageItem.tsx:157`: `bg-accent/15` → `bg-you/40`.
- [ ] Task 4 and `designSystem.test.ts` pass; `typecheck` clean. Leave uncommitted.

## Task 10: The record

- [ ] **Doc 08:** Principles — "Every focusable thing shows one focus ring: 3px, offset 2px — violet on
  paper and card, lime on ink"; violet's list drops the Mentions entry. *The focus ring* — the
  `--focus-ring` property, `focus-on-ink`/`focus-on-paper`, the composers' `has-[textarea:focus-visible]`.
  Components — `IconButton`'s `quiet` tone, `Dialog`, the six new icons. A new **The sidebar**
  section: Req 1's order, the wordmark menu, the 40px rows and current-row style, the user panel and
  its dot, the quiet ⋯, jump-to lime.
- [ ] **Doc 06:** §3 tree's `/components` line adds `Dialog`; §3 *The drawer* — the `onNavigate`
  list (no search box; the nav rows, the user panel, the wordmark menu, `CreateChannelDialog`'s
  `onCreated`), Escape closes the top layer first, and decision 19's focus rule; §5.4 *The box* —
  it is at the top of `/search`, focused on arrival, the sidebar has a **Search** row; *Workspace
  switching* — from the wordmark's menu, shown only with more than one workspace.
- [ ] **Register D55:** in *Built against it*, assumptions **16** and **24** superseded by gh-34
  (avatars on DM rows, the signed-in user at 28px; the new order); gh-31's follow-ups fixed here
  (composer ring, jump-to lime, the create dialog's field errors, lime rings on ink); the new files.
- [ ] Sweep: Grep `docs/design` and `src/frontend/src` for `sidebar's search`, `search box is the
  first`, `WorkspaceSwitcher`, `bg-accent/15`, `has-\[:focus-visible\]` and fix what still describes
  the old layout. Leave uncommitted.

## Task 11: Verification

- [ ] `scripts/test.sh lint unit`, then `scripts/test.sh e2e` — the whole layer once, because the page
  objects and everything they drive changed. Green, Unit at or above 2941, e2e at or above 34.
  `-- -k <name>` only to iterate on a failure.
- [ ] `python3 .claude/hooks/checks/conventions.py` over the changed Python (the page objects), and
  `.claude/hooks/security.sh`.
- [ ] Look at the e2e run's failures first for the three page-object paths: the dialog over the
  drawer on a phone, the menu inside the drawer at sign-in (`ada_phone_context`), and the search on
  `/search` with `<main>` no longer inert. A failure there is a finding: fix it with a test, and
  record it below.
- [ ] Fill in *Found while building*. Leave the worktree dirty and report.

## Found while building

Code-writer, round 1:

- **`SearchBox.test.tsx` (two tests) can't pass** — decision 18 puts the box inside `SearchPage`, so the
  tests that render `SearchBox` beside `SearchPage` find two searchboxes. The plan's "still passes
  untouched" was wrong. Sent back to the test-writer (`reviews/code-writer-sendback-2.md`); no code
  change. Pinned by those two tests once fixed. Round-trip done: the test pair rendered only `SearchPage`
  in those tests; the whole suite is now 1299 passed.
- **`DirectMessageList` row markup:** the avatar is the link's *first element child*, with the label a
  `flex-1 truncate` span after it, not a wrapper span around both (the red report's *For the code-writer*).
- **`Dialog`'s backdrop is a sibling of the card**, not its parent, so a press on the card never reaches it;
  the card has `tabIndex={-1}` so it can hold focus when it has no control. No test pins either.
- **`WorkspaceSwitcher`:** Tab inside the open menu closes it and puts focus on the button (the plan names
  arrows, Escape, a choice and a press outside only). No test.
- **`ChatLayout`'s ☰ rule (decision 19)** is in the `[shown]` effect: focus goes to ☰ only when it is on
  `<body>` or in the sidebar. Pinned by `App.narrow.test.tsx` "picking the Search row…".
- The first `scripts/test.sh lint unit` showed 3 failures; one passed on rerun (flaky, unidentified).
- The e2e layer's first run was green: the three page-object paths (dialog over the drawer, menu at
  sign-in, search with `<main>` not inert) all worked with no code change.

## Not in this plan

- The phone top bar, the Designs editor on a phone, the mockup's header buttons (issue).
- Field errors in `ChannelHeader`'s rename, `DesignTitle` and Settings through `TextField` (decision 31).
- Any token change; the dark theme.

## Self-review

- **Issue coverage:** Req 1 → Tasks 2, 7 (`ChatLayout.sidebar` order, nothing else, last child;
  `App.designs`); Req 2 → 2, 7 (`WorkspaceSwitcher.test`, `ChatLayout.test`, `App.narrow`); Req 3 →
  2, 7 (icons, five routes, the channel neighbour, `MentionsLink.test`); Req 4 → 3, 8 (`SearchPage`,
  `App.test`, `App.narrow` load-directly); Req 5 → 2, 6, 7 (`CreateChannelDialog.test`, `Dialog.test`,
  `App.narrow`); Req 6 → 2, 7 (headings, DM avatar); Req 7 → 2, 7 (panel, Settings); Req 8 → 2, 7
  (Sign out last, the dot per status); Req 9 → 1, 4, 6, 9; Req 10 → 1, 4, 9; Req 11 → 4, 9; Req 12
  → 1, 2, 6, 7.
- **Where the rules meet:** Escape order → `App.narrow` ×2, `WorkspaceSwitcher.test`, `Dialog.test`;
  create on a phone → `App.narrow`; Search current + focused → `App.test`, `App.narrow`; the dot not
  focusable, panel lime → `ChatLayout.sidebar`; ⋯ never hidden → `MessageActions.test` and the e2e
  `_EFFECTIVELY_OPAQUE` unchanged; jump-to lime → `MessageItem.test`.
- **Paths:** wide → `ChatLayout.sidebar`; phone drawer → `App.narrow`; top bar unchanged → existing
  `App.narrow` tests; `/search?q=x` loaded → `App.test`, `App.narrow`; one/two workspaces →
  `WorkspaceSwitcher.test`; reconnecting → the dot `it.each`; keyboard → the wrap test, the menu and
  dialog keyboard tests; touch → `MessageActions.test` and the e2e opacity probe.
- **Assumptions in the issue, checked:** `Popover` serves the menu (it passes `role` and handlers
  through, `Popover.tsx:8-9`); `session.changeWorkspace` is called exactly as today; the email is on
  `Profile` (`lib/auth/api.ts:26-31`); only the three page-object paths read the sidebar's controls
  (Grep of `tests/bdd` for every sidebar test id).
- **Names:** `create-channel-open`, `workspace-menu`, `search-link` — the same in Tasks 5 and 7;
  `focus-on-ink`/`focus-on-paper` and `--focus-ring` the same in Tasks 1, 6, 10; "Channel name" in
  Tasks 2 and 7.
- **Known ripple:** every existing test the change breaks is rewritten in Tasks 1–4 (RED):
  `designSystem`, `IconButton`, `TextField`, `MentionsLink`, `CreateChannelDialog`, `ChatLayout`,
  `ChatLayout.attachments`, `App.designs`, `App.narrow` (three deleted, seven changed or added),
  `App.test`, `MessageComposer`. Grep of `*.test.tsx` for `name: 'Away'`: the other files that
  switch workspace (`App.settings`, `App.designs`, `session.test`) call `session.changeWorkspace`
  directly and are unaffected.

## Review responses

Round 1 (`reviews/plan-reviewer-1.md`):

1. **Fixed.** `ChatLayout.attachments.test.tsx:115` added to the file map, Task 2's modifications
   (open **Home**, choose `menuitemradio` **Away**, red `Unable to find role="menuitemradio"`) and
   *Known ripple*.
2. **Fixed.** Decision 18 now records the reading, **assumed**: the field takes focus on every
   remount (submit, chip removed, workspace switch on `/search`), with the focus-once alternative
   and its cost; no test pins the remount cases.
3. **Fixed.** New decision 32, **assumed**: crossing the breakpoint with the menu or dialog open is
   left alone, with what a user sees and the cost of closing both on a `useNarrow()` change. The
   record became 33.
4. **Fixed.** Decision 23: `TextField`'s error `<p>` gains `role="alert"` (no other caller passes
   `error` today); a `TextField.test.tsx` modification in Task 1 proves it, and Task 6 builds it.
