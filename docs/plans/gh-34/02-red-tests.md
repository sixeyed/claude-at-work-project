# Red tests — gh-34, round 1

TDD, Vitest only, plus the three BDD page-object edits. 21 Vitest files written or changed: 74 tests
fail as planned, and `Dialog.test.tsx` (7 tests) fails to load because `./Dialog` doesn't exist, which
is right for it — every test in it needs the module. 191 tests in those files pass: the untouched
existing ones, and the two `theme.contrast` pairs that are green by design (below). The page objects can't run before
GREEN; `tests/bdd` still collects all 34 scenarios and every step binds.

## Baseline

I could not take a before-count by stashing my edits (`git stash` was refused in this run), so the
baseline is inferred, not measured: every failure below is a test I added or rewrote, and every
existing test I did not touch in those files still passes. The plan's baseline is Unit 2941 passed
(`docs/test-report.md`). The 21 files now hold 265 tests (74 fail, 191 pass) plus Dialog's 7 unloaded.

| File | Now (pass / fail) | Notes |
|---|---|---|
| `ChatLayout.test.tsx` | 0 / 2 | both rewritten to switch through the menu |
| `ChatLayout.attachments.test.tsx` | 2 / 1 | only the switch test changed |
| `App.designs.test.tsx` | 12 / 1 | one test rewritten |
| `App.narrow.test.tsx` | 28 / 9 | 3 deleted, 2 added, 7 rewritten (37 tests now) |
| `SearchPage.test.tsx` | 28 / 6 | 6 added |
| `App.test.tsx` | 6 / 1 | |
| `MessageActions` / `MessageComposer` / `ThreadComposer` / `MessageItem` | all but 1 each | 1 added or rewritten in each |
| `DirectMessageList.test.tsx` | 13 / 2 | 2 added, 1 existing edited (still passes) |
| `MentionsLink.test.tsx` | 2 / 1 | |
| `IconButton` / `Popover` / `TextField` | all but 1 each | |
| `designSystem.test.ts` | 13 / 3 | |
| `theme.contrast.test.ts` | all pass | two pairs added, **green by design** |
| `CreateChannelDialog.test.tsx` | 0 / 17 | rewritten; 14 + 3 tests |
| `ChatLayout.sidebar.test.tsx` (new) | 0 / 17 | |
| `WorkspaceSwitcher.test.tsx` (new) | 0 / 7 | |
| `Dialog.test.tsx` (new) | load failure | 7 tests unrun |

Stderr shows `[MSW] intercepted a request … /workspaces/…/members` in `ChatLayout.test.tsx` and
`ChatLayout.attachments.test.tsx`. Those files never stubbed `auth.members`; the request is swallowed and
nothing fails because of it. Not mine, not touched.

## Tests

Observed red is the first line of the failure. "Same" means the file's red is the plan's.

| File · test | Layer | Task | Proves | Observed red (verbatim) | Match |
|---|---|---|---|---|---|
| `Dialog.test.tsx` · all 7 | Vitest | 1 | portal, name, focus in, trap, Escape + its positive, backdrop, focus back, paper ring | `Failed to resolve import "./Dialog" from "src/components/Dialog.test.tsx"` | yes |
| `IconButton.test.tsx` · quiet tone | Vitest | 1 | the tone | `expect(element).toHaveClass("border-0 border-ink bg-transparent …")` (class is `undefined`) | yes |
| `Popover.test.tsx` · paper focus ring | Vitest | 1 | decision 12 | `expect(element).toHaveClass("focus-on-paper")` | yes |
| `TextField.test.tsx` · error test | Vitest | 1 | decision 23 | `Unable to find an accessible element with the role "alert"` | yes |
| `designSystem.test.ts` · focus ring rule | Vitest | 1 | one rule + two utilities | `expected 'outline: 3px solid var(--color-accent…' to contain 'outline: 3px solid var(--focus-ring)'` | yes |
| · suppressed ring scan | Vitest | 1 | composer ring on `has-[textarea:…]` | `AssertionError: expected [ …(8) ] to deeply equal []` | yes |
| · shadows/root test (departure 1) | Vitest | 1 | `--focus-ring` is in `:root` | `expected { '--pop-sm': '3px', …(5) } to deeply equal { '--pop-sm': '3px', …(6) }` | yes |
| `theme.contrast.test.ts` · you on ink, you on ink-raised | Vitest | 1 | lime ring clears its surface | passes | green by design |
| `ChatLayout.sidebar.test.tsx` · order | Vitest | 2 | Req 1 | `Unable to find an element with the text: Analytical Engines` | differs, right — see departure 3 |
| · nothing else / panel last / icons / 5 routes / channel neighbour / headings / panel / Settings / 3 statuses / ink ring | Vitest | 2 | Req 1, 3, 6, 7, 8, 12 | `Unable to find an accessible element with the role "link" and name "Search"`, `… role "region" and name "Your account"`, `… role "heading" and name "Channels"`; "nothing else" fails at `expect(element).not.toBeInTheDocument()` (today's searchbox in the aside) | yes |
| `WorkspaceSwitcher.test.tsx` · 7 | Vitest | 2 | Req 2, decisions 11, 20 | first: `toHaveAttribute("aria-haspopup", "menu")`; second: `expect(element).not.toBeInTheDocument()` (today's **Away** button is visible); rest: `Unable to find an accessible element with the role "menuitemradio"` / `"menu"` | yes |
| `CreateChannelDialog.test.tsx` · all 17 | Vitest | 2 | Req 5, decisions 21–25 | `Unable to find an accessible element with the role "button" and name "New channel"` | yes |
| `DirectMessageList.test.tsx` · avatar | Vitest | 2 | Req 6 | `expect(element).toHaveAttribute("aria-hidden", "true")` (row's first child is the label, not an avatar) | yes |
| · picker paper | Vitest | 2 | Req 12 | `expect(element).toHaveClass("focus-on-paper")` | yes |
| `MentionsLink.test.tsx` · at rest / current | Vitest | 2 | decision 16 | `expect(element).toHaveClass("text-muted-on-ink")` | yes |
| `ChatLayout.test.tsx` · 2, `ChatLayout.attachments.test.tsx` · 1 | Vitest | 2 | switch through the menu | `Unable to find role="menuitemradio" and name "Away"` | yes |
| `App.designs.test.tsx` · Designs' place | Vitest | 2 | Req 1 | `Unable to find an accessible element with the role "link" and name "Search"` | yes |
| `App.narrow.test.tsx` · Search row closes drawer | Vitest | 2 | decision 19 | `expect(element).not.toBeInTheDocument()` (a searchbox is in the drawer) | yes |
| · `/search?q=zeppelin` on a phone; picking a search result | Vitest | 2 | Req 4 | `Unable to find role="searchbox" and name "Search messages"` | yes |
| · menu switch; Escape on the menu | Vitest | 2 | Req 2 × drawer | `Unable to find role="menuitemradio"…`; `Unable to find an accessible element with the role "menu"` | yes |
| · create, refused create, Escape on dialog, typing leaves it open | Vitest | 2 | Req 5 × drawer | `Unable to find an accessible element with the role "button" and name "New channel"` | yes |
| `SearchPage.test.tsx` · 6 | Vitest | 3 | Req 4, decision 18 | `Unable to find role="searchbox" and name "Search messages"` | yes |
| `App.test.tsx` · search results | Vitest | 3 | Req 3 × 4 | `Unable to find an accessible element with the role "link" and name "Search"` | yes |
| `MessageActions.test.tsx` · quiet ⋯ | Vitest | 4 | Req 9 | `expect(element).toHaveClass("border-0 bg-transparent text-ink-muted size-11")` | yes |
| `MessageComposer.test.tsx` · box ring | Vitest | 4 | Req 10 | `toHaveClass("has-[textarea:focus-visible]:outline-3 …")` | yes |
| `ThreadComposer.test.tsx` · textarea-only ring | Vitest | 4 | decision 13 | same | yes |
| `MessageItem.test.tsx` · jump-to lime | Vitest | 4 | Req 11 | `AssertionError: expected false to be true` (no `bg-you…` class) | yes |
| page objects | BDD | 5 | the three edits | cannot run | see BDD |

Wrong build each guard-style half fails: Dialog's `a` key (parent sees it, `onClose` doesn't fire)
fails a build that swallows every key; the `Escape` count of 1 and an `Opener` placed before the portal fail
a build with no trap; the `CreateChannelDialog` "exactly one alert" fails a build that keeps the banner for a
409; the 500 test (field valid, no `aria-describedby`) fails a build that puts every error under the field;
the DM tone test picks channel ids whose tone differs from the partner's, so a build hashing the channel id
fails; `/search`'s "submitting keeps filters" fails a build whose field drops `from=`; the status test
checks the other two statuses' words are absent, failing a dot that shows all three.

## Types

`npm --prefix src/frontend run typecheck` prints two errors, both the missing code:

- `src/components/Dialog.test.tsx(16,24): error TS2307: Cannot find module './Dialog'` — the new module.
- `src/components/IconButton.test.tsx(58,33): error TS2322: Type '"quiet"' is not assignable to type '"paper" | "ink" | undefined'` — the new tone.

## BDD

`uv run pytest tests/bdd --collect-only -q`: 34 tests collected, the same as before. `uv run pytest
tests/bdd --generate-missing --feature tests/bdd/features` prints no stub: every step binds. The page
objects will stop, before GREEN, at:

- `ChatPage.create_channel` and `sideways_tour_at_360`: a timeout on `create-channel-open` (missing).
- `ChatPage.switch_workspace`, `SignInPage.use_workspace` (every scenario's sign-in that must change workspace,
  and the phone sign-in): a timeout on `workspace-menu`.
- `ChatPage.search`: a timeout on `search-link`; then `to_be_focused` on `search-box` if the field isn't autofocused.
- `sideways_tour_at_360` also expects Escape to close the dialog alone (`create-channel-name` count 0) before `dm-new`.

## Departures from the plan

1. **`designSystem.test.ts` "shadows are hard offsets…" edited** (not in the plan). Its exact `toEqual` of the
   `:root` block fails once `--focus-ring` is added there, which the plan's own Task 6 does. It now expects
   `'--focus-ring': 'var(--color-accent)'`; red until Task 6.
2. **`DirectMessageList.test.tsx` "lists only the direct messages…" edited** (not in the plan). It compared the
   links' `textContent`, which would gain the avatar's initials (`ATAlan Turing`). It now checks accessible names
   in order. It passes today and after.
3. **The sidebar order test fails earlier than the plan says**: at the first-element check
   (`Analytical Engines`, today's first child is the search box) rather than at the missing Search link. Same
   cause, different line.
4. **`SearchPage`'s "stays while pending and after it fails" is two tests** (pending; fails), because one render
   can't hold both states without two fields on screen.
5. **`App.narrow` "typing in the create form…" now closes the dialog with Escape** before opening the new-DM list,
   so it proves the dialog's Escape also leaves the drawer open.
6. **Added** (the plan's table allows it): none beyond the tests above. **Dropped:** none. No layer changed.
7. `superpowers:test-driven-development` is not an installed skill in this run; I followed its RED discipline
   from the shared context and stopped at red.
8. `Dialog.test.tsx` can't prove its own tests run until `Dialog.tsx` exists; nothing sketched it (that is the
   test-reviewer's).

## Picked up from earlier reviews

From `plan-reviewer-2` *Left for later stages*:
- **`TextField` guard:** `with no error, nothing is invalid` adds `queryByRole('alert')` null (green); its
  positive is `an error is text…` in the same file (red). Done.
- **409 count:** uses `getAllByRole('alert')` and a length of 1, then `aria-describedby === alert.id`. Done.
- **Literal heading classes** rather than an imported `SECTION_HEADING`: done in `ChatLayout.sidebar.test.tsx`.
- **Status dot store set after render:** done (`act(() => setConnectionStatus(...))` after the shell mounts).
- **`workspace-name` a span inside the button:** the tests name the button by `Home` and never query the id.
- The assumed decisions (18, 23, 32 and the rest) are for the human; no test pins the remount-focus reading.

## For the code-writer

- **Dialog:** the backdrop is found by the class `inset-0` (the plan's `fixed inset-0 z-40 bg-ink/40`); the test
  fires `pointerdown` on it and on the card. The card is `role="dialog"` with `focus-on-paper`. With no
  `initialFocus`, focus goes to the **first focusable inside the dialog in document order** (the Close button
  counts if it comes first). Escape is handled on the card and stops propagation; Tab wraps among the dialog's
  own controls (the test places an opener before the portal, so a Tab that escapes lands on it).
- **WorkspaceSwitcher:** the button's accessible name is the workspace name alone (hide the wordmark and chevron
  from assistive tech); items are `menuitemradio` buttons whose `textContent` is exactly the workspace name (the
  check icon has no text); open focuses the first item; Home is first in the list order the session gives. The
  menu closes on Escape with focus back on the button, and the parent's `onKeyDown` must not see that Escape
  (and must see the next one). The outside listener is `pointerdown` on `document`.
- **Sidebar:** `aside.firstElementChild` holds the workspace name (no `drawer-close` when wide); the user panel is
  `aside.lastElementChild`, a `region` named `Your account`; each of Mentions, Search, Designs has an
  `aria-hidden` svg inside the link's first child; the DM avatar is the link's **first element child**,
  `aria-hidden`, `size-6`, `bg-avatar-<tone of partner id>`; the panel's avatar is an `aria-hidden` span with
  `size-7`; the email is plain visible text; the **Settings** control is a button (decision 26).
- **Status dot:** the sr-only words sit inside the element with `data-status`; that element isn't a link or
  button and has no `tabindex`; only the current status's words are in the DOM.
- **CreateChannelDialog:** after a success the dialog is gone and focus is on the **+**; the form is mounted only
  while open (an old 409 and the typed name must not survive a reopen, and `kind` resets to `public`); a 409's
  `detail` is the field's `aria-describedby` target and is the only alert; any other problem is a separate
  alert and leaves the field with no `aria-invalid` and no `aria-describedby`.
- **SearchPage:** the page's field is rendered while pending and after a failure, filled from `?q=` and focused.
  `SearchBox`'s label is `text-ink`, not `text-muted-on-ink`.
- **`App.narrow`:** the Search row's navigation must leave focus on the page's field (decision 19: ☰ takes focus
  on close only if focus is in the sidebar or on `<body>`). The test waits 25 ms after the field has focus and
  checks it stays.
- **Quiet ⋯:** no `opacity-*`, `invisible`, `shadow-*` class and no unprefixed `border-2`; the three variants
  `hover:border-2`, `focus-visible:border-2` and `aria-expanded:border-2` are literal class names.
- **Jump-to:** the highlighted row has a class matching `^bg-you(/\d+)?$` and none matching `^bg-accent`.
- **`designSystem.test.ts`:** `:root` now also holds `--focus-ring: var(--color-accent)`; `@utility focus-on-ink`
  is `var(--color-you)`, `@utility focus-on-paper` is `var(--color-accent)`; the global rule contains no colour.
- **Page objects:** `ChatPage.search` presses `search-link` then expects `search-box` focused; its retry loop no
  longer opens the drawer. All of it is untested until Task 11's e2e.
