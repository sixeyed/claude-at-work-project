# Plan review — gh-19, round 3: approved

The only open finding from round 2 was a major: `structuralSharing` is also called on `select`'s flat
`Message[]`. It is fixed in decision 29, in *Interfaces* and in two new tests. No critical or major
finding is open. This is the final round, so I checked the Review responses and the round-2 finding
only.

## Responses checked

| Earlier finding | Writer's response | Outcome |
|---|---|---|
| R2 #1 major — `structuralSharing` receives `select`'s output | Decision 29 (plan l.55) now names the third call and gives the line `isHistory(next) ? pinToPresent(next) : next`. `isHistory` is in *Interfaces* (l.289, comment l.298-299). A unit test covers both sides of `isHistory` (l.325). A new hook test (l.326) renders the real `useMessages` with an `around` window whose first load reaches the present. It asserts `Array.isArray(data)`, `isError` false, and `pageParams[0]` equal to `{ latest: true }` | **resolved.** I checked the installed `@tanstack/query-core` `build/modern/queryObserver.js:286-293` in the primary checkout: `data = options.select(data); data = replaceData(prevResult?.data, data, options)` inside the `try`. The guard passes the array through. The hook test fails both builds the finding named (pinning applied to the select output, and no pinning at all). Its expected red, "the request has no `around`" with `pageParams[0]` `undefined`, is what the anchor-ignoring code at red would give |
| R2 left-for-later: Task 2's contract block | The empty older page is now in the block | resolved |
| R2 left-for-later: D18's visible change | Left for a later stage, recorded as **assumed** | accepted. It stays below |

## Findings

None.

## Left for later stages

- Round 1's list still stands. Decisions D9, D12, D17, D18, D20 and D22–D24 are **assumed** and
  defensible. Acceptance should check two of them:
  - **D17:** Back returns to the present, because the detached window is dropped on unmount.
  - **D18:** while the list is detached, a send shows no optimistic row. It shows
    "Loading messages…" until the latest page lands. A person will see this as a change from
    today's instant row.
- **Test pair:** `isHistory`'s `next` is typed `unknown` in TanStack's `.d.ts`. The guard is
  therefore the only thing that keeps the select output from reaching `pinToPresent`. Keep the
  l.326 hook test on the real `useMessages` and its real `select`, never a copy of it.

## Checked and sound

- Worktree HEAD `c34766a` is the plan-writer's round-3 commit. Since round 2, only the plan has
  changed.
- The plan is 590 lines without *Review responses*, inside the 250–600 limit. Its structure is
  unchanged from round 2: the same sections and header, every RED task before any GREEN one, the
  test-reviewer gate, an empty *Found while building*, and no task that commits.
