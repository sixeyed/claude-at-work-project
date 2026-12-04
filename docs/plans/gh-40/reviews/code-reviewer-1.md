# Code review — gh-40, round 1: send_back

**Sent back to the test pair over one critical bug that no test covers.** A message URL with this
app's origin and a path starting `//` (or `/\`) renders as `href="//evil.example/x"` with no
`target`, so a plain click leaves the app in the same tab (Req 9). My probe shows it, and the
send-back file carries it. Everything else checks out:

- The plan is built as written.
- Vitest (1391), typecheck, lint, build and the journey all pass.
- 8 of the 10 mutants are caught.

Two major findings are for the code-writer when the work returns. The green report claims a Vitest
run inside `scripts/test.sh` that never happened. The record repeats the wrong reason the plan-review
flagged for decision 20, and leaves out two other notes that review asked for.

## Expectations

*Written before I opened the green report or any production file the writer touched. I read the
issue, the plan, the red report, the three earlier reviews, the approved tests, and these files at
`0ec2a17`: `SearchResult.tsx`, `MentionsPage.tsx`, `MessageText.tsx`, `DesignView.tsx`, `Dialog.tsx`
and `emitSend`. The plan's* Found while building *is in the plan file, so I saw it when I read the
plan. It names `MentionRow`, the hook-level `onSettled`, the flag in the outer dialog, and the two
always-mounted status spans.*

### Task 5 — links

- **What no test pins.** Both docblocks (SearchResult, MentionsPage) must stop saying the row is a
  link. `data-testid="search-result"`/`data-message-id` and `mention-entry`/`data-new` move onto
  the row `div`, because the BDD page objects read them. `MessageLink` needs
  `data-testid="message-text-link"`. Mention chips must stay unchanged. `linkTarget` must also
  work for URLs that `new URL` normalises.
- **What it takes for granted.** `MessageText` has only three users, and none of them has a click
  handler above it other than the rows this task changes. `<Link to={pathname+search+hash}>`
  treats `to` as an in-app path. **But react-router treats a `to` that starts with `//` as an
  absolute URL.** `new URL('https://app//evil.example/x').pathname` is `//evil.example/x`, and so
  is the pathname of `https://app/\evil.example` once it is normalised. With that `to`, the
  `<Link>` renders `href="//evil.example/x"` with no `target`, and a click leaves the app in the
  same tab. Req 9 says another origin opens in a new tab with `rel`. No test covers this.
- **Where it could go wrong.** Trimming the end of a URL in one pass instead of a loop. The `)`
  rule checking for `(` before or after the trim. A code span cut out after mentions instead of
  before. Merged text left empty. `opensRow` walking past `currentTarget`, or stopping at the
  target only. A Mentions row posting seen twice, through both the meta link and the row. A
  selection drag over a row's text fires a click and navigates; the old anchor row did the same.
- **Plausible wrong build.** `new URL()` with no try/catch, which throws on a bad URL inside
  render. The tests' `https://` with nothing after it would catch that only if `new URL` throws
  on it. `to` taken as the full URL. The two "only one" assertions catch a duplicate seen post.

### Task 6 — Share

- **What no test pins.**
  - `DesignsPage` must use `designLink`.
  - `describeSendError` is exported and used.
  - `onClose` is ignored for a backdrop press while a send is in flight. Escape and Close are
    pinned; the backdrop is not.
  - Ctrl/Cmd+Enter must respect the disabled state: with no channel or only whitespace, it must
    not send. **No test presses Ctrl+Enter in that state.**
  - The timers must be cleared on unmount.
  - The effect that clears the chosen channel must read the **targets**, the list of
    memberships. If it reads the raw list, then after a removal from a public channel the
    channel stays in `GET /channels` with `myRole: null`. `shareTargets` hides it, but the id
    stays chosen, so Send is enabled with no radio showing.
  - `useChannels` must be called only inside the open dialog. This is pinned.
- **What it takes for granted.**
  - `useSocket()` gives the live socket under `/d/:id`.
  - The design name read when the form mounts is the current one.
  - `messageLink(ack)` builds the notice's link from the ack's `channelId` and `id`.
  - The workspace directory (`nameFor`) is loaded for DM titles. If it is not, a DM reads as
    its user id.
  - The ref flag is cleared on every path: success, failure, and a remount after a success.
- **Where it could go wrong.**
  - An ack that arrives after `DesignView` unmounts, for example on a workspace switch: a
    hook-level `onSuccess` sets a notice timer on an unmounted component.
  - A second share while a notice is showing must restart the notice.
  - A stale flag on reopen would leave Send dead. That is pinned only indirectly, by the
    "second share" test.
  - Pressing Enter during IME composition.
- **Plausible wrong build.** Ctrl+Enter calls `mutate` directly, which would **survive**. A
  clearing effect over the raw list would **survive**. A missing backdrop guard would
  **survive**.

### Task 7 — the record

- **D56** must say "this origin" rather than force `https` (plan-review finding 3). It must say
  code spans stay text, and list every assumed row.
- **Doc 06**:
  - §5.2 covers links, backticks, same versus other origin, and rows that are no longer anchors.
  - §5.3 covers Share, Copy link, the list rule (decision 17), and decision 20.
  - Decision 20's reason must be the *Paths* row, not a double post, which the library prevents
    (plan-review finding 1).
  - A removal from a public channel still posts (plan-review finding 2).
- **Doc 03 §3.1** gets the `/d/<id>` sentence.
- **The ADR** is `261204-links-in-messages.md`, and the vocabulary gets §42.
- **The sweep** must leave nothing that still says "whole row is a link".

## What ran

- **Vitest, whole suite** (`npm --prefix src/frontend test`): 122 files, **1391 passed**, 0 failed.
- **Typecheck** (`npm --prefix src/frontend run typecheck`): clean.
- **Lint** (`npm --prefix src/frontend run lint`): clean.
- **Build** (`npm --prefix src/frontend run build`): built, with only the usual chunk-size warning.
- **Convention checks** (`python3 .claude/hooks/checks/conventions.py` over all 13 changed source
  files): no findings.
- **`docs/test-report.md`** is at `0ec2a17b8820-dirty`, the code-writer's tree.
  - Lint passed.
  - End-to-end passed, **35/35**, and lists *Sharing a design › Grace opens the design Ada shared to
    a channel*.
  - In `build/test-results/e2e.xml`, that test case has no failure element.
  - Unit **failed, 1733 passed and 4 failed**, all in
    `testkit/tests/unit/test_cloudflare_script.py`. No testkit file is in this diff, and the
    failures depend on the date (finding 2 has the details).
  - `build/test-results/` holds **no `unit-frontend.xml`**: Vitest never ran inside the script.

**Mutants and probes.** All ran in `build/sketch/frontend`, one change at a time, each reverted
before the next.

| # | File · change | Tests run | Result |
|---|---|---|---|
| P1 | probe `links/probe.test.tsx`: a same-origin URL with path `//evil.example/x`, `/\evil.example/x`, and `/d/abc` | itself | **2 failed** (`href //evil.example/x`, `target null`); the positive passed. Finding 1 |
| M2 | `ShareDesignDialog` · the clearing effect reads the raw list (drops `&& myRole !== null`) | `DesignView.share`, `share` | survived; harmless, see *Unpinned* |
| P2 | probe `canvas/probe.share.test.tsx` (7 tests), real code: a refetch makes the chosen channel `myRole: null`, plus its positive; a retry after a refusal; Ctrl+Enter with whitespace, with no channel, and the positive; an ack after unmount | itself | **7 passed** |
| M3 | `ShareDesignDialog.submit` · drop the `text.trim() === ''` guard | `DesignView.share`, P2 | survived the approved tests; P2's Ctrl+Enter-on-whitespace probe caught it |
| M4 | `ShareDesignDialog` · drop the hook-level `onSettled` | `DesignView.share`, P2 | survived the approved tests; P2's retry probe caught it (the dialog stays, the second Send is ignored) |
| M5 | `rowClick.opensRow` · no anchor walk | `rowClick`, `SearchPage`, `MentionsPage` | caught (2) |
| M6 | `MentionRow` · the meta `<Link>` without `onClick={onOpen}` | `MentionsPage` | caught |
| M7 | `DesignShareActions.showShared` · no `clearTimeout` on restart | `DesignView.share` | caught ("a second share restarts") |
| M8 | `DesignShareActions.showShared` · no `mounted` guard | `DesignView.share`, P2 | survived, including P2's unmount probe; the guard is redundant, see *Unpinned* |
| M9 | `messageSegments.trimEnd` · one pass instead of a loop | `messageSegments` | caught (2) |
| M10 | `shareSend` · `!socket` instead of `!socket?.connected` | `share`, `DesignView.share` | caught (2) |

The test-reviewer's round-1 sketch already caught each of these: a scheme glued to a word, code
spans linkified, the internal link as a plain `<a>`, Enter sending, and Escape during a send. I read
the code for each rather than mutate it again.

## Conformance

| Plan task or decision | Code | Outcome |
|---|---|---|
| T5 `segmentBody`: code spans, then mentions, then URLs; loop trim; `new URL` check (dec. 8–12) | `messageSegments.ts` (`URL.canParse`) | as planned |
| T5 `linkTarget` (`to` = path + search + hash) | `messageSegments.ts:124` | as planned. **The plan's rule is wrong for a `//` path** (finding 1) |
| T5 `opensRow`, `RowClick` | `rowClick.ts` | as planned |
| T5 `MessageLink`, `MessageText`, testid | `MessageLink.tsx`, `MessageText.tsx` | as planned |
| T5 `SearchResult` / `MentionsPage` rows, testids on the `div`, seen from both, docblocks | both files; `MentionRow` | departed (`MentionRow`, recorded); otherwise as planned |
| T6 `designLink`, used by `DesignsPage` | `designLink.ts`, `DesignsPage.tsx:48,71` | as planned |
| T6 `shareTargets`, `shareText`, `shareSend`, `SHARE_NOTICE_MS` (dec. 17–20) | `share.ts` | as planned |
| T6 `describeSendError` exported and used | `useMessages.ts:570`, dialog `:193` | as planned |
| T6 dialog: form mounted while open, ref flag, Ctrl/Cmd+Enter, effect clears choice, `onClose` ignored in flight, `initialFocus`, channels queried only when open (dec. 21) | `ShareDesignDialog.tsx` | as planned (the flag's home and the hook-level `onSettled` are recorded) |
| T6 actions: two timers in refs, restarted, cleared on unmount, title at send time, beside `PresenceBar` | `DesignShareActions.tsx`, `DesignView.tsx` | as planned |
| T7 D56, ADR, doc 06 §5.2/§5.3, doc 03 §3.1, vocabulary §42, sweep | all present; sweep grep finds nothing stale | as planned, but finding 3 |
| T8 lint, unit, e2e, security | e2e passed; unit failed on a pre-existing test; Vitest not in the script run; gitleaks and semgrep did not run | finding 2 |

## Findings

### 1. A same-origin URL whose path starts `//` leaves the app in the same tab — critical (sent back)

**Where:** `features/links/messageSegments.ts:124-128`, rendered by `MessageLink.tsx:19` ·
**Checked:** probe P1, run; react-router source, read.

`https://<this origin>//evil.example/x` parses to this origin, so `linkTarget` returns `internal`
with `to: '//evil.example/x'`. `/\evil.example/x` normalises to the same. react-router 7.18.1 treats
a string `to` that matches `[\\/]{2}` as an absolute URL (`chunk-KS7C4IRE.mjs:20`, `parseToInfo` at
`:1038`). It finds another origin, renders `href="//evil.example/x"`, and attaches no router click
(`:10558-10568`). The link reads as an in-app link but opens another site in the same tab, with no
`rel`.

That breaks Req 9 both ways: it doesn't open in place, and it isn't a new tab with
`noopener noreferrer`. It is also a phishing vector in every place that renders message text. No
approved test covers it, so it goes back test-first. The send-back file gives the decision row, two
tests, and a one-line fix that both tests pass against.

### 2. The green report claims a Vitest run that no evidence shows — major

**Where:** `03-green-report.md`, *What ran* ("The Vitest half of the unit layer inside the script
was green") · **Checked:** `scripts/test.sh:211-227`, `build/test-results/`, and the test-report diff.

`layer_unit` runs pytest and then Vitest. Pytest failed on the 4 `test_cloudflare_script` cases, so
the script stopped before Vitest:

- there is no `unit-frontend.xml`;
- `docs/test-report.md` dropped its `frontend` row and its coverage line;
- Unit shows 1733 tests, which is Python only.

The Vitest suite itself is green; I ran it, 1391 passed. So nothing is wrong in the code, but the
report states a result that nothing shows, and a reader would believe the script checked the SPA.

**Fix:** say what ran. Vitest ran through `npm test`, with its count, and the script's unit layer
stopped at pytest. Put the committed report's missing frontend row under *Left for the human*.

### 3. The record repeats the reason the plan-review flagged as wrong, and leaves out its other two notes — major

**Where:** `share.ts:52-54`; doc 06, the *Sharing a design* paragraph ("refuses at once rather than
buffer, so a retry cannot post twice"); register D56 ("`https://<origin>/d/<id>`") · **Checked:**
`socket.io-client/build/esm/socket.js:287-293`, read.

The plan-review's *Left for later stages* gave findings 1–3 to the code-writer for Task 7. The green
report answers only finding 2, and only as "the acceptance-reviewer's".

- **Plan-review finding 1.** On an ack timeout, socket.io deletes the ack and splices the buffered
  packet out of `sendBuffer`. A down socket's share is therefore never posted after the error shows.
  The comment and doc 06 both state the opposite as the reason for decision 20. The real reason is
  the *Paths* row: Share must say "not connected" while disconnected.
- **Plan-review finding 3.** D56 promises `https://`, but the link is `window.location.origin`,
  which is `http://` on the local stack. Doc 06 already says `<origin>/d/<id>`.
- **Plan-review finding 2.** Neither doc 06 nor D56 says that a person removed from a *public*
  channel can still share to it, because the server does not refuse that send.

**Fix:** correct the comment and doc 06, reword D56 to "this origin", and add one sentence about
public channels. All of it is docs and a comment; no test.

## Unpinned

What only reading protects, for the human. Every item below is right in the code today.

- **M2, the clearing effect.** It reads memberships. Even if it read the raw list, Send would stay
  disabled, because `chosen` comes from `shareTargets`, which never lists a channel the person is not
  a member of. P2 shows Send disabled and the radio gone after a refetch makes `#general`
  `myRole: null`.
- **M3, Ctrl/Cmd+Enter while Send is disabled.** `submit()` re-checks the channel and the
  whitespace. P2 passes: no channel or whitespace-only text sends nothing, and the positive sends
  once.
- **M4, retry after a failure.** The hook-level `onSettled` clears the flag. P2 passes: a 503
  refusal, then Send posts a second time and the dialog closes.
- **M8, the `mounted` guard and the `inFlight.current = false` in the call's `onSuccess`.** Both are
  redundant. TanStack v5 drops a call's callbacks once the observer unmounts, and the hook-level
  `onSettled` runs first. P2's unmount probe sets no 5000 ms timer either way.
- **Backdrop press during a send.** It goes through the same `Dialog` `onClose` as Escape and Close,
  which are pinned.
- **An external URL in a Mentions row.** No Mentions test clicks one. `rowClick.test` pins the
  anchor walk that keeps it from posting seen. An internal URL never reaches that check: react-router
  prevents the default first.

## Left for the human

- **`test_cloudflare_script` (4 tests) fails on today's date.** The fixtures use fixed 2026-12-03
  timestamps. No file this work touched is involved. While it fails, `scripts/test.sh unit` never
  reaches Vitest, so the committed report has no frontend row.
- **`.claude/hooks/security.sh` did not run gitleaks or semgrep** in the writer's environment
  (`mktemp` failed). Rerun it where it works.
- **E10, kept from the plan-review.** Every same-origin URL is routed in place, including `/api/…`
  and `/auth/callback`. That is Req 9's wording, and a later issue if it matters.
- **First real run (plan Task 8).** It wasn't done, and the code-writer's tools can't do it. The
  acceptance preview covers it. After this send-back, check that
  `https://<preview>//example.com` in a message opens a new tab at the preview.

## Checked and sound

- Only `http`/`https` ever reach an `href`. React escapes the text. External links carry
  `target="_blank" rel="noopener noreferrer"`.
- `opensRow` handles the button, each modifier, `defaultPrevented` and the anchor walk up to
  `currentTarget`.
- Mentions posts seen exactly once from the meta link (M6 is caught), and none for an internal URL.
- No row nests an anchor in another. The `search-result` and `mention-entry` testids moved onto the
  row `div`s, and the e2e layer is green.
- `MessageItem` has no click handler above the text.
- The channel list is queried only inside the open dialog, keyed by workspace.
- The in-flight ref is set before `mutate`, and Escape and Close are ignored while a send is in
  flight.
- `shareSend` checks `connected` before calling `emitSend` (M10 is caught).
- Notice timers restart on a repeat and are cleared on unmount (M7 is caught). The notice links to
  `messageLink(ack)`.
- `designLink` is used by `DesignsPage`, and `describeSendError` is exported. Nothing outside the
  file map changed except the recorded departures.
- No test, helper or fixture was touched after the test-reviewer approved (`git diff 0ec2a17 HEAD`).
- The plan's edits are confined to *Found while building*.
- The ADR, doc 03 §3.1 and vocabulary §42 say what the code does.
