# Green — gh-34, round 1 (after the test-writer's fix of the send-back)

Every GREEN task and the record are built and every test and check is green. The send-back
(`reviews/code-writer-sendback-2.md`) is answered: the test pair changed `SearchBox.test.tsx` to render only
`SearchPage`, and the two tests now pass against the unchanged code.

## Baseline
The full Vitest suite on the red tree: 1299 tests, 74 failed (the red report's count), `Dialog.test.tsx` a
load failure; typecheck failed with the two errors the red report lists (`./Dialog`, tone `"quiet"`).

## Built
| Task | Files | Tests now | Notes |
|---|---|---|---|
| 6 | `index.css`, `icons.tsx`, `IconButton.tsx`, `Popover.tsx`, `TextField.tsx`, `Dialog.tsx` (new) | Task 1 green | `--focus-ring`, two utilities, six icons, `quiet`, `errorTestId` + `role="alert"` |
| 7 | `sidebarRow.ts`, `directMessages.ts`, `SidebarNav.tsx` + `UserPanel.tsx` (new), `WorkspaceSwitcher.tsx`, `CreateChannelDialog.tsx`, `DirectMessageList.tsx`, `MentionsLink.tsx`, `ChatLayout.tsx` | Task 2 green | decisions 9–12, 14–16, 19–28 |
| 8 | `SearchBox.tsx`, `SearchPage.tsx` | Task 3 green, `SearchBox.test.tsx` 19/19 | |
| 9 | `MessageActions.tsx`, `MessageComposer.tsx`, `ThreadComposer.tsx`, `MessageItem.tsx` | Task 4 + `designSystem.test.ts` green | |
| 10 | docs 06, 07 (D55), 08 | — | sweep done |
| 11 | `docs/test-report.md` | | |

## What ran
After the test fix (the only change since the first pass; no code changed):
- `npm --prefix src/frontend test` (whole): **1299 passed, 0 failed**. Typecheck clean.
- `scripts/test.sh lint unit`: Lint passed, Unit passed (the earlier flaky third failure did not recur).
- Earlier, on the same code: lint and build clean; `scripts/test.sh e2e` (whole layer) **34 passed, 0 failed**.
  e2e not rerun: the only change since is a Vitest test file, which neither the SPA image nor `tests/bdd` uses.
- `.claude/hooks/security.sh`: clean. No Python changed, so the convention check had nothing to run over.

## Beyond the tests
- Escape stops at the top layer: `WorkspaceSwitcher.onMenuKeyDown`, `Dialog.onKeyDown` (`stopPropagation`).
- `ChatLayout` closes the drawer onto ☰ only if focus is on `<body>` or in the sidebar (`[shown]` effect).
- `Popover`, `Dialog` card and the DM picker carry `focus-on-paper`; the `<aside>` carries `focus-on-ink`.
- Doc comments on `Dialog`, `WorkspaceSwitcher`, `CreateChannelDialog`, `UserPanel`, `SidebarNav`, `quiet`, `autoFocus`.
- The status dot's words are `sr-only` inside the dot (`UserPanel.tsx`); colours are one map, `STATUS_DOT`.

## Departures from the plan
See *Found while building* in the plan: the DM row's avatar is the link's first child; the Dialog's backdrop is a
sibling; Tab in the workspace menu closes it; the `SearchBox.test.tsx` fault (now fixed by the test pair).

## Picked up from earlier reviews
- test-reviewer-1 #1 (unpinned styling): built as the plan says; left to acceptance to look at on the preview.
- #2, #3: e2e passed; nothing to change in code.
- #4 (Tab in the dialog under the drawer's `onDrawerKeyDown`): ran in e2e; the drawer handler acts only on the
  aside's own first or last control, so it did nothing.
- #5 (`inset-0` backdrop): kept.

## Left for the human
- A first look at the preview: the panel at the viewport's foot, ring colours (lime on ink, violet in the menu,
  dialog and DM picker), the quiet ⋯ on a touch screen, the dot's look, and the match with `pop-chat.png`.
- The assumed decisions (16, 18, 20, 23, 24–27, 31–33).
- Nothing under `.github/` or `.claude/` needed to change.
