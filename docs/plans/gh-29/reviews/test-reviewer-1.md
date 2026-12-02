# Test review — gh-29, round 1: approved

The red is real. Unit: 4 new tests fail and the new unit file fails at collection, as planned. Integration: 45 of 45 fail for the plan's reasons. Vitest: 19 new tests fail on their first assertion and 12 new files fail to load, each only because every test in it needs the missing module. The unit and Vitest guards I sketched pass against a correct build and fail against the wrong builds I tried. No critical or major finding is open; minor notes for the code pair are below.

## Expectations (written before the tests were opened)

Read first: issue, plan (incl. plan-reviewer-2), `messages.py` (`validate_body`, error classes),
`routers/messages.py` (`_BODY_PROBLEMS`). The tree was clean at start (the runner committed the writer's work).

**Parsing / rules (unit).** Today `messaging.mentions` doesn't exist → `ModuleNotFoundError` for the whole
file (right: every test needs it). Vacuous: a parse test with one token only (duplicates, order, uppercase,
malformed forms each need their own input); eligibility with only the positive half; `diff` where
removed/added/kept aren't all present. Wrong builds: parse by name/`@word`; no dedupe; case-sensitive
regex; tombstone still parsed; private eligibility that counts the author; limit `>=20` instead of `>20`;
limit counting only eligible people (decision 11) — the author-counts test pins that; a repeat counted
twice — the 21-tokens-20-people test pins it.

**Server rows, seen rules, lists (integration).** Today: 404 on new routes, no `mentionCount`, no table.
Vacuous: "self creates none" without a second person getting one from the same message; private non-member
test where the member isn't added through a path that would also have blocked it earlier; "seen by marker"
with one message (inclusive vs strict `<=`); marker clearing replies (the D8a trap) without a top-level
positive; thread-seen clearing everything rather than only that root; "nothing else marks seen" checked
before anything could. Wrong builds: seen on GET history; read clears reply mentions; click not
idempotent; edit resets seen on kept mentions; edit-add behind marker seen at once; list ordered by state;
list body stale; cascade missing; lost access not hidden at read time (cached counts).

**Realtime.** Red: `TimeoutError` waiting for `mentions_changed`. Vacuous: "hears nothing" without a prior
positive in the same client; event sent to channel room (Alan in the room must stay quiet after a positive
`message_received`); event sent before commit (count already 1 on receipt); an edit that keeps Grace still
publishing. Socket paths must go through the same `sync` and same refusal (ack `ok: false`).

**SPA (Vitest).** Existing files can only get tests reaching new behaviour without new imports; new-module
files load-fail (right only where every test needs the module). Vacuous: Enter-picks "doesn't send" with
nothing asserted about the positive (`@grace ` in box); Escape then Enter sends; thread-seen "not again"
without the first post; invalidation tests asserting only the other workspace untouched. jsdom: the picker
needs real textarea selection (`selectionStart`) — `activeMention` at the caret. Wrong builds: picker
matches inside a word; accents not folded both ways; encode sends the name not the token; unknown token
dropped in edit box; `@unknown` missing; pill shown on open channel; list cached across navigation.

**BDD.** One scenario; steps bind; last Then after reload+different channel (server truth); anchors wait on
loaded counts. Check phrases against the vocabulary and that `@bdd` is only on the Feature line.

## What ran

- `uv run pytest` on `test_mentions.py`, `test_message_body.py` and `test_read_markers.py` (unit): `test_mentions.py` fails at collection (`ImportError: cannot import name 'mentions' from 'messaging'`). The two existing files alone ran 30 tests: 26 pass, and 4 fail as planned. Two fail with `AttributeError … 'TooManyMentionsError'`, one with `TypeError … 'mention_count'`, one with `AssertionError: 'mentionCount' in required`. The three limit and boundary guards pass at red by design.
- `uv run pytest` on `test_mentions.py` and `test_mentions_realtime.py` (integration, Docker is up): **45 failed**. The causes are `404 == 200/204` on the new routes, `KeyError: 'detail'` (×2), `UndefinedTableError: message_mentions`, `201/200 != 400` on the REST refusals, `ok: True` on the two socket refusals, and `socketio.exceptions.TimeoutError` (×12 realtime tests). Matches the report.
- Vitest on `features/mentions`, `features/channels`, `features/threads`, `features/search`, `lib/realtime` and `App.mentions.test.tsx`: 19 failed (`Unable to find a label … mention(s)` ×8, `expected [] to have a length of 1` ×4, `isInvalidated` `[false…]` ×2, `directory.lookup is not a function`, no `Mentions` link, …) and 12 files failed to load (`Failed to resolve import` of `MentionContext` / `mentionTokens` / `pickerMatch` / `useMentions`). Matches the report. The existing tests in the changed files still pass.
- `npm --prefix src/frontend run typecheck`: 53 `error TS` lines. The report attributes them to missing modules, new OpenAPI paths, `mentionCount` and `lookup`. I counted them and did not itemise each, so the "nothing else" claim is **unverified**.
- BDD: `--collect-only` collects 34 (33 + the new scenario). `--generate-missing` prints no stub, so every step binds.
- Sketches (`sketch.sh frontend`, since cleaned). Correct build of `pickerMatch`, `mentionTokens`, `MentionContext`, `useMentionPicker` and `useMentions` (plus a return-refetch hook in `useChannelListRefresh`):
  - `pickerMatch`, `mentionTokens` and `useMentionPicker` tests: 24 of 24 pass.
  - `useMentions.test.tsx`: 5 of 5 pass.
  - Wrong build, Escape handled but the list not dismissed (it reopens on keyup): `useMentionPicker` Escape test fails.
  - Wrong build, picker matching inside a word: `does not match inside a word` fails.
  - Wrong build, list with the default `gcTime`: `a return to the list refetches…` fails.
  - Wrong build, count not polled: `refetches on the channel list's poll` fails.
- Not sketched, reasoned only: the composer and editor wiring, the `ThreadPanel` seen hook, `MentionsPage`, the badges. The integration tests were not sketched either (an integration sketch needs containers). I reasoned each against the plan's wrong builds, and none was a closed call.

## Coverage

| Plan test or expectation | Test as written | Outcome |
|---|---|---|
| Task 1 parse, dedupe, malformed, uppercase, tombstone, eligibility, diff | `unit/test_mentions.py` (11 functions) | present |
| Limit, author counts, boundary, repeat counts once | `test_message_body.py` | present (3 guards green by design) |
| DTO `mentionCount`, required in schema | `test_read_markers.py` | present |
| Task 2: all 29 REST tests named | `integration/test_mentions.py` | present |
| Task 2: all realtime tests named | `integration/test_mentions_realtime.py` (16 incl. the parametrised one) | present |
| Task 3: every named Vitest file and test | 13 new + 7 extended files | present |
| Task 4 journey and page object | `mentions.feature`, steps, `chat_page.py`, conftests | present |
| `errors.body` as a string | list on the wire, test asserts `== [message]` | departed, with reason (as every body rule) |
| Seen route param `{messageId}` | `{message_id}` | departed, with reason |
| One poll-and-return test | two tests | departed, with reason |

## Findings

No critical or major findings. Notes below are minor.

### 1. The Mentions page's channel name pins a request — minor
**Where:** `MentionsPage.test.tsx` · **Checked:** read.
`lists newest first with channel, author, …` stubs `GET /api/v1/channels` and `within(first).findByText(/general/)`. It assumes the page names the channel from the channel list. MSW fails an unstubbed request, so a build that fetches `GET /channels/{id}` per entry would fail. The plan doesn't say where the name comes from. The code-writer should read the channel name from `useChannels`; a DM or a channel past page one has no name there, which the tests don't cover.

### 2. The REST read path publishes no event under test — minor
**Where:** `test_mentions_realtime.py` · **Checked:** read.
Decision 21 gives "seen: the reader (all tabs)". Only the socket's `mark_read` is tested (`test_reading_over_the_socket_tells_every_tab`). A build that skips the event on REST `POST /channels/{id}/read` passes everything. A single-tab REST read still updates counts through the SPA's own invalidation, so impact is a second tab lagging. Worth a test in the green stage's review if the code-writer touches `read_state.py`; not worth a round.

### 3. Return-to-tab test needs the count refetch inside `useChannelListRefresh` — minor (note for the code-writer)
**Where:** `useMentions.test.tsx` `refetches once on a return to the tab` · **Checked:** sketch.
TanStack hears only `visibilitychange`, and the test fires only `focus` (`setPageAttention` with the tab already visible). A count query with the default `refetchOnWindowFocus` alone stays at 1 request, and a handler added without cleanup gave 3 under StrictMode in my probe. The plan's Task 7 does say "with the channel list on focus … (`useChannelListRefresh`)", and my probe passed once the count refetch sat in that effect with cleanup and the hook's own `refetchOnWindowFocus: false`. The test is passable by the planned design.

## Left for later stages

- Findings 1–3 above, for the code pair.
- The picker harness calls `onCaret()` on `keyUp` and `click` as well as `onChange`. A correct `useMentionPicker` must stay closed after Escape through the Escape keyup, e.g. a dismissed-at-`start` flag (the same shape passed in my probe). The code-writer should know, because the Escape tests in `useMentionPicker`, `MessageComposer` and `MessageItem` all depend on it.
- `MentionDirectoryContext` and `MentionChannelContext` need usable defaults, because `ThreadPanel.test.tsx` and `ChannelView.thread.test.tsx` render without them (red report, *For the code-writer*). Agreed.
- Plan-reviewer-2's carried-over notes (CH009 waiver, click navigates on a 404, the **assumed** rows) stand; the click-on-404 note is pinned by a test.

## Checked and sound

- Red for the right reason: every integration failure is the missing route, field, table or event. Every unit and Vitest failure is a missing module, export or behaviour. No typo, no wrong path, no setup error.
- The guards carry their positives. `test_an_edit_that_changes_no_one_tells_no_one` first hears the send's `mentions_changed`. `test_a_rest_mention_tells_grace…` has `message_received` before Alan is checked as quiet. `a reply not mentioning me does not` waits for the open-time post, then the render, then counts. `another workspace's keys are untouched` asserts the current workspace's three keys first. `shows no pill at 0` ends with a pill at 2.
- Boundaries: the marker test is inclusive and has an older read. The limit is tested at 20 and 21, and as 21 tokens naming 20 people. The author counts. A repeat is one.
- Req 8, "reading the channel leaves a reply mention new": the marker is past the reply on purpose, and a top-level mention in the same read is cleared as the positive.
- Req 9 and 11, edit checks access now: the test goes through add, edit, remove, edit, add, and asserts the lost row does not come back (decision 31).
- Req 10: the per-user room is shown by Alan being in the channel's room and hearing nothing, and by another workspace's Grace hearing nothing.
- Existing tests: the 98 Vitest tests in changed files pass. The only edits to existing files are additions, apart from the two helper files (additive defaults and `mentionCount: 0`) and the BDD generalisation of one step (wording unchanged).
- The report matches the tree: 35 changed files, all named by the plan's file map or the report. No production code, config or docs written; the tree is clean apart from this review.
- `@bdd` sits on the Feature line only; no selector appears in a step; the last `Then`s follow a reload and a different channel, so they show what the server holds.
