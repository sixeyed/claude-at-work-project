# Test review — gh-59, round 1: changes_requested

The red is real: 22 new tests fail as planned (assertion or the missing module), the 6 hook tests fail together on the missing module, and the existing 1570 pass. Against a correct sketch, 21 of the 22 go green and every wrong build I tried is caught. One test, *the unread divider appearing is observed*, failed against that same correct sketch in full-file runs, so one finding is open (major, cause unverified).

## Expectations

Written from the issue, the plan and the current `MessageList.tsx` / `ThreadPanel.tsx`, before any test file was opened.

**Today's code:** no `ResizeObserver` is used by either list, `useStickToBottom.ts` does not exist, `giveLayout` returns void, and `test/resize.ts` does not exist.

1. **Harness (Task 1).** Fake `ResizeObserver`, installed in `setup.ts`. Nothing should fail from it. Suite stays at 1570 passed. A vacuous version is a fake that fires on `observe` (the tests would then not control timing) or one that ignores `targets`.
2. **Hook file (Task 2).** A load failure `Failed to resolve import "./useStickToBottom"` is right here, because every test in the file needs the module. Wrong builds the tests must catch:
   - `<=` where the issue says `< 80`;
   - gap measured as `scrollHeight − scrollTop`;
   - observing only the scroller or only the first child;
   - never unobserving removed rows;
   - recording the height only in `settle()`;
   - one input of `suspended` / `wasAtBottom` ignored.
3. **Message list growth.** Without an observer the tests run and fail on the assertion (`resizeObserved()` lacks the article, or `scrollTop` unchanged). Wrong builds:
   - observing the scroller only (the `toContain(article)` per cause catches it);
   - always re-scrolling, including for a reader who scrolled up (the scrolled-up test with its positive half);
   - ignoring the latest scroll (the race in both orders);
   - writing `scrollTop` twice for a new message;
   - acting during a prepend, so the anchor is lost;
   - the suspension never cleared after a cancelled page.
4. **Jump and detached (Req 4).** The negative must be stopped only by the jump or detached guard, with `wasAtBottom` true. It needs its positive (growth after the jump has ended still sticks). Wrong build: no guard.
5. **Reading (Req 6).** `atBottom` re-measured after the re-scroll. A frozen `scrollTop` must make `readingChannelId` go to null. A build that sets `atBottom` true without measuring must fail.
6. **Thread panel.** Same set, plus own-reply from far up then settle, and the 79 / 80 px boundary on both sides. Wrong build: `settle()` missing from the layout effect.
7. **Existing tests.** No existing assertion removed or loosened. Only `setup.ts`, `layout.ts`, `resize.ts` and test files changed. No production code.
8. **Could pass without the behaviour:** any test that checks `scrollTop` equal to a value the layout effect already wrote. Tests that fix a value through a fake that returns a getter for `scrollHeight`. Tests that wait with `vi.waitFor` under fake timers.

## What ran

- `npm --prefix src/frontend test` (whole suite, worktree): 22 failed, **1570 passed**, 1 file not loading (`useStickToBottom.test.tsx`: `Failed to resolve import "./useStickToBottom"`). This matches the report and the plan's baseline.
- The six touched files, one command: every new test failed with the report's *Observed red*. The growth, window, jump, reading and ThreadPanel failures are assertions (`expected [] to include <article>`, `expected 800 to be 1400`, `expected 2000 to be 2040`, …), not setup errors.
- `npm --prefix src/frontend run typecheck`: one error, `useStickToBottom.test.tsx(21,45): Cannot find module './useStickToBottom'`, as reported.
- No BDD: none planned.
- `git diff ea9dd20 HEAD --stat`: only the six test files, `test/resize.ts`, `test/setup.ts`, `test/layout.ts` and the report. No production code.
- **Sketches** (`sketch.sh frontend`, then `sketch.sh test` over the six files):
  - *Correct build* (hook, `MessageList` and `ThreadPanel` to the plan's interfaces, including 17(a)/(b) and `settle()`): 87 of 87 passed on the first run, hook tests included.
  - *No pair check in the callback*: 5 failed (hook ×2, list one-scroll, both prepend tests).
  - *Record the pair only in `settle()`*: 1 failed, the hook's *height change seen while held off*.
  - *No jump guard*: 1 failed (jump test). *No detached guard*: 1 failed (window test).
  - *No `settle()` in the layout effects*: 5 failed (panel own-reply, both prepend tests, one-scroll, window *page that reaches the present*).
  - *No 17(b) clearing effects*: 2 failed (list and panel cancelled-page tests). Both the panel's 17(a) join test and the other tests passed, as the plan says they would, since 17(a) is kept in that build.
  - *`onMeasured(true)` after a re-scroll instead of the measurement*: `reading` *a re-scroll that does not reach the bottom…* failed, along with two existing tests.
  - A sketch of *observing the scroller only*: not run; the per-cause `toContain(article)` and the divider's `toContain` fail it by reading.
  - **Divider test**: see finding 1.
- Sketch removed with `sketch.sh clean`.

## Coverage

| Plan test or expectation | Test as written | Outcome |
|---|---|---|
| Task 1: fake observer, `setup.ts`, `giveLayout` `writes` | `test/resize.ts`, `setup.ts`, `layout.ts`; fires only on `fireResize`; `targets` filter honoured | present |
| Task 2: six hook tests | all six, same names | present (load failure, right) |
| Task 3 growth: 4 causes, divider, scrolled up, race, one write, prepend, cancelled page | all present | present |
| Task 3 jump / window ×2 / reading ×2 | present | present; the window detached test departs (real timers, `plain` held), reasons given and sound |
| Task 4 panel: bottom ×2 (`fullScreen`), scrolled up, own reply, prepend, refetch join, cancelled | all present | present |
| Expectation: both sides of 80px | hook `atLiveEnd` 79/80; panel 421/420 | present |
| Expectation: Req 4 negative has a positive | jump and window both end with a growth that sticks | present |

## Findings

### 1. The unread-divider test fails against a correct build in full-file runs — major (cause unverified)

**Where:** `MessageList.growth.test.tsx`, *the unread divider appearing is observed* · **Checked:** sketch runs, as follows.

Against the correct sketch, `await screen.findByRole('separator', { name: 'New messages' })` timed out after about 1008 ms (`Unable to find role="separator" and name "New messages"`) in every full-file run I made after the first six, which had passed. It passed run alone (`-t "unread divider"`). A subset (`-t "a reaction|unread divider"`) failed once and passed once on identical code. A 50 ms real `setTimeout` before the `findByRole` made it pass; replacing that with `await screen.findByText('not read yet')`, or hiding page attention as `MessageList.divider.test.tsx` does, did not. The same test reached its assertion at about 25 ms in the unmodified worktree, so the divider does render at red. I did not find the cause; the existing `MessageList.divider.test.tsx` passed 7/7 on the same sketch. It is a test whose outcome against a correct build is not stable.

Fix: make it deterministic — find why the divider is slow or absent after an earlier test in the file (the file's other tests differ from the divider file in the attended default and the order), and anchor on the positive event it waits for rather than the 1 s default. If it can't be made stable, move the divider case into `MessageList.divider.test.tsx`, where the file's own setup (`setPageAttention` hidden) is known to work. The code-writer can't edit it, so this is worth a round.

## Left for later stages

- The report says the window test *a detached window…* is on real timers (`sleep(2100)`): about 2.2 s of wall time, fine, but flaky if the suite is loaded. Minor.
- `ThreadPanel` drops a scroll to the top that arrives during a refetch (plan-reviewer 3); only a later scroll loads. The code-writer may mirror `olderWanted`.
- Plan decisions 9, 16, 18 are **assumed**; I accept them as recorded.
- The cancelled-page tests rely on `wasAtBottom` staying true from the first scroll; a correct build that re-measures in the unchanged-count refetch still passes (gap 50), so this is fine.

## Checked and sound

- Red for the right reason: every new test either fails an assertion on the new behaviour or sits in the one file that needs the missing module.
- Every wrong build in my expectations that I sketched was caught, listed above.
- Both sides of the 80 px boundary: hook (79/80) and panel (421/420); a positive half follows every negative (scrolled-up, jump, detached, suspended).
- Race in both orders: growth then scroll up (*latest word*) and scroll up then growth.
- Existing tests: only additions in the modified files; 1570 pass; no assertion changed.
- The report matches the tree: files listed, red messages as observed, departures stated and sound.
- Nothing from a missing module drives a test: literals throughout.
