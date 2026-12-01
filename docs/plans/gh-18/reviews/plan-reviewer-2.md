# Plan review — gh-18, round 2: approved

All five round-1 findings are fixed in the plan, and I checked every new claim the fixes
rest on against the repo and the installed TanStack Query. Decision 29 answers the
pending-or-stale resolution race with a recorded, defensible reading. Five SearchBox tests
pin it, and each would fail today's box and a build that parses the empty cache. No
critical or major finding is open. Three minor notes go to later stages.

## Responses checked

| Earlier finding | Writer's response | Outcome |
|---|---|---|
| 1. Resolution against a pending or stale directory or list (major) | Decision 29 (**assumed**): parse against the cache; on a `from:`/`in:` miss, refetch both once with `cancelRefetch: false`, parse again, then fall back to words. A failed refetch falls back the same way. A workspace switch drops the submit. Five SearchBox tests; Task 7 and Task 8 updated | **resolved**. Checked: `query-core/build/modern/queryClient.js:165-176` (`findAll(filters)`, no default `type`; `.catch(noop)` unless `throwOnError`); `query.js:184-191` (an in-flight fetch is joined when `cancelRefetch` is false). That holds for a pending query with no data too, so the held-directory test is sound. `useChannels.ts:43` (`select` is observer-only, so `getQueryData` gives the page and needs `.items`, as the plan says). `useChannels.ts:63-66` (`useChannelListRefresh` uses the same call). `test/api.ts:439-453` (`membersBy`, per-workspace call count, promise holds the fetch, request recorded on arrival). `test/render.tsx:31` (`retry: false`, so "two calls" on a failed refetch is exact) |
| 2. "Elasticsearch not asked" untested (minor) | `test_an_in_with_nothing_visible_never_asks_elasticsearch` with a 503 positive | **resolved**. Checked: `test_search.py:234-240` is the pattern cited |
| 3. Unknown-name test green at red (minor) | Folded the positive in: `from:@gracy from:@"Grace Hopper" standup` | **resolved**. It is red until parsing exists |
| 4. No cross-field integration combination (minor) | `test_from_in_and_after_together_need_all_three`, with each extra excluded by exactly one filter | **resolved** |
| 5. `%2B` warning in doc 02 (minor) | Added to Task 8 | **resolved** |

## Findings

None at critical or major.

## Left for later stages

- **Decision 29 and the directory tracker (code pair).** The directory's `queryFn` goes
  through `directoryTracker.load` (`directoryRefresh.ts:97-125`). A SearchBox refetch
  starts with `ownStarting` false, so the tracker treats it as a fetch "for another
  reason" and clears the `departed` set (`:114-117`). Any departed id still on screen, such
  as a chip for "Unknown person" or an author who left, then asks for one more
  refetch on its next render. Each missed submit costs at most one extra directory
  fetch, and the cost is bounded. The tracker's own contract says this is the intended
  behaviour, so it needs no change. The test pair should know about it if a call count on
  `SearchPage` ever includes a directory with departed ids. The SearchBox tests render
  no `nameFor`, so their counts of one, two and three hold.
- **Detecting a miss (Task 7).** The bullet says "or reparse and compare `q` before and
  after a refetch". That can't decide whether to refetch, because the refetch hasn't
  happened yet. The code-writer needs a pre-refetch signal: `parseSearchText` reporting
  the missed tokens, or `unresolvedWarnings(q)` filtered to `from`/`in`. A bad date must
  not trigger a refetch (decision 29 says "`from:`/`in:` token"). No test pins that, and
  none needs to.
- **`test_an_in_with_nothing_visible_never_asks_elasticsearch`'s expected red.** It
  says "503", which holds only if the test also sends a `q`. Without one, today's route
  answers 400 (`q` required). Either way the test is red. The test-writer should send a
  `q`, so that only `in` decides the result.
- Round 1's notes still stand: chip dates at noon UTC (pin the zone if convenient);
  D23's Kolkata→New York date shift is correct for a fixed instant, and the human should
  know about it; `toLowerCase` vs Auth's `casefold`.

## Checked and sound

- Base commit `26f5153`: matches `main` in the primary checkout (`git worktree list`,
  `git log -1 main`). The plan is the only file changed since round 1, apart from `run/`.
- Length: 569 lines, about 549 without *Review responses*, within 250–600. *Found while
  building* is empty.
- The new tests are all RED in Tasks 2 and 3. No GREEN task writes a test. Decision 29 is
  added to D52's assumed list (Task 8) and to doc 06's §5.4 line.
- Each new SearchBox test's expected red is what today's box does. Today's box
  navigates synchronously with the whole text as `q` and reads no directory, so it shows
  zero members calls.
- The workspace-switch test anchors its negative on A's request being answered, and
  shows the positive through B's plain-words submit.
- *What no test covers* now declares that a second Enter can join a pending wait, a gap
  MemoryRouter can't count.
- Everything else was checked in round 1 and the rework didn't touch it.
