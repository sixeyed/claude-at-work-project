# Green — gh-19, round 1

Every GREEN task and the record are built and everything is green. Messaging (unit 206, integration
747), the journey (33 of 33), typecheck, lint, build and both convention checks pass; Vitest is
**1057 of 1057** after the test pair fixed the one test sent back (`reviews/code-writer-sendback-3.md`).

## Rerun after the send-back (round 2)
Only a test file changed. `npm --prefix src/frontend test`: 86 files, **1057 passed**. Typecheck clean.
`scripts/test.sh lint unit`: passed. Integration and e2e were not rerun: nothing they build from
changed; their last results (747, 33) stand in `docs/test-report.md`.

## Baseline
Not taken before building: the runner gave no chance, and the red report records the Vitest suite
at 948 passed, 104 failed with the Python files red as described. Reds I met on the way matched it
(`ImportError` for the unit file, `prevCursor`/body assertions for the integration file, `is not a
function`/`Unable to find` in Vitest).

## Built
| Task | Files | Tests now | Notes |
|---|---|---|---|
| 5 route | `messaging/messages.py`, `schemas.py`, `routers/messages.py` | unit 11 + integration 19 + pagination 13: pass | `history_mode`, `window_sizes`, `is_anchor`, `history`, `HistoryResponse` |
| 6 contract | `openapi/messaging.json`, `types/messaging.ts` | typecheck | JSON edited in place (redirect refused), then `generate:api` |
| 7 windows | `lib/api/messaging.ts`, `messageLink.ts`, `jump.ts`, `useMessageJump.ts`, `useMessages.ts`, `useChannelSocket.ts`, `readCache.ts`, `MessageList.tsx` | all pass but one | `reapplyAfterFetch` moved to `useMessages`; `loadedPageCount` and `JUMP_PAGE_CAP` gone |
| 8 links | `actionRules.ts`, `MessageActions.tsx`, `MessageItem.tsx`, `useThreadJump.ts`, `ThreadPanel.tsx`, `SearchResult.tsx` | pass | |
| 9 markup | the three testids in the above | journey passes | |
| 10 record | doc 00 §4.1, doc 02, doc 06 §5.2/§5.4, register D53 + D47, ADR `261201-message-links-and-history-windows`, Messaging README | lint | sweep: nothing left but `docs/issues/002.md` (history) |

## What ran
- `uv run pytest` (history window unit, integration, pagination): 43 passed.
- `npm --prefix src/frontend run typecheck`: clean. `run lint`: clean. `run build`: built.
- `npm --prefix src/frontend test` (whole): **1056 passed, 1 failed** (`MessageList.jump.test.tsx` ·
  `does not pull to the bottom when a message arrives during the highlight`).
- `scripts/test.sh lint unit`: lint ✅; unit ❌ **2695 passed, 1 failed** (that test; Python and the
  other Vitest files pass).
- `scripts/test.sh integration`: ✅ **747 passed** (baseline 728).
- `scripts/test.sh e2e`: ✅ **33 passed** (baseline 32), including `message_links.feature` first time.
- `python3 .claude/hooks/checks/conventions.py <changed source files>`: no findings.
  `.claude/hooks/security.sh`: "Security pass clean" (its `mktemp` noise is the script's own).
- `docs/test-report.md` is the last run's: unit ❌ (the one test), integration ✅, e2e ✅.

## Beyond the tests
- Decision 29: `LATEST`, `pinToPresent`, `structuralSharing` with the `isHistory` guard —
  `useMessages.ts`. Decision 16: one rule in `upsertMessage`. Decision 31: `readCache.applyReadReceipt`.
- Decision 17: unmount cleanup in `MessageList.tsx` drops a detached window (and one still loading).
- Decision 18: `useIsMutating(sendKeys…)` effect in `MessageList.tsx`; decision 30b: `useSendMessage.onSuccess`.
- Decision 19: `windowNotFound` and the notice in both `MessageList` branches.
- Decisions 21–22, 25: `useThreadJump.ts` + `ThreadPanel`; focus on a live delete follows from the
  tombstone keeping "⋯" (actions change closes the menu, returns focus).
- Doc-comments: module headers of `useMessages`, `MessageList`, `useMessageJump`, `useThreadJump`,
  `messageLink`; the contract note in the route's docstring.

## Departures from the plan
All in the plan's *Found while building*: the hand-edited OpenAPI JSON, `startOf()`, the narrower
swallow condition, `useThreadJump` returning `missing`, and the one test I cannot satisfy.

## Picked up from earlier reviews
- Notice in the loading branch: done. `nextJumpStep` takes `windowAnchor` as string or null: done.
- The two restored `.jump` tests: the "link followed on the open channel" one passes; "does not pull
  to the bottom…" fails for the reason in the send-back — a missing server stub, not the build.
- D17 and D18 (assumed): built as planned; acceptance should look at Back after a jump and at a send
  from a window (no optimistic row).

## Left for the human
- A first real run: `docker compose up -d --build`, 600 messages through the API, open a link to the
  first, a reply link, a made-up id, Copy link at phone width, Back after a jump.
- No `main` merge was needed here; nothing under `CLAUDE.md` or `.claude/` needs changing.
