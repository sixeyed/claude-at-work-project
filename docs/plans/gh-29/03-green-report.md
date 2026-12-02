# Green — gh-29, round 1

Mentions are built end to end: Messaging (table, `mentions.sync`, six write paths, four routes,
`mentionCount`, `mentions_changed`, ingress) and the SPA (picker, tokens, rendering, pills, Mentions
link and page, socket and thread-seen wiring), plus the record. Every test and check is green,
including the journey on its first e2e run.

## Baseline
I did not run a separate baseline before building; I relied on the red report and the test-reviewer's
run (new tests red, existing ones green). The final runs below are the evidence. Counts at or above
the plan's: unit (pytest + Vitest) passes, integration 795 (plan baseline 747), e2e 34 (33 + the new
scenario).

## Built
| Task | Files | Tests now | Notes |
|---|---|---|---|
| 5 | `mentions.py`, `0008_message_mentions.py`, `models.py`, `messages.py`, `channels.py`, `schemas.py` | Task 1 unit green | `MAX_MENTIONS`, `parse`, `eligible`, `diff`, `sync`, three seen functions, `page`, `new_count`, `holders` |
| 6 | `routers/{mentions,messages,channels,read_state}.py`, `realtime{,_writes}.py`, `main.py`, ingress, `openapi/messaging.json`, `types/messaging.ts` | Task 2: 45/45 | |
| 7 | `features/mentions/*`, `MentionBadge`, composers, editor, item, `ChatLayout`, `ChannelView`, `ThreadPanel`, `useChannelSocket`, `App.tsx` | Task 3 green, 1141 Vitest | |
| 8 | docs 02, 05, 06, 07, ADR `261202-…`, vocabulary §41, messaging README | — | D18 🟢; D54 🟢 listing the assumed rows |

## What ran
- `npm --prefix src/frontend test`: 99 files, 1141 passed. `typecheck` clean; `lint` clean; `build` ok.
- `scripts/test.sh lint unit integration`: passed; integration 795 passed.
- `scripts/test.sh e2e` (whole layer): 34 passed.
- `python3 .claude/hooks/checks/conventions.py` over the changed Python: no findings.
- `.claude/hooks/security.sh`: clean (it printed two `mktemp` warnings from the sandbox; verdict clean).
- Not rerun after the last edit: nothing; docs were written before the final `scripts/test.sh` runs.

## Beyond the tests
- Doc-comments on every new module saying why (`mentions.py` header, picker Escape/pick behaviour).
- CH009 waiver on `mentions.page`'s join (plan-reviewer note).
- Click navigates on a 404 (`MentionsPage`, tested).
- `useMarkThreadSeen` posts on mount and for each changed reply mentioning the reader.
- REST mark-read, thread seen, click, add/remove member and archive all publish `mentions_changed`.

## Departures from the plan
See *Found while building* in the plan: publish order (`mentions_changed` before `message_received`),
`seen_one`'s return, `restoreText`, `mentionKeys.ts`, `useChannelMembers(enabled)`, the OpenAPI edit.

## Picked up from earlier reviews
- Test review 1: MentionsPage names channels from `useChannels` via `useChannelNames` (which also looks
  up a channel past page one by id). 2: REST read publishes the event (untested). 3: the count refetch
  sits in `useChannelListRefresh` with cleanup. Escape handling: a dismissed-at-`start` flag.
  Contexts have usable defaults. Plan-reviewer 2: CH009 waiver, click on 404, assumed rows in D54.

## Left for the human
- First real run in three browsers (Ada, Grace, Alan): a 21-person paste, a mention in a DM.
- Confirm the assumed rows listed in register D54.
- A token for a just-joined member reads `@unknown` until the next directory refetch.
- `docs/test-report.md` was rewritten by the runs.
