# Mentions — implementation plan

> **For agentic workers:** this plan is executed by `scripts/deliver.sh`: the test-writer does every
> RED task, the code-writer every GREEN one. Three project rules override the superpowers skills.
> **Never commit** — every task ends with the worktree dirty. **Red first** — no production code
> until the test-reviewer has approved the failing tests. **Plans live in `docs/plans/`.**

**Goal:** Typing `@` in any message box picks a person who can see the channel; the person mentioned
sees a live `@N` pill per channel and a workspace-wide Mentions list, each mention new until read.

**Architecture:** Mentions are `<@userId>` tokens in the body. A `message_mentions` row per
(message, person) is rewritten by one function, `mentions.sync`, on every create, edit and delete,
over REST and the socket alike, and carries its own `seen_at`, set only by the three seen actions.
Counts ride on the Channel DTO (`mentionCount`) and a `GET /mentions/count`; the list is
`GET /mentions`. A `mentions_changed {channelId}` signal to the person's own room makes the SPA
refetch. The SPA shows `@Name` in the boxes and converts it to tokens on send.

**Tech Stack:** Python 3.12, FastAPI, SQLAlchemy 2 async, Alembic, python-socketio, pytest +
testcontainers · React 19, TanStack Query, Vitest + MSW · pytest-bdd + Playwright.

**Issue:** `docs/plans/gh-29/00-issue.md` — read it first. This plan argues from it and does not
repeat it.

**Worktree:** `/home/runner/work/claude-at-work-project/caw-gh-29`, branch `feature/gh-29`, from
`main` at `c3a34d1`. No sibling branch is unmerged (`git branch -a --no-merged main` is empty).

## Decisions

Decided by the issue:

| # | Question | Answer |
|---|---|---|
| 1 | Scope | Req 1–11; *Not in this issue* stays out |
| 2 | D18 | In-app only in v1. No Worker handler; `jobs:notify` and the `notify` pool stay unused |
| 3 | How a mention is stored | A `<@userId>` token in the body; the server reads only tokens |
| 4 | Groups | Only `@person` |
| 5 | Limit | At most 20 different people per message or edit |
| 6 | "New" | A mention's own state, made seen only by Req 8's three actions |

Taken in this plan — each needs the plan-reviewer's yes or no:

| # | Question | Answer | Why, and the alternative |
|---|---|---|---|
| 7 | Where mentions live | Table `message_mentions`, PK `(message_id, user_id)`, with `channel_id`, `thread_root_id`, `created_at`, `seen_at` | "New" must be stored: *Where the rules meet* makes a mention removed and re-added new again "whatever its earlier state", which a rule computed from the read marker cannot say. A JSON column on `messages` would make counting per person a scan |
| 8 | One rule, six write paths | `mentions.sync(session, message=…)` is the only writer, called by REST send/edit/delete and socket send/edit/delete after the row change, in the same transaction; a tombstone mentions nobody | One function for the family, each caller tested (Task 2). Concurrent writes to one message are already serialised by the `UPDATE` row lock on `messages`, which `sync` runs under |
| 9 | Who can see a **public** channel — **assumed** | Every token's id except the author's gets a row. Messaging cannot tell a workspace member from anyone else without Auth (D44 🟡, D25 🟢), so it does not try — the issue's own fallback | A row for a stranger is inert: every read is scoped by the reader's `wsp` claim and visibility, so Req 3 holds for every observer. Changing it later is an Auth internal lookup on the write path (D44) |
| 10 | Who can see a **private channel or DM** | A `channel_members` row at the moment of the send or edit | The visibility rule of doc 02 §3.1.1, read from what Messaging holds |
| 11 | What the limit counts — **assumed** | Distinct well-formed tokens in the text, the author's and ineligible ones included | A rule about the text, judged before any lookup and identical on both transports. Counting only eligible people is one line in `validate_body` |
| 12 | The refusal | `400 validation-error`, `detail` and `errors.body` = `"A message can mention at most 20 people."` | The same shape as the other body rules (`_BODY_PROBLEMS`), so every box already renders it against the field |
| 13 | Token grammar — **assumed** | `<@` + a hyphenated UUID, hex in any case, + `>`; anything else is text | The UUID's canonical form is what the picker writes; an uppercase id is the same person |
| 14 | An edit and the mentions it keeps | Removed → row deleted; added → new row, `seen_at` NULL; kept → row and state unchanged | Req 9 "follows the text"; *Where the rules meet* #2 falls out of delete-then-insert |
| 15 | The read marker — **assumed** for the edge | Every successful mark-read (REST or socket, moved or not) sets `seen_at` on the reader's **top-level** mentions in that channel with `message_id <= last_read_id`. A mention an edit adds to a message already behind the marker stays new until the next mark-read in that channel or a click | Req 8's first rule. The SPA only sends a read for something newer than its cached marker (`useMarkRead.ts:67`), so the edge waits for the next message. Seeing it at the edit instead contradicts "new again" |
| 16 | How opening a thread reaches the server | `POST /api/v1/messages/{rootId}/thread/seen` → 204, sets `seen_at` on the caller's mentions in that root's replies. The panel sends it on open and — **assumed** — again whenever a loaded reply mentioning the reader appears or changes while it is open | A GET with a side effect would be marked seen by every refetch. Without the second send, someone reading the thread live keeps a pill for what is in front of them |
| 17 | A click in the list | `POST /api/v1/mentions/{messageId}/seen` → 204; a mention that is not the caller's or in a channel they cannot see is `404 "No such mention."` | Idempotent, so two tabs or a double click are both 204 |
| 18 | Where counts come from | `mentionCount` on the Channel DTO (a correlated count, as `unreadCount`); the total from `GET /api/v1/mentions/count` → `{newCount}` | The sidebar list is the first page of channels only, so a sum of pills is not the total |
| 19 | The list's order — **assumed** | Newest message first, keyset on `message_id` (UUID v7, one key); `{items, nextCursor}` | The time shown is the message's, so the list reads in the order it displays. Ordering by when the mention was made needs a `(created_at, message_id)` cursor |
| 20 | The live event | `mentions_changed` → `{channelId}` to `user:{workspaceId}:{userId}` only, after commit — a signal, not a count | A count read after one commit can arrive after a later one's; a refetch is right in any order (Req 10's race) |
| 21 | Who hears it | Write: everyone added or removed. Seen: the reader (all tabs). Member removed or added: that person. Archive: every holder of a row in the channel | Req 10, and the *Paths* row "losing access": a removed person's open list refetches at once |
| 22 | The cached list — **assumed** | The Mentions list query has `gcTime: 0`: leaving the page drops it, and a return loads from the server | *Paths*: "nothing shows from a cached list" after lost access. Keeping a cache and invalidating it would still paint the stale entry first |
| 23 | What the boxes hold — **assumed** | The text shows `@Name`; on send `encodeMentions` turns each `@` + exact display name of a workspace member (longest first, then a non-letter/digit or the end) into `<@id>`. The edit box is seeded by `decodeMentions`, which keeps an unknown token raw so it survives the save | A raw UUID in the box is unreadable. Names are unique (D46), so a typed exact name also becomes a mention. The alternative is a per-box map of picks in the store |
| 24 | Picker matching — **assumed** details | NFD, combining marks dropped, lower-cased, matched at the start of any word; the list opens for `@` at the start or after whitespace, shows at most 8 sorted by name, and includes the author | See *Corrections*: search's `fold` keeps accents |
| 25 | Picker candidates — **assumed** for large channels | Public: the workspace directory. Private and DM: `useChannelMembers` (its first page, as `MemberPanel` reads it), named from the directory, fetched only once the picker opens | The server decides eligibility anyway; a member past page one can still be mentioned by typing their name |
| 26 | Rendering | `<MessageText>` renders a token as `@` + the directory's current name, styled, for every reader; an id the directory lacks is `@unknown`. Names come from `MentionDirectoryContext`, provided once in `ChatLayout` | One source of names (doc 02 §3.2.4), so a rename (gh-5) shows everywhere |
| 27 | Where the entry sits — **assumed** | **Mentions** is the first item of the sidebar's `<nav>`, above the channels, with its total pill; `@N` sits beside the unread pill, hidden on the open channel by the same `readingChannelId` test | The narrowest reading of "top of the sidebar" that keeps search and the switcher where they are |
| 28 | The list page — **assumed** details | Route `/mentions`; each entry links with `messageLink` and posts the click's seen; older pages by a **Load older** button; empty text "Nobody has mentioned you yet." | Mirrors `SearchPage`'s rows and gh-19's links |
| 29 | Existing Vitest suites | `test/api.ts` gains two **default** handlers that record and answer `GET /mentions/count` (`{newCount: 0}`) and `POST /messages/{id}/thread/seen` (204); a test's own `server.use` still wins | Every `ChatLayout` and `ThreadPanel` render now makes those calls, and MSW fails an unstubbed one; the alternative edits some 30 test files |
| 30 | Ingress | `/api/v1/mentions` added to `charts/collabhub/templates/ingress.yaml:62` | A new public prefix (checked: not routed today) |
| 31 | Edits and access — **assumed** | An edit re-checks eligibility (*Where the rules meet* #3): a person who cannot see the channel at the edit loses the row, and it does not come back with access | Req 11's "comes back" covers rows that exist; keeping a row for someone who cannot see the channel would contradict #3 |
| 32 | The register | D18 🟢 (in-app only, built here); a new **D54** for mentions, 🟢 once built | The issue's *Decided already* #2 is a person's answer to a 🔴, recorded as D11's was |

Nothing here builds on an open 🔴. **D18** is 🔴 in the register, and the issue's *Decided already*
#2 is the person's answer, so this slice records it 🟢 (Task 8) and builds nothing for push or email.
**D16** (tombstone retention) is the nearest other: a delete removes the mentions at once, so how
long a tombstone is kept changes nothing here. D44 🟡 is built on (decision 9) and left 🟡.

## Corrections to the issue

- **Search's `fold` does not fold accents** (`searchSyntax.ts:36` is NFC + lower-case) and it matches
  whole names, not word starts. The picker gets its own `foldForPicker` (decision 24); search is
  unchanged. Task 8 says so in doc 06.
- **Req 3 for a public channel:** "a token naming another workspace's person creates none" holds for
  what anyone can observe, not for rows (decision 9).

## Test approach — recommendation to the test pair

**BDD outside-in, with one journey.** This is a new capability a user sees, and only two real
browsers prove that a mention picked in Ada's box reaches Grace's sidebar live and that clicking it
lands on the highlighted message with both counts back to zero. Write the journey first; everything
under it goes down the pyramid.

| Behaviour | Layer | File |
|---|---|---|
| Ada mentions Grace with the picker; Grace sees `@1` and Mentions 1 live, follows it, both clear | **BDD** | `tests/bdd/features/mentions.feature` |
| Token parsing, eligibility, the diff, the 20 limit, the DTO's count | unit | `messaging/tests/unit/test_mentions.py`, `test_message_body.py`, `test_read_markers.py` |
| Rows on send/edit/delete, the three seen rules, lost access, list and counts, refusals | integration | `messaging/tests/integration/test_mentions.py` |
| `mentions_changed` to the person's room only; the socket's writes and refusals | integration | `messaging/tests/integration/test_mentions_realtime.py` |
| Picker, encode/decode, rendering, pills, list page, socket handling, thread seen | Vitest | Task 3 |

**What no test covers:** the two partial indexes (read from the migration); the picker's position on
screen (jsdom has no layout); a private channel with more than 50 members in the picker (decision 25).

**Baseline**, from `docs/test-report.md` at `15f83a1c494a-dirty`: unit 2707 passed (pytest and
Vitest), integration 747, end-to-end 33. Expected counts below are "N or more".

## Global constraints

- Workspace from the `wsp` claim only (CH001). A channel the caller can't see is `404 "No such
  channel."`; a mention that isn't theirs is `404 "No such mention."` — never 403 (CH004).
- Plain `require_user` on every new route: none is in Conventions §5.2's fail-closed set.
- **Commit, then publish.** Publishers do nothing when `sio is None`.
- `message_mentions.user_id` has no foreign key (Auth's row); `message_id` → `messages` **ON DELETE
  CASCADE** and `channel_id` → `channels` do. No `deleted_at`: a removed mention is a real delete.
- No new environment variable; `MAX_MENTIONS = 20` is a constant (the issue fixes it).
- No Worker change, no `jobs:notify` producer.

## File map

Paths shortened: `messaging/` is `src/services/messaging/`, `spa/` is `src/frontend/src/`.

| File | Change | Responsibility | Task |
|---|---|---|---|
| `messaging/tests/unit/test_mentions.py` | create | parse, eligibility, diff | 1 |
| `messaging/tests/unit/test_message_body.py` · `test_read_markers.py` | modify | the limit; `mentionCount` on the DTO | 1 |
| `messaging/tests/integration/test_mentions.py` · `test_mentions_realtime.py` | create | REST and socket | 2 |
| `spa/features/mentions/*.test.ts(x)` | create | Task 3's new files | 3 |
| `spa/features/channels/{ChannelList,DirectMessageList,useWorkspaceMembers,readCache}.test.*` · `ChannelView.thread.test.tsx` · `spa/features/threads/ThreadPanel.test.tsx` · `spa/lib/realtime/useChannelSocket.test.tsx` | modify | SPA red that imports nothing new | 3 |
| `spa/features/channels/{MessageComposer,MessageItem}.mentions.test.tsx` · `spa/features/threads/ThreadComposer.mentions.test.tsx` · `spa/features/search/SearchPage.mentions.test.tsx` · `spa/App.mentions.test.tsx` | create | SPA red that needs the new providers — own files, so a load failure hides no existing test | 3 |
| `spa/test/factories.ts` · `spa/test/api.ts` | modify | `mentionCount: 0`, `aMention()`; decision 29's defaults | 3 |
| `tests/bdd/features/mentions.feature` · `steps/test_mention_steps.py` · `pages/chat_page.py` · `steps/conftest.py` · `tests/bdd/conftest.py` | create · create · modify · modify · modify | the journey; `Grace sees … highlighted`; `message_mentions` in `MESSAGING_TABLES` | 4 |
| `messaging/messaging/alembic/versions/0008_message_mentions.py` · `models.py` | create · modify | table, `MessageMention` | 5 |
| `messaging/messaging/mentions.py` | create | the rules and every query | 5 |
| `messaging/messaging/messages.py` | modify | `TooManyMentionsError` in `validate_body` | 5 |
| `messaging/messaging/channels.py` · `schemas.py` · `routers/channels.py` | modify | `mention_count` on `VisibleChannel`, `_with_read_state`, `ChannelResponse`, `_as_channel`; events on member add/remove and archive | 5–6 |
| `messaging/messaging/routers/messages.py` · `realtime_writes.py` · `routers/read_state.py` | modify | `sync` + events on six writes; the refusal on four; seen on mark-read; thread seen | 6 |
| `messaging/messaging/routers/mentions.py` · `main.py` · `realtime.py` | create · modify · modify | three routes; `publish_mentions_changed` | 6 |
| `charts/collabhub/templates/ingress.yaml` | modify | `/api/v1/mentions` | 6 |
| `src/frontend/openapi/messaging.json` · `spa/types/messaging.ts` | regenerate | the contract | 6 |
| `spa/lib/api/messaging.ts` | modify | four calls, `Mention`, `MentionPage` | 7 |
| `spa/features/mentions/{mentionTokens,pickerMatch,MentionContext,useMentionCandidates,useMentionPicker,MentionPicker,MessageText,useMentions,MentionsPage,MentionsLink}.ts(x)` · `spa/features/channels/MentionBadge.tsx` | create | SPA | 7 |
| `spa/features/channels/{ChatLayout,ChannelList,DirectMessageList,ChannelView,MessageComposer,MessageEditor,MessageItem,useWorkspaceMembers}.tsx/ts` · `spa/features/threads/{ThreadComposer,ThreadPanel}.tsx` · `spa/features/search/SearchResult.tsx` · `spa/lib/realtime/useChannelSocket.ts` · `spa/App.tsx` | modify | wiring | 7 |
| `docs/design/02-…`, `05-…`, `06-…`, `07-…` · `docs/adr/…-mentions-as-id-tokens.md` · `docs/plans/ch06/gherkin/00-scenario-vocabulary.md` · `messaging/README.md` (if it lists routes) | modify · create | the record | 8 |

Deliberately unchanged: `messaging/tests/integration/conftest.py`'s `TABLES` — `truncate` runs
`CASCADE`, so emptying `messages` empties `message_mentions`, and listing it would error every test
in the directory at red (the `message_attachments` precedent at `:39-41`). `.env.example`, the
Worker, Auth. `readCache.ts` is unchanged: `read()` copies the channel, so `mentionCount` survives a
local read and the server's event corrects it (pinned in Task 3).

## How this plan runs

| Phase | Tasks | Who | Ends with |
|---|---|---|---|
| **RED** | 1–4 | test-writer | failing unit, integration, Vitest and BDD, each for the reason given — **test-reviewer gate** |
| GREEN — backend | 5–6 | code-writer | Tasks 1–2 pass; ingress; contract regenerated |
| GREEN — SPA | 7 | code-writer | Task 3 passes; `tsc` clean |
| Finish | 8–9 | code-writer | the record; verification, the journey's first run |

One red phase: Task 3 types its stubs from the contract below, so until Task 6 regenerates it, `tsc`
is red on the new paths and `mentionCount` — the same reason as the tests.

---

## Task 1: The rules (RED)

**Files:** `messaging/tests/unit/test_mentions.py` (create); `test_message_body.py`,
`test_read_markers.py` (modify)

**Interfaces** — in `messaging.mentions` (Task 5 builds them):
- `MAX_MENTIONS: int = 20`
- `parse(body: str) -> list[uuid.UUID]` — distinct ids of well-formed tokens, in first-appearance order
- `mentioned_in(message: Message) -> list[uuid.UUID]` — `parse(message.body)`, or `[]` for a tombstone
- `eligible(ids: Iterable[UUID], *, author_id: UUID, kind: str, member_ids: Collection[UUID]) -> set[UUID]`
  — public: all but the author; private/dm: members but the author
- `@dataclass(frozen=True) class Change: added: frozenset[UUID]; removed: frozenset[UUID]` with
  `affected` (their union); `diff(before: Collection[UUID], after: Collection[UUID]) -> Change`

In `messaging.messages`: `class TooManyMentionsError(Exception)`, raised by `validate_body` when
`len(mentions.parse(raw)) > MAX_MENTIONS`, after the empty and length checks. In
`messaging.channels`: `VisibleChannel.mention_count: int = 0`; `_as_channel` maps it to `mentionCount`.

| Test | Proves | Expected red |
|---|---|---|
| `test_a_token_is_found_by_its_id` | parse | `ModuleNotFoundError: messaging.mentions` (collection error, whole file — every test needs it) |
| `test_each_person_is_found_once_in_order` | duplicates | same |
| `test_a_malformed_token_is_text` | `<@abc>`, `<@{uuid}` without `>`, `@grace`, a bare UUID, a UUID without hyphens → `[]` | same |
| `test_an_uppercase_id_is_the_same_person` | decision 13 | same |
| `test_a_tombstone_mentions_nobody` | `mentioned_in`, with a live twin of the same body that does | same |
| `test_a_public_channel_counts_anyone_but_the_author` | decision 9 | same |
| `test_a_private_channel_counts_members_but_the_author` | a member yes, a non-member no, the author-member no; and `kind="dm"` the same | same |
| `test_diff_adds_removes_and_keeps` | before `{a,b}`, after `{b,c}` → added `{c}`, removed `{a}`, `b` in neither; `affected` | same |
| `test_twenty_one_people_are_refused` (`test_message_body.py`) | the limit | `AttributeError: … no attribute 'TooManyMentionsError'` |
| `test_the_author_counts_toward_the_limit` | 20 others + self refused (decision 11) | same |
| `test_twenty_people_are_allowed` · `test_a_repeat_counts_once_toward_the_limit` (21 tokens, 20 people) | the other side of the boundary | **pass at red by design** — today nothing refuses |
| `test_the_channel_dto_carries_the_mention_count` (`test_read_markers.py`) | `_as_channel` maps 3 → `mentionCount: 3` | `TypeError: … unexpected keyword argument 'mention_count'` |
| `test_mention_count_is_required_in_the_schema` | no default (as `unreadCount`, `:96`) | `AssertionError` |

House docstring on each: one line saying what breaks if the rule goes. Rows from the unit conftest's
factories; never a session.

## Task 2: Routes, SQL and the broadcast (RED)

**Files:** `messaging/tests/integration/test_mentions.py`, `test_mentions_realtime.py` (create)

**Interfaces** — the wire contract Tasks 3, 6 and 7 depend on:

```
GET  /api/v1/mentions?limit=&cursor=           → 200 MentionListResponse {items, nextCursor}
GET  /api/v1/mentions/count                    → 200 {newCount: int}
POST /api/v1/mentions/{messageId}/seen         → 204 | 404 "No such mention."
POST /api/v1/messages/{messageId}/thread/seen  → 204 | 404 "No such channel." | 404 "No such thread." (a reply's id)
MentionResponse = {messageId, channelId, threadRootId: uuid|null, authorId, body, createdAt,
                   editedAt: datetime|null, isNew: bool}          ← body is the message's current text
ChannelResponse += mentionCount: int    (required; new mentions of the caller in that channel)
mentions_changed → {channelId}          ← to user:{workspaceId}:{userId}, after commit
send / edit (REST and socket) with > 20 distinct tokens → 400 validation-error,
  detail and errors.body = "A message can mention at most 20 people."; nothing saved
```

Helpers are each file's own (as `test_dm_realtime.py:30-64` has them). A person outside both
workspaces is a module-level `uuid.uuid4()`; another workspace's token is `tokens.mint(workspace_id=
tokens.OTHER_WORKSPACE, …)`.

`test_mentions.py` — every test's first contact with new behaviour is a new route or a new field, so
the red is **`404 != 200`** on `GET /api/v1/mentions…`, **`KeyError: 'mentionCount'`**, or the stated
one:

| Test | Proves |
|---|---|
| `test_a_mention_in_a_public_channel_reaches_grace` | one new entry with every field; count 1; Grace's channel row `mentionCount: 1` |
| `test_mentioning_yourself_creates_nothing` | Ada's count 0 **and** Grace's 1 from the same message |
| `test_a_non_member_of_a_private_channel_gets_nothing_and_the_text_is_kept` | Alan (member) 1; Grace (non-member) is then added and still has 0 — her channel is visible, so only the rule stops it; the response body holds her token verbatim |
| `test_another_workspaces_token_sees_nothing` | a public-channel token for a stranger: that id with an other-workspace token has count 0 and an empty list; Grace in the same message has 1 |
| `test_a_mention_in_a_dm_counts` | *Paths*: DMs |
| `test_twenty_one_people_are_refused_and_nothing_is_saved` | 400 with the detail **and** `errors.body`; history holds no message — red: `201 != 400` |
| `test_twenty_people_are_accepted_and_grace_twice_counts_once` | 20 distinct, Grace's token three times → one entry |
| `test_an_edit_past_twenty_is_refused_and_keeps_the_old_mentions` | 400; body, `version` and Grace's entry unchanged — red: `200 != 400` |
| `test_an_edit_that_removes_grace_removes_her_mention` · `…_that_adds_grace_mentions_her_as_new` | Req 9 |
| `test_a_mention_removed_and_added_back_is_new_again` | seen by a click first, then removed, then re-added → `isNew` true (*Where the rules meet* #2) |
| `test_an_edit_keeping_grace_keeps_her_seen_state` | decision 14 — seen, edited (token kept), still seen |
| `test_an_edit_checks_who_can_see_the_channel_now` | private; Grace not a member at send (0), added, any edit → 1 new; removed, edited again → gone and not back after re-adding (decision 31) |
| `test_deleting_a_message_removes_every_mention` | Grace and Alan both 0, list empty |
| `test_reading_past_a_mention_marks_it_seen_and_keeps_it` | REST mark-read; `isNew` false, count 0, still listed |
| `test_the_marker_is_inclusive_and_an_older_read_leaves_it_new` | mentions in m2; read m1 → new; read m2 → seen |
| `test_reading_the_channel_leaves_a_reply_mention_new` | *Where the rules meet* #1, with a top-level mention in the same read cleared as the positive |
| `test_opening_the_thread_marks_only_its_replies_seen` | replies under R1 seen; a reply under R2 and R1's own top-level mention stay new |
| `test_opening_a_thread_by_a_reply_or_unseen_channel_is_404` | detail `"No such thread."` for a reply id, `"No such channel."` for another workspace's root — red: 404 with neither detail |
| `test_clicking_a_mention_marks_that_one_seen` | two entries, one clicked, the other new |
| `test_clicking_someone_elses_mention_is_404` | Ada posting Grace's → detail `"No such mention."`; Grace's own → 204 |
| `test_clicking_twice_at_once_is_204_both` | `asyncio.gather` of two seen calls |
| `test_reading_history_and_the_thread_mark_nothing_seen` | GET history and GET thread, then still new (Req 8 "nothing else") |
| `test_an_edit_added_mention_behind_the_marker_stays_new_until_the_next_read` | decision 15: marker past m1; edit adds Grace → new; Grace reads m2 → seen |
| `test_removed_from_a_private_channel_her_mentions_leave_and_come_back` | list, count and channel all drop; re-added → back with the same state (Req 11 + 7) |
| `test_archiving_hides_the_channels_mentions` | list and count |
| `test_the_list_is_newest_first_and_pages_by_cursor` | 3 mentions, `limit=2` → [m3, m2] + cursor → [m1], `null`; then `isNew` mixed so order is not by state |
| `test_the_list_shows_the_current_body` | after an edit the entry's `body` and `editedAt` are the new ones |
| `test_a_mention_row_goes_with_its_message` | SQL `DELETE` of the message row removes the mention row (the cascade) — red: `relation "message_mentions" does not exist` |

`test_mentions_realtime.py` — against `realtime_url`; red is `socketio.exceptions.TimeoutError`
waiting for `mentions_changed`, or the one stated. Every "hears nothing" waits `QUIET` only after a
positive receive in the same client, as `test_dm_realtime.py:21-25` does.

| Test | Proves |
|---|---|
| `test_a_rest_mention_tells_grace_in_every_tab_and_not_the_room` | Grace's two tabs hear `["mentions_changed", {"channelId": …}]`; Alan, joined to the channel's room, hears `message_received` then nothing; Ada hears nothing |
| `test_the_event_follows_the_commit` | on receipt, Grace's `GET /mentions/count` is already 1 |
| `test_a_socket_send_mentions_like_rest` · `test_a_socket_edit_tells_who_was_added_and_removed` · `test_a_socket_delete_tells_who_was_removed` | the three socket writes go through `sync` |
| `test_a_rest_edit_and_delete_tell_who_changed` | the REST twins |
| `test_an_edit_that_changes_no_one_tells_no_one` | Grace, in the room, first hears the send's `mentions_changed` (the positive — red: `TimeoutError` here), then Ada edits the text keeping Grace's token; Grace hears `message_edited` and then nothing for `QUIET` |
| `test_a_socket_send_past_twenty_is_refused` · `…_edit_past_twenty_is_refused` | ack `ok: false`, `problem.status` 400, `problem.errors.body` — red: `ok` is `True` |
| `test_reading_over_the_socket_tells_every_tab` | `mark_read` from tab 1 → both tabs hear it, count 0 |
| `test_opening_a_thread_in_one_tab_tells_the_other` · `test_clicking_in_one_tab_tells_the_other` | *Paths*: second tab |
| `test_removing_grace_tells_her` · `test_adding_grace_back_tells_her` · `test_archiving_tells_every_holder` | decision 21 |

## Task 3: The SPA's red (RED)

**Interfaces** — Task 7 builds them. A test file that imports a new module goes red as a whole
(`Failed to resolve import`), so only **new** files import one; an existing file gets only tests that
reach new behaviour through what it already imports (literal query keys, recorded requests, roles):

```ts
// lib/api/messaging.ts
export type Mention = components['schemas']['MentionResponse']
export type MentionPage = components['schemas']['MentionListResponse']
listMentions(accessToken: string, cursor?: string): Promise<MentionPage>
mentionCount(accessToken: string): Promise<{ newCount: number }>
markMentionSeen(accessToken: string, messageId: string): Promise<void>
markThreadSeen(accessToken: string, rootId: string): Promise<void>
// features/mentions/mentionTokens.ts
export interface Person { id: string; name: string }
export type Segment = { kind: 'text'; text: string } | { kind: 'mention'; userId: string }
splitMentions(body: string): Segment[]          // userId lower-cased
mentionsOf(body: string): string[]              // distinct
encodeMentions(text: string, people: Person[]): string
decodeMentions(body: string, nameOf: (id: string) => string | undefined): string
// features/mentions/pickerMatch.ts
foldForPicker(text: string): string
matchPeople(query: string, people: Person[], limit?: number /* 8 */): Person[]
activeMention(text: string, caret: number): { start: number; query: string } | null
// features/mentions/MentionContext.tsx
MentionDirectoryContext: Context<{ people: Person[]; nameOf: (id: string) => string | undefined }>
MentionChannelContext: Context<{ accessToken: string; workspaceId: string | null;
                                 channelId: string; kind: string } | null>
// features/mentions/useMentionCandidates.ts
useMentionCandidates(enabled: boolean): Person[]
// features/mentions/useMentionPicker.ts
useMentionPicker(a: { value: string; onChange: (next: string) => void;
                      textarea: RefObject<HTMLTextAreaElement | null> }): MentionPickerState
interface MentionPickerState { open: boolean; options: Person[]; active: number;
  onKeyDown(event: KeyboardEvent): boolean /* true = handled, caller returns */;
  onCaret(): void; pick(person: Person): void }
// features/mentions/MentionPicker.tsx — <MentionPicker picker={state} />
// features/mentions/MessageText.tsx — <MessageText body={string} />
// features/mentions/useMentions.ts
mentionKeys = { list: (ws) => ['mentions', ws] as const, count: (ws) => ['mentions-count', ws] as const }
useMentionList(accessToken, ws) · useMentionCount(accessToken, ws) · useMarkMentionSeen(accessToken, ws)
useMarkThreadSeen(accessToken, ws, rootId, replies: Message[], userId): void
// features/mentions/MentionsPage.tsx · MentionsLink.tsx · features/channels/MentionBadge.tsx
// features/channels/useWorkspaceMembers.ts — Directory gains lookup(userId): string | undefined
//   (the name, or undefined; an unknown id is handed to the tracker exactly as nameFor does)
```

Markup the tests query: the picker is `role="listbox"` named **"People to mention"**, options
`role="option"` with the display name as text and `aria-selected` on the active one; a rendered
mention is a `<span data-mention-id={userId}>` whose text is `@name`; the channel pill reads `@N`
with `aria-label` `"N mentions"` (`"1 mention"`); the sidebar entry is a link named **Mentions**
whose pill's `aria-label` is `"N new mentions"`; a list entry is a link with the text and a **New**
marker when new; **Load older** is a button. `data-testid`s (Task 4) are added beside these, never
read by Vitest.

**Helpers:** `aChannel()` gains `mentionCount: 0`; `aMention(overrides)` builds a `Mention`;
`test/api.ts` gets decision 29's two recording defaults via `setupServer(...defaults)`. Fix any
`Channel` literal `tsc` names.

| File · test | Proves | Expected red |
|---|---|---|
| `mentions/mentionTokens.test.ts`: `splits a body into text and mentions` · `finds each person once` · `encodes a picked name and the longest name first` · `leaves a name followed by a letter as text` · `decodes known tokens and keeps unknown ones raw` · `round-trips a body` | decision 23 | `Failed to resolve import` — every test needs the module |
| `mentions/pickerMatch.test.ts`: `matches the start of any word` · `ignores case and accents both ways` (`jose`→`José`, `JOSÉ`→`jose`) · `does not match inside a word` (`ace` ≠ `Grace`) · `matches a query with a space` · `caps at 8 sorted by name` · `opens at the start and after whitespace only` (`a@b` → null) · `closes past a newline` | Req 1, decision 24 | same |
| `mentions/useMentionPicker.test.tsx` (a textarea harness): `arrows move and wrap` · `Enter inserts @Name and a space` · `Tab inserts` · `Escape closes and the next Enter is not handled` · `with no matches nothing is handled` | the hook | same |
| `mentions/useMentionCandidates.test.tsx`: `public offers the directory` · `private and DM offer the members` · `members are not fetched until enabled` | decision 25 | same |
| `mentions/MessageText.test.tsx`: `shows a known person by name` · `shows @unknown for an id the directory lacks` · `styles a mention that is not the reader` · `follows a rename` (directory refetch → new name) | Req 5 | same |
| `mentions/useMentions.test.tsx`: `a return to the list refetches and shows nothing cached` (held second GET: the old entry never renders) · `the count refetches on the channel list's poll and on a return to the tab` · `marking seen invalidates the list, the count and the channels` | *Paths* rows 2, 7; decision 22 | same |
| `mentions/MentionsPage.test.tsx`: `lists newest first with channel, author, time, text and New` · `Load older fetches the cursor` · `clicking posts seen and goes to the message link` · `says when nobody has mentioned you` | Req 7, 8 | same |
| `mentions/MentionsLink.test.tsx`: `shows the total from the server` · `shows no pill at 0` | Req 7 | same |
| `App.mentions.test.tsx`: `the Mentions entry opens /mentions in the real shell` | the route through `App` and `ChatLayout` | no link named Mentions |
| `ChannelList.test.tsx`: `shows @N beside the unread pill` · `hides @N on the channel being read` · `shows @N with no unread` | Req 6 | assertion: no `@N` |
| `DirectMessageList.test.tsx`: the same three for a DM | Req 6, DMs | same |
| `channels/MessageComposer.mentions.test.tsx` (new): `@gr lists grace` · `Enter picks and does not send` (no `send_message` emitted, `@grace ` in the box) · `Tab picks` · `Escape closes then Enter sends` · `sends the token for a picked name` (emitted `body` is `<@{id}> hi`) | Req 1, 2 | `Failed to resolve import` of `MentionContext` — every test in the file needs its providers |
| `threads/ThreadComposer.mentions.test.tsx` (new): `Enter picks and does not send` · `sends the token` | Req 1, thread box | same |
| `channels/MessageItem.mentions.test.tsx` (new): `renders a token as @name` · `the edit box shows @name` · `Enter picks in the edit box and does not save` · `Escape in the edit box closes the list and keeps the edit open` (listbox gone, editor still open with its text, no edit sent; a second Escape then cancels, as today) · `saving sends the token` · `an unknown token survives an edit` | Req 1, 2, 5 | same |
| `search/SearchPage.mentions.test.tsx` (new): `a result shows @name for a token` | Req 5, search | same |
| `ThreadPanel.test.tsx`: `opening posts thread seen` · `a new reply mentioning me posts again` · `a reply not mentioning me does not` (first awaits the open-time `POST …/thread/seen` recorded exactly once — the positive — then a non-mentioning reply arrives and renders, and the count is still one) | decision 16 | no `POST …/thread/seen` recorded (each test's first wait) |
| `ChannelView.thread.test.tsx`: `opening a thread from the URL marks its mentions seen` | *Paths* thread row, through the real parent | same |
| `useChannelSocket.test.tsx`: `mentions_changed invalidates the channels, the list and the count` (literal keys `['channels', ws]`, `['mentions', ws]`, `['mentions-count', ws]`, read with `getQueryState(...).isInvalidated`) · `a reconnect invalidates the mention list and count` · `another workspace's keys are untouched` (seeds both workspaces' three keys; after `mentions_changed` the current workspace's three are invalidated — the positive — and the other's three are not) | Req 10, *Paths* reconnect | `isInvalidated` false for the current workspace's keys |
| `useWorkspaceMembers.test.tsx`: `lookup names a member and is undefined for a stranger` · `lookup of a stranger refetches once` | `lookup` | `directory.lookup is not a function` |
| `readCache.test.ts`: `a local read keeps the mention count` (unread → 0 **and** `mentionCount` 2 kept) | `readCache.ts` unchanged on purpose | **passes at red by design** |

## Task 4: The journey (RED)

```gherkin
@bdd
Feature: Mentions

  Ada mentions Grace by typing @ and picking her. Wherever Grace is, she sees the mention
  counted on the channel and in her Mentions without reloading, and following it takes her to
  the message and clears both counts.

  Background:
    Given Ada is signed in

  # The one journey a browser is needed for: the picker in Ada's box, Grace's own room and both
  # counts meet only here. Every rule under it is proven in Vitest and against Messaging.
  Scenario: Grace follows Ada's mention to the message
    Given Ada has created a public channel named "general"
    And Ada has created a public channel named "random"
    And Grace is looking at the "random" channel
    When Ada mentions Grace in "general" with "can you look?"
    Then Grace sees 1 mention on "general" without reloading
    And Grace sees 1 new mention in her Mentions without reloading
    When Grace opens her Mentions
    And Grace follows the mention "can you look?"
    Then Grace sees "can you look?" highlighted
    And Grace is looking at the "general" channel
    When Grace reloads CollabHub
    And Grace opens the "random" channel
    Then Grace sees no mentions on "general"
    And Grace sees no new mentions in her Mentions
    When Grace opens her Mentions
    Then Grace's Mentions list "can you look?" as seen
```

- Reused verbatim: `Ada is signed in`, `Ada has created a public channel named`, `Grace is looking at
  the "{name}" channel` (Given and Then), `Grace reloads CollabHub`, `Grace opens the "{name}"
  channel`. `Ada sees "{body}" highlighted` (`steps/conftest.py:297`) is generalised to
  `(?P<who>Ada|Grace)`, wording unchanged.
- The reload, then a different channel, is what makes the last checks the server's: after the click
  Grace is in `general`, where the pill is hidden by design.
- `ChatPage` gains `mention(person, channel, text)` (types `@` + the first two letters of
  `GRACE_NAME`, waits for the option named `GRACE_NAME`, presses Enter, types the text, sends and
  waits for the confirmed row), `mention_badge`/`lacks_mention_badge` (anchored on the channel item,
  as `lacks_unread_badge` is), `mentions_total`/`lacks_new_mentions` (anchored on a **loaded** count: `mentions-link` carries
  `data-count` only once `GET /mentions/count` has answered, `0` included, so the step waits for
  `[data-count="0"]` and cannot pass on the first paint),
  `open_mentions`, `follow_mention(text)`, `has_seen_mention(text)`. New `data-testid`s: `mention-picker`,
  `mention-option` (`data-user-name`), `channel-mention-badge` (`data-count`), `mentions-link`
  (`data-count` once loaded; Task 7's `MentionsLink` sets it),
  `mentions-count` (`data-count`), `mention-entry` (`data-new`). Selectors in the page object only.
- `tests/bdd/conftest.py:68`: `message_mentions` first in `MESSAGING_TABLES`.
- Red: the suite cannot run before the code-writer. `uv run pytest tests/bdd --collect-only -q`
  collects one scenario more than before; `--generate-missing --feature tests/bdd/features` prints
  nothing.

## Task 5: The table and the rules (GREEN)

```python
# 0008_message_mentions.py — the key is (message, person); no deleted_at, no version.
op.create_table(
    "message_mentions",
    sa.Column("message_id", UUID(as_uuid=True),
              sa.ForeignKey("messages.id", ondelete="CASCADE"), primary_key=True),
    sa.Column("user_id", UUID(as_uuid=True), primary_key=True),  # Auth's row: no FK
    sa.Column("channel_id", UUID(as_uuid=True), sa.ForeignKey("channels.id"), nullable=False),
    sa.Column("thread_root_id", UUID(as_uuid=True), nullable=True),  # NULL = top-level
    sa.Column("created_at", TIMESTAMPTZ, nullable=False, server_default=sa.func.now()),
    sa.Column("seen_at", TIMESTAMPTZ, nullable=True),
)
op.create_index("ix_message_mentions_user", "message_mentions", ["user_id", sa.text("message_id DESC")])
op.create_index("ix_message_mentions_new", "message_mentions", ["user_id", "channel_id"],
                postgresql_where=sa.text("seen_at IS NULL"))
```

- [ ] Model `MessageMention`; migration `0008`; `mentions.py` to Task 1's interface plus:
  `sync(session, *, message: Message) -> Change` (loads the channel's kind and, if not public, the
  members among the tokens; deletes removed rows; inserts added rows `ON CONFLICT DO NOTHING`);
  `seen_up_to_marker(session, *, user_id, channel_id) -> bool`; `seen_in_thread(session, *, user_id,
  root_id) -> bool`; `seen_one(session, *, workspace_id, user_id, message_id) -> bool | None`
  (`None` = not theirs or not visible); `page(session, *, workspace_id, user_id, page) ->
  Page[tuple[MessageMention, Message]]` with `MENTIONS_CURSOR = (uuid.UUID,)`;
  `new_count(session, *, workspace_id, user_id) -> int`; `holders(session, *, channel_id) ->
  set[UUID]`. Every "seen" is one `UPDATE … SET seen_at = now() WHERE seen_at IS NULL …` whose
  rowcount answers the bool. Visibility for the list and the count is `channels.visible_ids`'s query
  as a subquery — one definition of "can see".
- [ ] `messages.validate_body` raises `TooManyMentionsError`; `VisibleChannel.mention_count`, a
  labelled correlated count in `_with_read_state` (`seen_at IS NULL`, served by
  `ix_message_mentions_new`), `ChannelResponse.mention_count: int` (required), `_as_channel`.
- [ ] Task 1 passes. Leave uncommitted.

## Task 6: Routes, write paths and the broadcast (GREEN)

- [ ] `realtime.publish_mentions_changed(sio, *, workspace_id, channel_id, user_ids)` — to each
  `reader_room`, no `skip_sid`.
- [ ] Six writes: after `messages.create`/`edit`/`delete` returns, `change = await mentions.sync(...)`
  before the commit; after the commit, publish to `change.affected` — `routers/messages.py`
  `send_message`, `edit_message`, `delete_message` and `realtime_writes.py`'s three handlers. A repeat
  delete changes nothing and publishes nothing.
- [ ] The refusal: `messages.TooManyMentionsError` in `_BODY_PROBLEMS` (REST) and an `except` in the
  socket's `send_message` and `edit_message` with the same text.
- [ ] Mark-read: `routers/read_state.py` and the socket's `mark_read` call
  `mentions.seen_up_to_marker` when the result is not `None`, and publish to the reader if it changed.
- [ ] `routers/messages.py`: `POST /{message_id}/thread/seen` (204; `_visible_message`, then
  `threads.is_reply` → `"No such thread."`).
- [ ] `routers/mentions.py`, prefix `/api/v1/mentions`, tag `mentions`: `GET ""`, `GET "/count"`,
  `POST "/{message_id}/seen"`; registered in `main.py`. `MentionResponse`, `MentionListResponse`,
  `MentionCountResponse` in `schemas.py`.
- [ ] `routers/channels.py`: `add_member` and `remove_member` publish to that person;
  `archive_channel` reads `mentions.holders` before the commit and publishes to them after. Each
  gains `sio = Depends(realtime.server)`.
- [ ] `charts/collabhub/templates/ingress.yaml:62`: add `"/api/v1/mentions"`.
- [ ] `python -m messaging.openapi > src/frontend/openapi/messaging.json`, then `npm --prefix
  src/frontend run generate:api`. If the redirect is refused, write the module's output with the
  Write tool and diff it against a second run (gh-19's finding). Task 2 passes; Messaging
  integration 747 or more. Leave uncommitted.

## Task 7: The SPA (GREEN)

- [ ] `lib/api/messaging.ts` calls and types; `mentionTokens.ts`, `pickerMatch.ts` (the token regex
  is the server's, case-insensitive; `foldForPicker` = `normalize('NFD')`, strip `\p{M}`, lower-case).
- [ ] `useWorkspaceMembers`: `lookup`. `ChatLayout`: `MentionDirectoryContext.Provider` (people and
  `lookup` from the directory), and `<MentionsLink>` first in `<nav>`. `App.tsx`: route `/mentions`
  → `MentionsPage` under `Protected`.
- [ ] `ChannelView`: `MentionChannelContext.Provider` with the open channel's id and kind.
  `useMentionCandidates` reads it (public → directory people; otherwise `useChannelMembers` with
  `enabled`, named by `lookup`, unnamed dropped).
- [ ] `MessageComposer`, `ThreadComposer`, `MessageEditor`: `useMentionPicker` + `<MentionPicker>`;
  each `onKeyDown` returns early when `picker.onKeyDown(event)` is true, before its Enter rule; each
  sends `encodeMentions(text, directory people)`. `MessageEditor` seeds `decodeMentions(message.body,
  nameOf)`. A refused send restores the `@Name` text, as today.
- [ ] `<MessageText>` inside `MessageItem`'s `message-body` paragraph, `SearchResult`'s paragraph
  and each Mentions entry.
- [ ] `MentionsLink` sets `data-testid="mentions-link"` and, once the count query has data,
  `data-count` (Task 4's anchor).
- [ ] `MentionBadge` in `ChannelList` and `DirectMessageList`, hidden by the `readingChannelId` test
  the unread pill uses; `badgeText` for the number.
- [ ] `useMentions.ts`: the list is `useInfiniteQuery` with `gcTime: 0`, `staleTime: 0`; the count
  polls at `CHANNEL_POLL_MS` and refetches with the channel list on focus and visibility
  (`useChannelListRefresh`); `useMarkMentionSeen` invalidates the list, the count and
  `channelKeys.list`. `useMarkThreadSeen` posts on mount and whenever the ids and versions of loaded
  replies whose `mentionsOf(body)` holds `userId` change; `ThreadPanel` calls it.
- [ ] `useChannelSocket`: `mentions_changed` invalidates `channelKeys.list(ws)`,
  `mentionKeys.list(ws)`, `mentionKeys.count(ws)`; `onConnect` adds the two mention keys.
- [ ] Task 3 passes; `npm --prefix src/frontend run typecheck` clean. Leave uncommitted.

## Task 8: The record

- [ ] Doc 02: the four routes in §3.1's table; a new §3.1.8 *Mentions* (token grammar, decisions 9–17,
  21 and 31, and Req 11's rule: the list and the counts show only mentions in channels the reader
  can see now, by `visible_ids` at read time, so a mention hidden by removal or archiving comes back
  with access); `mentionCount` in §3.1.3's Channel DTO; `mentions_changed` in §3.2's server table;
  `message_mentions` in §4.
- [ ] Doc 06 §5.2: the picker and its fold (*Corrections*), `@Name` in the boxes, rendering, the
  `@N` pill, the Mentions entry and page, the refetch on `mentions_changed` and on connect.
- [ ] Doc 05 §9: D18 decided in-app only; `jobs:notify` and `notify` still unused.
- [ ] Register: D18 🟢 "in-app only in v1, built 2026-12 (gh-29)"; new **D54** mentions 🟢, listing
  every **assumed** row above for a person to confirm.
- [ ] ADR with the `adr-writer` skill: id tokens over names, and an in-app store in Messaging over
  the Worker.
- [ ] Vocabulary §41: the new phrases of Task 4 and the generalised highlighted step.
- [ ] Sweep: `grep -rn "D18\|notification" docs/design src/services/messaging` for "still open";
  `src/services/messaging/README.md` if it lists routes.

## Task 9: Verification

- [ ] `scripts/test.sh lint unit integration e2e` — each layer once; `integration` because Messaging's
  Python, SQL and socket handlers change, `e2e` the whole layer because a journey is added and the
  composers every journey types into change. `-- -k mentions` only to iterate on a failure.
- [ ] `python3 .claude/hooks/checks/conventions.py $(git diff --name-only HEAD)` and
  `.claude/hooks/security.sh`.
- [ ] **First real run** on the Compose stack, Ada, Grace and Alan in three browsers — the issue's
  four acceptance checks, plus a 21-person paste and a mention in a DM. Fix what it finds with a test,
  and record it below.
- [ ] Fill in *Found while building*. Leave the worktree dirty.

## Found while building

Filled in by the code-writer (round 1):

- **`mentions_changed` is published before `message_received`** on a send (REST and socket). Plan
  said only "after commit". `test_an_edit_that_changes_no_one_tells_no_one` reads Grace's events with
  a helper that discards everything before `mentions_changed`, so the room's copy must come second.
  Pinned by that test.
- **`seen_one` returns `(channel_id, changed) | None`**, not `bool | None`: the event needs the
  channel id. No test imports it.
- **`SendVariables.restoreText`** (optional) carries the `@Name` text so a refused send restores it
  rather than the token (`MessageComposer.mentions.test.tsx`).
- **`mentionKeys` live in `mentions/mentionKeys.ts`**, re-exported from `useMentions.ts`, to avoid
  an import cycle with `useChannels.ts` (the refresh effect names the count key).
- **`useChannelMembers` gained a fourth `enabled` parameter** for the picker.
- **`GET /mentions/count` declares no error response**, so `mentionCount` tests `data` not `error`
  (a `never` type otherwise). No test.
- **The OpenAPI document was edited with the same text the module prints** (a `>` redirect is
  refused here); its line count matches a fresh `python -m messaging.openapi` run (2224).
- **Known limit:** a token for a member who joined after the directory loaded reads `@unknown` until
  the directory refetches; `lookup` hands the id to the tracker at the next `ChatLayout` commit, not
  at the child's own render. No test.
- Test-reviewer note 2 (REST read publishes `mentions_changed`): built; only the socket twin is tested.
- No bug found by the first e2e run: all 34 scenarios passed.

## Not in this issue

- Group mentions, toasts, push, email, the Worker's `notify.dispatch`, preferences, inviting from a
  mention, finding mentions through search (the index holds the raw token).

## Self-review

- **Issue coverage:** Req 1 → Tasks 3, 7 (picker tests in all three boxes); 2 → 1, 3; 3 → 1, 2; 4 → 1,
  2; 5 → 3; 6 → 3; 7 → 2, 3; 8 → 2, 3; 9 → 2; 10 → 2, 3; 11 → 2. *Where the rules meet* #1–#7 →
  `test_reading_the_channel_leaves_a_reply_mention_new`, `…removed_and_added_back_is_new_again`,
  `…checks_who_can_see_the_channel_now`, `…edit_past_twenty…`, `test_the_event_follows_the_commit`,
  `…her_mentions_leave_and_come_back`, `follows a rename`. *Paths*: first load and second tab →
  Tasks 2–3; return → `a return to the list refetches…`; reconnect → `a reconnect invalidates…`;
  threads, DMs, lost access, REST/socket → Task 2.
- **Names:** `mentions_changed`, `mentionCount`, `newCount`, `isNew` everywhere; keys `['mentions', ws]`
  and `['mentions-count', ws]`.
- **Known ripple:** `aChannel`, `test/api.ts`, `test_read_markers.py` and the BDD conftest are test
  files, so Tasks 1, 3 and 4 change them; no GREEN task writes a test.

## Review responses

Round 1 (`reviews/plan-reviewer-1.md`):

1. **Fixed.** Each guard now carries its positive in the same test, and its red is that positive's:
   `test_an_edit_that_changes_no_one_tells_no_one` first waits for the send's `mentions_changed`
   (`TimeoutError` at red); `a reply not mentioning me does not` first waits for the open-time
   `POST …/thread/seen` recorded once (none recorded at red); `another workspace's keys are
   untouched` asserts the current workspace's three keys invalidated beside the other's
   (`isInvalidated` false at red). Task 2 and Task 3 tables updated.
2. **Fixed.** `MessageItem.mentions.test.tsx` gains `Escape in the edit box closes the list and keeps
   the edit open` (no edit sent; a second Escape cancels as today). Red: the file's load failure, as
   its siblings.
3. **Fixed.** `mentions-link` carries `data-count` only once `GET /mentions/count` has answered, `0`
   included; `lacks_new_mentions` waits for `data-count="0"` (Task 4), and Task 7 sets it on
   `MentionsLink`.
4. **Fixed.** Task 8's §3.1.8 now names Req 11's read-time visibility rule and its return with
   access, and decision 21's recipients.
