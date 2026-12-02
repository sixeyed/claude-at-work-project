# Plan review — gh-31, round 2: approved

All seven round-1 findings and the one left-for-later item are fixed, and I checked each fix
against the repo and the installed Tailwind. No critical or major finding is open. One new
minor point, about wording, is for the test pair.

## Responses checked

| Earlier finding | Writer's response | Outcome |
|---|---|---|
| 1. The portalled menu's shadow doesn't shrink on a phone | `data-narrow` moves to `<html>`, set from `useNarrow()` in an effect in `App` and removed on cleanup (dec. 14, Task 7). Two `App.narrow` tests cover both crossing orders and unmount | **resolved**. `App` is exported at `App.tsx:193`, above `<Routes>`, so sign-in is covered too. `App.narrow.test.tsx:509-515` already opens the ⋯ menu through the real `App` with `fireEvent.click` on Grace's `root` message (`:98`, `:135`), so the new test's route exists. `closest()` walks up to `<html>`, so a shell-root attribute returns `null` and fails the test. RTL's auto-cleanup runs the effect's cleanup, so the attribute can't leak into the next test |
| 2. The ring comes out ink on the composer box and on a pressed swatch | The composer pins `outline-3`, `outline-accent` and `outline-offset-2` under `has-[:focus-visible]:`. The scan forbids every other `outline-*`. The pressed swatch becomes `aria-pressed:shadow-pop-sm` (dec. 29) | **resolved**. In the installed `tailwindcss/dist/lib.js:12`, `outline-<n>` emits `outline-style: var(--tw-outline-style)`, registered with initial `solid`, and `outline-width: <n>px`, so the claim holds. The composer test now fails a width-only build. `FillPalette.tsx:24` today has `aria-pressed:ring-2`, which the new `DesignEditor` test catches |
| 3. Violet used outside Pop's three places, only in task text | Dec. 28 (Jump to latest `plain`, assumed) and dec. 29 (pressed tool lime, assumed). Tasks 6 and 7 follow them | **resolved**. Both are recorded with the alternative and its cost |
| 4. Guard kept apart from its positive | One test with three renders, where `<@me>` is the positive | **resolved**. The fixture also tells "has a mention" from "mentions me" |
| 5. A leftover `bg-danger-surface` would fail silently | New scan test `no class names a removed or unknown token`, covering `border-line` too | **resolved**. The expected-red files match a grep |
| 6. Dec. 24's claim of "no new visible text" | Reworded, and the new labels are listed | **resolved**. I grepped `src/frontend/src` and `tests/bdd` for `ByText`/`get_by_text` on each new string and found nothing. `ChannelHeader.test.tsx:41,68` queries "Channel name" by role and name, and the name stays the same |
| 7. 40px sidebar rows in a list with a gap | Dec. 30 drops `gap-0.5`, and the `ChannelList` test asserts no `gap-` | **resolved**. `ChannelList.tsx:63` and `DirectMessageList.tsx:96,113` are the gaps. The test pins `ChannelList`'s list, and Task 6 removes both |
| Left for later: `$(…)` in Task 9 | The paths are listed, then passed by name | **resolved** |

## Findings

### 1. "Unchanged" contradicts Task 3 for `App.narrow.test.tsx` — minor
**Where:** Test approach table, line 110, against Task 3 and the file map (line 158) ·
**Checked:** the plan text. Line 110 lists `App.narrow.test.tsx` as **unchanged**, but Task 3
adds two tests to it. Line 110 means that the file's existing tests are unchanged. The
test-writer should read it that way, add the two tests and leave the existing ones alone.

## Left for later stages

- Finding 1 above.
- From round 1, still open: decision 12's Fontsource `opsz.css` paths, family names and
  `swap` are **unverified** because the packages aren't installed. If Task 4 falls back to the
  static packages, `designSystem.test.ts`'s font-file test needs a send-back. Keep the package
  path in one constant.
- `DesignEditor.test.tsx` `… pressed is lime, never an outline`: at red, the first assertion to
  fail will be the tools' missing `aria-pressed:bg-you`, not the swatch's `ring-2` as the plan
  says. The test still fails for the right reason. The test-writer should record what it
  actually fails with.
- **Assumed, for the human:** decisions 11, 12, 16, 17, 20, 21, 22, 24, 25, 26, 28, 29.
  Decision 30 isn't marked assumed, but it follows Pop's rule directly.

## Checked and sound

- The base commit `1d409ff` is `main` in the primary checkout (`git worktree list`). The branch
  has only the delivery commits on top.
- Excluding *Review responses*, the plan is 557 lines, inside 250–600. *Found while building*
  is empty, and no task commits.
- RED Tasks 1–3 still all come before GREEN. The new `App.narrow` and `DesignEditor` tests
  import only existing modules, so each fails on an assertion, not a load error.
- The scan's outline rule exempts the composer's own `focus-visible:outline-none` (the rule
  says "no other") and the React key in `CanvasStage`. Its expected red, `MessageActions.tsx:73`
  `focus:outline-none`, is in the file.
- `Toolbar.tsx:27` has `aria-pressed:` variants, which is the positive half the breakpoint
  guard needs.
- Close loses its visible word "Close", but its `aria-label="Close sidebar"`
  (`ChatLayout.tsx:261`) still names it. No BDD or Vitest query uses the text "Close".
- Nothing new touches a 🔴 entry, and the record task lists the new assumed rows (28, 29).
