# Plan review — gh-34, round 2: approved

The one major finding from round 1 is fixed: `ChatLayout.attachments.test.tsx` is now in the file
map, Task 2's modifications and *Known ripple*, and it has the right expected red. All three minor
findings are fixed too, each with a decision row (18, 23, 32). The record row was renumbered to 33.
I checked every new claim against the repo, and the fixes break nothing around them. No critical
or major finding is open.

## Responses checked

| Earlier finding | Writer's response | Outcome |
|---|---|---|
| 1. `ChatLayout.attachments.test.tsx` breaks and is in no RED task (major) | Added to the file map, Task 2 (open **Home**, choose `menuitemradio` **Away**) and *Known ripple* | resolved. Line 115 is the `getByRole('button', { name: 'Away' })` click the plan names. Today **Home** is the disabled current option in `WorkspaceSwitcher.tsx`, so clicking it opens nothing, and `Unable to find role="menuitemradio"` is the red the runtime would report |
| 2. `autoFocus` on a box that remounts on every query change (minor) | Dec. 18 now records the reading as **assumed**: the field takes focus on every remount. It names the cases, gives the focus-once alternative and what that would cost | resolved. A recorded, defensible reading |
| 3. Crossing to narrow with the menu or dialog open (minor) | New dec. 32, **assumed**: left alone. It says what the user sees and gives the `useNarrow()` alternative | resolved |
| 4. The name error loses `role="alert"` (minor) | Dec. 23: `TextField`'s error `<p>` gains `role="alert"`. A `TextField.test.tsx` modification in Task 1 proves it, and Task 6 builds it | resolved. See *Checked and sound* for the caller check |

## Findings

None.

## Left for later stages

- **Test-writer:** `TextField.test.tsx` `with no error, nothing is invalid` gains
  `queryByRole('alert')` is null. That check is green at red. Its positive is the modified
  `an error is text, described and marked invalid` test, which is red at red (`Unable to find
  role="alert"`). Keep both in the same file so the pair holds.
- **Test-writer:** the 409 test in `CreateChannelDialog.test.tsx` asserts "exactly one `alert`".
  Under dec. 22 a 409 renders no banner, so the one alert is the field's `<p>`. Use
  `getAllByRole('alert')` with a length check, not `getByRole`, so that a build that also shows
  the banner fails on the count, not on an ambiguous query.
- Round 1's *Left for later stages* items still stand: literal heading classes rather than an
  imported `SECTION_HEADING`, the status-dot store set after render, `workspace-name` as a
  `<span>` inside the button, and the user-visible **assumed** decisions for the human. That list
  now also includes 18 (focus on every remount), 23 (the error announced) and 32 (breakpoint
  crossing left alone).

## Checked and sound

- Dec. 23's claim that no other caller passes `TextField` an `error`: Grep of `error=` across
  `src/frontend/src/**/*.tsx`. The only `TextField` users are `DesignEditor`, `SearchBox`,
  `CreateChannelDialog`, `ChannelHeader` and `SettingsPage`. `ChannelHeader` renders its own
  `channel-rename-error` alert outside the field (`ChannelHeader.tsx:148-150`), and
  `MessageItem.tsx:209`'s `error` goes to `MessageEditor`, not `TextField`. So adding the role
  creates no duplicate alert anywhere else.
- The `TextField.test.tsx` test names in the plan match the file (lines 23 and 33).
- No stale "decision 32" reference to the record survived the renumbering (Grep).
- Length: 528 lines, about 513 without *Review responses*, so within 250–600. Every other
  workflow rule was checked in round 1, and the diff since then (`git diff 74f2a0e 6601ece`)
  touches only the rows above.
