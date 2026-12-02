# Red tests — gh-29, round 1

BDD outside-in as the plan says: one journey (`mentions.feature`), and below it Messaging unit
(3 files), Messaging integration (2 files, 45 tests) and Vitest (7 existing files changed, 13 new:
8 in `features/mentions/`, 4 beside their components, `App.mentions.test.tsx`). Every new test
fails for the plan's reason except the ones listed as passing at red by design below: 45/45
integration; Vitest 19 failing tests plus 12 whole-file load failures; unit 4 failing files/tests
(1 collection error, 2 + 2 failing tests).

## Baseline

| File | Before | After |
|---|---|---|
| `messaging/tests/unit/test_message_body.py` | 13 pass | 18 tests: 13 pass + 3 new pass by design + 2 new fail |
| `messaging/tests/unit/test_read_markers.py` | 10 pass | 12 tests: 10 pass + 2 new fail |
| Vitest, the 7 existing files I changed (`ChannelList`, `DirectMessageList`, `useWorkspaceMembers`, `readCache`, `ChannelView.thread`, `ThreadPanel`, `useChannelSocket`) | 98 pass | all 98 still pass; 17 new fail, 1 new passes (readCache, by design) |
| `test/api.ts`, `test/factories.ts` (helpers) | — | the 98 above ran against the changed helpers |
| `tests/bdd` collect | 33 | 34 (one scenario more), `--generate-missing` prints nothing |

No existing integration file is changed.

## Tests

Observed red is the first line of the failure, abbreviated at 120 characters. "Load" means
`Failed to resolve import "…"` — the whole file, right only because every test in it needs the
missing module (stated per file).

| File · test | Layer | Plan task | Proves | Expected red (plan) | Observed red | Match |
|---|---|---|---|---|---|---|
| `unit/test_mentions.py` (11 test functions) | unit | 1 | parse, uppercase id, malformed tokens, tombstone, eligibility public/private/dm, diff, limit constant | `ModuleNotFoundError: messaging.mentions`, whole file | `ImportError: cannot import name 'mentions' from 'messaging'` (collection error, whole file) | yes (same fault, from-import wording) |
| `unit/test_message_body.py::test_twenty_one_people_are_refused` · `test_the_author_counts_toward_the_limit` | unit | 1 | the limit; the author counts | `AttributeError … no attribute 'TooManyMentionsError'` | `AttributeError: module 'messaging.messages' has no attribute 'TooManyMentionsError'` | yes |
| `…::test_twenty_people_are_allowed` · `test_a_repeat_counts_once_toward_the_limit` · `test_the_mention_limit_is_checked_after_the_empty_and_length_rules` | unit | 1 | other side of the boundary; order of rules | pass at red | pass — **green by design** (guards: they fail a build that counts tokens or reads 20 as the limit, or lets "too many" mask "too long") | yes |
| `unit/test_read_markers.py::test_the_channel_dto_carries_the_mention_count` | unit | 1 | `_as_channel` maps the count | `TypeError … unexpected keyword argument 'mention_count'` | `TypeError: VisibleChannel.__init__() got an unexpected keyword argument 'mention_count'` | yes |
| `…::test_mention_count_is_required_in_the_schema` | unit | 1 | no default | `AssertionError` | `AssertionError: assert 'mentionCount' in ['id', 'name', …]` | yes |
| `integration/test_mentions.py` — 29 tests | integration | 2 | rows, three seen rules, access, list, 20 limit, cascade | `404 != 200` on `/mentions…`, `KeyError`, or the stated one | 24 × `assert 404 == 200` on `GET /api/v1/mentions` or `/count` (or `404 == 204` on a click); `test_twenty_one_people_are_refused_and_nothing_is_saved`: `assert 201 == 400`; `test_an_edit_past_twenty…`: `assert 200 == 400`; `test_opening_a_thread_by_a_reply…` and `test_clicking_someone_elses…`: `KeyError: 'detail'` (the 404 carries no detail); `test_a_mention_row_goes_with_its_message`: `UndefinedTableError: relation "message_mentions" does not exist` | yes |
| `integration/test_mentions_realtime.py` — 16 tests (15 functions, one parametrised ×2) | integration | 2 | `mentions_changed` to the person's room; socket writes and refusals; seen from a tab; removed/added/archived | `TimeoutError` waiting for the event, or `ok` is `True` | 12 × `socketio.exceptions.TimeoutError`; the two refusals `AssertionError: {'ok': True, …}`; the thread-seen and click tests `assert 404 == 204` | yes |
| `mentions/mentionTokens.test.ts` (8) · `pickerMatch.test.ts` (9) · `useMentionPicker.test.tsx` (7) · `useMentionCandidates.test.tsx` (4) · `MessageText.test.tsx` (5) · `useMentions.test.tsx` (5) · `MentionsPage.test.tsx` (6) · `MentionsLink.test.tsx` (2) | Vitest | 3 | decisions 22–26, Req 1, 5, 7, 8 | Load, whole file | Load: `Failed to resolve import "./mentionTokens"` / `"./pickerMatch"` / `"./MentionContext"` / `"./useMentions"` — each file's every test needs the missing module | yes |
| `channels/MessageComposer.mentions.test.tsx` (7) · `MessageItem.mentions.test.tsx` (6) · `threads/ThreadComposer.mentions.test.tsx` (2) · `search/SearchPage.mentions.test.tsx` (1) | Vitest | 3 | Req 1, 2, 5 in each box | Load of `MentionContext`, whole file | `Failed to resolve import "../mentions/MentionContext"` — each file's every test needs the two providers | yes |
| `App.mentions.test.tsx::the Mentions entry opens /mentions…` | Vitest | 3 | the route through `App` and `ChatLayout` | no link named Mentions | `Unable to find role="link" and name /^Mentions/` | yes |
| `ChannelList.test.tsx` ×5 · `DirectMessageList.test.tsx` ×3 (`shows @N beside the unread pill` …) | Vitest | 3 | Req 6 | assertion: no `@N` | `Unable to find a label with the text of: 2 mentions` (or `1 mention`) — the negatives fail on their positive half the same way | yes |
| `ThreadPanel.test.tsx` ×3 · `ChannelView.thread.test.tsx` ×1 | Vitest | 3 | decision 16 | no `POST …/thread/seen` recorded | `AssertionError: expected [] to have a length of 1 but got +0` on each test's first wait (the positive) | yes |
| `useChannelSocket.test.tsx` ×3 | Vitest | 3 | Req 10, *Paths* reconnect | `isInvalidated` false | `expected [ false, false, false ] to deeply equal [ true, true, true ]` (reconnect: `[ false, false ]` vs `[ true, true ]`) | yes |
| `useWorkspaceMembers.test.tsx` ×3 (`lookup …`) | Vitest | 3 | `lookup` | `directory.lookup is not a function` | `TypeError: directory.lookup is not a function` | yes |
| `readCache.test.ts::a local read keeps the mention count` | Vitest | 3 | `readCache.ts` unchanged on purpose | pass at red | pass — **green by design**; it fails a build that rebuilds the channel from the read fields and drops `mentionCount` | yes |
| `bdd/features/mentions.feature` | BDD | 4 | the journey | see BDD | see BDD | — |

Wrong builds each guard fails, where not obvious from the name: `test_mentioning_yourself…` — a build with no author rule (Ada
count 1) and, since Grace's is asserted 1 from the same message, not a build that creates nothing; `test_a_non_member_of_a_private_channel…` — Grace is added first, so only the
membership rule stops her; `test_an_edit_checks_who_can_see_the_channel_now` — a build that keeps the row after an edit
while she is out (the last assertion) or never adds one for a member added later (the middle); `test_reading_the_channel_leaves_a_reply_mention_new` —
the marker passes the reply's id on purpose (`top > reply` is asserted), so only the top-level rule keeps it new;
`test_clicking_someone_elses…` — also an unknown id, same 404.

## Types

`npm --prefix src/frontend run typecheck`: every error is one of
- `Cannot find module '../mentions/MentionContext' | './MentionContext' | './mentionTokens' | './pickerMatch' | './useMentionPicker' | './useMentionCandidates' | './MessageText' | './useMentions' | './MentionsPage' | './MentionsLink'` (10 modules, Task 7);
- `'/api/v1/mentions'`, `'/api/v1/mentions/count'`, `'/api/v1/mentions/{message_id}/seen'` not assignable to `PathsWith<…>` / `keyof paths` (Task 6 regenerates `types/messaging.ts`);
- `'mentionCount' does not exist` on `Channel` (`ChannelList`, `DirectMessageList`, `readCache`, `factories.ts`) and `no exported member 'Mention' | 'MentionPage'` in `factories.ts` (Tasks 6–7);
- `Property 'lookup' does not exist on type 'Directory'` (Task 7);
- `Parameter … implicitly has an 'any' type` ×4, each only because the module that types it is missing.

Nothing else.

## BDD

`uv run pytest tests/bdd --collect-only -q`: 34 tests collected (33 + `test_grace_follows_adas_mention_to_the_message`).
`uv run pytest tests/bdd --generate-missing --feature tests/bdd/features`: prints nothing — every step binds.

Expected red for the one scenario, at the code-writer's first e2e run (the suite cannot run before it):
1. Truncate hook: `TRUNCATE message_mentions, …` fails with `relation "message_mentions" does not exist` **for every scenario in the suite** until migration 0008 is in the built image — as the plan decided (Task 4), unlike Messaging's own conftest.
2. `Ada mentions Grace…` — `expect(mention-option[data-user-name='grace']).to_be_visible()` times out: no picker, no `mention-option`.
3. After that: `Grace sees 1 mention on "general"` needs `channel-mention-badge[data-count="1"]`; `… in her Mentions` needs `mentions-count[data-count="1"]`; `Grace opens her Mentions` needs `mentions-link` and URL `/mentions`; `follows the mention` needs `mention-entry`; `has_seen_mention` needs `data-new="false"`.

## Departures from the plan

- **Added tests** (each a requirement the plan's table implies): `test_mentions.py` unit — `test_a_well_formed_token_beside_a_malformed_one_is_still_found`, `test_diff_of_the_same_people_changes_no_one`, `test_the_limit_is_twenty`; `test_message_body.py` — `test_the_mention_limit_is_checked_after_the_empty_and_length_rules`; integration — `test_the_other_workspace_never_hears_it` (REST and socket) and `test_clicking_someone_elses_mention_is_404` also checks an unknown id; Vitest — `MentionsPage`: `a reply links through its thread` and `still goes to the message when the mention is gone by the time it is clicked` (plan-reviewer round 2, left for the code pair), `MessageText`: `an uppercase id is the same person`, `ChannelList`: `labels one mention in the singular` and `shows no @N for a channel with none`, `useWorkspaceMembers`: `lookup names a member the refetch brings`, `MessageComposer.mentions`: `shows no list without an @` and `a refused send puts the @Name text back, not the token` (the plan's "restores the `@Name` text"), `useMentionPicker`: `opens on @…` and `a plain Enter with no @ is not handled`, `ThreadPanel`'s open-time post counted once.
- **Renamed/split:** the plan's one `the count refetches on the channel list's poll and on a return to the tab` is two tests in `useMentions.test.tsx` (poll; return) so each fails on its own. `a return to the list refetches…` is also checked by cache removal after unmount.
- **`errors.body` is a list on the wire** (`["A message can mention at most 20 people."]`, as `_body_problem` and every existing body rule give it), where the plan wrote it as a string. Tests assert `== [message]`; `detail` is the string.
- **Path parameter name:** the new seen route is typed in the Vitest stubs as `'/api/v1/mentions/{message_id}/seen'` (FastAPI's `message_id`, as every other message route). The plan's prose says `{messageId}`; the generated path must say `{message_id}` or `tsc` stays red.
- **`BDD` `MESSAGING_TABLES`** lists `message_mentions` first as the plan says; this makes every scenario fail at the truncate until the migration is deployed (item 1 above).
- No test dropped; no layer changed.

## Picked up from earlier reviews

Plan-reviewer 2, *Left for later stages*:
- "For the test-writer: anchor the guards on the positive first." Done: `test_an_edit_that_changes_no_one_tells_no_one` waits for the send's `mentions_changed` (and `message_received`) before the edit; `a reply not mentioning me does not` waits for the open-time post recorded once, then the reply to render, *then* pauses 100 ms and asserts one post; `another workspace's keys are untouched` asserts the current workspace's three keys invalidated first.
- "Click should still navigate on a 404" (code pair): pinned by `still goes to the message when the mention is gone by the time it is clicked`.
- CH009 waiver (code pair): nothing for tests.
- The four **assumed** decisions (9, 23, 16, 31): each has a test (`…another_workspaces_token…`/public rows, `encodes a picked name…`, `a new reply mentioning me posts again`, `…checks_who_can_see_the_channel_now`).

## For the code-writer

- **Props the plan does not give** — assumed from `SearchPage`/`ChannelList`: `<MentionsPage accessToken workspaceId />`, `<MentionsLink accessToken workspaceId />`, `useMentionCandidates(enabled)` reading both contexts, `useMarkMentionSeen(accessToken, ws).mutate(messageId: string)`. `useMentionList` is an infinite query (`data` read only for presence); `useMentionCount` is read only through requests.
- **`MentionDirectoryContext` / `MentionChannelContext` must have usable defaults.** `ThreadPanel.test.tsx` and `ChannelView.thread.test.tsx` (existing files, which import nothing new) render `MessageItem` and the thread with no provider, so a missing provider must not throw — an empty directory (`@unknown`) and a `null` channel.
- **Seen route is `POST /api/v1/mentions/{message_id}/seen`**; the count is requested with `GET /api/v1/mentions/count`, and the thread's with `POST /api/v1/messages/{root}/thread/seen`. The two defaults in `test/api.ts` answer those (`{newCount: 0}`, 204) and record them.
- **`data-new` on `mention-entry` is `"true"`/`"false"`** (present either way); the page object reads `"false"` as seen. `mention-option` carries `data-user-name`; `channel-mention-badge`, `mentions-count` carry `data-count`; `mentions-link` carries `data-count` once the count has answered.
- **Picker caret:** `useMentionPicker.test.tsx`'s harness calls `picker.onCaret()` from `onChange`, `onKeyUp` and `onClick`, and `picker.onKeyDown(event)` with the React keyboard event before its own Enter rule. `open` is true only when there are options for the active `@`; `options` is `[]` otherwise. Pick inserts `@Name` and one trailing space.
- **Edit box:** `MessageEditor.onSave` receives the encoded body (`<@id>`), and `MessageItem.mentions.test.tsx` expects `onEdit(body, message.version)`.
- **A refused send** restores `@Name` text into the box (`MessageComposer.mentions.test.tsx`), so `useSendMessage`'s restore decodes the token.
- **`useChannelSocket`:** the tests connect first and then seed clean entries, so `onConnect` must invalidate `['mentions', ws]` and `['mentions-count', ws]` for the **current** workspace only.
- **`useMentions.test.tsx`'s return test** relies on `gcTime: 0` removing the entry after the last observer unmounts; `createTestQueryClient`'s `gcTime: Infinity` default is overridden by the hook's own option.
- **Realtime tests** read events through a helper that skips other events until `mentions_changed` arrives, so the order of `message_received` and `mentions_changed` is not pinned.
- **Existing suites after green:** `test/api.ts`'s two defaults record requests, so an existing test that asserts the *whole* `requests()` list may now see them (the plan's decision 29); that is RED work, so say so in a send-back rather than editing a test.
