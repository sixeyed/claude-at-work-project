# Plan review — gh-29, round 2: approved

All four round-1 findings are fixed in the plan itself, not only claimed in *Review responses*,
and none of the fixes disturbs the tasks around it. No critical or major finding is open; the
assumed decisions a person should read at the end are carried forward below.

## Responses checked

| Earlier finding | Writer's response | Outcome |
|---|---|---|
| 1. Three guard tests given a red they cannot produce (major) | Each guard now carries its positive, and its red is that positive's | **resolved** — Task 2 `test_an_edit_that_changes_no_one_tells_no_one` (plan l. 268) first waits for the send's `mentions_changed`, which gives `TimeoutError` at red, and only then waits `QUIET` after `message_edited`. Task 3 `ThreadPanel.test.tsx` `a reply not mentioning me does not` (l. 351) first waits for the open-time `POST …/thread/seen` to be recorded once, which nothing records at red. `useChannelSocket.test.tsx` `another workspace's keys are untouched` (l. 353) asserts that the current workspace's three keys are invalidated beside the other workspace's untouched ones, so it is red because `isInvalidated` is false. Each of the three now fails at red for a reason the runtime would actually give. |
| 2. Escape in the edit box untested (minor) | New test in `MessageItem.mentions.test.tsx` | **resolved** — l. 349. It checks that the listbox is gone, the editor is still open with its text and no edit was sent, and that a second Escape cancels as it does today. It sits in a new file that fails to load at red, like the other tests there. Every test in that file needs the providers, so the load failure hides nothing. |
| 3. `lacks_new_mentions` can pass on the first paint (minor) | `data-count` only once the count query has answered | **resolved** — Task 4 (l. 400–405) waits for `[data-count="0"]`. Task 7 (l. 489–490) makes `MentionsLink` set the attribute only once the query has data, so the anchor has a GREEN task that builds it. |
| 4. Doc 02's record omits Req 11 (minor) | §3.1.8 names Req 11's read-time visibility rule and decision 21 | **resolved** — Task 8 (l. 504–506) now names the read-time visibility rule, how a hidden mention comes back with access, and decision 21's recipients. |

## Findings

None.

## Left for later stages

Recorded **assumed** decisions a person should see at the end (carried forward from round 1;
none is a finding):
- Dec. 9: a token naming a stranger in a public channel still gets a row. If that person later
  joins the workspace, the old mention shows to them as new.
- Dec. 23: an exact `@Display Name` typed without the picker becomes a mention. Editing an old body
  that holds such literal text turns it into a mention on save.
- Dec. 16: a reply mention that arrives in an open thread is marked seen even when the window is
  unfocused. This is stricter than the channel's focus rule.
- Dec. 31: an edit made while the person has lost access drops their row for good, so that mention
  does not come back when access does.
- For the code pair: when a click's `POST /mentions/{id}/seen` answers 404 (an edit or delete
  removed the mention after the list loaded), the click should still navigate. The plan doesn't
  say so.
- For the code pair: `conventions.py` CH009 may flag `page`'s join to `messages`, which has no
  `deleted_at` filter (a deleted message has no mention rows). A waiver giving that reason is
  expected.
- For the test-writer: the `ThreadPanel` and `useChannelSocket` guards anchor on the positive
  first (Responses, row 1). Keep that order when building them, so that the "nothing more"
  assertion comes after the positive has been seen.

## Checked and sound

- Rework scope: only the four findings' sites and *Review responses* changed. The tables around
  them, the interfaces and the file map are as they were in round 1.
- Length: 555 lines without *Review responses*, inside 250–600. *Found while building* is still
  empty, no task commits, and RED tasks 1–4 still come before GREEN with the test-reviewer gate.
- Write scope: every new test change sits in a test-writer file (Tasks 2–3). The `data-count`
  attribute is built in a code-writer file (Task 7 `MentionsLink`).
- Header: `c3a34d1` is still the base on `main`. HEAD (`c349677`) is the runner's commit of this
  plan.
