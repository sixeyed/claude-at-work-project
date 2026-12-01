# Send-back — gh-18, from the code-reviewer (round 1) to the test-writer

The build passes every approved test, and the full suites are green. Two probes against the real,
unmutated code still fail. Each one is a major behaviour that no approved test covers. This repo
fixes a bug test-first (CLAUDE.md, D32), so the test pair writes the red tests below. The
test-reviewer gates them, and then the code-writer fixes the code. **The plan does not need to
change.** Both behaviours are already in it: Req 3, Req 8 and decision 29. The rest of the review
is in `reviews/code-reviewer-1.md`. The code-writer should read it when the work comes back, for
the minor findings.

## 1. A date in the URL that the SPA did not write crashes the whole app — major

**Where:** `searchSyntax.ts` `formatFilterDate` (line 83), called in render by
`SearchFilterChips.tsx:59` and `:68`.

`filtersFromParams` takes any string for `after` and `before`. `formatFilterDate` calls
`new Date(iso)` and passes it to `Intl.DateTimeFormat#formatToParts`. For a value that is not a
date, that throws `RangeError: Invalid time value` during render. The app has no error boundary
(`grep ErrorBoundary src/frontend/src` finds nothing), so React unmounts the root and the user
sees a blank page. Two inputs reach this:

- a hand-edited or shared link, `/search?q=x&after=soon`;
- an offset written with a raw `+`, `after=2026-11-01T00:00:00+01:00`. The `+` arrives as a
  space, which is the exact case doc 02 §3.1.6 warns about. The server answers it with a 400 on
  `errors.after`, and Req 3 and Req 8 expect the page to show that 400. Instead the page never
  renders.

**What ran:** a probe in the sketch (`src/features/search/probe.review.test.tsx`):

```tsx
it.each(['soon', '2026-11-01T00:00:00 01:00'])('renders the page for after=%s', async (after) => {
  auth.members([GRACE_HOPPER])                       // aWorkspaceMember({ id: 'user-grace', displayName: 'Grace Hopper' })
  messaging.get('/api/v1/channels', { items: [GENERAL], nextCursor: null })
  messaging.problem('get', '/api/v1/search/messages', 400, {
    title: 'Bad Request',
    detail: 'Use an ISO 8601 timestamp with an offset.',
  })
  renderWithProviders(<SearchPage accessToken="token" workspaceId={WORKSPACE_ID} />, {
    route: `/search?q=x&after=${encodeURIComponent(after)}`,
    path: '/search',
  })
  expect(await screen.findByText('Use an ISO 8601 timestamp with an offset.')).toBeInTheDocument()
})
```

Against today's code, both cases fail with `RangeError: Invalid time value` at
`formatFilterDate src/features/search/searchSyntax.ts:89`, reported as an uncaught exception from
`SearchFilterChips`.

**The smallest fix:** `formatFilterDate` returns its input unchanged when
`Number.isNaN(new Date(iso).getTime())`. The chip then reads `after: soon`, and the request still
goes out, so the server's 400 shows through `ProblemBanner`. I applied exactly that line in the
sketch, and both probe cases passed alongside all 68 approved search tests. The test goes in
`SearchPage.test.tsx`, under *SearchPage filters*. If the test pair wants to pin the chip's text
too, `after: soon` is what the fix shows. That label is a choice the plan does not make (decision
23 covers only valid dates), so record it as **assumed**.

## 2. A second Enter during decision 29's wait adds a second history entry — major

**Where:** `SearchBox.tsx:69-74` and `:84-98`.

Decision 29 says: "After the wait the target is compared with the location as it is then (a ref),
so a second Enter that joined the same wait is a resubmit, not a second history entry." Doc 06
§5.4 says a resubmit "adds no history entry". The ref `latest` is updated only in an effect, which
runs after a commit. Both waiting submits resume in the same microtask run. The first navigates.
The second still reads the old `search`, finds that the target differs from the old location, and
navigates again, so there are two `/search?…` entries and Back is a no-op once. The plan's *What no
test covers* says MemoryRouter can't count history entries. It can, through Back.

**What ran:** a probe in the sketch:

```tsx
function Back() {
  const navigate = useNavigate()
  return <button onClick={() => navigate(-1)}>back</button>
}

it('a second Enter during a wait adds one history entry, not two', async () => {
  let release!: () => void
  const gate = new Promise<void>((r) => { release = r })
  auth.membersBy((_ws, call) => (call === 1 ? gate.then(() => [GRACE_HOPPER]) : [GRACE_HOPPER]))
  const { user, location } = renderWithProviders(
    <><Back /><SearchBox accessToken="token" workspaceId={WORKSPACE_ID} /></>,
    { route: '/', path: '*' },
  )

  await user.type(box(), 'from:@"Grace Hopper" standup{Enter}')
  await user.type(box(), '{Enter}')                  // joins the same wait: the box was not remounted
  await vi.waitFor(() => expect(membersRequests()).toHaveLength(1))
  release()
  await vi.waitFor(() => expect(location().search).toBe('?q=standup&from=user-grace'))
  await sleep(30)

  await user.click(screen.getByRole('button', { name: 'back' }))
  expect(location().pathname).toBe('/')              // fails today: '/search'
})
```

It uses the existing `beforeEach` stubs of `SearchBox.test.tsx`, with the channel list and the
directory. Against today's code it fails with `expected '/search' to be '/'`.

**The smallest fix:** in `finish`, after `navigate(target)`, record the destination in the ref
immediately, so a second resume compares against it:
`latest.current = { ...now, onSearchPage: true, search: target.slice('/search'.length) }`. With
that change in the sketch, the probe passes and so do all 68 approved search tests. The test goes
in `SearchBox.test.tsx`, under *resolving against a directory or list that is pending or stale*.
The plan's *What no test covers* line about decision 29's second Enter no longer holds, so the
test-writer should say so in the red report.

## Optional, minor — for the test pair to pin if it chooses

An `after` or `before` far from now is a 500 or a malformed Elasticsearch bound, not a 400:
`search.parse_filters(after="0001-01-01T00:00:00+01:00")` passes, and then `_bound` raises
`OverflowError: date value out of range` when it converts to UTC (and the same for
`9999-12-31T23:59:59-01:00`). `0100-01-01T00:00:00Z` passes and gives `"100-01-01T00:00:00.000Z"`:
Python's `%Y` does not pad years below 1000. I checked this with a unit probe in the sketch. I did
not check what Elasticsearch does with that string, so that part is **unverified**. A unit test in
`test_search_filters.py` that expects a `FilterError` on the field would hold it, and so would a
check in `_instant` that the UTC year is between 1000 and 9999. See the review's finding 3.
