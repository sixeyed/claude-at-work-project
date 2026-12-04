# Red tests — gh-40, round 1

BDD outside-in as the plan says: one journey (`sharing.feature`) over Vitest at every lower layer. 42 Vitest tests fail
as planned by running, plus 4 files that fail to load (`messageSegments`, `rowClick`, `designLink`, `share` — every test in
each needs the missing module). Six tests are green by design (below). The journey cannot run here; it parses and every step binds.

## Baseline
Run before any change (5 existing files, 49 tests, all passed):

| File | Before | After |
|---|---|---|
| `features/mentions/MessageText.test.tsx` | 6 pass | 6 pass + 8 new, all red |
| `features/mentions/MentionsPage.test.tsx` | 7 pass | 8 pass (7 old, one new green by design) + 1 new red |
| `features/search/SearchPage.test.tsx` | 34 pass | 34 pass (one edited, still green) + 3 new, all red |
| `features/search/SearchPage.mentions.test.tsx` | 1 pass | 1 pass (edited, green by design) |
| `App.links.test.tsx` | 1 pass | 1 pass + 2 new, both red |

Typecheck at baseline was clean.

## Tests
Red lines are the first line of the failure, copied from the run. `Plan red` is the plan's expectation.

| File · test | Layer | Task | Observed red | Match |
|---|---|---|---|---|
| `links/messageSegments.test.ts` (every `segmentBody` and `linkTarget` test) | Vitest pure | 1 | `Failed to resolve import "./messageSegments"` | yes, load failure, every test needs it |
| `links/rowClick.test.ts` (4) | Vitest pure | 1 | `Failed to resolve import "./rowClick"` | yes |
| `canvas/designLink.test.ts` (3) | Vitest pure | 1 | `Failed to resolve import "./designLink"` | yes |
| `canvas/share.test.ts` (10) | Vitest pure | 1 | `Failed to resolve import "./share"` | yes |
| `MessageText.test.tsx` · `links` ×8 (a URL is a link…; another origin; this origin's link; ctrl/cmd/middle ×3; chip beside link; backticks and other schemes) | Vitest | 2 | `Unable to find an accessible element with the role "link" and name "https://example.com/docs"` (the chip test: `…the role "link"`) | yes |
| `ChannelView.links.test.tsx` ×4 | Vitest | 2 | `Unable to find an accessible element with the role "link" and name "https://example.com/live"`; edit: `Unable to find role="link" and name "https://example.com/doc"`; thread: `…name "https://example.com/reply"`; message link: `Unable to find role="link" and name "http://localhost:3000/c/channel-other?message=…"` | yes |
| `SearchPage.test.tsx` · `URLs in a result` ×3 | Vitest | 2 | `Unable to find an accessible element with the role "link" and name "http://localhost:3000/d/0199a000-…d1"` (the click test: name `"https://example.com"`) | yes |
| `MentionsPage.test.tsx` · `a URL in a Mentions row opens its own target and posts no seen` | Vitest | 2 | `Unable to find role="link" and name "http://localhost:3000/d/0199…d1"` | yes |
| `App.links.test.tsx` · design link opens the design; link to another workspace's design | Vitest | 2 | `Unable to find role="link" and name "http://localhost:3000/d/0199a000-…a1"` | yes |
| `DesignView.share.test.tsx` ×24 | Vitest | 3 | 21 × `Unable to find role="button" and name "Share"`; 3 Copy link tests × `Unable to find role="button" and name "Copy link"` | yes |
| `sharing.feature` ×1 | BDD | 4 | cannot run — see BDD | — |

**Green by design (6), each the plan's own):** `SearchPage.test.tsx` "links each result to its message in its channel"
(edited to name `/#general/`; today the row's single anchor has that name) and `SearchPage.mentions.test.tsx` (reads the
`listitem`); in `MentionsPage.test.tsx` the three click tests now click the body text (today the click bubbles to the row's
anchor) and the new "the row's message link posts seen and opens the message". These pin decision 14's structure for GREEN and
must stay green after it. The plan's `entries()` rewrite (listitems of the list named "Mentions") is in place.
Existing `App.links` test is unchanged and green.

## Types
`npm --prefix src/frontend run typecheck` prints exactly four errors, each a missing module the tests import:
`./designLink`, `./share` (in `features/canvas/`), `./messageSegments`, `./rowClick` (in `features/links/`) — TS2307. Nothing else.
The tests import no export beyond the plan's interfaces: `segmentBody`, `linkTarget`, `opensRow`, `RowClick`, `designLink`,
`absoluteDesignLink`, `shareTargets`, `shareText`, `shareSend`. `SHARE_NOTICE_MS` is asserted as the literal 5000 only.

## BDD
- `uv run pytest tests/bdd --collect-only -q` → 35 tests collected, including `test_share_steps.py::test_grace_opens_the_design_ada_shared_to_a_channel`.
- `uv run pytest tests/bdd --generate-missing --feature tests/bdd/features` prints no stub: every step binds.
- Expected red, run against the old SPA: the scenario gets through `Given Ada is signed in … Ada renames the design to "Share check"`
  and stops at `When Ada shares the design to "general"` — `ChatPage.share_design_to` presses `design-share`, which does not exist, and
  times out. After GREEN, `has_share_notice` needs `share-notice` to read exactly `Shared to #general`; `open_link_in` needs
  `message-text-link` inside the message item; the last step needs the design title and `window.__noReload` still set.
- New page-object methods (testids only): `share_design_to`, `has_share_notice`, `open_link_in`, `stayed_in_page`.

## Departures from the plan
- **Added:** `DesignView.share.test.tsx` · `the channel list is asked for only when the dialog opens` — the plan reviewer's finding 5:
  no existing `DesignView*` / `DesignEditor*` test stubs `GET /channels` and an unstubbed request fails, so the query must not run
  in the always-mounted `DesignShareActions`. Wrong build it fails: `useChannels` called at the header. Red as the rest: `Unable to find role="button" and name "Share"`.
- **Added:** `MessageText` `a mention chip and a link side by side` is the plan's; `linkTarget … read from the window when none is given` and `segmentBody('')` → `[]` are small additions to pin the default origin and the empty body.
- **Added to `share.test.ts`:** a chosen channel I am not a member of is not listed either (decision 17 and 19 together).
- **Enter test is `it.each(['Control','Meta'])`** rather than a second render: same assertions, one render each.
- **`SearchPage.test.tsx` "clicking elsewhere on a result opens the message"** first finds the URL link and asserts the clicked text is not inside it, so it is red as plan finding 4 asked, rather than green by design.
- **`ChannelView.links.test.tsx`** builds the live-message tests under the real `ChatLayout` shell (needs `join_channel` answered `{ok: true}` and `serverConnect()`); the message-link test holds the other channel's history so the jump has not yet removed `?message=`.
- The `App.links.test.tsx` file now also resets the sockets after each test and imports `./test/socket` the way `App.designs.test.tsx` does.
- No test dropped; no layer changed. The plan's `no ?thread` thread check for Req 4 is `toStrictEqual({channelId, body})`.
- **Not provable at red:** every `DesignView.share` test fails on its first query, so its fake-clock and in-flight scaffolding (e.g. `settle()`, same-tick `act` of two clicks and a Ctrl+Enter) has not run against a real build. The test-reviewer's sketch should exercise those; if a timing helper misbehaves under the fake clock the fault is mine to fix.

## Picked up from earlier reviews
Plan review round 1, *Left for later stages*:
- Finding 4 (SearchPage third test green at red) → made red by finding the URL link first (above).
- Finding 5 (where the channel query lives) → the added test above; the code-writer must call `useChannels` only inside the open dialog.
- "App.links 404 test: build as `GET /documents/<id>` → 404" → done: Canvas answers per workspace from the token's `wsp` claim, the design is only in Away's list, so the home token's fetch is a real 404; asserts the not-found text and that `Secret plans` is nowhere on screen.
- Findings 1–3 and 6 concern what the code-writer records; findings 2 (public channel removal still posts) is the acceptance-reviewer's. No test written for either.

## For the code-writer
- `MessageLink` renders `data-testid="message-text-link"` (BDD only). Vitest queries role/name: the link's accessible name is the URL as written.
- Rows: the search/Mentions row element keeps `data-testid` and is **not** an anchor; the meta line is the anchor and its name starts with the channel (`/#general/`, `/general/`). A row's text click goes through `opensRow`; the meta link and the row both call `markSeen` once only (the test asserts exactly one post).
- A URL click in a Mentions row posts no seen (the test waits 50 ms after navigation before asserting none).
- Share dialog: the form is mounted only while open and seeded once; the textarea is labelled **Message**, the filter **Find a channel** (initial focus), radios in a `radiogroup` named **Channels**, accessible names `#general` / the partner's name; Send is a button named **Send**; failures `role="alert"`; notices `role="status"` (the tests find them by their text, so other statuses on the page are fine).
- Notices: "Shared to #general" with a link named `#general` to `/c/<id>?message=<id>`; "Copied"; "Couldn't copy the link." (straight apostrophe). Timers via `setTimeout`/`clearTimeout` only, restarted by a repeat.
- Same-tick guard: the in-flight test fires two native `click()`s and a Ctrl+Enter `keydown` inside one `act`, before React re-renders; it needs a ref flag set before `mutate`.
- Empty filter result text: `No channels match.`
- The ack-timeout test uses the fake socket's `timeout().emit`; `shareSend` must go through `emitSend` so the 5000 ms and its wording come from there.
- The textarea text is sent untrimmed and un-encoded (the directory in that test has a member named `rui`).

## Review responses
Round 2 (`DesignView.share.test.tsx` only; now 25 tests, all red with `Unable to find role="button" and name "Share"`/`"Copy link"`; typecheck still exactly the four TS2307):
1. **Fixed.** The five-second-ack test advances a further 10 ms after the `advance(1)` that crosses 5000, with a comment on TanStack's `setTimeout(0)` delivery. The 4999 side still pins nothing shows early.
2. **Fixed.** New test `opening again after a rename starts afresh`: open, choose `#general`, edit the text, Close, rename via `setQueryData`, open again → text is `Renamed <link>`, no radio checked (`#general` and `Grace Hopper`). Wrong builds it fails: name captured at first open; a kept draft; a kept channel choice.
- Minor (Close/backdrop guard): **fixed for Close** — the in-flight test now clicks Close while in flight and expects the dialog to stay (a build guarding only Escape fails). Backdrop not covered.
- Minor code-writer notes (`initialFocus`, ref guard, connected check before `emitSend`) are already in *For the code-writer* / reviewer's list; no test change.
- Not run against a correct build here (no code exists); the reviewer's sketch confirmed the first fix's mechanism.

Round 3 — `code-reviewer-sendback-3.md` (finding 1: same-origin URL whose path starts `//` or `/\`). Code now exists; the new tests fail against it:
- **`messageSegments.test.ts`** · `linkTarget` · `this origin with <a doubled slash | a slash and a backslash> path is external, kept as written` (2). Red against the built code: `expected { kind: 'internal', …(1) } to deeply equal { kind: 'external', …(1) }` (received `to: '//evil.example/x'`). Positive kept green: `this origin with an ordinary path is still internal` (`/d/a`).
- **`MessageText.test.tsx`** · `links` · `this origin's URL whose path is <//evil.example/x | /\evil.example/x> opens in a new tab and never leaves the app in place` (2). Red: `expect(element).toHaveAttribute("target", "_blank") … Received: null`. It also asserts `rel="noopener noreferrer"` and that `new URL(href, window.location.href).origin` is `window.location.origin`. The existing "this origin's link is a path" test is the positive. Wrong build each fails: today's `linkTarget` (internal `to` → router treats it as absolute); a build that collapses the slashes and routes in place (no `target`); an external link whose `href` is rewritten to the bare `//evil…`.
- Run: both files, 48 tests, 4 fail as above, 44 pass (the 4 new red, nothing else changed).
- **Plan decision row (assumed)**: the plan needs it — *a same-origin URL whose parsed path starts `//` opens as an external link: new tab, `rel="noopener noreferrer"`, `href` as written; every other same-origin URL routes as now.* I may not edit the plan; the plan-writer adds it. The code-writer's fix: in `linkTarget`, return `{ kind: 'external', href: url }` when `parsed.pathname.startsWith('//')`.
- Findings 2 and 3 of `code-reviewer-1.md` are the code-writer's; no test.
