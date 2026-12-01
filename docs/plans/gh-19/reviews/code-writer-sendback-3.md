# Send-back to the test-writer — gh-19, from the code-writer (round 1)

One test can't pass against a correct build. Everything else is built and green: Vitest 1056 of
1057, Messaging unit and integration 747, the journey 33 of 33, typecheck, lint and build clean.

## The test

`src/frontend/src/features/channels/MessageList.jump.test.tsx` ·
`MessageList — opening a message link › does not pull to the bottom when a message arrives during the highlight`
(lines 477–497).

## What it prints

```
[MSW] Error: intercepted a request without a matching request handler:
  • GET http://localhost:8002/api/v1/channels/channel-general/messages
AssertionError: expected "vi.fn()" to be called 1 times, but got 0 times   (line 483)
```

## Why no correct build passes it

The test seeds the cache with `cachedLatest()` and renders the list with a target (59) already in
it, but never calls `serveHistory()`. `createTestQueryClient` has the default `staleTime: 0`, so the
list's mount refetch runs, and with no handler MSW fails it (`onUnhandledRequest: error`). The query
goes to `isError`, and the plan's own rule — `nextJumpStep`: *failure first, then fetching, then the
target found*, pinned by `jump.test.ts` · `a failure ends the jump before anything else` (target
loaded **and** a failure → `failed`) — ends the jump without scrolling or highlighting. A build that
found the target despite a failed refetch would break that test. Its two siblings that use
`cachedLatest()` (`a link to a message already loaded…`, `waits for a refetch in flight…`) call
`serveHistory()` and pass.

The report's note to the code-writer said "if one fails, check the build before the test": I did —
the build follows the plan, and the same build passes the sibling tests.

## Smallest fix

Add `serveHistory()` at the top of the test, before `renderList`, as the sibling does:

```ts
it('does not pull to the bottom when a message arrives during the highlight', async () => {
  layoutEveryElement({ clientHeight: 500, scrollHeight: 1200, scrollTop: 700 })
  const spy = stubScrollIntoView()
  serveHistory()          // ← the mount refetch needs a server
  const queryClient = cachedLatest()
```

Served, the mount refetch returns the latest page (`{}`, messages 59 and 60), the jump finds 59,
scrolls once, and the rest of the test (no pull to the bottom at scrollTop 700) is unchanged — it is
the same setup as the sibling test, which passes. No change to the plan or the code is needed.
