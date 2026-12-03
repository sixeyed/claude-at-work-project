# Green — gh-34, round 1

Every GREEN task and the record are built. Every test the red set held now passes, and e2e is green
(34 passed). Two existing `SearchBox.test.tsx` tests fail because they mount the box beside `SearchPage`,
which now holds the box; no correct build can pass them, so this is a **send-back** to the test-writer
(`reviews/code-writer-sendback-2.md`).

## Baseline
The full Vitest suite on the red tree: 1299 tests, 74 failed (the red report's count), `Dialog.test.tsx` a
load failure; typecheck failed with the two errors the red report lists (`./Dialog`, tone `"quiet"`). I did
not re-run the red files file by file; the full run matched the report's failures by name.

## Built
| Task | Files | Tests now | Notes |
|---|---|---|---|
| 6 | `index.css`, `icons.tsx`, `IconButton.tsx`, `Popover.tsx`, `TextField.tsx`, `Dialog.tsx` (new) | Task 1 green | `--focus-ring`, two utilities, six icons, `quiet`, `errorTestId` + `role="alert"` |
| 7 | `sidebarRow.ts`, `directMessages.ts`, `SidebarNav.tsx` + `UserPanel.tsx` (new), `WorkspaceSwitcher.tsx`, `CreateChannelDialog.tsx`, `DirectMessageList.tsx`, `MentionsLink.tsx`, `ChatLayout.tsx` | Task 2 green | decisions 9–12, 14–16, 19–28 |
| 8 | `SearchBox.tsx`, `SearchPage.tsx` | Task 3 green; `SearchBox.test.tsx` 2 fail | see send-back |
| 9 | `MessageActions.tsx`, `MessageComposer.tsx`, `ThreadComposer.tsx`, `MessageItem.tsx` | Task 4 + `designSystem.test.ts` green | |
| 10 | docs 06, 07 (D55), 08 | — | sweep: `sidebar's search` remains only in a test docstring |
| 11 | `docs/test-report.md` | | |

## What ran
- `npm --prefix src/frontend test` (whole): 116 files, **1297 passed, 2 failed** — the two `SearchBox.test.tsx`
  tests above. Typecheck clean. `npm --prefix src/frontend run lint` clean. `npm --prefix src/frontend run build` built.
- `scripts/test.sh lint unit`: Lint passed; Unit **2989 passed, 3 failed** (the two above plus one that passed on
  the immediate whole-suite rerun — flaky, not identified).
- `scripts/test.sh e2e` (whole layer): **34 passed, 0 failed**, the first time. The page objects' three paths
  (dialog over the drawer, workspace menu at phone sign-in, search from the Search row with `<main>` not inert) all ran.
- `.claude/hooks/security.sh`: clean. The convention check was not run over the page objects: I changed no
  Python (the test-writer's page objects are untouched by me).
- After my last code change I reran the whole Vitest suite, lint, e2e. Nothing changed after the e2e run except
  this report and the plan's *Found while building*.

## Beyond the tests
- Escape stops at the top layer: `WorkspaceSwitcher.onMenuKeyDown`, `Dialog.onKeyDown` (`stopPropagation`).
- `ChatLayout` closes the drawer onto ☰ only if focus is on `<body>` or in the sidebar (`[shown]` effect).
- `Popover`, `Dialog` card and the DM picker carry `focus-on-paper`; the `<aside>` carries `focus-on-ink`.
- Doc comments on `Dialog`, `WorkspaceSwitcher`, `CreateChannelDialog`, `UserPanel`, `SidebarNav`, `quiet`, `autoFocus`.
- The status dot's words are `sr-only` inside the dot (`UserPanel.tsx`); colours are one map, `STATUS_DOT`.

## Departures from the plan
See *Found while building* in the plan: the DM row's avatar is the link's first child; the Dialog's backdrop is a
sibling; Tab in the workspace menu closes it; the `SearchBox.test.tsx` fault.

## Picked up from earlier reviews
- test-reviewer-1 #1 (unpinned styling): built as the plan says; left to acceptance to look at on the preview.
- #2 (`record("drawer")` twice in `sideways_tour_at_360`), #3 (`search` pressing the row on `/search?q=`): e2e
  passed; nothing to change in code.
- #4 (Tab in the dialog under the drawer's `onDrawerKeyDown`): ran in e2e (the phone create path); the drawer
  handler acts only when focus is on the aside's own first or last control, so it did nothing.
- #5 (`inset-0` backdrop): kept.

## Left for the human
- A first look at the preview: the panel at the viewport's foot, ring colours (lime on ink, violet in the menu,
  dialog and DM picker), the quiet ⋯ on a touch screen, the dot's look, and the match with `pop-chat.png`.
- The assumed decisions (16, 18, 20, 23, 24–27, 31–33).
- Nothing under `.github/` or `.claude/` needed to change.
