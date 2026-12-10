# Plan review — gh-59, round 2: changes_requested

All three round-1 findings are fixed in substance. Decision 17's code is right against the
installed TanStack Query, and decisions 10 and 18 are recorded. But two of the new tests for decision 17 fail a correct
build. Both cancelled-page tests dispatch a scroll event near the top just before the
growth, which starts a new older-page fetch, so the suspension they set out to prove gone
holds the growth off again. One major finding, a small fix.

## Responses checked

| Earlier finding | Writer's response | Outcome |
|---|---|---|
| 1. Thread prepend suspension can stick on | Decision 17: (a) `ThreadPanel.loadOlder` returns when `isFetching({ queryKey, exact: true }) > 0`; (b) both components clear `heightBeforePrepend` in a layout effect on `[isFetchingNextPage]` declared after the anchor effect; three new tests | **resolved** for the code, but the tests have a new problem: Finding 1 |
| 2. Thread reply-link jump not discussed | Decision 18 (**assumed**) | resolved |
| 3. Recorded pair not refreshed on early return | Decision 10 and Task 2: record before the guards; new Task 2 test; the *each alone* test grows before every fire | resolved |

Decision 17 checked against the installed library (primary checkout, `@tanstack/query-core/build/modern`):
- `query.js:184-193`: with `cancelRefetch: false` a running fetch is joined. A default
  `invalidateQueries` cancels it.
- `infiniteQueryObserver.js:41-43`: `isFetchingNextPage` = `isFetching && direction === "forward"`.
  A cancelled, failed or refetch-replaced page therefore turns it false.
- `query.js:362-370`: `success` sets the data and `fetchStatus: "idle"` in one dispatch. The
  anchor effect (`MessageList.tsx:383-417`, `ThreadPanel.tsx:112-128`) consumes the ref in the
  same commit, before (b), which is declared after it.

(b) runs only when `isFetchingNextPage` changes, so a ref set by a joined fetch is never
cleared by it, and (a) is needed as well. The Task 4 *refetch* test tells these apart.
`useThreadJump.ts:65-79` only calls `loadOlder` when `nextReplyJumpStep` returns `'fetch'`,
and the effect runs again when `isFetching` changes. So a `loadOlder` that (a) turns away is
retried after the refetch, and the jump doesn't stall. `threadKeys.detail` and
`messageKeys.list(workspaceId, channelId)` (`MessageList.tsx:169-172`) exist as cited. So
does `test/api.ts`'s promise-returning reply resolver (`:90-92`).

## Findings

### 1. The two cancelled-page tests fail a correct build — major

**Where:** Task 3, *an older page cancelled before it lands does not leave Req 1 switched off*.
Task 4, *a page fetch cancelled by a thread refetch does not switch growth off*.
**Checked:** `MessageList.tsx:352-368`, `ThreadPanel.tsx:136-141, 158-166`, `LOAD_THRESHOLD`
= 120 (`MessageList.tsx:105`).

Both tests follow the cancel with "a scroll event at the bottom" before they grow the list. The list's
fixture has `scrollTop` 50 and the panel's has `scrollTop` 0, so each reader is also within 120px of the top. After the
refetch the first page still carries the `'older'` cursor. Then:
- `hasNextPage` is true;
- `isFetchingNextPage` is false;
- no fetch is running.

So that scroll event calls `loadOlder()` under the GREEN build too. The call sets
`heightBeforePrepend` and starts a page fetch, which waits on the same held response. The
`suspended()` check is then true, and the growth is held off by design, so the test gets
50 and 0 where it expects the new bottom. As the plan words them, the tests pass the red gate
for the right reason and then can't go green. The code-writer would send them back.

**What would settle it:** the growth step reaches a state where no new page fetch starts. The
simplest way is to drop that scroll event: `wasAtBottom` is still true from the first scroll
(gap 50), and the layout effects don't run again, because the row count hasn't changed. Another way is
to put it at a `scrollTop` that is at the bottom but not within 120px of the top. Either way,
the expected red stays as written. Check the Task 4 *refetch* test's positive step the same
way. There a new older fetch is what the test wants, so it is fine as written.

## Left for later stages

- Round 1's carried items still stand:
  - decision 9 (**assumed**): the scroller's own height is observed;
  - decision 16 (**assumed**): a growth during a highlight is not caught up afterwards;
  - decision 12 changes when `wasAtBottom` is written: an existing test that breaks is a
    send-back to the test-writer.
- Decision 18 (**assumed**): the panel's reply-link jump does not hold Req 1 off. The human
  should see it.
- `ThreadPanel.loadOlder`'s new `isFetching` return drops a scroll-to-top that happens during a thread refetch.
  `MessageList` remembers the same request (`olderWanted`); the panel doesn't. The Task 4
  positive proves a later scroll loads, so this is not a finding. The code-writer may mirror `olderWanted` if it is cheap.

## Checked and sound

- Review responses: present, one line per finding, numbered as in round 1.
- Decision 10's record-before-guards is consistent between the decision row, Task 2's
  behaviour paragraph and the new Task 2 test. That test's red is a load failure, like the
  file's other tests.
- Task 4 *refetch* test: no `'older'` request while the refetch is held. Today's code also
  joins, so the test's red rests on its growth step, as stated.
- Length: the plan is 418 lines before *Review responses*, inside the 250–600 range. The
  structure is unchanged since round 1: RED 1–4, GREEN 5, record, then verification, and
  *Found while building* is empty.
- Base commit `8f894b0` is the primary checkout's `main` (`git worktree list`).
