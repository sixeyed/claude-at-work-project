# Test review — gh-19, round 1: changes_requested

The red is real — 20 of 20 Python integration tests, the unit file's collection error, and 104 Vitest tests fail for the reasons the report gives — but it is not yet a gate a correct build can pass. Sketched against a throwaway build, **three tests can never go green** (a `traceId` equality, an inverted thread fixture, two socket tests that read stale hook state), **four more fail a plan-faithful build or let a wrong one through**, and two carried-over behaviours lost their tests. Nothing outside the tests changed.

## Expectations

Written from the issue, the plan and the code as it stands, before opening the red report or any test.

**Backend, unit (`test_history_window.py`).** Today `messaging.messages` has no `history_mode`, `window_sizes`, `is_anchor`, `HistoryParamsError`: one `ImportError` at collection, right for every test in the file. Vacuous: `window_sizes` pinned at 50 only (a `limit // 2` vs `limit/2` rounding hides) — need odd limits and 1; `history_mode` with no case for `older` without a cursor; `is_anchor` where the "other channel" fixture is also a reply (two guards coincide) — each input must flip alone, and the tombstone must be True. Wrong builds: `limit` split `(limit-1)//2`; anchor accepted for a reply; tombstone rejected.

**Backend, integration (`test_history_window.py`).** Today the route ignores `around`/`direction`, so red is body assertions (newest page) and `KeyError: 'prevCursor'`, `200 != 404`. Vacuous: the 404 tests passing because the route 404s anyway (assert detail `"No such message."`); "cannot see" where the channel is invisible so the channel guard fires first; `around` at oldest/newest each pinned one side only; `newer` walk with a single page; ordering "newest first" unchecked on newer pages; tombstone with no `deletedAt`. Issue clauses: "about half older, half newer, and the message itself", "`prevCursor` null at the present", "Without `direction`, paging is older". Wrong builds: `>= id` replaced by `> id` (anchor dropped), duplicates between window and newer page (the overlap row), `prevCursor` always set, `OFFSET`, a newer page served oldest-first, anchor from another workspace served.

**SPA pure (`messageLink`, `jump`, `useMessages`, `readCache`, `actionRules`).** Red: module not found for `messageLink`; `is not a function` for new exports. Vacuous: `nextJumpStep` tests where the old function passes by accident (the plan flags `wait`/`found`); `pinToPresent` only one side; `isHistory` only truthy; fixtures where origin is the imported constant. Clauses: reply link is `?thread={root}&message={reply}` in that order, absolute is origin + relative. Wrong builds: link with workspace; reply link with only `message`; `nextReplyJumpStep` with a cap; `reachesPresent` true for an absent key being treated as detached.

**SPA hooks/components with timers and races (`useMessages` hook tests, `useChannelSocket`, `MessageList.jump/window`, `MessageItem` copy timer, `ChannelView.link`).** Highest risk of tests no correct build can pass (fake timers with `waitFor`, MSW held responses, TanStack `resetQueries` timing) — these need a sketch. Vacuous: "Link copied for 2 s" tested with only the disappear half; negative "not inserted while detached" without the positive after reaching the present; highlight fade at one instant; "waits for refetch" checked synchronously; `Back after jump starts at the present`. Wrong builds: live message inserted while detached; marker moved while detached; `refetchHistory` reading `around` forever (decision 29); latest param `undefined`; send while detached showing nothing at all; `JUMP_PAGE_CAP` retained; highlight never removed; a 404 on `around` rendering the error alert.

**Existing tests.** `test_pagination.py:135` must change to carry `prevCursor: None`, and nothing else loosened; jump/MessageItem/MessageActions edits must only change what the plan names. Cap tests removed only as the plan says.

**BDD.** Cannot run: `--collect-only` and `--generate-missing` must bind every step; the final `Then` must show the server (a window loaded by a fresh page.goto, Jump to latest, then the newest message). The vacuous version highlights without proving the window was loaded; the plan's 60 fillers make Jump to latest the discriminator.

## What ran

- `uv run pytest src/services/messaging/tests/unit/test_history_window.py` → collection error `ImportError: cannot import name 'HistoryParamsError'`: right, every test needs the names.
- `uv run pytest …/integration/test_history_window.py …/integration/test_pagination.py` (Docker up) → **20 failed, 12 passed**. The 20 are the 19 new tests (5 parametrized 400 cases included) plus `test_an_empty_channel_pages_to_nothing`; each fails on bodies, `KeyError: 'prevCursor'` or `200 != 404/400`, as the report says. The 12 passed are the untouched pagination tests.
- `npm --prefix src/frontend test` → 948 passed, **104 failed**, all in the files the report lists (matches the report). Failure lines match the *Observed red* column: `is not a function`, `Unable to find role="button" and name "Jump to latest"`, `Unable to find … "Copy link"`, `Failed to resolve import "./messageLink"`, request-list assertions.
- `npm --prefix src/frontend run typecheck` → only missing-name errors (`HistoryPage`, `linkTargets`, `nextReplyJumpStep`, `./messageLink`, `historyQuery`, `isHistory`, `pinToPresent`, `reachesPresent`, `windowAnchor`, `'link'`, a 4th `useMessages` argument), as *Types* says.
- `uv run pytest tests/bdd --collect-only -q` → 33 collected; `--generate-missing` prints no stub: every step binds. `ruff check` clean on the BDD and Messaging tests.
- **Backend probe** (`sketch.sh service messaging`, a 10-line test on the existing route): two 404s from two requests → bodies differ on `traceId` (and, for different paths, `instance`).
- **Frontend sketch** (`sketch.sh frontend`): a correct build to the plan's interfaces — `useMessages` (params, `LATEST`, `pinToPresent`, `isHistory`, detached upsert, `sendKeys`, `reapplyAfterFetch`), `jump.ts`, `messageLink.ts`, `useMessageJump`, `MessageList` (anchor, reset effect, Jump to latest, newer paging, detached reads, unmount drop, send-return), `actionRules`/`MessageActions`/`MessageItem` (Copy link), `readCache`, `useThreadJump`/`ThreadPanel`. Results against the **tests as written**:

| Files | Result |
|---|---|
| `jump.test.ts`, `messageLink.test.ts`, `actionRules.test.ts`, `readCache.test.ts`, `MessageItem`, `MessageActions`, `MessageList.actions`, `ThreadPanel`, `App.links` | **all green** |
| `useMessages.test.ts` | 42/44 — `fetchPreviousPage asks for…` and `stays there across a refetch` red (finding 2) |
| `useChannelSocket.test.tsx` | 21/23 — both window tests red (finding 2) |
| `MessageList.jump.test.tsx` | 12/14 — `already loaded…` and `waits for a refetch in flight…` red (finding 4) |
| `MessageList.window.test.tsx` | 8/12 — first-test, `sending while detached` and two more red until adjusted (findings 5, 6) |
| `ChannelView.link.test.tsx` | 4/5 — `pages back … no cap` red (finding 3) |

  With the test-side adjustments named in each finding applied **in the sketch copy only** (`waitFor` on `hasPreviousPage`, a delayed ack, a second `atBottom()`, a realistic seed): `useMessages` 44/44, `useChannelSocket` 23/23, `MessageList.jump` 14/14, `MessageList.window` 12/12.
- **Wrong builds** (one per run, then reset): no `pinToPresent` → 2 hook tests red; pinning also applied to `select`'s array (no `isHistory` guard) → 7 red; detached live insert → 3 red; no `reapplyAfterFetch` in the send → the ack-first test red; reads while detached → the reads test red; refetch waits only for `forward` page fetches → `waits for a newer-page fetch` red; no drop of a detached window on unmount → `Back after a jump` red; copy timer not restarted → `a second copy restarts` red. **Passed (findings):** latest param `undefined` (all hook tests green); stick-to-bottom while detached (`a newer page keeps the reader` green); a 404 that flashes the error alert (`isn't there` green).
- `sketch.sh clean` run; `git status --short` shows only this review.

## Coverage

| Plan test or expectation | Test as written | Outcome |
|---|---|---|
| T1 unit rules (7) | `test_history_window.py` unit, 5+6 cases; odd limits, limit 1, each refusal, anchor inputs flipped alone, tombstone True | present — sound (read; pure functions, `a_message` takes overrides) |
| T2 route: window, both ends, newer walk, older continues, `prevCursor` on older/empty/latest, tombstone, 404s, 400s | 14 tests + 5 cases | present — all but one sound; `…cannot_see…` can never pass (finding 1) |
| `test_pagination.py:135` | `prevCursor: None` added, nothing else touched | present |
| `messageLink`, `linkTargets`, `nextJumpStep`, `nextReplyJumpStep` | as the plan | present — sound (green against the sketch) |
| `historyQuery`, `reachesPresent`, `windowAnchor`, `pinToPresent`, `isHistory`, upsert detached rule | as the plan | present — sound |
| hook tests: window start, `fetchPreviousPage`, `hasPreviousPage`, flat select, 29a, 29b, refetch waits | 7 tests | present — 2 racy (finding 2); 29a's "undefined latest" half pins nothing (finding 4) |
| `readCache` receipt vs window | both halves | present — sound |
| socket race 30a, both orders | 2 tests | present — both racy (finding 2) |
| Copy link: menu, 2 s notice (1999/1), restart, reply link, tombstone, refusal | `MessageItem`, `MessageActions`, `actionRules` | present — sound |
| live delete keeps "⋯" (channel and thread) | `MessageList.actions`, `ThreadPanel` | present — sound |
| `.jump` rewrite (12 rows) | 14 tests | present — 2 conflict with the plan's design (4); 3 carried-over tests dropped (8) |
| `.window` (10 rows) | 12 tests | present — 3 need changes (5, 6, 7) |
| `ChannelView.link` (5) | 5 tests | present — one inverted (3) |
| `App.links` | green by design | present |
| BDD journey | `message_links.feature` + 4 steps | present — binds; cannot run |

## Findings

### 1. `…cannot_see_answers_as_an_unknown_one` can never pass — critical
**Where:** `messaging/tests/integration/test_history_window.py`, `assert hidden.json() == unknown.json()` · **Checked:** ran a probe on the existing route — two 404s from two requests differ on `traceId` (`84c7…` ≠ `9c55…`); `shared/problems.py:109-122` generates a fresh `uuid4().hex` unless the request carries `traceparent` or `X-Correlation-Id`, and the test sends neither.
No build, correct or wrong, makes the two bodies equal, so the test stays red after Task 5. **Fix:** compare the Problem minus `traceId` (`{k: v for … if k != "traceId"}`), or compare `type`, `title`, `status`, `detail`. Keep the status equality and `detail == "No such message."`. (`instance` is the same path in both calls, so it is fine.)

### 2. Four tests read hook state right after `act`, and fail a correct build — critical
**Where:** `useMessages.test.ts` · `fetchPreviousPage asks for cursor=<prevCursor>&direction=newer and prepends` (`result.current.data` / `hasPreviousPage` straight after `await act(() => fetchPreviousPage())`) and `a window that reaches the present stays there across a refetch` (`expect(result.current.hasPreviousPage).toBe(false)` the same way); `useChannelSocket.test.tsx` · both `a window and the live socket` tests (`vi.waitFor(() => expect(result.current.isFetching).toBe(false))` after `release()`) · **Checked:** run against the correct sketch, all four red, twice; the cache already held the right data (the test's own `cacheOf` assertion passes), but `result.current` was one notification behind (TanStack notifies observers on a `setTimeout(0)`). The socket tests' `isFetching === false` is true *before* the newer page lands, so `pages[0]` is still the window row `six` (`expected [ 6 ] to equal [ live, 7 ]`). With `await vi.waitFor(() => expect(result.current.hasPreviousPage).toBe(false))` (and `…data…toEqual` in the first) in their place, the sketch passes all four — the existing `useThread.test.ts:85` has the same shape for the same reason.
**Fix:** wait on the last effect — `hasPreviousPage === false` (or the cache's `pages.length === 2`) — not on `isFetching`, and wrap the post-`act` reads in `vi.waitFor`.

### 3. `the thread pages back to an older reply with no cap` targets the newest reply — critical
**Where:** `ChannelView.link.test.tsx` · `const pages = Array.from({ length: 12 }, (_, i) => [replyAt(12 - i)]); const target = replyAt(12)` · **Checked:** ran with a sketched `useThreadJump`/`ThreadPanel`: red, `expected [ null ] to deeply equal [ null, 't2', … ]`.
Thread pages are newest first (`aThreadPage` doc, `useThread`'s reverse), ids are time-ordered, and `replyAt(12)` has the highest id — so it is on page 1 and no correct build pages at all. The "twelfth page" comment is wrong. The wrong build the test exists for (a cap of ten pages) passes the highlight half. **Fix:** `target = replyAt(1)`, which is on page 12; the cursors `[null, t2…t12]` then hold. A build capped at 10 pages must be shown red by it.

### 4. Two `.jump` tests are seeded so that the plan's own build fails them — major
**Where:** `MessageList.jump.test.tsx` · `cachedLatest()` (`pageParams: [undefined]`) used by `a link to a message already loaded…` and `waits for a refetch in flight before loading a window` · **Checked:** sketch to Task 7 as written (`anchor` initial = `linkTargets(params).channel`, `initialPageParam` `{ around }`): both red, `expected [ { around } ] to deeply equal [ {} ]` — the refetch reads `oldPageParams[0] ?? initialPageParam`, and a hand-seeded `undefined` falls through to the held anchor. With the seed `[{ latest: true }]` — what TanStack stores after any real load — both go green on the plan's build; a build that takes the anchor only when nothing is cached also passes the `undefined` seed.
The test comment says the list "must still read `undefined` as the latest page (decision 14)", but nothing in the plan's design does that, so the code-writer would have to depart from the plan to pass. Separately, the stated purpose — failing a build whose latest param is `undefined` — is not delivered: that build (`initialPageParam: undefined`, with `pinToPresent` on) passes **every** hook test and both `.jump` tests under a realistic seed, because the first load is pinned anyway. **Fix:** seed `pageParams: [{ latest: true }]` and drop the claim about the `undefined` build in the file and the report; or keep the seed and record in *For the code-writer* that the initial anchor must be cache-aware. The first is smaller.

### 5. `shows Jump to latest while short of the present…` needs a behaviour the plan does not build — major
**Where:** `MessageList.window.test.tsx`, first test: one `atBottom()`, then `waitFor(newerAsked(asked)).toHaveLength(2)` · **Checked:** plan-faithful sketch (Task 7: `onScroll` near the bottom calls `loadNewer`; "wanted" ref only for a scroll that lands during a refetch): red, `have a length of 2 but got 1`. Adding the second `atBottom()` after `message 14` (as `scrolling to the bottom loads newer pages until the present` does) makes it green.
Nothing fires a second scroll event, so the test requires the list to keep loading newer pages by itself while the reader sits at the bottom — an auto-continue the plan never describes and the other tests do not need. Over-pinning. **Fix:** a second `atBottom()` before the second-request wait.

### 6. `sending while detached returns the list to the present` acks instantly, which the plan's mechanism cannot see — major
**Where:** `MessageList.window.test.tsx`, `socket.onEmit('send_message', () => ({ ok: true, data: sent }))` · **Checked:** plan-faithful sketch (`useIsMutating({ mutationKey: sendKeys.channel(…) })` in an effect): red, "Unable to find … sent from the window", the window never left. `FakeSocket` acks on a microtask, the mutation settles before TanStack's `setTimeout(0)` notification, and `useIsMutating` goes 0 → 0 and never re-renders. With a 50 ms ack the same build is green.
The other three send tests (`sending()`) already hold the ack, as a real network would. **Fix:** delay the ack (a deferred released after the plain request is seen, or `setTimeout`). Say so in the report if instead a different trigger is intended.

### 7. `a newer page keeps the reader where they were` passes a build that sticks to the bottom — major
**Where:** `MessageList.window.test.tsx` · **Checked:** wrong build = the stick rule without the "reached the present before the growth" condition: **green**. The window opens on `?message=`, so the 2 s highlight (`jump.jumping`) is still running when the newer page lands, and the existing rule `(!jump.jumping || previous === 0)` already stops the stick. With `await sleep(2100)` after `openWindow()` the wrong build gives `expected 1500 to be 750`, and the correct sketch passes.
So the new rule "a newer page does not stick the reader" (Task 7) has no test. **Fix:** wait the highlight out (fake `setTimeout` and advance 2000, as the reads test does, or `sleep(2100)`) before scrolling.

### 8. Two carried-over behaviours lost their tests — major
**Where:** `MessageList.jump.test.tsx` dropped `does not pull to the bottom when a message arrives mid-jump` and `holds reads off when a jump starts on the open channel, after flushing a held read` · **Checked:** read the old file at `c34766a:…MessageList.jump.test.tsx:353,399` against the code. The report says the cap and detached-insert rules made them obsolete. They did not: both behaviours stay in `MessageList.tsx` and the plan keeps them (the stick rule `!jump.jumping || previous === 0`; `if (jump.jumping) flush()`), and both are reachable on a list that is attached — a link to a message already in the loaded history, a live message during the 2 s highlight, a read held by the throttle when a link is followed on the open channel. Weakening existing assertions without the plan saying so is the gate's concern; the writer flagged it and asked to be told.
**Fix:** restore both against the new fixtures (`cachedLatest()` with the target loaded: a `message_received` via `upsertMessage` during the highlight must not scroll; navigate to `?message=` on the open channel with a held read and expect the flush, then no read until the highlight ends).

### 9. `a message that isn't there…`'s "no alert while held" cannot fail — minor
**Where:** `MessageList.jump.test.tsx` · **Checked:** wrong build = a 404 on `around` renders the list's error branch (`role="alert"`) for the renders before the reset effect clears it: **green**. The alert exists only for those renders; `findByRole('status')` resolves after they are over. Decision 19 asks for exactly that to never show. **Fix (optional):** attach a `MutationObserver` on `document.body` before `renderList` and assert no `role="alert"` node was ever added; otherwise drop the claim from the report.

## Left for later stages

- **Code-writer:** the notice must render in the loading branch too (`findByRole('status')` while the plain request is held); `jump.test` `nextJumpStep` calls take `windowAnchor` as a plain string/null. Wrapped in finding 4: if the seed stays `undefined`, the initial anchor must be cache-aware.
- Decisions D17 (Back drops a detached window — now pinned by `Back after a jump…`, and a build without the drop fails it) and D18 (no optimistic row while detached) are *assumed* in the plan; acceptance should look at both. Not a test issue.
- **Accepted departures:** `follows only the latest target` holds A and releases after navigating (the other order depends on the implementation's choice); `Back after a jump` fails at its own detached check rather than at the remount (a build with no drop is red either way — verified); the two extra edited tests in `MessageList.actions`/`ThreadPanel` are existing tests Copy link breaks, so RED work; `MessageActions.test.tsx` fails whole-file at red as the plan says.
- Minor: the history stub is written out three times (`.jump`, `.window`, `ChannelView.link`); a shared helper would do — the plan named none, so left.

## Checked and sound

- Red for the right reason: every Python test, every `is not a function`/`Unable to find` line matches the report and the plan, apart from the three that can never go green (findings 1–3).
- The `useMessages` hook tests for `pinToPresent`/`isHistory`/the flat `select` fail both builds named in plan review 3 (no pin; pin on `select`'s output) and pass the correct one.
- `refetchHistory` waits for a newer-page fetch: a build that waits only for `forward` fails it.
- Detached `upsertMessage`, reads held off while detached, the send-ack race (ack first, page first) and the unmount drop each fail the wrong build they name.
- Copy link: the 1999/1 pair, the restart, the reply link, the tombstone and the refusal are sound; a timer that is not restarted fails.
- `readCache` decision 31 has both halves; `actionRules` and `MessageActions` have no vacuous assertion.
- No existing assertion weakened in a changed file except the two carried-over tests in finding 8; the 12 other existing pagination tests still pass.
- The report matches the tree: every changed file is in the plan's file map; no production code, config or docs touched.
- BDD: every step binds; no selector outside the page object; the last `Then` reads the newest message after Jump to latest, and the 60 fillers make Jump to latest the discriminator.
