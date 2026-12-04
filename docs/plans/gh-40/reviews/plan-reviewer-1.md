# Plan review — gh-40, round 1: approved

Approved: every requirement, *Decided already* item, *Paths* row and *Timing* line has a task
and a named test, and each place where the issue reads two ways is settled in a decision row.
The claims I checked held against the repo and the installed libraries, with one exception:
the reason given in Correction 2 (finding 1). The five findings are all minor and are listed
under *Left for later stages*.

## Expectations

*Written before the plan was opened, from the issue, doc 06 §5.2/§5.4, doc 02 §3.1/§3.2,
doc 03 §3.1, register D47/D49/D53/D54/D55, and the code the issue names.*

### Decisions

- E1. Req 2 says "every channel and DM the person is a **member of**", but the sidebar list
  (`useChannels`, `GET /channels`) is "non-archived public channels … plus any kind the
  caller is a member of" (doc 02 l.99), and posting in a public channel needs no membership
  (doc 02 l.181). Does the dialog list every channel in the sidebar list, or only those with
  `myRole !== null` (plus DMs)? Which one, in a decision row?
- E2. Req 3's link is `https://<origin>/d/<id>`; `window.location.origin` already carries a
  scheme, and local/dev is `http://`. Is the link `window.location.origin + /d/<id>` (so
  `http://` locally), or is `https` forced?
- E3. Req 3 "the name is the design's when the dialog opened": captured at open, and kept
  across a refetch / own rename while open? What if the name is empty?
- E4. Req 4 "Shared to #channel (or the DM's name)": label captured at send, or read live?
  What does the notice's link point at — `messageLink(ack)`? A second share within 5 s:
  replaces and restarts the timer?
- E5. Req 6 "shows 'Copied'" while a message's Copy link shows "Link copied" (code
  `MessageItem.tsx:130`, doc 06 l.481): which wording? And a rejected clipboard write — what
  shows (the message one shows "Couldn't copy the link.")?
- E6. Req 7 parse order: mentions first or URLs first? `https://x.com<@id>` with no space —
  does the URL "run to the next whitespace" and swallow the token, or does the chip win?
- E7. Req 7 scheme case: is `HTTPS://x.com` a link? Is `https://` with nothing after it a
  link? A URL glued to preceding text (`see:https://x`)?
- E8. Req 8 stripping: is trailing punctuation stripped repeatedly (`…/a.",`), and how do
  the `)` rule and the punctuation rule interleave (`(see https://x.com/a).`)? "Unless the
  URL contains a `(`" — anywhere, or a balanced pair?
- E9. Req 7 backticks: inline pair on one line only; a triple-backtick block that is never
  closed; ``` inside an inline pair; does a backtick span also protect mention tokens (today
  a `<@id>` in backticks is a chip)? Changing mentions inside code would be a deviation.
- E10. Req 9 same origin through the router: a same-origin URL the SPA has no route for —
  `/api/v1/assets/…` downloads, Dex under the same host — routed in place would show the
  SPA's not-found instead of the resource. Is every same-origin URL routed, or only SPA paths?
- E11. Req 9 "plain click": what counts — no modifier, button 0, not `defaultPrevented`?
  Does react-router's `<Link>` (installed `react-router` **7.18.1**) already do this for an
  absolute same-origin `to`, or does the plan strip to path+search+hash itself?
- E12. Req 10 Mentions row: a URL click inside a row today would also run the row's
  `onClick` (`markSeen`). Does clicking a URL in a Mentions row mark the mention seen?
- E13. Channel list refetch while the dialog is open and the chosen channel disappears — is
  it unchosen (Send disabled) or kept? The issue only says what happens if it is still listed.
- E14. Timeout: `emitSend` rejects with "The server did not confirm that message — it may
  still arrive." Timeline says Send re-enabled; a retry can post twice if the first did land
  (Req 4 "Sent once"). Does the plan accept this, and say so?

### Conflicts

- C1. Req 2 "member of" vs the sidebar list containing non-member public channels, and vs
  *Where the rules meet* "removed from a channel … the server refuses the send" — the server
  refuses only on visibility, so a removed member of a **public** channel is not refused.
- C2. Req 6 "Copied" vs "as a message's Copy link does" ("Link copied").
- C3. Req 3 `https://<origin>` vs Decided 2/D56 "the design link is `https://<origin>/d/<id>`"
  vs a plain-http origin.
- C4. Timeline "no ack → Send enabled" vs Req 4 "Sent once" (E14).

### Tests

- Parser: every Req 8 punctuation char on its own; `)` with and without `(`; each scheme of
  Req 7 negative, *with* an http link in the same body so the parser is proven to run;
  inline backticks, triple block, an unpaired backtick (link still made); mention beside a
  link; text left out shown after the link.
- Link component: same-origin plain click → router navigation and no reload (positive and
  a modifier/middle click not intercepted); other-origin `target="_blank"` `rel` exact; another
  CollabHub deploy (different origin) → new tab.
- Dialog: list (private included, other workspace never — keyed by workspace), filter
  case-insensitive by shown title incl. a DM name; prefill; Send disabled for whitespace
  and for no channel, each alone; Enter newline vs Ctrl+Enter and Cmd+Enter send; success
  closes and notice for 5000 ms (4999/5000 pair); each of the three failures keeps text and
  channel; double click/Ctrl+Enter while in flight sends once; `@rui` sent as text.
- Copy link: clipboard value, "Copied", 2000 ms, restart on second click.
- Search/Mentions: no `a a` nesting, URL click goes to URL, row click goes to message.
- Message item: an edited message re-renders a new URL as link; thread reply.
- BDD: Ada shares, Grace (second user) clicks and the design opens — server-proven.

### Risks

- R1. The design name/label captured once (E3, E4); the chosen channel held across refetch.
- R2. A send in flight when the dialog closes or the design unmounts (workspace switch
  navigates `DesignView` to `/d`): setState on an unmounted dialog; notice timer leak.
- R3. react-router 7's `<Link>` with an absolute URL — what it does for same-origin and other
  origins must come from the installed source, not memory.
- R4. Restructuring `SearchResult`/`MentionsPage` rows breaks existing tests and the BDD
  page objects that read `search-result` / `mention-entry` (data-testid on the anchor).
- R5. `MessageText` now renders anchors everywhere it is used, including inside the
  `<Link>` rows (nested anchors until Req 10 is done) and inside `MessageItem`; any parent
  click handler fires on a URL click.
- R6. Record: D56, doc 06, doc 03 §3.1; plus the ADR question.

## Coverage

| Issue item or expectation | Plan | Outcome |
|---|---|---|
| Req 1 Share button opens a dialog | Task 3 first test, Task 6 | covered |
| Req 2 member channels and DMs, private included, never another workspace's; filter by shown title, case-insensitive | dec. 17, 18; `share.test` (each kind flipped), Task 3 (other-workspace cache key) | covered |
| Req 3 prefill `<name> <link>`, name at open, editable, Send disabled (whitespace / no channel each alone), Enter vs Ctrl/Cmd+Enter, no @-picker | Task 3 rows 4–8, dec. 7, 22; form seeded once (Task 6) | covered |
| Req 4 sent once, top-level, closes, "Shared to …" linking to the message, 5 s | Task 3 (no `threadRootId`, href, 4999/5000, restart) | covered |
| Req 5 failures keep text and channel and say why; Send disabled in flight | Task 3 (timeout, refused, disconnected, deferred ack + double click + Ctrl+Enter) | covered |
| Req 6 Copy link, "Copied", 2 s, restart | dec. 5, Task 3 | covered |
| Req 7 http(s) only, backticks, unpaired, mentions beside links | `messageSegments.test`, `MessageText.test` (positives in the same body) | covered |
| Req 8 trailing marks, `)` rule, left-out text shown after | `it.each` over every mark, dec. 12 | covered |
| Req 9 in place via the router; modified/middle clicks left to the browser; other origins `_blank` + rel; another deploy | dec. 13, `linkTarget` tests, `MessageText.test` | covered |
| Req 10 no nested anchors; URL click → URL; row click → message | dec. 14, `rowClick.test`, Search/Mentions tests (`a a` empty) | covered |
| Rules meet: removed from a channel → refused, nothing sent | Task 3 refused-send test (404) | covered for private; public is finding 2 |
| Rules meet: rename after open; chips + links; design 404; message link; row links | Task 3, `MessageText.test`, `App.links.test`, `ChannelView.links.test` | covered |
| *Paths* (live, edited, reply, search/Mentions, signed out, other workspace, disconnected, refetch) | `ChannelView.links.test`, Task 2, existing `App.links`/`App.designs` tests, Task 3 | covered |
| *Timing* | Task 3 (in flight, 5000 ack, 5000 notice, 2000 copy + restart) | covered |
| Decided 1–4 | dec. 1–4; no 🔴 touched (D37 named) | covered |
| Tests: Vitest list and one BDD journey | Tasks 1–4; journey's last step is Grace's own design fetch | covered |
| Record: D56, doc 06, doc 03 §3.1 | Task 7 (+ ADR, vocabulary §42) | covered |
| *Not in this issue* | *Not in this plan* | covered |
| E1 / C1 the list is members only | dec. 17, Correction 1 | settled (public-channel refusal: finding 2) |
| E2 / C3 `https://` vs the page's own origin | `absoluteDesignLink` uses `window.location.origin`; no row says so | finding 3 |
| E3 name captured at open | form mounted only while open | settled |
| E4 notice label at send time, restart | Task 6, Task 3 | settled |
| E5 / C2 "Copied" vs "Link copied"; a failed copy | dec. 5, 23 | settled |
| E6 order: code spans, mentions, URLs | dec. 9 | settled |
| E7 scheme case, bare scheme, glued to a word | dec. 11 | settled |
| E8 repeated trimming, `)` rule | dec. 12 | settled |
| E9 mentions inside backticks | dec. 10 | settled |
| E10 same-origin paths the SPA has no route for | not addressed; follows Req 9 literally | minor, left for later |
| E11 plain click and react-router 7 | dec. 13 (installed source cited) | settled |
| E12 a URL in a Mentions row and "seen" | dec. 16 | settled |
| E13 the chosen channel dropped by a refetch | dec. 19 | settled |
| E14 / C4 a timeout re-enables Send, so a lost ack can post twice | the issue's *Timing* says so; the alert says "may still arrive" | settled by the issue |
| R2 unmount mid-send, timers | Task 6 clears timers on unmount; close ignored while pending (dec. 21) | settled |
| R4 BDD page objects reading `search-result`/`mention-entry` | testids kept on the row `div`; a centre click still navigates | settled |
| R5 `MessageText` inside anchors | only three users (checked); rows restructured | settled |

## Findings

### 1. Correction 2's reason is wrong about socket.io-client — minor
**Where:** *Corrections* 2, decision 20 · **Checked:** `socket.io-client` 4.8.3 in the primary
checkout, `build/esm/socket.js:279-295`.
On timeout, `_registerAckCallback` deletes the ack and **splices the buffered packet out of
`sendBuffer`**, so a disconnected socket's emit is *not* posted on reconnect once the 5 s error has
shown. It is sent only if the socket reconnects before the timeout, and then it is acked normally.
Decision 20 still stands: the *Paths* row asks for a "not connected" error, which only the up-front
`connected` check gives. But Task 7 writes decision 20 into doc 06, so the reason recorded there
must be the *Paths* row, not a double post that the library prevents. The issue's description of
`emitSend` was accurate.

### 2. A removal from a **public** channel is not refused by the server — minor
**Where:** *Corrections*, decisions 17 and 19 · **Checked:** doc 02 l.181 ("Posting in a public
workspace channel needs no membership row") and l.860.
The issue's *Where the rules meet* says the server refuses the send and nothing is sent. That holds
for a private channel or a DM (the 404 in Task 3) but not for a public one: the send is posted. The
plan's correction doesn't say this. Its decision 19 effect clears the choice only when the fetched
list "no longer has it", and a public channel stays in `GET /channels` after a removal, with
`myRole: null`. Two things should be written down: a *Corrections* line for the acceptance-reviewer
and doc 06, and whether the decision 19 effect follows the dialog's member-only targets or the raw
list.

### 3. Which origin the design link uses isn't in a decision row — minor
**Where:** decision 26, Task 7's D56 wording · **Checked:** `messageLink.ts:28-33` (the same pattern).
Req 3 and D56 write `https://<origin>/d/<id>`, but `absoluteDesignLink` uses
`window.location.origin`, so the link is `http://…` on the local stack. That is the right reading,
since previews are https. D56 should say "this origin", so the record doesn't promise `https`.

### 4. The third new SearchPage test is green at red as described — minor
**Where:** Task 2, `SearchPage.test.tsx`, "clicking elsewhere on a result opens the message" ·
**Checked:** `SearchResult.tsx` (today the whole row is a `<Link>`).
The plan says all three new tests fail on the URL link query. This one, as described (click the
text `see` and expect the message route), passes today, because the click bubbles to the row's
anchor. It fails at red only if it first finds the URL link, for example to show the click target
is not inside it. The test-writer should either do that or declare the test green at red by
design, as Task 2 does for the Mentions click tests.

### 5. Where the channel query lives is not pinned — minor (ripple)
**Where:** Task 6 (`ShareDesignDialog`, `DesignShareActions`) · **Checked:** no test under
`features/canvas/` stubs `/api/v1/channels`; `test/setup.ts:41` sets `onUnhandledRequest: 'error'`.
If `useChannels` is called in `DesignShareActions`, which is always mounted in `DesignView`'s
header, every existing `DesignView*` and `DesignEditor*` test makes an unstubbed GET and fails. The
code-writer can't edit those tests. The plan should say that the query runs only inside the open
dialog. Otherwise those test files are RED work that the file map doesn't list.

## Left for later stages

- **Findings 1–5** above, all minor. For the code-writer: findings 1–3 shape what Task 7
  records, and finding 5 decides where `useChannels` is called. For the test-writer: finding 4.
  For the acceptance-reviewer: finding 2. Don't treat "removed from a public channel, the send
  still posts" as a failure.
- **E10 (not a finding, the issue's own wording):** every same-origin URL is routed in place, so
  a pasted `${origin}/auth/callback?…`, `/sign-in` or an `/api/…` URL opens inside the SPA (the
  `NotFound` route or the callback) instead of loading the resource. Req 9 asks for exactly this.
  If it matters, it belongs in a later issue.
- **App.links 404 test:** "the design is in the other workspace's list" should be built as
  `GET /documents/<id>` → 404. The no-name assertion holds only if that fetch really answers 404.
- **Task 8's first real run** (`docker compose up`, two browsers) is the exemplar's wording. The
  code-writer's tool rules don't list `docker compose`. If it can't run it, the code-writer says so
  in the green report, and the acceptance-reviewer's preview covers it.

## Checked and sound

- Header: base `477aeea` is the parent of the plan commit (`git log`); 527 lines, inside 250–600;
  the exemplar's sections are in order; *Found while building* is empty; no task commits.
- RED Tasks 1–4 come before GREEN Tasks 5–6, with the test-reviewer as the gate; Task 8 names
  `lint unit` and `e2e`, with no integration (SPA only).
- Write scope: test files, `tests/bdd/**` and the page object belong to the test-writer; source,
  docs, the ADR and `docs/plans/ch06/…` vocabulary belong to the code-writer
  (`deliver-rules.json` l.127, 207–208); `security.sh` and `scripts/test.sh` are in the
  code-writer's tools.
- react-router 7.18.1: `shouldProcessLinkClick` is at `chunk-KS7C4IRE.mjs:7333` and is called at
  `:10794`. It covers button 0, no `target`, no modifier, as decision 13 says.
- pytest-bdd `parsers.re` uses `fullmatch` (`parsers.py:46`), so the new "… without reloading"
  step can't collide with `is_looking_at_the_design`. The reused phrases exist in
  `steps/conftest.py` (l.38, 45, 55, 158, 163, 214).
- Correction 1: `GET /channels` lists every public channel (`routers/channels.py:157`), and a DM's
  members get `MEMBER` (`dms.py:96`). Correction 3: nobody can join a channel themselves.
- `emitSend`'s three rejections and their texts (`useMessages.ts:427-453`); `describeSendError`
  exists, private, at l.570; `problemFromBody` uses `detail` as the message.
- `FakeSocket` has `connected`, `serverConnect`, `emitted`, `onEmit` (deferred responders) and a
  `setTimeout`-based `timeout()`, so the 4999/5000 ack test is real under fake `setTimeout`.
- `Dialog` calls `onClose` on Escape, the backdrop and Close, so decision 21 needs exactly the
  guard Task 6 gives.
- `MessageText` is used only by `MessageItem`, `SearchResult` and `MentionsPage`. `MessageItem`
  and `MessageList` have no row click handler, so a link click there opens only the link.
- The existing tests that read a row as an anchor are named (`MentionsPage.test.tsx:61`,
  `SearchPage.test.tsx:383-394`, `SearchPage.mentions.test.tsx:45`). The others that query links
  by name ('general', 'Mentions') keep working.
- `channelTitle`/`channelLabel`/`sortedDms` match the radio names and `data-channel-name`; the
  `has_share_notice` text matches the UI contract.
- The baseline counts match `docs/test-report.md` (2992 unit, 34 e2e, revisions as given).
- Every interface has a named test; each RED file's expected failure is a load failure only where
  every test in that file needs the missing module.
