# Test review — gh-41, round 2: approved

Both round-1 majors are fixed in the two test files they named, and nothing else changed (`git show --stat HEAD`: two test
files plus run state). The red is the same as in round 1: 16 runnable new tests fail as planned, and the load-failing files
still fail only because their modules don't exist. I did not rerun a sketch. The checks below rest on reading the diff
against round 1's sketch results, and say where.

## Responses checked
The red report (`02-red-tests.md`) was **not** touched in round 2. It has no *Review responses* section, although the commit
message says it does. The fixes are in the tests, so I checked those directly. See *Left for later stages* 1.

| Earlier finding | Writer's response | Outcome |
|---|---|---|
| 1. Narrow tested only with the sidebar hidden | New test `narrow with the sidebar never hidden has no handle and no Hide, drawer closed or open` in `ChatLayout.panels.test.tsx`. It starts from `openTab()` defaults and asserts the wide positive first (`handle()`, `hide()`). At 600px it asserts `handleAnywhere()` and `hideAnywhere()` are absent, then opens the drawer and asserts them absent again. At 1024px both return (`waitFor` on the handle). The `*Anywhere` queries use `hidden: true`, so a handle inside a `hidden` aside is still found. | **resolved.** The test now fails build I (handle and Hide shown while the sidebar is not hidden) in both the closed and open states. Verified by reading only; the correct-build sketch isn't rerun. Round 1's correct sketch already rendered neither control in narrow mode. |
| 2. Other-tab storage test passed a listener that re-reads storage | `stores/layout.test.ts` now calls `localStorage.setItem('collabhub.layout', newValue)` before dispatching the `storage` event, and asserts the state is unchanged (256/320/false). It then resets modules and shows the stored value is a real layout (300). | **resolved.** This is the fix I named, and round 1 showed it turning build L red while the correct build stays green. |

## What ran
- `git show HEAD` and `git show --stat HEAD`: the diff is as above; no assertion removed or loosened; every helper the new
  test uses (`handle`, `hide`, `handleAnywhere`, `hideAnywhere`, `Open sidebar`) exists in the file or in `ChatLayout.tsx`.
- `npm --prefix src/frontend test -- src/stores/layout.test.ts src/features/channels/ChatLayout.panels.test.tsx`: both
  files fail to load — `Failed to resolve import "./layout"` and `"../lib/layout/panels"` (via `src/test/panels.ts`). Right:
  every test in each needs the missing module. Same as round 1.
- No new sketch. The new narrow test and the reordered storage test are small, and both changes were already
  sketched in round 1 (build L red with this exact fix; the correct build green on the narrow behaviour).

## Findings
None new.

## Left for later stages
1. **Minor — report not updated.** `02-red-tests.md` has no *Review responses* and still says "round 1" and "16 tests" for
   `ChatLayout.panels` (it is now 20 with the added test; the `layout.test.ts` count is unchanged). The tree is right; the report is
   stale. Not worth a round: the review file and commit message record the two fixes.
2. Round 1's *Left for later stages* items 1–5 stand for the code-writer. They are: the sidebar handle goes between `<nav>`
   and `<UserPanel>`; the narrow→wide focus move needs a flag rather than `contains(activeElement)`; the unmount-cancel effect
   must run only on unmount; the chord's Alt and `repeat` are pinned at unit level only; and the BDD drag is unrun until
   the stack exists.

## Checked and sound
- Everything round 1 listed under *Checked and sound* is untouched by this diff.
- Red for the right reason for both changed files: missing-module load failures, which every test in them needs.
- The two edits changed no existing assertion.
