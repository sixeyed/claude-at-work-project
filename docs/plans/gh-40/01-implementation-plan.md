# Share a design in a message, and open links from messages — implementation plan

> **For agentic workers:** this plan is executed by `scripts/deliver.sh`: the test-writer does every
> RED task, the code-writer every GREEN one. Three project rules override the superpowers skills.
> **Never commit** — every task ends with the worktree dirty. **Red first** — no production code
> until the test-reviewer has approved the failing tests. **Plans live in `docs/plans/`.**

**Goal:** From an open design a person sends its link to one of their channels or DMs, or copies it;
every `http(s)` URL in message text becomes a link — this app's open in place, any other in a new tab.

**Architecture:** SPA only. One pure scanner, `segmentBody`, turns a body into text, mention and link
segments (code spans first, then `<@id>` tokens, then URLs); `MessageText` renders it, so channel
messages, thread replies, search results and Mentions all get links at once. A link is a router
`<Link>` when its origin is `window.location.origin`, else a `target="_blank"` anchor. Search and
Mentions rows stop being anchors: the row's meta line is the message's `<Link>`, and a plain click
anywhere else on the row navigates through one rule, `opensRow`. The Share dialog reads the existing
channel list, filters it to the caller's memberships, and sends with the existing `emitSend` over
the one live socket.

**Tech Stack:** React 19, react-router 7.18.1, TanStack Query, Tailwind v4, Vitest + MSW + the fake
socket · pytest-bdd + Playwright.

**Issue:** `docs/plans/gh-40/00-issue.md` — read it first. This plan argues from it and does not
repeat it.

**Worktree:** `../caw-gh-40`, branch `feature/gh-40`, from `main` at `477aeea`.

## Decisions

Decided by the issue:

| # | Question | Answer |
|---|---|---|
| 1 | Scope | Req 1–10; *Not in this issue* stays out |
| 2 | What is stored | Nothing new: the design link is a plain absolute URL in the body |
| 3 | Which URLs become links | Every `http://`/`https://` URL, not only this app's |
| 4 | Who may open a design | Unchanged, **D49** 🟢: any workspace member |
| 5 | The copy notice on a design | "Copied", 2000 ms (`COPY_NOTICE_MS`), restarted by a second click — Req 6's word, not the message menu's "Link copied" |
| 6 | The share notice | "Shared to #channel" / the DM's name, linking to the new message, 5000 ms |
| 7 | Keys in the dialog's text | Enter is a new line; Ctrl+Enter or Cmd+Enter sends; no @-picker |

Taken in this plan — each needs the plan-reviewer's yes or no:

| # | Question | Answer | Why, and the alternative |
|---|---|---|---|
| 8 | Where the parser lives | New `features/links/messageSegments.ts`, hand-written; no library | `package.json` has none, and a linkify library's own end-of-URL rules would need overriding for Req 8 anyway. The issue leaves it to the plan |
| 9 | The order rules apply in | Code spans (triple-backtick blocks, then one-line single-backtick pairs) are cut out first; then `<@id>` tokens; URLs are found only in the remaining text — **assumed** | A token never contains a URL (issue), but a URL "to the next whitespace" could swallow a token glued to it: `https://a.example/<@id>` is a link to `https://a.example/` then a chip. Changing it is one branch in the scanner and one test |
| 10 | A mention token inside backticks — **assumed** | Still a chip | Req 7 says only that *links* stay text in backticks, and "mention chips work as before" — before, a token was a chip everywhere. Changing it is one line and one test |
| 11 | What starts a URL — **assumed** | `http://` or `https://`, case-insensitive, at the start of a text run or after a character that is not a letter or digit, with at least one character after `//` that survives trimming, and accepted by `new URL()` | `xhttps://a.example` and a bare `https://` stay text; `(https://a.example)` is a link. Each is one test to flip |
| 12 | Trimming the end — **assumed** | Repeated until nothing changes: drop one trailing `. , ; : ! ? ' "`, or a `)` when the URL has no `(` | `https://a.example/x).` → `https://a.example/x`. Req 8 lists the characters but not whether two in a row both go; one pass would leave `https://a.example/x)` |
| 13 | How an in-app link navigates | `<Link to={pathname + search + hash}>` showing the URL as written. react-router leaves a modified, middle or `target` click to the browser: `shouldProcessLinkClick` (`node_modules/react-router/dist/development/chunk-KS7C4IRE.mjs:7333`, called from `useLinkClickHandler` at `:10794`) | A hand-written `onClick` + `navigate` would have to restate that check. The `href` is the path, so "open in new tab" opens this app at it |
| 14 | Rows that are links (Req 10) | The row becomes a `<div>` holding the testid; its meta line (channel, author, time) is the message's `<Link>`; the row's `onClick` navigates to the message when `opensRow(event)` — a plain primary click, not prevented, not inside an `<a>` | A "stretched link" overlay needs layout jsdom doesn't have and stops text selection. The issue leaves the structure to the plan |
| 15 | Middle or modified click on a row's text — **assumed** | Does nothing; the meta line is the real anchor for a new tab or a reload | A row click can't open a tab without `window.open`. Changing it is one branch in `opensRow`'s caller |
| 16 | Mentions "seen" on a URL click — **assumed** | A click on a URL link in a Mentions row posts no seen; the meta link and a row click do, as today | Following the URL is not following the mention. One `onClick` to add if wrong |
| 17 | Who the dialog lists | `myRole !== null`, from the sidebar's `useChannels` query: channels in server order, then DMs by name (`sortedDms`) | `GET /channels` also returns every public channel the caller never joined (doc 02 §3.1.1, line 99) — see *Corrections*. Same order as the sidebar — **assumed** |
| 18 | The filter — **assumed** | Case-insensitive **substring** of the shown title (`channelTitle`: `#general`, or the partner's name) | "Filters by name" gives no anchor; substring finds `design` in `#product-design`. One line to make it a prefix |
| 19 | The chosen channel and the list — **assumed** | It stays listed whatever the filter; it is cleared, and Send disabled, when a refetch no longer lists it | The issue covers "still listed" only. Keeping it listed means Send never posts somewhere the person can't see. Both live in `shareTargets` |
| 20 | Not connected | `!socket?.connected` rejects at once with emitSend's own words, "Not connected. Try again in a moment.", and emits nothing | `emitSend` says that only for `null`; an existing but disconnected socket buffers, times out, and posts on reconnect — a retry would then post twice. See *Corrections* |
| 21 | Closing while a send is in flight — **assumed** | Escape, Close and the backdrop do nothing until it settles (at most 5000 ms) | Otherwise a refusal has nowhere to show (Req 5). Removing the guard is one condition |
| 22 | The text sent | As typed: not trimmed, no `encodeMentions` | Req 3: `@rui` is sent as text; the composer sends its draft untrimmed too (`MessageComposer.tsx:145`) |
| 23 | A failed copy — **assumed** | "Couldn't copy the link." for 2000 ms, as a message's Copy link | gh-19's wording for the same failure |
| 24 | The shared message in the channel's cache — **assumed** | Not written; the history refetches on open (TanStack default `staleTime` 0) | Smaller change. Writing it is one `upsertMessage` call |
| 25 | Empty lists — **assumed** | "You're not in any channels yet." / "No channels match." | Copy the issue left open |
| 26 | Where the design's address is built | `designLink`/`absoluteDesignLink` in `features/canvas/designLink.ts`; `DesignsPage` uses it | One place, as `messageLink.ts` is for messages |
| 27 | The register | New **D56**, 🟢 once built, as the issue words it; plus an ADR | The issue's *Record in this slice* |

Nothing here touches a 🔴 entry. The nearest is **D37** (what the SPA does on a 401 from a REST call):
opening a design from a link makes the same `GET /documents/{id}` `DesignView` always makes, and its
error handling is unchanged. **D20** (mobile) is not touched: the dialog is the existing `Dialog`.

## Corrections to the issue

1. **"The sidebar's list is enough for the dialog"** — enough as a source, but it is not a list of
   memberships: `GET /channels` returns every public channel in the workspace as well (doc 02 line 99;
   `routers/channels.py:157`). Req 2 asks for memberships, so the dialog keeps `myRole !== null`
   (decision 17). A DM has `myRole: "member"` (`messaging/dms.py:96`).
2. **"`emitSend` … rejects: no socket ('Not connected…')"** — only for `null`. A socket that exists
   but is down buffers the emit and posts it on reconnect, after the 5 s error has already invited a
   retry. Share checks `connected` first (decision 20).
3. **Acceptance's "Grace joins it"** — nobody joins a channel by themselves (doc 02 §3.1.1, "Nothing
   joins a channel by itself"). Grace can open and read a public channel without joining, which is
   all checks 1–2 need. For the acceptance-reviewer, not a change to build.

## Test approach — recommendation to the test pair

**BDD outside-in, with one journey.** Share is a new capability a person uses through the SPA, and
only a real browser proves that a link sent from one window opens the design, in place, in another.
Write the journey first; everything under it goes down the pyramid.

| Behaviour | Layer | File |
|---|---|---|
| Ada shares a design to `general`; Grace clicks its link and the design opens without a reload | **BDD** | `tests/bdd/features/sharing.feature` |
| Req 7, 8: schemes, ends, backticks, mentions; same- vs other-origin; Req 10's click rule; the design address; the dialog's list, filter and send | Vitest, pure | `messageSegments.test.ts`, `rowClick.test.ts`, `designLink.test.ts`, `share.test.ts` |
| Req 7, 9: how a link renders and what a click does | Vitest | `MessageText.test.tsx` (modify) |
| *Paths*: live, edited, reply, search, Mentions; a message link; a design link and its 404 through `App` | Vitest | `ChannelView.links.test.tsx`, `SearchPage.test.tsx`, `MentionsPage.test.tsx`, `App.links.test.tsx` |
| Req 1–6, the *Timing*, and the dialog's *Paths* | Vitest | `DesignView.share.test.tsx` |

**What no test covers:** the "Loading channels…" line while the list loads (the sidebar has always
loaded it first); the look of the dialog; a real middle click and "open in new tab" (the browser's,
by decision 13 — the unit tests prove the click is not intercepted); and acceptance check 6's
search-index timing (the acceptance-reviewer's).

**Already covered, so no new test:** a link to this app followed while signed out returns to its
page after sign-in — `App.links.test.tsx` (path and query) and `App.designs.test.tsx:371-377` (a
design path).

**Baseline**, from `docs/test-report.md` at `4d5156473f6b`: Unit (pytest then Vitest) 2992 passed;
end-to-end 34 passed (recorded at `50b60bafe051-dirty`). Expected counts are "N or more".

## Global constraints

- **SPA only.** No service, route, env var, chart, Ingress or OpenAPI change (checked: nothing new is
  requested). `tests/bdd/conftest.py` is unchanged — no table is added.
- TanStack Query owns the channel list and the design (D24); nothing new goes in Zustand.
- React escapes text and attributes; only `http`/`https` ever reach an `href` (Req 7).
- Vitest tests query by role, label and text — never a `data-testid`. The BDD suite reads testids
  through page objects only; a step contains no selector.
- jsdom's origin is whatever `window.location.origin` says — build every "same-origin" URL in a test
  from it, never from a literal.

## File map

Paths under `src/frontend/src/` unless they start with `tests/` or `docs/`.

| File | Change | Responsibility | Task |
|---|---|---|---|
| `features/links/messageSegments.test.ts` · `rowClick.test.ts` | create | the parser, `linkTarget`, the row rule | 1 |
| `features/canvas/designLink.test.ts` · `share.test.ts` | create | the address; list, filter, text, send | 1 |
| `features/mentions/MessageText.test.tsx` | modify | link rendering and clicks | 2 |
| `features/channels/ChannelView.links.test.tsx` | create | live, edited, reply, message-link paths | 2 |
| `features/search/SearchPage.test.tsx` · `SearchPage.mentions.test.tsx` | modify | Req 10; two tests that query the row as one link | 2 |
| `features/mentions/MentionsPage.test.tsx` | modify | Req 10; its `entries()` helper reads anchors | 2 |
| `App.links.test.tsx` | modify | a design link opens the design, or the 404 view | 2 |
| `features/canvas/DesignView.share.test.tsx` | create | Share, the dialog, Copy link, the notices | 3 |
| `tests/bdd/features/sharing.feature` · `steps/test_share_steps.py` · `pages/chat_page.py` | create · create · modify | the journey | 4 |
| `features/links/messageSegments.ts` · `rowClick.ts` · `MessageLink.tsx` | create | scanner, row rule, the anchor | 5 |
| `features/mentions/MessageText.tsx` | modify | render `segmentBody` | 5 |
| `features/search/SearchResult.tsx` · `features/mentions/MentionsPage.tsx` | modify | rows that are not anchors | 5 |
| `features/canvas/designLink.ts` · `share.ts` | create | address; `shareTargets`, `shareText`, `shareSend`, `SHARE_NOTICE_MS` | 6 |
| `features/canvas/ShareDesignDialog.tsx` · `DesignShareActions.tsx` | create | the dialog; Share, Copy link and notices | 6 |
| `features/canvas/DesignView.tsx` · `DesignsPage.tsx` | modify | mount the actions; use `designLink` | 6 |
| `features/channels/useMessages.ts` | modify | export `describeSendError` (no behaviour change) | 6 |
| `docs/design/07-open-decisions-register.md` · `06-frontend-spa.md` · `03-canvas-service.md` · `docs/adr/261204-links-in-messages.md` · `docs/plans/ch06/gherkin/00-scenario-vocabulary.md` | modify ×4 · create | the record | 7 |

Deliberately unchanged: `MessageItem.tsx` (it renders `MessageText`), `ThreadPanel.tsx` (the same),
`App.tsx` (`/d/:documentId` exists), `emitSend` (decision 20 wraps it rather than changing the
composer's path), `tests/bdd/conftest.py`.

**Sweep, done:** `git worktree list` and `git branch --no-merged main` show no sibling branch; no
existing test body holds a URL (grep `body: …https?://` — none), so no existing assertion on message
text breaks; the tests that read a search or Mentions row *as an anchor* are the four named in Task 2.

## How this plan runs

| Phase | Tasks | Who | Ends with |
|---|---|---|---|
| **RED** | 1–4 | test-writer | failing Vitest and a BDD journey that parses, each failing for the reason given — **test-reviewer gate** |
| GREEN — links | 5 | code-writer | Tasks 1 (links half) and 2 pass |
| GREEN — share | 6 | code-writer | Tasks 1 (canvas half) and 3 pass |
| Finish | 7–8 | code-writer | the record, then verification, the journey's first run |

One RED phase: no stub depends on a regenerated type.

---

## Task 1: The rules (RED)

**Files:** `features/links/messageSegments.test.ts`, `features/links/rowClick.test.ts`,
`features/canvas/designLink.test.ts`, `features/canvas/share.test.ts` (all create)

**Interfaces** — the contract Tasks 5 and 6 implement:

```ts
// features/links/messageSegments.ts
export type BodySegment =
  | { kind: 'text'; text: string }
  | { kind: 'mention'; userId: string }   // lower-cased, as splitMentions gives it
  | { kind: 'link'; url: string }         // exactly as written, trimmed per Req 8
export function segmentBody(body: string): BodySegment[]   // adjacent text merged; no empty text
export type LinkTarget = { kind: 'internal'; to: string } | { kind: 'external'; href: string }
export function linkTarget(url: string, origin: string = window.location.origin): LinkTarget
//   internal iff new URL(url).origin === origin; `to` = pathname + search + hash; href = url

// features/links/rowClick.ts
export interface RowClick {
  target: EventTarget | null; currentTarget: Element; button: number
  ctrlKey: boolean; metaKey: boolean; shiftKey: boolean; altKey: boolean; defaultPrevented: boolean
}
export function opensRow(event: RowClick): boolean
//   true iff button 0, no modifier, not prevented, and no <a> from target up to currentTarget

// features/canvas/designLink.ts
export function designLink(documentId: string): string             // `/d/${id}`
export function absoluteDesignLink(documentId: string, origin: string = window.location.origin): string

// features/canvas/share.ts
export const SHARE_NOTICE_MS = 5000
export function shareTargets(channels: Channel[], filter: string, chosenId: string | null,
                             nameFor: (userId: string) => string): Channel[]
export function shareText(name: string, documentId: string, origin?: string): string // `${name} ${absolute}`
export function shareSend(socket: Socket | null, payload: { channelId: string; body: string }): Promise<Message>
```

**`messageSegments.test.ts`** — every test fails with `Failed to resolve import "./messageSegments"`;
every test in the file needs it. Assert whole segment arrays with `toEqual`.

| Test | Proves |
|---|---|
| `a body with no URL is one text segment` | the null case |
| `http and https URLs are links, with the text around them kept` | Req 7, both schemes in one body |
| `an uppercase scheme is a link` | decision 11 |
| `no other scheme is a link` — `javascript:alert(1)`, `data:text/html,x`, `mailto:a@b.example`, `ftp://a.example`, `www.example.com`, `example.com`, **and** `https://ok.example` at the end, which is | Req 7; the positive in the same body |
| `a scheme glued to a word is text, after a bracket it is a link` — `xhttps://a.example` vs `(https://a.example)` | decision 11, both sides |
| `a bare scheme is text` — `https://` and `https:// x` | decision 11 |
| `each trailing mark is left out and shown as text` — `it.each` over `.` `,` `;` `:` `!` `?` `'` `"`, body `see https://a.example/docs<mark> next` | Req 8, one case each |
| `marks inside the URL stay` — `https://a.example/a.b,c?d=e:f!g` | Req 8's "trailing" only |
| `several trailing marks all go` — `https://a.example/x?!.` → `https://a.example/x` | decision 12 |
| `a trailing ) goes unless the URL has a (` — `(see https://a.example/x)`; `https://en.wikipedia.org/wiki/Foo_(bar)`; `https://a.example/x).` | Req 8, both sides, and decision 12 |
| `a URL ends at whitespace` — a space, a tab and a newline | Req 8 |
| `backticks: a pair on one line and a triple block keep URLs as text` — `` `https://a.example` ``; a multi-line ```` ``` ```` block holding one; **and** a URL after the block is a link | Req 7, with the positive |
| `an unpaired backtick changes nothing` — `` `https://a.example `` (one backtick); a pair split across a newline; an unclosed ```` ``` ```` | Req 7: each is a link |
| `a mention beside a link` — `<@GRACE> see https://a.example` | Req 7 |
| `a URL ends at a mention token` — `https://a.example/<@GRACE>` | decision 9 |
| `a token inside backticks is still a mention` | decision 10 |
| `text is merged, never empty` — `` a `b` c `` is one text segment | the interface |
| `linkTarget: this origin is internal, with path, query and hash` — `${origin}/c/x?message=y#z` | Req 9 |
| `linkTarget: another port, another scheme or another host is external` | Req 9, "another deploy" |

**`rowClick.test.ts`** — fails with `Failed to resolve import "./rowClick"`. Build a real DOM row: a
`div` holding a `p` with a text `span` and an `a` with a `span` inside it.

| Test | Proves |
|---|---|
| `a plain click on the row's text opens the row` | the positive |
| `a click on an anchor, or on an element inside one, does not` — and a sibling `span` in the same row does | Req 10 |
| `each modifier alone stops it` — `it.each` ctrl, meta, shift, alt, every other input held true | decision 15 |
| `a middle click and a prevented click do not` | decision 15 |

**`designLink.test.ts`** — fails with `Failed to resolve import "./designLink"`: `designLink(id)` is
`/d/<id>`; `absoluteDesignLink(id)` is `${window.location.origin}/d/<id>`; an explicit origin wins.

**`share.test.ts`** — fails with `Failed to resolve import "./share"`. Channels from `aChannel()`.

| Test | Proves |
|---|---|
| `lists memberships only: admin, member, a private channel I'm in and a DM, never a public channel with myRole null` | Req 2 ("private channels included"), decision 17 — each kind flipped alone |
| `channels in the order given, then DMs by the partner's name` | decision 17 |
| `the filter is a case-insensitive substring of the title` — `GEN` and `#gen` find `#general`; `grace` finds the DM named "Grace Hopper"; `zzz` finds nothing | Req 2, decision 18 |
| `the chosen channel stays listed when the filter hides it` — and an unchosen one it hides is gone | decision 19 |
| `a chosen id the list lacks lists nothing extra` | decision 19 |
| `shareText is the name, a space, and the absolute link` | Req 3 |
| `shareSend with no socket rejects "Not connected. Try again in a moment."` | Req 5 |
| `shareSend with a socket that is not connected rejects the same, and emits nothing` — `new FakeSocket('t')` never `serverConnect()`ed; `fake.emitted` is empty | decision 20 |
| `shareSend on a connected socket emits send_message {channelId, body} and resolves with the ack's message` — no `threadRootId` key; `onEmit` answers `{ok: true, data: message}` | Req 4 |

## Task 2: Links in message text, on every path (RED)

**Files:** as the file map's Task 2 rows.

**Rendering contract** (Task 5 builds it): each `link` segment is `MessageLink({ url })` with
`data-testid="message-text-link"` (for the BDD page object only). Internal: react-router `<Link
to={target.to}>`, no `target`. External: `<a href={url} target="_blank" rel="noopener noreferrer">`.
Its text is always the URL as written.

**`MessageText.test.tsx`** (modify; add `describe('links')`, rendered with `renderWithProviders` —
an internal `<Link>` needs the router). The file loads; each new test fails on its first link query
with `Unable to find an accessible element with the role "link"`.

| Test | Proves |
|---|---|
| `a URL is a link named by it, and the full stop after it is text` — `see https://example.com/docs.`; the container's text is unchanged | Req 7, 8 |
| `another origin opens in a new tab` — `target="_blank"`, `rel="noopener noreferrer"`, `href` the URL | Req 9 |
| `this origin's link is a path, and a plain click navigates in place` — `${origin}/d/<id>`: `href="/d/<id>"`, no `target`; `user.click` → `location().pathname === '/d/<id>'` | Req 9 |
| `a ctrl-, cmd- or middle-click is left to the browser` — `it.each` `{ctrlKey}`, `{metaKey}`, `{button: 1}`: `fireEvent.click` returns `true` (not prevented) and `location()` is unchanged | Req 9 — the plain click above is its positive |
| `a mention chip and a link side by side` — `<@GRACE> https://example.com/x`: the chip reads `@Grace Hopper`, one link | Req 7 |
| `backticks and other schemes stay text in the rendering` — one body with `` `https://a.example` ``, `javascript:alert(1)`, `www.example.com` and `https://ok.example`: exactly one link, named `https://ok.example` | Req 7 at the component |

**`ChannelView.links.test.tsx`** (create) — the real tree: a signed-in shell as
`ChatLayout.attachments.test.tsx:52-60` builds it, with `<ChannelView>` as its child at
`/c/:channelId`; events through `latestSocket()` after `serverConnect()`. Stubs as
`ChannelView.thread.test.tsx` uses them. Each test fails on its link query, as above.

| Test | *Paths* row |
|---|---|
| `a live message's URL is a link as soon as it shows` — `serverEmit('message_received', …)` | live message |
| `an edit that adds a URL makes it a link` — history holds `see the doc`; `message_edited` with `see https://example.com/doc` | edited message; before and after differ |
| `a thread reply's URL is a link` — opened with `?thread=<root>`, the reply in the thread stub | thread reply |
| `clicking a message link in a message opens that channel at that message` — body `${origin}/c/<other>?message=<id>`: `location()` is `/c/<other>` with `?message=<id>`, reached by the router | Req 9 + gh-19; the jump itself is `ChannelView.link.test.tsx`'s |

**`SearchPage.test.tsx`** (modify)

- `links each result to its message in its channel` (line 383): query the message link by name
  `/#general/` inside the row instead of the row's only link. Green at red by design — today the row's
  single anchor has that name too.
- Three new tests over one hit whose body is `see ${origin}/d/<id> and https://example.com`, each
  failing with `Unable to find … role "link"` named by the URL:
  `a URL in a result is its own link, never inside another` — two URL links and the message link in
  the row, `container.querySelectorAll('a a')` empty; `clicking a URL in a result opens the URL, not
  the message` — the design URL → `location()` `/d/<id>`, and the external one leaves it at `/search`;
  `clicking elsewhere on a result opens the message` — click the plain text `see` →
  `/c/<channel>?message=<id>` (its positive pair: the URL click above did not go there).

**`SearchPage.mentions.test.tsx`** (modify): `findByRole('link', { name: /zeppelin/ })` becomes the
result row (`listitem`) whose text is checked — after GREEN the message link's name is the meta line,
not the body. Green at red by design.

**`MentionsPage.test.tsx`** (modify)

- `entries()` (line 61) becomes the `listitem`s of the list named "Mentions"; the three click tests
  (lines 124, 145, 157) click the entry's body text (`within(entry).getByText(body)`) — the "elsewhere
  on the row" click. Green at red by design: today that click bubbles to the row's anchor.
- New `a URL in a Mentions row opens its own target and posts no seen` — body
  `see ${origin}/d/<id>`: click the URL link → `location()` `/d/<id>`, no `POST …/seen`
  (decision 16); `querySelectorAll('a a')` empty. Fails: no URL link.
- New `the row's message link posts seen and opens the message` — click the meta link by name
  `/general/` → one seen post, `location()` at the message. Green at red by design (the row is that
  link today); it pins decision 14's anchor for GREEN.

**`App.links.test.tsx`** (modify; arrange a signed-in `App` as `App.designs.test.tsx:123-160` does —
`aReturningUser()`, `canvasServes()` — at `/mentions`, with one mention whose body holds a design link)

| Test | Proves | Expected red |
|---|---|---|
| `a design link in a message opens the design in place` — click it; `location()` is `/d/A` (only the router moves the `MemoryRouter`: a plain `<a>` click in jsdom leaves it where it was) and the heading `Homepage` shows | Req 9 through `App`'s routes | no link role |
| `a link to a design the workspace lacks opens the not-found view, with no name` — the design is in the other workspace's list: "This design doesn't exist, or you can't see it", and its name is nowhere on screen | *Where the rules meet*, D49 | no link role |

## Task 3: Share and Copy link on a design (RED)

**File:** `features/canvas/DesignView.share.test.tsx` (create) — renders `<DesignView>` (the real
parent: it owns the title, the query and the notice) with `renderWithProviders(…, { route:
'/d/<id>', path: '/d/:documentId', socket })`, a `FakeSocket` that the test `serverConnect()`s unless
it says otherwise. Stubs: `canvas.get('/api/v1/documents/{document_id}', aDesign({ name: 'Homepage' }))`,
`auth.members(…)`, `messaging.get('/api/v1/channels', …)`. Every test fails first with `Unable to find
an accessible element with the role "button" and name "Share"` (or `"Copy link"`) — DesignView exists,
the buttons don't.

**UI contract** (Task 6 builds it): buttons **Share** (`data-testid="design-share"`) and **Copy link**
(`design-copy-link`) in the header. `Dialog` titled **Share design**: a text field **Find a channel**
(initial focus); a radio group **Channels**, one radio per target named by its `channelTitle`
(`data-testid="share-channel"`, `data-channel-name` = `channelLabel`); a textarea **Message**
(`share-text`); a **Send** button (`share-send`); a `role="alert"` for a failure. After a share,
`role="status"` reading **Shared to** + a `<Link>` named by the title to `messageLink(message)`
(`share-notice`). After a copy, `role="status"` **Copied**.

| Test | Proves |
|---|---|
| `Share opens a dialog listing only the channels and DMs I am in` — `#general` (member), `#random` (`myRole: null`, public), a DM with Grace: two radios, not `#random` | Req 1, 2 |
| `the dialog never lists another workspace's channels` — the cache for another workspace's key holds `#elsewhere` (`queryClient.setQueryData(channelKeys.list(OTHER), …)`); the dialog lists `#general` only | Req 2 |
| `the filter narrows by title, case-insensitively; nothing matches says so` — `GEN` leaves `#general`; `zzz` shows "No channels match." | Req 2, decision 25 |
| `the text starts as the name and the absolute link` — textarea value `Homepage ${origin}/d/<id>` | Req 3 |
| `a rename after opening leaves the text alone` — after opening, `setQueryData(designKeys.detail(…), {…, name: 'Renamed'})`: the heading reads `Renamed` (it landed) and the textarea still `Homepage …` | *Where the rules meet* |
| `Send is disabled with no channel, and with only whitespace` — each alone: a channel and `'  \n '`; no channel and real text; then both set → enabled | Req 3, each input flipped |
| `Enter adds a line and sends nothing` — then `Ctrl+Enter` sends once, and in a second render `Meta+Enter` does | Req 3, both sides |
| `@rui is sent as text` — the emitted body holds `@rui` verbatim | Req 3, decision 22 |
| `Send posts once, top-level, then closes and shows "Shared to #general" linking to the message` — `fake.emitted` has one `send_message` `{channelId, body}`; the dialog is gone; the status link's `href` is `/c/<general>?message=<id>` | Req 4 |
| `a DM share says the person's name` — "Shared to Grace Hopper" | Req 4 |
| `the notice goes after five seconds` — fake `setTimeout`/`clearTimeout` only: present at 4999 ms, gone at 5000 | *Timing* |
| `a second share restarts the notice` — second share at 3000 ms: present 4999 ms after it, gone at 5000 | Task 6's timer is restarted, not kept |
| `Send is disabled while a send is in flight, so a double click posts once` — ack held by a deferred responder; two clicks and a Ctrl+Enter → one emit; Escape leaves the dialog open (decision 21); release → closes | Req 5, decision 21 |
| `no ack within five seconds: the dialog stays, says why, keeps text and channel, and Send is enabled` — no responder; 4999 ms nothing; 5000 ms the alert reads "The server did not confirm that message — it may still arrive." | Req 5, *Timing* |
| `a refused send shows the server's reason` — ack `{ok: false, problem: {status: 404, detail: 'No such channel.'}}`: alert text, text and radio kept | Req 5, *Where the rules meet* |
| `disconnected: "Not connected. Try again in a moment.", nothing emitted, text kept` — a fake never connected; and with `socket: null` | *Paths*, decision 20 |
| `the chosen channel stays chosen when the list refetches with it` — invalidate `channelKeys.list(WORKSPACE_ID)`; await the second GET | *Paths* |
| `the choice clears when a refetch drops the channel` — second GET lacks it: no radio checked, Send disabled | decision 19 |
| `Copy link writes the absolute link and says "Copied" for two seconds` — as `MessageItem.test.tsx:285-303`: `fireEvent`, fake `setTimeout`/`clearTimeout`, clipboard read back; 1999 present, 2000 gone | Req 6 |
| `a second copy restarts the two seconds` | Req 6, *Timing* |
| `a refused copy says "Couldn't copy the link."` — `writeText` rejected; never "Copied" | decision 23 |

## Task 4: The journey (RED)

**Files:** `tests/bdd/features/sharing.feature`, `tests/bdd/steps/test_share_steps.py` (create),
`tests/bdd/pages/chat_page.py` (modify)

```gherkin
@bdd
Feature: Sharing a design

  From an open design, Ada sends it to one of her channels as a message carrying its
  link. A link in a message is a real link, and one to CollabHub opens in place.

  Background:
    Given Ada is signed in

  # The one journey a browser is needed for: the message one window sends, the link
  # the other window renders from it, and the router opening the design with no page
  # load meet only here. The parser, the dialog's rules and the failures are proven in
  # Vitest.
  Scenario: Grace opens the design Ada shared to a channel
    Given Ada has created a public channel named "general"
    And Grace is looking at the "general" channel
    When Ada creates a new design
    And Ada renames the design to "Share check"
    And Ada shares the design to "general"
    Then Ada sees her design was shared to "general"
    And Grace sees "Share check" in the channel without reloading
    When Grace opens the link in "Share check"
    Then Grace is looking at the design "Share check" without reloading
```

- Reused verbatim from `steps/conftest.py`: `Ada is signed in`, `Ada has created a public channel
  named`, `Grace is looking at the "{name}" channel`, `Ada creates a new design`, `Ada renames the
  design to`, `Grace sees "{body}" in the channel without reloading`.
- New, in `test_share_steps.py`: `When Ada shares the design to "{name}"`, `Then Ada sees her design
  was shared to "{name}"`, `When Grace opens the link in "{body}"`, `Then Grace is looking at the
  design "{name}" without reloading`. The last cannot collide with `is_looking_at_the_design`:
  pytest-bdd's `parsers.re` uses `fullmatch` (`.venv/…/pytest_bdd/parsers.py:46`).
- `ChatPage`, testids only: `share_design_to(name)` — press `design-share`, check
  `[data-testid=share-channel][data-channel-name=name]`, press `share-send`, wait for `share-notice`;
  `has_share_notice(text)` — `expect(share-notice).to_have_text("Shared to #general")`;
  `open_link_in(body)` — `page.evaluate("() => { window.__noReload = true }")`, then press
  `_item_for(body).get_by_test_id("message-text-link")`; `stayed_in_page()` —
  `page.evaluate("() => window.__noReload === true")`. The last step waits for
  `has_design_title(name)` first (Grace's own fetch: the server), then asserts `stayed_in_page()` — a
  full load would have wiped the marker.
- Grace never joins `general`: a public channel is readable without (*Corrections* 3). Ada created
  it, so she is its admin and the dialog lists it.
- **Expected red** (it cannot run before the code-writer): `uv run pytest tests/bdd --collect-only -q`
  collects it; `--generate-missing` prints nothing. Run in Task 8 against the old SPA it would time
  out in `share_design_to` waiting for `design-share`.

## Task 5: Links (GREEN)

- [ ] `messageSegments.ts` to Task 1's interface. Code spans are found by one left-to-right scan: at
  ```` ``` ```` look for the next ```` ``` ```` (any lines between) else treat the three as text; at a
  single `` ` `` look for the next `` ` `` before a newline, else text. Each region goes through
  `splitMentions` (`mentionTokens.ts`); only text segments outside code are searched for URLs:
  `/(^|[^A-Za-z0-9])(https?:\/\/\S+)/gi`, then the end trimmed in a loop (decision 12) and the
  candidate kept only if more than the scheme remains and `new URL()` accepts it.
- [ ] `linkTarget`, `rowClick.ts` to the interface. `opensRow` walks `target`'s ancestors up to
  `currentTarget` for an `A` element.
- [ ] `MessageLink.tsx` and `MessageText.tsx` to Task 2's rendering contract; mention chips unchanged.
- [ ] `SearchResult.tsx`: a `<div data-testid="search-result" data-message-id … onClick>` holding the
  meta line as `<Link to={messageLink(message)}>` and the body `<p>`; `onClick` →
  `if (opensRow(event)) navigate(messageLink(message))`. `MentionsPage.tsx` the same, keeping
  `data-testid="mention-entry"` and `data-new` on the row `div`, and calling `markSeen` from both the
  meta link's `onClick` and the row's (a click on the meta link reaches the row with an `<a>` in its
  path, so `opensRow` is false and nothing doubles). Update both docblocks: the row is no longer a link.
- [ ] Task 1's links half and Task 2 pass; the tests Task 2 left green still pass. Leave uncommitted.

## Task 6: Share (GREEN)

- [ ] `designLink.ts`; `DesignsPage.tsx` lines 47 and 70 use `designLink(design.id)`.
- [ ] `share.ts`: `shareTargets` — `myRole !== null`, non-DMs in given order then `sortedDms`, filter
  on `channelTitle(c, nameFor).toLowerCase().includes(filter.trim().toLowerCase())`, the chosen one
  kept. `shareSend` — `if (!socket?.connected) reject(new Error('Not connected. Try again in a
  moment.'))`, else `emitSend(socket, payload)`.
- [ ] Export `describeSendError` from `useMessages.ts` and use it for the dialog's alert.
- [ ] `ShareDesignDialog.tsx`: the form is mounted only while open (as `CreateChannelDialog`), so the
  text is seeded once from `shareText(design.name, design.id)` and a rename can't reach it. A
  `useMutation` over `shareSend`, with a `useRef` flag set before `mutate` and cleared on settle — two
  presses in one tick both see `isPending` false. Ctrl/Cmd+Enter in the textarea calls the same
  submit. The chosen id is state; an effect clears it when the fetched list no longer has it.
  `onClose` is ignored while pending.
- [ ] `DesignShareActions.tsx`: Share, Copy link, both notices, each its own timer in a ref — cleared
  on restart and on unmount (as `MessageItem.tsx:92-124`). The share notice's link text is the title
  taken at send time. Mounted in `DesignView`'s header beside `PresenceBar`.
- [ ] Task 1's canvas half and Task 3 pass; `npm --prefix src/frontend run typecheck` clean. Leave
  uncommitted.

## Task 7: The record

- [ ] Register, Frontend SPA table after D55: **D56** "Links in messages and the design link", 🟢
  decided and built (gh-40): every `http(s)` URL in message text is a link; this app's open in place
  through the router, any other origin in a new tab with `noopener noreferrer`; the design link is
  `https://<origin>/d/<id>`, shared as a plain message; code spans stay text. Built against it:
  `features/links/`, `MessageText`, `SearchResult`, `MentionsPage`, `features/canvas/share.ts`,
  `ShareDesignDialog`, `DesignShareActions`. List every **assumed** row of this plan's *Decisions*
  under it for a person to confirm.
- [ ] ADR `docs/adr/261204-links-in-messages.md` with the `adr-writer` skill: a hand-written scanner
  over a library, in-app links through the router, rows that are no longer anchors (decision 14).
- [ ] Doc 06 §5.2 *Rendering* (line 236): links, the backtick rule, same- vs other-origin; the search
  and Mentions rows (decision 14). Doc 06 §5.3: Share and Copy link on an open design, the dialog's
  list rule (decision 17) and decision 20.
- [ ] Doc 03 §3.1, after the *Built (2026-11-30…)* paragraph: a design's address in the SPA is
  `/d/<id>` and it is shared as that absolute link (D56).
- [ ] Vocabulary: a §42 *Sharing a design* in `00-scenario-vocabulary.md` listing the four new
  phrases and the six reused, in §37–41's form.
- [ ] Sweep: `grep -rn "whole row is a link\|Each entry is a link\|no linkify" src/frontend/src docs/design`
  for text that still says rows are anchors or URLs are plain.

## Task 8: Verification

- [ ] `scripts/test.sh lint unit`, then `scripts/test.sh e2e` — the whole layer once, the journey's
  first run (`-- -k sharing` only to iterate on a failure). Unit ≥ 2992 plus the new tests; e2e ≥ 35.
  No `integration`: no service's Python, SQL or stream changes.
- [ ] `.claude/hooks/security.sh` (semgrep and gitleaks over the change).
- [ ] **First real run** on the Compose stack (`docker compose up -d --build`), two browsers:
  1. Share a design to a channel and to a DM; read both notices and follow each link.
  2. Post `see https://example.com/docs.` and `` `https://example.com` ``; Ctrl-click and middle-click
     an in-app link.
  3. Search for the shared message; click its link, then elsewhere on the row.
  4. Stop the Messaging container and Share: read the error, start it, Send again.

  Expect this run to find something the tests didn't. Fix it with a test, and record it below.
- [ ] Fill in *Found while building*. Leave the worktree dirty and report.

## Found while building

Code-writer, round 1. No bug was found by the journey: `sharing.feature` passed on its first e2e run.

- **`MentionRow` extracted** in `MentionsPage.tsx` (the plan said the `<li>` holds a `div`; a small
  component keeps `useNavigate`/`useClock` out of the list's map). No behaviour change; pinned by
  `MentionsPage.test.tsx`.
- **In-flight flag cleared by a hook-level `onSettled`**, plus in the call's `onSuccess`: a success
  closes the dialog and unmounts the form, and TanStack runs a `mutate` call's callbacks only while
  the observer is mounted, so a per-call `onSettled` would leave the flag set for the next open.
  Pinned by the open → share → open-again path only indirectly ("a second share restarts the notice");
  no dedicated test.
- **The flag lives in `ShareDesignDialog`** (the outer, always-mounted part) and is handed to the
  form, so the dialog's one `onClose` guard (Escape, Close, backdrop) and the form's double-press
  guard read the same ref.
- **Two always-mounted `role="status"` spans** in `DesignShareActions` (share and copy), empty until
  a notice shows, so the live region exists before its text does. The tests find a status by its text.
- **Round 2 (code-reviewer finding 1, critical):** `linkTarget` treated `https://<origin>//evil.example/x`
  as internal, and react-router renders a `to` starting `//` as another host's `href` with no `target`.
  A same-origin URL whose parsed path starts `//` is now `external` (absolute `href`, new tab, `rel`).
  Pinned by `messageSegments.test.ts` and `MessageText.test.tsx`. Also corrected: the `shareSend` comment
  and doc 06 gave a double post as decision 20's reason — socket.io drops a timed-out buffered emit; the
  reason is that Share says "not connected" at once. D56 says "this origin", not `https`; doc 06 and D56
  note that a person removed from a public channel can still share to it.
- Pre-existing, unrelated: `testkit/tests/unit/test_cloudflare_script.py` fails 4 tests with the
  tree's date (2026-12-04; fixed 2026-12-03 timestamps in the sweep's fixtures) — untouched by this work.

## Not in this plan

- Name chips, previews or unfurls; markup in messages; sharing permissions; several channels or a
  thread at once — *Not in this issue*.
- Channels beyond the list's first page (the issue's assumption; the seed has 20).
- Writing the shared message into the channel's cached history (decision 24).

## Left for the human

- The **assumed** rows: 9, 10, 11, 12, 15, 16, 17 (order), 18, 19, 21, 23, 24, 25 — each says what
  changing it costs. Task 7 copies them into D56.

## Self-review

- **Issue coverage:** Req 1 → Tasks 3, 6; 2 → 1 (`shareTargets`), 3, 6; 3 → 1, 3; 4 → 1
  (`shareSend`), 3, 4; 5 → 1, 3; 6 → 3; 7 → 1, 2, 5; 8 → 1, 2; 9 → 1, 2, 4; 10 → 1, 2, 5.
  *Where the rules meet*: channel list ✓ (refused send, Task 3), rename ✓, chips ✓, design access ✓
  (App 404), message link ✓, rows ✓. *Paths*: live, edited, reply (`ChannelView.links`), search and
  Mentions (Task 2), signed out (existing, named), other workspace (App 404), disconnected, refetch
  (Task 3). *Timing*: Send in flight, 5000 ms ack, 5000 ms notice, 2000 ms copy and its restart.
  *Decided already* 1–4 → decisions 1–4.
- **Interfaces with a test:** `segmentBody`, `linkTarget`, `opensRow`, `designLink`,
  `absoluteDesignLink`, `shareTargets`, `shareText`, `shareSend` (Task 1); `SHARE_NOTICE_MS` (Task 3,
  as the literal 5000); `MessageLink` (Task 2); the dialog and actions (Task 3).
- **Known ripple:** four existing tests read a row as an anchor (Task 2, RED); `DesignsPage`'s inline
  `/d/` (Task 6, its tests' `href` unchanged).
