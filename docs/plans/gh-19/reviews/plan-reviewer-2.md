# Plan review — gh-19, round 2: changes_requested

All eight round-1 findings are answered, and the fixes are in the plan, with tests in both orders
where the finding asked for them. One new major goes back. Decision 29's fix for the critical
finding puts `pinToPresent` in `structuralSharing`. In the installed TanStack, `structuralSharing`
is also called on the output of `useMessages`' `select`, which is a flat `Message[]` and not
`{pages, pageParams}`. Built as written, the list breaks. The fix is one sentence and a guard.

## Responses checked

| Earlier finding | Writer's response | Outcome |
|---|---|---|
| 1 critical — refetch re-anchors / detaches | D29: `LATEST = {latest:true}` as the latest page's param; `pinToPresent` in `structuralSharing`; D15 corrected. Tests: `pinToPresent` both sides, the two hook refetch tests, `.jump` current page + join-ack, `.window` refetch after 60 | **resolved in design.** `??` can no longer fall through to the held anchor (`infiniteQueryBehavior.js:66`). `setData` → `replaceData` → `structuralSharing` runs on every fetch result and `setQueryData` (`query.js:68-69,300`; `utils.js:195-197`; `queryClient.js:92-102`). The mechanism has one gap: Finding 1 below |
| 2 major — races with the detached rule | D30: (a) `applyAndReapply` re-runs after the in-flight `fetchPreviousPage` lands (`useChannelSocket.ts:183-190`, `isFetching` exact covers a page fetch); (b) the send's `onSuccess` re-applies through `reapplyAfterFetch`, moved to `useMessages.ts`. Both orders tested | **resolved.** The other order of (b), an ack before the reset starts, is harmless: the reset reads the latest page, which already holds the persisted message |
| 3 major — `applyReadReceipt` | D31; Task 7 writes the zero count only when `reachesPresent`, otherwise invalidates (`readCache.ts:125`'s existing path). Test with its positive | **resolved** |
| 4 major — reds that are green | `wait`/`found` marked green at red, with the wrong build named; `hasPreviousPage` test carries its positive (`'p-newer'` → true) | **resolved** |
| 5 minor — error branch flash | D19 + Task 7; the not-found test asserts no `alert` while the plain request is held | resolved |
| 6 minor — Conventions §4.1 | Task 10 line; file map row | resolved |
| 7 minor — empty older page | D11: the request's own cursor; Task 2 test follows it | resolved |
| 8 minor — references | Task 8 extracts `loadOlder`; `:263` | resolved |

## Findings

### 1. `structuralSharing` also receives `select`'s flat array, so `pinToPresent` breaks the list — major
**Where:** Decision 29(b); Task 3 interface (`structuralSharing: (old, next) => replaceEqualDeep(old,
pinToPresent(next))`); Task 7 · **Checked:** installed `@tanstack/query-core` 5.101.4,
`build/modern/queryObserver.js:286-303`; the `.d.ts` type `structuralSharing?: boolean | ((oldData:
unknown | undefined, newData: unknown) => unknown)` (`_tsup-dts-rollup.d.ts:1843`);
`useMessages.ts:89`, where `select` flattens the pages into one reversed `Message[]`.

`createResult` runs `data = options.select(data)` and then `data = replaceData(prevResult?.data,
data, options)` (line 293). That is the same `structuralSharing` function, now called with the
selected `Message[]`. Decision 29 says the function "runs on every fetch result and every
`setQueryData`". That is true, but it misses this third call. On an array, `pinToPresent` reads
`data.pages[0]`, and one of two things happens:

- It throws. The error is caught as a select error (`:296-303`) and the observer reports `error`,
  so every list renders its error branch.
- If it is written defensively, it spreads the array into `{...data, pageParams}`, and `MessageList`
  gets an object in place of its messages.

`newData` is typed `unknown`, so `tsc` forces a cast and catches neither. The hook and list tests
would go red at GREEN. The code-writer would then have to find the cause, and work out the fix,
from a plan that says the line is correct.

**What would settle it:** decision 29 and the interface say the function is also called on `select`'s
output, and it passes through anything that isn't an `InfiniteData`. For example:
`(old, next) => replaceEqualDeep(old, isHistory(next) ? pinToPresent(next) : next)`. Another
sound option is to pin somewhere `select` doesn't reach. Either way, one named test must render the
real `useMessages` with an anchor and a window that reaches the present on its first load. It
asserts the selected messages arrive as an array and the cached `pageParams[0]` is `{ latest: true }`.
The existing hook tests in Task 3 then cover the pass-through as well.

## Left for later stages

- Round 1's list stands. D9, D12, D18, D20 and D22–D24 are **assumed** and defensible. D17 drops a
  detached window on unmount, so Back returns to the present, and acceptance should check that
  reading.
- Minor: Task 2's contract block reads "older: prevCursor = cursor(items[0])". The empty-page case
  is only in decision 11 and its test. The test pair should follow the decision.
- D18: while detached, a send shows no optimistic row, only "Loading messages…" until the latest page
  lands. This is recorded and assumed. The person reading the run should know it is a visible change
  from today's instant row.

## Checked and sound

- HEAD `7ddecf3` sits on the round-1 commits, and base `c7b0bd6` is still `main`. Only the plan
  changed since round 1.
- The plan is 585 lines without *Review responses*. The sections, the RED-before-GREEN order with the
  test-reviewer gate, the empty *Found while building* and the absence of any commit are all
  unchanged.
- `query.fetch` copies observer options (`query.js:195-203`), and `queryCache.build` returns the
  existing query with the observer's options, so manual `setQueryData` writes are pinned too.
- `resetQueries` clears data without going through `setData`, and the reset's first page is
  `initialPageParam` (`{around}`), as D15 says.
- `reapplyAfterFetch` has a second caller (`useChannelSocket.ts:269`). The file map's "import it from
  `useMessages`" covers both, and there is no import cycle: `useChannelSocket` already imports from
  `useMessages`.
- `useSendMessage(socket, ws, _channelId, …)` takes the channel as a hook argument
  (`useMessages.ts:345-348`), so `mutationKey: sendKeys.channel(ws, _channelId)` can be built.
- `loadedPageCount`'s only users (`MessageList.tsx:42,164`, `useMessages.test.ts:14,148-157`) are in
  the file map.
- The new tests' expected reds are real. With the anchor ignored and no `getPreviousPageParam`, no
  `around` or `direction=newer` request ever goes out, so the second-half assertions and timeouts
  fail rather than pass.
