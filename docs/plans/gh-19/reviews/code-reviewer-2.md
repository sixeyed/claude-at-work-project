# Code review — gh-19, round 2: approved

The fix for finding 1 is the one the send-back asked for. `returnToPresent` now sets `wasAtBottom.current = true`
for every caller. The test pair's two new tests hold the fix: they catch its removal. Every layer the plan names
is green at this tree. One minor gap remains, in the record. The code-writer's attempt to update the green report
was refused, so the report still describes round 1. It is left for the human below.

## Responses checked

The green report has no *Review responses* section for this round (see finding 1). I checked the work against the
send-back itself and the red report's round-4 responses.

| Earlier finding | Writer's response | Outcome |
|---|---|---|
| CR-1 #1: a return to the present opens at the oldest row (major) | Test pair: two red tests, `.window` "sending from the middle of a window…" and `.jump` "a missing link followed on a scrolled list…", gated by test-reviewer-4. Code-writer: `wasAtBottom.current = true` is the first line of `returnToPresent` (`MessageList.tsx:183-185`, with a comment naming the three callers), and the now-redundant line in `onJumpToLatest` is removed | **resolved** |
| CR-1 #2: `openapi/messaging.json` is not byte-identical to the generator's output (minor) | none, as expected: the review left it for the human | **still left for the human** |

## What ran

- `git diff fdff3ef HEAD`: code changed in `MessageList.tsx` only (+3 −2). The two test files gained one test
  each; existing tests are untouched. Otherwise only `02-red-tests.md`, `docs/test-report.md` and run files.
- `npm --prefix src/frontend test` → **1059 passed** (1059). That is round 1's 1057 plus the 2 new tests.
- `npm --prefix src/frontend run typecheck`, `run lint` → clean. `run build` → built (the usual chunk-size
  warning only).
- **`scripts/test.sh` evidence:** `docs/test-report.md` shows lint, unit (2698) and e2e (33) at `93828020d358-dirty`.
  `git diff --name-only 9382802 HEAD` shows only `MessageList.tsx`, the test report and run files, so that
  revision is this tree.
  - Integration (747) is still at `d0bf79d-dirty`. `git diff --name-only a803671 HEAD` shows only plan files,
    the test report and three SPA files. None is an integration input, so 747 stands.
  - `build/test-results/e2e.xml`: 33 tests, 0 failures, 0 errors, timestamped today. It includes
    `test_ada_opens_a_link_to_a_message_sixty_messages_back`.
- **Mutant M6** (sketch): `MessageList.tsx` with `wasAtBottom.current = true` removed from `returnToPresent`.
  I ran `MessageList.jump.test.tsx` and `MessageList.window.test.tsx` against it. **Caught:** both new tests
  fail with `expected +0 to be 1200`; 28 pass. That is the red the test pair recorded. Sketch cleaned.
- No other mutant was rerun. The change reaches only `returnToPresent`'s callers, and M6 covers them.

## Findings

### 1. The green report was not brought up to date for round 2 — minor

**Where:** `docs/plans/gh-19/03-green-report.md` · **Checked:** read; `run/refused.log` line 18.

The code-writer tried to append its round-2 account with a `cat >> … <<'EOF'` heredoc. The runner refused it,
and nothing replaced it. So the report still says "Green — round 1" and "1057 of 1057". It has no *Review
responses* line for the send-back and does not mention the change to `MessageList.tsx`. Nothing in it is false
about what it describes; it just stops before this round. The evidence for this round is in the committed
`docs/test-report.md` (unit 2698, e2e 33 at this tree), in the red report's round-4 responses and in this
review. A person reading the branch should take round 2's state from those. It would be blocking only if the
report claimed something untrue. It does not, so this is minor.

## Unpinned

Nothing new. Round 1's list stands (M2 the narrow 404 skip, M3 the newer-page replay, effect order, the stale
anchor, the copy timer, `windowAnchor` after pinning). Finding 1 has moved out of it: the two new tests now pin
it.

## Left for the human

- **Green report (finding 1 above):** it describes round 1 only. Round 2 added
  `wasAtBottom.current = true` to `returnToPresent` and took the line out of `onJumpToLatest`. Vitest is
  1059/1059, and lint, unit and e2e were rerun green at this tree.
- **CR-1 #2:** regenerate the OpenAPI JSON before merging, so it matches the generator byte for byte:
  `uv run python -m messaging.openapi > src/frontend/openapi/messaging.json && npm --prefix src/frontend run generate:api`.
- **From round 1, still open:**
  - D17 and D18 are *assumed* and visible to users. Back after a jump returns to the present, and a send from
    a window shows "Loading messages…" with no optimistic row. That list now opens at the newest message.
  - A narrow race has no test: a send still in flight when a link opens a window returns that window to the
    present.
  - The first real run is still to do: 600 messages, a link to the first, a reply link, a made-up id, and
    Back after a jump.

## Checked and sound

- `returnToPresent` sets the flag synchronously, before the state updates. So the fresh scroller's layout effect
  sees it on every path: Jump to latest, a send from a window (D18), and a link that finds nothing (`missing`).
- `onJumpToLatest` still sticks to the bottom: it calls `returnToPresent`, and the existing Jump to latest tests
  are green.
- M6 is caught by both new tests.
- No test, helper or fixture was changed except the two additions the test-reviewer approved. No file outside
  the plan's file map changed.
