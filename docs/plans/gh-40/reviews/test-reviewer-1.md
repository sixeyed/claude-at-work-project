# Test review — gh-40, round 1: changes_requested

All 42 runnable new tests fail as the plan and report say, the four pure files fail at import by design, and the typecheck and BDD bind checks match. But a correct build that follows the plan's own mechanism (`useMutation`) cannot pass one fake-clock test (the five-second ack), and one clause of Req 3 ("the name is the design's when the dialog opened") is unpinned: a build that seeds the text once and reuses it passes all 24 share tests. Both are small test edits.

## Expectations (written before the tests were opened)

Read: issue, plan, plan review; code as it stands (`MessageText` renders only mention chips; `SearchResult` is a single `<Link>` row; `DesignView` has no Share/Copy buttons; none of `features/links/*`, `designLink.ts`, `share.ts` exist).

- **Parser (`messageSegments`, `rowClick`, `designLink`, `share` test files).** Fails today with `Failed to resolve import` for the whole file — right, since every test needs the module. *Vacuous:* a "no other scheme" test with no positive link in the body; trailing-mark tests that don't check the left-out text is emitted as text after the link; `)` rule tested only one side; backtick tests without a link after the block; row-click tests with a single modifier or all modifiers at once. *Wrong builds:* strip marks once rather than repeatedly; strip `)` always; linkify inside code; allow `javascript:`; match `xhttps://`; swallow a mention token into a URL. `shareTargets`: wrong build lists public non-member channels (needs a `myRole:null` case beside admin/member/private/DM, flipped alone); filter case-sensitive or prefix; chosen not kept. `shareSend`: emits on a disconnected socket (needs `emitted` empty).
- **MessageText / paths.** Fail today with "no role link". *Vacuous:* internal-link test passing via a plain `<a>` (jsdom `MemoryRouter` doesn't move, so asserting `location()` is needed); modified clicks tested without a plain-click positive. *Wrong build:* always `target=_blank`; hand `onClick` that preventDefaults modified clicks; no `rel`.
- **Search / Mentions Req 10.** *Vacuous:* "no `a a`" with no URL in the row; URL click asserted without checking the location didn't go to the message; "elsewhere" click without the URL click pair. *Wrong build:* a row `<div>` whose onClick fires for URL clicks too (needs location asserts); nested anchors. Mentions: seen posted for a URL click.
- **App.links.** A 404 view for a design in another workspace must assert no name on screen.
- **DesignView.share.** Fails today on role "button" name "Share". *Vacuous:* double-send test with one click; timer tests with real timers or a retry-wait near the boundary; notice 4999/5000 pair; restart test where timers coincide; alert checks without text/channel kept; the "other workspace" test seeding a cache key the dialog never reads would pass vacuously unless a positive (`#general` listed) is shown; the disconnected test using a connected socket. *Wrong builds:* send on every Enter; send twice; close on failure; clear text on failure; trim body; notice timer not restarted; Escape closes during in-flight; sends with `threadRootId`.
- **BDD.** Must parse and bind (`--collect-only`, `--generate-missing` prints nothing); steps use page-object testids only; last Then reads Grace's own window (server), with a no-reload marker.

## What ran

- `npm --prefix src/frontend test -- <the 10 new/changed files>`: `designLink`, `share`, `messageSegments`, `rowClick` fail at import (`Failed to resolve import`), every test in each needs the module. Run tests: `DesignView.share` 24/24 red (`Unable to find role "button" name "Share"`/`"Copy link"`), `MessageText` 8 red + 6 green, `ChannelView.links` 4 red, `SearchPage` 3 red + 34 green, `MentionsPage` 1 red + 8 green, `App.links` 2 red + 1 green, `SearchPage.mentions` green. 42 red by running — matches the report.
- `npm --prefix src/frontend run typecheck`: exactly four TS2307 (`./designLink`, `./share`, `./messageSegments`, `./rowClick`). Matches *Types*.
- `uv run pytest tests/bdd --collect-only -q`: 35 collected, incl. `test_share_steps.py::test_grace_opens_the_design_ada_shared_to_a_channel`. `--generate-missing`: prints no stub — every step binds.
- Sketch (`sketch.sh frontend`, throwaway to the plan's interfaces; cleaned):
  - **Correct, links half** (`messageSegments`, `rowClick`, `MessageLink`, `MessageText`, `SearchResult`, `MentionsPage`): 16 files / 183 tests green, including every new links test.
  - **Correct, share half, `useMutation` reading `.error`/`.isPending`** (the plan's Task 6): 22 of 24 `DesignView.share` green. One failure was my sketch's missing `initialFocus` ref (fixed); the other is Finding 1.
  - **Correct, share half, error and pending held in `useState` set from `onError`/`onSettled`**: 24/24 green, `designLink`, `share` green.
  - **Wrong builds**, each one change: trim a single pass → `messageSegments` 2 red; always strip `)` → 1 red; URLs inside code spans linkified → `messageSegments` 2 red and `MessageText` 1 red; scheme allowed after a letter (`xhttps`) → 1 red; internal link a plain `<a>` → `MessageText`, `ChannelView.links`, `App.links` 4 red; search row opens on any click (no `opensRow`) → `SearchPage` 1 red; Mentions row posts seen on any click → 2 red; double-send guard via `isPending` only → in-flight test red (3 emits); Escape closes during flight → in-flight test red; notice timer kept, not restarted → restart test red; Enter alone sends → both Enter tests red. All caught.
  - **Wrong build that passed:** form seeded once at first open and reused on later opens (name captured at first open) → 24/24 green. See Finding 2.
  - Not sketched, reasoned: no `connected` check in `shareSend` — `share.test.ts` asserts `emitted` is empty on an unconnected `FakeSocket` that has a responder, so it fails; the `DesignView` disconnected test likewise (responder present, alert expected).

## Coverage

| Plan test / expectation | Test as written | Outcome |
|---|---|---|
| Task 1 `messageSegments` rows (all 19) | all present, plus `''` → `[]` and default-origin `linkTarget` | present |
| `rowClick` (4) | present, each modifier alone | present |
| `designLink` (3), `share` (10 incl. chosen-not-member) | present | present |
| Task 2 `MessageText` links (6 + ctrl/cmd/middle split into 3) | present | present |
| `ChannelView.links` (4) | present | present |
| `SearchPage` Req 10 (3 + edited existing) | present; "elsewhere" made red by finding the URL link first | present |
| `SearchPage.mentions`, `MentionsPage` (3 rewritten, 2 new) | present | present |
| `App.links` (2) | present; asserts no `Secret plans` anywhere | present |
| Task 3 `DesignView.share` (19 rows) | 24 tests incl. the added "list asked for only when dialog opens" | present; "the name is the design's when the dialog opened" only for the rename *while open* — Finding 2 |
| Task 4 journey | `sharing.feature`, 4 new steps, 4 page-object methods | present; binds |
| Plan-review finding 5 (channel query only when open) | added test | present |

## Findings

### 1. The five-second-ack test can't pass a build that follows the plan's `useMutation` — major
**Where:** `DesignView.share.test.tsx` › "no ack within five seconds…" (`advance(1)` then `alertText()`) · **Checked:** sketch, run.
The plan (Task 6) says the dialog is "a `useMutation` over `shareSend`", and shows the failure through it. With that sketch the test fails with `expected undefined to be 'The server did not confirm…'` at line 367; the fake socket's ack timer does fire (logged), but TanStack's `notifyManager` delivers the observer update through `setTimeout(cb, 0)`, which under fake timers and inside a tick lands at 5001, one millisecond after the `advance(1)` ends. `settle()` (two `advance(0)`) doesn't reach it either; one further `advance(10)` makes the same sketch pass. Held in `useState` from `onError`, the test passes. So the code-writer, doing what the plan says, meets a red test whose cause (a TanStack scheduling detail) is nowhere in the test or the plan. **Fix:** after the `advance(1)` that crosses 5000, advance a few more milliseconds (`await advance(10)`) before reading the alert — the 4999 side already pins that nothing shows early. Comment why. The other 23 pass with `useMutation`.

### 2. "The name is the design's when the dialog opened" isn't pinned on a second open — major
**Where:** `DesignView.share.test.tsx` › "a rename after opening leaves the text alone" · **Checked:** sketch, run.
Req 3 says the text starts as `<name> <link>` with "the name … when the dialog opened", and the plan builds this by mounting the form only while open. The test covers a rename *while open*. A build that captures the name at the first open (module-level or a ref in the always-mounted parent) and re-seeds nothing passes all 24 tests (verified). After someone renames the design and opens Share again, that build shares the old name; the same state-keeping would also show a previous edit and a previous channel choice on reopen. **Fix:** one test: open, close with the Close button (nothing in flight), rename via `setQueryData` as in the existing test, open again → the textarea reads `Renamed <link>`, and no radio is checked. Optionally edit the text before closing, so a kept draft fails too.

## Left for later stages

- **Minor, tests:** Req 10's "clicks elsewhere" uses a plain click on `see`; fine. Decision 21 pins Escape only; Close and backdrop share the same `onClose` guard in the plan, so a build that guards only Escape would pass. Nice to cover with the Close button in the in-flight test.
- **Minor, code-writer:** a code-writer should use `initialFocus` on `Dialog` for **Find a channel** — `Dialog` otherwise focuses its first focusable, the Close button (my first sketch failed the focus assertion for that).
- **Minor, code-writer:** the report's "wrong build" for the same-tick guard is right — a guard on `isPending` alone posts three times (verified); use the ref the plan says.
- **Unverified, for acceptance:** the journey has Grace reading `#general` without joining and receiving the new message live, as the plan's *Corrections* 3 says; it can't run before the code-writer (`scripts/test.sh e2e`).
- **For the code-writer:** the `shareSend` connected check precedes `emitSend`; `SHARE_NOTICE_MS` is only pinned as the literal 5000 through the notice tests.

## Checked and sound

- Every new Vitest test that can run fails today with the new behaviour missing (no link role; no "Share"/"Copy link" button), not a typo or a broken fixture; typecheck shows only the four missing-module errors.
- The four pure files are right to fail at import — every test in each needs the module — and the tests import nothing beyond the plan's interfaces.
- Every test went green against a correct sketch except Finding 1 (and that sketch turned green once the mechanism or the test was adjusted).
- Existing assertions: the six "green by design" tests are the plan's; the three rewritten Mentions click tests and the edited search test keep the same assertions, with the click moved to the body text / the meta link per plan. No assertion removed or loosened.
- Guards have their positive halves (links beside other schemes; code spans followed by a URL; URL click beside the row click; modifiers beside the plain click).
- Clocks: only `setTimeout`/`clearTimeout` faked, set up with real timers first, 4999/5000 and 1999/2000 pairs, restart tests with distinct instants; `vi.waitFor` never runs under fake timers.
- Report matches the tree: 18 files changed, all named by the plan's file map plus the added tests it reports; no production code, config or docs written.
