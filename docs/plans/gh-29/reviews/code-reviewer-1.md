# Code review — gh-29, round 1: approved

Approved. The build matches the plan task by task. The six write paths all go through
`mentions.sync` in the same transaction as the write and publish after the commit. Every check the
plan names is green, including the journey on its first e2e run, and the record is written. No
critical or major finding is open. There is one minor finding (the D54 register row sits outside
its table), and three mutants survived. I read the real code at each survivor, and each is correct
there.

## Expectations

Written after reading the issue, the plan, the red report, the test review, plan-review 2 and
the pre-writer code (`e3a8539`) of `routers/messages.py`, `realtime_writes.py`,
`routers/read_state.py`, `read_state.py`, `routers/channels.py`'s routes, `MessageComposer.tsx`,
`ThreadPanel.tsx`. Disclosure: the plan file holds *Found while building*, which I read with the
plan in one Read; it is a list of departures and did not show me code.

**Task 5 — table and rules.**
- Not pinned: the two indexes (`ix_message_mentions_user` on `(user_id, message_id DESC)`, the partial
  `ix_message_mentions_new`); `channel_id` FK; `seen_at IS NULL` in every "seen" UPDATE so the
  rowcount answers "changed"; visibility for list and count as `visible_ids`'s query (one
  definition), not a re-derivation; `downgrade` drops the table.
- Takes for granted: `messages.edit` / `delete` take the row lock (`UPDATE … WHERE version=`) before
  `sync` runs, so two edits of one message cannot interleave their delete-then-insert. A concurrent
  edit and *member removal* are not serialised — accepted.
- Wrong builds: `sync` reading members over the whole channel rather than among the tokens (perf
  only); eligibility for `dm` treated as public (pinned by unit test); `sync` on a tombstone still
  parsing the body (pinned); `mention_count` counting all rows, not `seen_at IS NULL` or not the
  caller's (`user_id` filter missing would count everyone's mentions — would a test catch it?
  `test_a_mention_in_a_public_channel_reaches_grace` checks Grace's row only; Ada's channel row
  would be 1 too — probably no test asserts Ada's `mentionCount` 0).

**Task 6 — routes, write paths, broadcast.**
- Not pinned: REST mark-read publishing (test-review note 2); `remove_member` from a public channel
  publishing (harmless); `add_member` publishing; `archive` reading holders *before* commit; no
  `skip_sid` on `mentions_changed`; ingress prefix; OpenAPI regenerated rather than hand-written
  (it was hand-written — check it matches the module's output).
- Takes for granted: `read_state.mark_read` returns not-`None` whenever the caller can see the
  channel and the id is a top-level message in it, so `seen_up_to_marker` runs on "not advanced"
  too (decision 15); `seen_up_to_marker` must compare with the **stored** `last_read_id`, not the
  request's id (both directions: a request older than the stored marker must still see everything
  up to the stored marker — or at least not less than the plan says; the request's id would see
  less). `_visible_message` is the guard for thread-seen; `seen_one` must check visibility now
  (lost access → 404, not a silent 204 that marks a hidden row seen).
- Where it could go wrong: publishing before commit; publishing to the channel room; a repeat delete
  publishing; `seen_one` not scoped to the caller's `user_id` (would mark someone else's row — pinned
  by `clicking_someone_elses`); thread-seen marking top-level rows of the root (pinned);
  `seen_in_thread` not scoped by user (would clear everyone's — is it pinned? only if a second
  person's reply mention is asserted still new); list `page` without `deleted_at` (rows deleted on
  tombstone, so fine) and its cursor walking `message_id DESC` with `<` not `<=` (pinned by paging
  test); count/list for an archived channel (pinned); other members' rows on `remove_member` of a
  private channel unaffected.
- Refusal: same text on REST and socket for send **and** edit; on edit, `validate_body` runs inside
  `messages.edit` before the UPDATE so version and body stay (pinned).
- Plausible wrong build: `sync` called after `session.commit()` (rows in a second transaction —
  test "event follows the commit" would still pass); `sync` on REST only (pinned by socket tests).

**Task 7 — SPA.**
- Not pinned: `gcTime: 0` *and* `staleTime: 0` on the list; the count's poll interval being
  `CHANNEL_POLL_MS`; listener cleanup in `useChannelSocket` (`off('mentions_changed')`), and the
  handler reading the *current* workspace (stale closure on workspace switch); `useMarkThreadSeen`
  re-posting on root change (opening another thread without unmount) and not looping on every
  render; `encodeMentions` in `MessageEditor` (pinned by `saving sends the token`); IME composition
  (`isComposing`) — the picker should not steal Enter during composition if the composer guards it
  today (it doesn't, per the pre-writer code); the picker's Escape not cancelling the edit
  (pinned); data-testids from Task 4; `MentionsLink`'s `data-count` only once loaded.
- Takes for granted: `useChannelListRefresh` already refetches the channel list on focus and
  visibility, so the count rides on it; the socket's `onConnect` already invalidates channels; the
  directory query already exists in `ChatLayout`; `SearchResult` renders the plain body (if it
  renders highlight fragments, `<MessageText>` replaces highlighting — check); a refused send's
  restore goes through `useSendMessage`'s `onError`.
- Where it could go wrong: `lookup` with a side effect during render (setState in render / tracker
  mutating a ref during render); `encodeMentions` turning a typed `@Ada` into a mention when the
  name merely starts a longer word (pinned: "followed by a letter"); a name with regex
  metacharacters (`.`, `(`) in `encodeMentions` building a RegExp unescaped; decoding then
  re-encoding an edit turning *someone else's* plain-text `@Name` in an old body into a mention
  (assumed, decision 23); `useMarkThreadSeen` firing while the thread is still loading (rootId is
  enough server-side); `MentionsPage` navigating only on success (pinned: navigates on 404).
- Wrong builds and tests: badge not hidden on open channel (pinned); Mentions list cached (pinned);
  `mentions_changed` invalidating only the count (pinned).

**Task 8 — the record.** Doc 02: four routes, §3.1.8 (grammar, decisions 9–17, 21, 31, Req 11's
read-time visibility), `mentionCount` on the DTO, `mentions_changed` in §3.2, `message_mentions` in
§4. Doc 06 §5.2: picker, own fold, `@Name` in boxes, rendering, pill, Mentions entry/page,
refetches. Doc 05 §9: D18 in-app only. Register: D18 🟢, new D54 🟢 listing every assumed row. ADR.
Vocabulary. README routes. Each claim read against the code.

**Task 9.** `docs/test-report.md` with lint, unit, integration, e2e at this revision (`-dirty`),
e2e 34 with the journey passed; conventions checks clean or waived with reasons (CH009 on `page`).

## What ran

- `npm --prefix src/frontend test`: 99 files, **1141 passed**. `typecheck`: clean. `lint`: clean.
  `build`: built (the existing chunk-size warning only).
- `uv run pytest src/services/messaging/tests/unit`: **230 passed**. `uv run ruff check
  src/services/messaging`: all checks passed.
- `python3 .claude/hooks/checks/conventions.py` over all 13 changed or new Messaging files: no
  findings. The CH009 waiver on `mentions.page` sits on its own comment line and gives a reason.
- `scripts/test.sh` evidence: `docs/test-report.md` is at `e3a85392db4d-dirty`. That is the parent
  of the runner's commit of this work, so it is this tree. It shows lint, unit 2813, integration 795
  and e2e 34, all passed, with *Mentions — Grace follows Ada's mention to the message ✅*.
  `build/test-results/e2e.xml` agrees: `tests="34" failures="0" errors="0"`, and it names
  `test_grace_follows_adas_mention_to_the_message`. The counts match the green report.
- Tree: `git diff e3a8539 HEAD` covers 58 files. Each is in the file map or the report's departures,
  plus `run/` (the runner's own). No test, helper, fixture or BDD file is touched. In the plan, only
  *Found while building* changed.
- Mutants (SPA, `sketch.sh frontend`):
  - A — `useMarkThreadSeen` without `mentioning` in its deps. `ThreadPanel.test.tsx` and
    `ChannelView.thread.test.tsx`: **caught** (`a new reply mentioning me posts again`).
  - B — `useMarkMentionSeen` invalidating `onSuccess` instead of `onSettled`. `features/mentions`
    (8 files, 46 tests): **survived**.
- Mutants (Messaging integration, `sketch.sh service messaging`; `test_mentions.py` and
  `test_mentions_realtime.py`, 45 tests):
  - P1 — `seen_in_thread` without `user_id ==`: **survived**.
  - P3 — `seen_one` without the visibility filter: **survived**.
  - P2 — the channel DTO's `mention_count` without `user_id ==` (`test_mentions.py`): **caught**
    (`…reaches_grace`: Ada's count `1 == 0`).
- Not run: regenerating `messaging.json` to diff it. The redirect and `diff` are outside my allowed
  commands. See *Left for the human*.
- `sketch.sh clean` run.

## Conformance

| Plan task or decision | Code | Outcome |
|---|---|---|
| T5 migration 0008, both indexes, cascade, no FK on `user_id`, downgrade | `0008_message_mentions.py` | as planned |
| T5 `parse`/`mentioned_in`/`eligible`/`diff`/`Change.affected`, `MAX_MENTIONS` | `mentions.py:46-109` | as planned |
| T5 `sync`: members only among the tokens, delete removed, insert added `ON CONFLICT DO NOTHING` | `mentions.py:112-179` | as planned |
| T5 three seen UPDATEs with `seen_at IS NULL`, rowcount as the answer | `mentions.py:182-265` | as planned. `seen_one` returns `(channel_id, changed)`, recorded |
| T5 list and count through `visible_ids`' query (one definition) | `channels.visible_ids_query`, `mentions._visible_rows` | as planned |
| T5 `validate_body` limit after empty and length (dec. 11) | `messages.py:119-126` | as planned |
| T5 `mention_count` correlated count, `ChannelResponse` required | `channels.py:399-420`, `_as_channel` | as planned |
| T6 six writes: `sync` before commit, publish `affected` after | REST and socket send/edit/delete | as planned. On send, `mentions_changed` goes before `message_received` (recorded) |
| T6 refusal on four paths, same text | `_BODY_PROBLEMS`, `_TOO_MANY_MENTIONS` | as planned |
| T6 mark-read (REST and socket), moved or not, publish if changed | `read_state.py`, `realtime_writes.mark_read` | as planned. Uses the **stored** marker |
| T6 `POST /messages/{id}/thread/seen` | `routers/messages.py` | as planned |
| T6 `/api/v1/mentions` routes, schemas, `main.py` | `routers/mentions.py` | as planned |
| T6 member add/remove and archive publish; holders read before commit | `routers/channels.py` | as planned |
| T6 ingress, OpenAPI, generated types | `ingress.yaml`, `messaging.json`, `types/messaging.ts` | as planned. The JSON was hand-written (recorded) |
| T7 API calls; tokens; picker fold, word-start match, 8, `activeMention` | `lib/api/messaging.ts`, `mentionTokens.ts`, `pickerMatch.ts` | as planned |
| T7 `lookup`; directory provider in `ChatLayout`; `MentionsLink` first in nav; `/mentions` route | as named | as planned |
| T7 channel provider in `ChannelView`; candidates public/private | `ChannelView.tsx`, `useMentionCandidates.ts` | as planned. `useChannelMembers` gained `enabled` (recorded) |
| T7 picker in three boxes, early return before Enter, encode on send, editor seeded by decode, refused send restores `@Name` | composers, `MessageEditor` | as planned. `restoreText` (recorded) |
| T7 `<MessageText>` in item, search result, Mentions entry | as named | as planned |
| T7 `MentionsLink` `data-count` once loaded | `MentionsLink.tsx:29` (`undefined` until data) | as planned |
| T7 `MentionBadge`, hidden by `readingChannelId` | `ChannelList`, `DirectMessageList` | as planned |
| T7 list `gcTime: 0`, `staleTime: 0`; count polls at `CHANNEL_POLL_MS` and refetches in `useChannelListRefresh`; seen invalidates three keys; thread-seen on mount and on change | `useMentions.ts`, `useChannels.ts` | as planned. `mentionKeys.ts` split out (recorded) |
| T7 socket `mentions_changed` (three keys), `onConnect` (two keys) | `useChannelSocket.ts` | as planned. Cleanup is `live.close()` per workspace |
| T8 docs 02, 05, 06, register, ADR, vocabulary, README | as named | as planned. D54 is placed wrong (finding 1) |
| T9 verification, *Found while building* | report, plan | as planned |

## Findings

### 1. The D54 register row is outside every table — minor
**Where:** `docs/design/07-open-decisions-register.md:187-188` · **Checked:** read with Grep.
The new `| D54 | … |` line comes after the `---` rule that closes the Frontend SPA section, with no
header row above it. It renders as a paragraph of raw pipe text, not as a register entry. Someone
scanning the Messaging or Frontend table won't find it. The content is right: it lists every
assumed row and points to the ADR and §3.1.8. The fix is to move the line into the Messaging
table (after the last D-row ending near line 125), or into the Frontend SPA table beside D50–D53.

## Unpinned

These are behaviours the tests don't hold. Only reading protects them:
- **Thread-seen is scoped to the reader** (P1 survived). `seen_in_thread` filters
  `MessageMention.user_id == user_id` (`mentions.py:215`). Without it, Grace opening a thread would
  clear Alan's reply mentions in it. No test has two people mentioned in one thread.
- **A click needs the channel visible now** (P3 survived). `seen_one` selects through
  `_visible_rows` (`mentions.py:245-251`), so a click on a mention in a channel the reader has lost
  is a 404. Without the filter it would be a 204 that marks a hidden row seen.
- **A refused click still refreshes** (B survived). `onSettled` invalidates the list, the count and
  the channels after a 404. The edit or delete that removed the mention has already sent
  `mentions_changed`, so the survivor costs little.
- **The REST mark-read publishes** (test-review note 2). Built at `routers/read_state.py:52-64`; only
  the socket twin is tested.
- **The archive holders are read before the commit** (`routers/channels.py:312`). Read after, they
  would be the same rows (nothing deletes them), so the order is not load-bearing.
- **`mentions-link`'s `data-count` is absent until the count loads.** Only the BDD anchor depends on
  it. `MentionsLink.tsx:29` passes `undefined` until the query has data.

## Left for the human

- Finding 1 (minor): move the D54 row into a register table.
- `src/frontend/openapi/messaging.json` was written by hand to match `python -m messaging.openapi`
  (the writer compared line counts, 2224). I could not diff it, but `tsc` is clean against
  the types generated from it and the journey passed against the real server. Run
  `python -m messaging.openapi > src/frontend/openapi/messaging.json && npm --prefix src/frontend
  run generate:api` once and check that `git diff` is empty.
- The assumed decisions recorded in D54 (9, 11, 13, 15, 16, 19, 22–25, 27, 28, 31), as plan-review
  2 lists them.
- Known limit, recorded: a token naming a member who joined after the directory loaded reads
  `@unknown` until the directory refetches. Req 5 allows this.
- First real run: the issue's four acceptance checks in three browsers, plus a 21-person paste and a
  DM mention (the acceptance-reviewer's preview).

## Checked and sound

- Commit-then-publish on all nine publishing paths. No `mentions_changed` goes to a channel room,
  and none uses `skip_sid`.
- A repeat delete publishes nothing: `sync` over a tombstone finds no rows, so `affected` is empty.
- An edit past 20 is refused inside `messages.edit` before the `UPDATE`, so body, version and rows
  stay.
- Tenancy comes from `principal` on every new route. No workspace id is read from a path or body. A
  mention that isn't the caller's is a 404, never a 403. The list uses a cursor, never `OFFSET`.
  JSON is camelCase.
- `seen_up_to_marker` reads the stored `last_read_id`, top-level only and inclusive. Mutating the
  plan's reply rule is caught by `…leaves_a_reply_mention_new`; P2 (count not scoped to the reader)
  is caught.
- The picker sits before each box's Enter rule. Shift+Enter still breaks a line. Escape keeps the
  edit open. Each composer is keyed per channel or thread, so no picker state crosses channels.
- `encodeMentions` matches names with `startsWith`, not a RegExp, so punctuation in a name is safe.
  Longest name first, with a word-boundary check after the name.
- `MentionsPage` navigates on a refused click. `onSettled` lives in the mutation options, so it
  still runs after the page unmounts.
- The socket handler dies with `live.close()` on each workspace switch, so it holds no stale
  `workspaceId`.
- Docs 02 §3.1.8, §3.1.3 and §3.2, doc 06, doc 05, the ADR and the README each say what the code
  does: routes, recipients, read-time visibility, seen rules, the never-cached list.
