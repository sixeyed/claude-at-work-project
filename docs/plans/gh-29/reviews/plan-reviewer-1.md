# Plan review — gh-29, round 1: changes_requested

A strong plan: every requirement, every *Where the rules meet* line and every *Paths* row has a
task and a named test, the hard reading (stored "new" state, because re-added mentions are new
"whatever its earlier state") is settled in a decision row, and every repo claim I checked holds.
One major finding keeps it from approval: three guard tests are given a red they cannot produce —
as described they pass before any code exists. Four minors ride along.

## Expectations

Written from the issue, doc 02 §3.1/§3.1.7/§3.2, doc 06 §5.2, register D8a/D17/D18/D25/D31/D44,
`read_state.py`, `realtime.py`, `realtime_writes.py`, the three composers and
`tests/bdd/conftest.py`, before the plan was opened.

### Decisions
- E1. Where is "new" kept? Is a top-level mention's seen state **derived** from
  `message_id <= last_read_id`, or **stored** and set when `mark_read` moves the marker? (Derived
  breaks Req 9: an edit that adds a person to a message the marker has already passed must be
  "new", and *Where the rules meet* says a re-added mention is "new again, whatever its earlier
  state".)
- E2. An edit that adds a person to a message *already behind* their marker — new, and does it
  stay new until the next `mark_read` that moves the marker, or until the reader clicks it?
  (A forward-only marker that never moves again would leave it new forever in a read channel.)
- E3. How does "opens that thread" reach the server — a side effect of `GET /messages/{id}/thread`
  or an explicit write? Socket or REST? Does a reply mention that arrives *while* the thread is
  open become seen?
- E4. Does the `@N` pill on a channel count thread-reply mentions as well as top-level ones?
- E5. Req 3 on a public channel: Messaging holds no workspace directory (D44, D25) — keep any id,
  or find a way? Recorded as the issue asks?
- E6. Req 4: what counts toward 20 — distinct well-formed tokens, or distinct *eligible* people
  (self, invisible and unknown ids excluded)? Status code and `errors.<field>`?
- E7. What the composer textarea shows after a pick — the raw `<@id>` or `@Name` — and how an
  edit box opened on a body with tokens shows them; how a typed `@Grace` with no pick is treated.
- E8. Escape in the edit box: closes the picker only, or also cancels the edit? Tab while closed?
- E9. The picker's list for a private channel — `GET /channels/{id}/members` pages at 200; the
  caller themself in or out of the list?
- E10. The live event: name, payload, and whether one event carries a delta or the totals/refetch
  signal. Who gets it on lost access (member removed, channel archived)?
- E11. Counts: on the Channel DTO beside `unreadCount`, or their own route; where the workspace
  total comes from (sum over the visible channel list, or a route) and whether it respects
  visibility.
- E12. Mentions list cursor shape, and "newest first" by message id or mention creation time
  (an edit that re-adds a mention to an old message — where does it sort?).
- E13. Does a mention in a channel the reader has open, and is reading, become seen through the
  ordinary `mark_read` the SPA already sends? Does the hidden pill on the open channel match the
  unread pill's `readingChannelId` rule, including a detached window (D53) where nothing is read?

### Conflicts
- C1. Req 8 (marker reaches it → seen) against Req 9 / *Where the rules meet* (re-added → new
  whatever its earlier state) — see E1, E2.
- C2. Req 10 (live) against ADR 261002 "unread state polls rather than pushes" — the channel
  list poll and a pushed mention event writing the same cache.
- C3. D18 is 🔴 in the register; *Decided already* 2 is a person's answer to it — the record task
  must flip it, citing the issue, not invent it.
- C4. Req 1 "Enter picks and does not send" against `MessageEditor`'s Enter-saves and
  Escape-cancels.

### Tests
- Token parsing: malformed ids, case, duplicates, a token inside other text, non-UUID.
- 20 limit at 20 and 21 distinct, with duplicates that would push a raw count past 20; edit past
  20 leaves body, version and mentions unchanged; REST and socket give the same Problem.
- Self, other-workspace, private non-member, unknown id → no row, body kept; a public channel case.
- Edit add / remove / re-add after seen → new; delete removes all; edit by admin impossible.
- Seen rules each alone: marker past a top-level mention (and not past it: both sides of `<=`),
  marker past a reply mention leaves it new, thread open clears only that thread, click clears
  one; nothing else (e.g. opening the channel without reading) clears.
- Lost access: removed from private channel and archived — count and list exclude, and come back
  on re-add (private).
- Per-user broadcast reaches `user:{ws}:{id}` and not `channel:{id}` — proven by a client in the
  channel room that receives nothing **while** the target receives something.
- SPA: picker matching (word start, case, accents), Enter picks and doesn't send (with the
  positive: Enter sends when closed), Escape, rendering `@Name`/`@unknown` for every reader,
  rename shows new name; pills and total update from the event; reconnect refetches.
- One BDD journey whose last step shows server state (a reload, or the counts from the server).

### Risks
- R1. Races: an edit that adds a mention against a `mark_read` that moves past the message, in
  both orders; two concurrent edits (version check serialises them?); a delete racing an edit;
  a send whose UUIDv7 id is older than a marker moved meanwhile.
- R2. The mention event arriving before the sender's response, and before the reader's list
  fetch in flight (a refetch that began earlier overwriting a newer count).
- R3. Lost access: the removed member's cached list must not show it ("nothing shows from a
  cached list").
- R4. New per-message work on the send path (visibility of each mentioned id: one query, not
  twenty) and the uncapped count query getting a second count per channel.
- R5. Ripple: OpenAPI regenerate, migration, `MESSAGING_TABLES` in `tests/bdd/conftest.py`,
  every caller of `messages.create`/`edit`/`delete` (REST and socket), search results renderer,
  the BDD page objects' `data-testid`s.

## Coverage

| Issue item or expectation | Plan | Outcome |
|---|---|---|
| Req 1 picker — who is listed, word-start/case/accent match, arrows, Enter/Tab insert, Enter picks not sends, Escape | dec. 24–25; Task 3 `pickerMatch`, `useMentionPicker`, `useMentionCandidates`, three box files | covered (Escape in the edit box: finding 2) |
| Req 1 "as search's `from:@` does" vs search folding no accents | *Corrections* (checked: `searchSyntax.ts:36` is NFC + lower-case, exact names) | settled |
| Req 2 token, server reads tokens only | dec. 3, 13; `parse` tests | covered |
| Req 3 who counts; self; other workspace / non-member / unknown create none, text kept | dec. 9–10, 31; Task 1 `eligible`, Task 2 four tests | covered; public-channel reading **assumed** as the issue invites |
| Req 4 > 20 refused, says why, nothing changes; duplicates once | dec. 11–12; Task 1 boundary pair; Task 2 send/edit REST and socket | covered (what counts: **assumed**, recorded) |
| Req 5 `@Name`/`@unknown` everywhere, every reader, renames | dec. 26; `MessageText` in `MessageItem`, `SearchResult`, entries — checked: those are the only two `body` render sites in the SPA | covered |
| Req 6 `@N` per channel/DM, hidden on the open channel | dec. 18, 27; ChannelList/DM tests | covered |
| Req 7 Mentions entry, total, list newest first, cursor, fields, New, link, keeps seen | dec. 18–19, 28; Task 2 list tests; `MentionsPage` tests | covered |
| Req 8 three seen rules, nothing else | dec. 15–17; Task 2 each rule alone + `…mark_nothing_seen` | covered |
| Req 9 follows the text: add, remove, delete | dec. 14; Task 2 edit/delete tests | covered |
| Req 10 live to `user:` room, never the channel room | dec. 20–21; `test_mentions_realtime.py` with a positive-anchored room client | covered |
| Req 11 lost access, comes back (with Req 7) | dec. 21, 31; Task 2 removal + archive | covered |
| Where #1 (read clears top-level only) · #2 (re-added new) · #3 (edit checked now) · #4 (edit past 20) · #5 (order) · #6 (comes back) · #7 (renames) | named tests in *Self-review*, each found in Task 2/3 | covered |
| *Paths*: first load, return, second tab, reconnect, threads, DMs, lost access, REST/socket | Tasks 2–3; dec. 22 for the cached list | covered |
| *Decided already* 1–6 | dec. 1–6; D18 🔴 → 🟢 as a person's answer (Task 8) | covered |
| Tests section; one BDD journey ending on server state | Task 4, reload then another channel | covered (finding 3) |
| Record: doc 02, 06, 05, register D18 + new entry, ADR | Task 8 | covered (finding 4) |
| *Not in this issue* | out; Worker untouched | covered |
| E1 / C1 stored vs derived "new" | dec. 7, 14 | settled |
| E2 edit adds behind the marker | dec. 15 **assumed**, test `…behind_the_marker_stays_new_until_the_next_read` | settled |
| E3 how a thread open reaches the server; reply arriving while open | dec. 16 | settled |
| E4 reply mentions in the `@N` pill | `mentionCount` = all new mentions in the channel (Task 2 interface) — the issue's literal reading, consistent with *Where* #1 | settled |
| E5 public-channel eligibility | dec. 9 | settled |
| E6 what counts to 20; status | dec. 11–12 | settled |
| E7 what the boxes show | dec. 23 **assumed** | settled |
| E8 / C4 Escape and Enter in the edit box | `onKeyDown` returns early when the picker handles it | settled; untested for Escape (finding 2) |
| E9 private picker list, self | dec. 24–25 | settled |
| E10 event, payload, lost-access recipients | dec. 20–21 | settled |
| E11 counts' source and visibility | dec. 18, Task 5 `visible_ids` subquery | settled |
| E12 list order | dec. 19 **assumed** | settled |
| E13 open channel, detached window | dec. 15, 27; a click marks seen regardless | settled |
| C2 polling ADR vs a pushed signal | dec. 20, doc 06 in Task 8 | settled |
| C3 D18 🔴 | dec. 32 | settled |
| R1 races (edit vs mark-read, concurrent edits, old-id send) | dec. 8 (row lock), dec. 15 (both orders end consistent) | settled |
| R2 event before response / fetch in flight | dec. 20 (a signal; refetch is order-free) | settled |
| R3 cached list after lost access | dec. 22 | settled |
| R4 send-path load | `sync` loads members among the tokens once | settled |
| R5 ripple | file map; ingress; `MESSAGING_TABLES`; integration `TABLES` left alone on precedent | settled |

## Findings

### 1. Three guard tests would pass at red, but are given a red — major
**Where:** Task 2 `test_an_edit_that_changes_no_one_tells_no_one`; Task 3 `ThreadPanel.test.tsx`
`a reply not mentioning me does not`; Task 3 `useChannelSocket.test.tsx` `another workspace's keys
are untouched` · **Checked:** the plan's red columns; `test_dm_realtime.py:21-40` (`QUIET`) for
what "hears nothing" waits on.

Each is a "does not" test listed under a red that only its positive siblings can produce. As
described: Grace "hears `message_edited` then nothing" — true today, since nothing emits
`mentions_changed`; "a reply not mentioning me does not" post — true today, since nothing posts;
"another workspace's keys are untouched" — true today, since nothing invalidates. All three are
green at the gate and the test-reviewer would be told they fail. Settle each by putting the positive
in the same test — Grace first receives the send's `mentions_changed` (and the edit's room event),
the open-time `POST …/thread/seen` is recorded once before the non-mentioning reply renders, the
current workspace's three keys are invalidated beside the other's untouched — or by moving it to
the plan's "passes at red by design" list with the reason.

### 2. Escape in the edit box with the picker open is untested — minor
**Where:** Task 3 `MessageItem.mentions.test.tsx`; Task 7 `MessageEditor` · **Checked:**
`MessageEditor.tsx:41-46` (Enter saves, Escape calls `onCancel`).
The edit box is the one box where Req 1's "Escape closes it" collides with existing behaviour,
and the only Escape test is on the hook. A build that runs the editor's Escape-cancel before the
picker check passes every planned test. One test — Escape closes the list and the editor stays
open with its text — settles it.

### 3. "No new mentions" after the reload can pass before the count loads — minor
**Where:** Task 4, `lacks_new_mentions` "anchored on the link"; Task 3 `shows no pill at 0` ·
**Checked:** the planned markup: the link renders at once, the pill only once
`GET /mentions/count` answers with more than 0.
The link existing is not the count having arrived, so `And Grace sees no new mentions in her
Mentions` can pass on the empty first paint (vocabulary §23). The final step (entry seen) still
proves the server, so this is minor: anchor it on a loaded count, e.g. `data-count` on
`mentions-link` once the query has data.

### 4. Doc 02's record omits Req 11's rule — minor
**Where:** Task 8, "§3.1.8 *Mentions* (token grammar, decisions 9–17, 31)" · **Checked:** the
issue's *Record*: "the rules in Req 3, 4, 8, 9 and 11".
Lost access hiding a mention by read-time visibility, and its return, is decision-less (it falls
out of Task 5's `visible_ids` subquery), so the list as written leaves it out of §3.1.8. Name
it there, and dec. 21's recipients.

## Left for later stages

Recorded **assumed** decisions a person should see at the end (none is a finding):
- Dec. 9: a stranger's token in a public channel keeps a row; if that person later joins the
  workspace, the old mention appears to them as new.
- Dec. 23: an exact `@Display Name` typed without the picker becomes a mention, and editing an old
  body containing such literal text turns it into one on save.
- Dec. 16: a reply mention arriving in an open thread is marked seen even when the window is
  unfocused — stricter than the channel's focus rule.
- Dec. 31: an edit during lost access drops the row for good, so that mention does not come back
  with access.
- For the code pair: a click whose `POST /mentions/{id}/seen` answers 404 (mention removed by an
  edit or delete since the list loaded) should still navigate; the plan doesn't say.
- `conventions.py` CH009 may flag `page`'s join to `messages` (no `deleted_at` filter — a deleted
  message has no mention rows); a waiver with that reason is expected.

## Checked and sound

- Base commit: `git log -1` is the plan-writer's commit `b66dc37`, whose parent is `c3a34d1`.
- Length 547 lines; exemplar sections and header present; *Found while building* empty; no task
  commits; RED 1–4 before GREEN 5–7 with the test-reviewer gate.
- No 🔴 built on: D18 is the issue's answer (as D11 was); D16, D44 🟡 untouched.
- Ripple: ingress allow-list (`ingress.yaml:62` lacks `/api/v1/mentions` — confirmed);
  migration 0008 (latest is 0007); `MESSAGING_TABLES` (`tests/bdd/conftest.py:68`); integration
  `TABLES` unchanged on the `message_attachments` precedent (`conftest.py:39-41`); OpenAPI
  regenerated; `ChannelResponse` built only in `_as_channel`; `readCache.ts:37` spreads the channel.
- Refusal: `validate_body` runs before the claim on REST (`routers/messages.py:339-351`) and
  socket (`realtime_writes.py:216-240`), and inside `messages.edit` (`messages.py:472`), so
  "nothing changes" holds; `_BODY_PROBLEMS` exists; socket handlers catch body errors explicitly,
  which the plan adds to.
- Expected reds checked: `AttributeError` for `TooManyMentionsError`, `TypeError` on
  `VisibleChannel(mention_count=)`, `unreadCount` required-schema precedent
  (`test_read_markers.py:96`), `lookup is not a function`, new-file load failures confined to
  files whose every test needs the module.
- Step phrases reused exist (`steps/conftest.py:55,77,90,136,297`); `tokens.mint(workspace_id=)`
  and `OTHER_WORKSPACE` exist; D46 makes names unique, as dec. 23 relies on.
- Write and run scope: RED files are all test-writer paths; GREEN and record paths code-writer;
  `scripts/test.sh` takes several layers; the verification commands follow the exemplar.
