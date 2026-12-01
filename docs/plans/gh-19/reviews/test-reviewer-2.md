# Test review — gh-19, round 2: approved

All nine round-1 findings are fixed in the tests, and each fix is the adjustment I verified against a correct sketch in round 1. The red is still real: 20 of 20 Python integration tests fail, 106 Vitest tests fail (104 before, plus the two restored carried-over tests), and typecheck shows only missing names. Nothing outside the tests changed.

## Responses checked

| Earlier finding | Writer's response | Outcome |
|---|---|---|
| 1. 404 body equality includes `traceId` | Comparison drops `traceId`; `detail == "No such message."` stays | resolved — `test_history_window.py:234-236` drops the key; the test now fails at red on `200 != 404`, as the others do |
| 2. Post-`act` reads one notification behind | `vi.waitFor(hasPreviousPage === false)` in the hook and socket tests | resolved — the same waits I verified green in round 1 |
| 3. Thread no-cap test targets the newest reply | `target = replyAt(1)` | resolved — `ChannelView.link.test.tsx:185`; it is on page 12, so a ten-page cap fails it |
| 4. `cachedLatest()` seeded `[undefined]` | Seeded `[{ latest: true }]`; the `undefined`-latest claim dropped | resolved — `MessageList.jump.test.tsx:245` |
| 5. Second `atBottom()` | Added | resolved — the adjustment I verified green |
| 6. Instant ack | The ack comes after 50 ms | resolved — `MessageList.window.test.tsx:395-398`, as verified |
| 7. Newer-page test ran inside the highlight | `sleep(2100)` first | resolved — line 289, with the reason in a comment |
| 8. Two carried-over tests lost | Both restored on `cachedLatest()` | resolved — see below |
| 9. "No alert" could not fail | `MutationObserver` attached before render, asserted at the end | resolved — lines 309-338; it catches a transient `role="alert"` node |

**Finding 8, read rather than sketched.**
- `does not pull to the bottom…`: a live message arrives while the target is highlighted. A stick-to-bottom build would write `scrollTop` 1200 and fail the `700` assertion.
- `holds reads off when a link is followed…`: a held read for 61 must flush on navigation, and 62 must not be read until 2000 ms. A build without `if (jump.jumping) flush()` fails at `[60, 61]`. A build without the hold fails at the 1999 ms check.
- Both are red at the gate, as the report says.

## What ran

- `uv run pytest …/integration/test_history_window.py …/integration/test_pagination.py` → **20 failed, 12 passed**. The 20 are the 19 new tests (the 400 cases are parametrized) plus `test_an_empty_channel_pages_to_nothing`. The failures are body mismatches, `KeyError: 'prevCursor'` and `200 != 404/400`. The 12 untouched pagination tests pass.
- `npm --prefix src/frontend test` → **106 failed, 948 passed**. Every failure is in a file the report lists. The two extra since round 1 are the restored tests, red at their own assertions.
- `npm --prefix src/frontend run typecheck` → missing names only: `HistoryPage`, `linkTargets`, `nextReplyJumpStep`, `./messageLink`, `historyQuery`, `isHistory`, `pinToPresent`, `reachesPresent`, `windowAnchor`, a 4th `useMessages` argument, and the plan's new `Input` fields on `nextJumpStep`.
- No new sketch. Round 2 changes only test-side adjustments I had already proved green against a correct build, plus two restored tests, which I read. The restored tests are **unverified by sketch**; neither is critical.

## Findings

None open.

## Left for later stages

- **Code-writer:** the "loading" branch of `MessageList` must render the notice (`findByRole('status')` while the plain request is held). `jump.test`'s `nextJumpStep` takes `windowAnchor` as a string or null. `jump.test.ts`'s `Input` also carries `failure`, `loadedPages`, `hasNextPage` and `failed` — build to the plan's interface.
- **Code-writer:** the two restored `.jump` tests (live message during the highlight; link followed on the open channel with a held read) were never run against a green build. If one fails, check the build before the test.
- Decisions D17 (Back drops a detached window) and D18 (no optimistic row while detached) are *assumed* in the plan. Acceptance should look at both.
- Minor: the history stub is written out three times (`.jump`, `.window`, `ChannelView.link`). A shared helper would do; the plan named none.

## Checked and sound

- Every Python and Vitest failure is the behaviour missing, not a typo, a bad path or a fixture error.
- No existing assertion is weakened. The 12 other pagination tests still pass.
- The report matches the tree. The restored tests are listed, and no production code, config or docs changed.
- BDD binding was verified in round 1 and the features are untouched.
