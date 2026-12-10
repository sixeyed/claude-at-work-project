# A workspace switch lands in the new workspace's #general — implementation plan

> **For agentic workers:** this plan is executed by `scripts/deliver.sh`: the test-writer does every
> RED task, the code-writer every GREEN one. Three project rules override the superpowers skills.
> **Never commit** — every task ends with the worktree dirty. **Red first** — no production code
> until the test-reviewer has approved the failing tests. **Plans live in `docs/plans/`.**

**Goal:** When the active workspace changes under a channel page, the SPA replaces the address with
the new workspace's `#general`, or `/` ("Pick a channel") when it has none — and never shows the old
channel's "No such channel." on the way.

**Architecture:** SPA only. `ChannelRoute` (in `App.tsx`) remembers the workspace its address was
opened in (`useSwitchedAway`, reset on every navigation). When the session's `activeWorkspaceId`
differs, it stops rendering `ChannelView` — so the old channel is never fetched under the new
token — and renders `WorkspaceLanding`, which reads the new workspace's channel list (the sidebar's
own query, `useChannels`) and `<Navigate replace>`s to `landingPath(list)`: `/c/<general's id>` or
`/`. The rule hangs on `activeWorkspaceId`, not the menu, so the wordmark menu, the demo viewer's
switch and a renewal that adopts another workspace all take the same path. `DesignView`'s
`openedIn` (gh-40) is the precedent, one level up.

**Tech Stack:** React 19, react-router 7.18.1, TanStack Query, Vitest + MSW + Testing Library ·
pytest-bdd + Playwright.

**Issue:** `docs/plans/gh-57/00-issue.md` — read it first. This plan argues from it and does not
repeat it.

**Worktree:** `/home/runner/work/claude-at-work-project/caw-gh-57`, branch `feature/gh-57`, from
`main` at `8f894b0`.

## Decisions

Decided by the issue:

| # | Question | Answer |
|---|---|---|
| 1 | Where a switch from a channel page lands | The new workspace's channel named exactly `general`, else `/` — no "first channel", no remembered channel |
| 2 | What triggers it | `activeWorkspaceId` changing while the address is `/c/…` (with or without `?thread=`/`?message=`; a DM is a channel) — never the menu itself |
| 3 | History | The landing replaces the entry |
| 4 | A refused switch | Moves nothing by this rule: sign-out on `main` as today, the old session and channel in demo mode |
| 5 | Other pages and the viewer's first load | Unchanged: `/`, `/mentions`, `/search`, `/settings`, `/d`; `/d/:id` keeps `DesignView`'s move to `/d`; `Home`'s viewer redirect stays |

Taken in this plan — each needs the plan-reviewer's yes or no:

| # | Question | Answer | Why, and the alternative |
|---|---|---|---|
| 6 | Where the rule lives | `ChannelRoute` in `App.tsx`, through `useSwitchedAway` and `WorkspaceLanding` | The parent decides before `ChannelView` renders, so `ChannelView` never runs its `['channel', B, oldId]` query — the 404 cannot exist, not merely be hidden. In `WorkspaceSwitcher.choose()` it would miss Req 5 (renewals, the viewer's switch); in `ChannelView` (as `DesignView` does) the view itself would have to disable its query, its member/thread children and its list invalidation one by one |
| 7 | **assumed** — When the address changes | Once the new list is known (≈t=250 in the issue's timeline), straight from `/c/<A's channel>` to the landing. Until then the address stays and the main pane is empty | The issue's timeline has the address leave in the switch's own render. Going through `/` first would (a) open the phone drawer by `ChatLayout`'s arrival effect (`ChatLayout.tsx:122-124`) even when the landing is `#general`, and (b) remount the shell — `/` and `/c/:channelId` are separate `<Route>` elements (`App.tsx:261-276`) — breaking the guarded `App.narrow.test.tsx:429` "switching workspace … closes it". Req 4 (what the pane shows) is met either way. Cost of changing: a `state` flag on the interim `/` that `ChatLayout` and `Home` read, and two tests |
| 8 | **assumed** — What the main pane shows while the list loads | Nothing (`null`) | Req 4: "what `/` shows while it loads". `/` loads only for the viewer, and then renders `null` (`App.tsx:139`); a signed-in user's `/` does not load at all — it says "Pick a channel" at once, which here would flash before `#general`. Alternative: `Loading…`. Cost: one line and one assertion |
| 9 | **assumed** — A→B→A before B's list arrives | Lands in A's `#general`, not back on the channel left | Req 1 and *Where the rules meet* ("the landing follows the latest workspace"): two changes happened under the address. Once switched away, the address stays "left" until a navigation. Alternative: reopen the old channel (it is valid in A). Cost: one condition in `useSwitchedAway`, one test |
| 10 | What resets "the workspace this address was opened in" | Every navigation (`useLocation().key`), not a change of `channelId` | A navigation is always made in the workspace held at that moment. Keying on `channelId` would loop when a landing's id equals the old one (test fixtures do this: `App.narrow.test.tsx` stubs one list for both workspaces). Checked in the installed router: `replace` and `push` build a new location (`node_modules/react-router/dist/development/chunk-KS7C4IRE.mjs:100-116`) whose key is `createKey()` unless one is passed (`:245`); `<Navigate>` navigates in an effect, after commit (`:7021-7023`) |
| 11 | **assumed** — The new list fails to load | Land on `/` | Nothing written covers it. `/` is Req 3's fallback, and the sidebar shows the list's own error there. Alternative: stay on the empty pane. Cost: one branch, one test |
| 12 | One "find `general`" rule | `landingPath()` in `features/channels/workspaceLanding.ts`, used by `WorkspaceLanding` *and* `Home`'s viewer redirect (`App.tsx:140`) | The same rule computed in two places would drift (exact name vs. case-insensitive). `Home`'s behaviour is unchanged |
| 13 | The register | No new entry, no ADR | A UI rule inside settled D2/D24; recorded in doc 06 §4 *Workspace switching* step 5, as the issue asks |
| 14 | Test helpers | `renderWithProviders` gains `visited()` and `back()` (`src/test/render.tsx`) | `location()` shows only the last location; "lands once", "never via `/`" and "Back goes to the page before" need the sequence and the router's history. A `MemoryRouter` has no browser Back |

Nothing here touches a 🔴 entry. The nearest is **D38** (a renewal that fails with no response
signs the user out) with the uncoordinated cross-tab renewal beside it (doc 06 §4.5): Req 5's path
leans only on a *successful* renewal's `adopt`, and nothing in `session.ts` changes. D24 (🟢) holds:
the "opened in" workspace is component state, the list is TanStack's — nothing enters Zustand.

## Corrections to the issue

- **The timeline's "same render: the address leaves /c/<A's channel>"** — the pane leaves in that
  render; the address leaves when the list is known (decision 7). The old channel is still never
  fetched with B's token, which is what the timeline's last line asks.
- **"The demo's cycle notice … does not change the workspace"** — it can: `restartViewer()` takes a
  *bare* viewer token, which puts a Northwind visitor in CollabHub (doc 06 §4 *Demo mode*;
  `useDemoCycle.ts:50-52`). Then both rules fire; both end on CollabHub's `#general` with the
  notice, which is what the issue wants. The existing `App.cycle.test.tsx`
  `from_northwind_it_lands_on_collabhubs_general` starts on Northwind's `/c/…` and is exactly this
  case; it must stay green and is not rewritten.

## Test approach — recommendation to the test pair

**BDD outside-in, one changed scenario, then Vitest.** This changes a journey the suite already has
— the session's workspace switch (`session.feature:37-45`), which today passes while the user sits on
"No such channel.". The issue asks for that scenario's expectation to include the landing. Update it
first; everything under it is Vitest at `App` level, with one pure unit for the rule.

| Behaviour | Layer | File |
|---|---|---|
| Ada switches from a channel to her own workspace and is asked to pick a channel | **BDD** | `tests/bdd/features/session.feature` (changed scenario) |
| `general` by exact name, else `/` | Vitest unit | `features/channels/workspaceLanding.test.ts` |
| Every *Paths* row: lands, no 404, drawer, thread/anchor dropped, DM, other pages, refused, two switches, renewal, Back | Vitest, real `App` + MSW | `src/App.switch.test.tsx` |
| A renewal that answers in another workspace moves the session (the issue's first assumption) | Vitest unit | `lib/auth/session.test.ts` |

**What no test here covers:** the read marker flushed as the old channel's `MessageList` unmounts —
it goes out with the token that channel was rendered with, as leaving any channel does today; and a
reload in the ~150 ms between the new session and the landing, which would open the old address
under B. Both are read from the code, not tested.

**Baseline**, from `docs/test-report.md`: unit layer 3675 passed (frontend Vitest 1570) at
`db4a549c54a0`; end-to-end 36 passed at `ed847674e56a-dirty`. Expected counts are "N or more".

## Global constraints

- SPA only. No service, route, OpenAPI document, env var, chart or Ingress change (checked: no new
  request path — the landing reads `GET /api/v1/channels`, already called by the sidebar).
- Server state stays in TanStack Query (D24); the landing reads `useChannels(accessToken,
  workspaceId)` — the same key the sidebar holds, so it costs no extra request when cached.
- Vitest queries by role, label and text; `data-testid` only in `tests/bdd` page objects.
- Everything else as CLAUDE.md says.

## File map

| File | Change | Responsibility | Task |
|---|---|---|---|
| `src/frontend/src/test/render.tsx` | modify | `visited()`, `back()` | 1 |
| `src/frontend/src/features/channels/workspaceLanding.test.ts` | create | the rule | 1 |
| `src/frontend/src/App.switch.test.tsx` | create | every path, through the real `App` | 2 |
| `src/frontend/src/lib/auth/session.test.ts` | modify | renewal adopts another workspace | 2 |
| `tests/bdd/features/session.feature` · `steps/test_session_steps.py` · `pages/chat_page.py` | modify ×3 | the journey | 3 |
| `src/frontend/src/features/channels/workspaceLanding.ts` | create | `LANDING_CHANNEL`, `landingPath` | 4 |
| `src/frontend/src/features/channels/WorkspaceLanding.tsx` | create | `useSwitchedAway`, `WorkspaceLanding` | 4 |
| `src/frontend/src/App.tsx` | modify | `ChannelRoute` uses both; `Home` uses `landingPath` | 4 |
| `docs/design/06-frontend-spa.md` | modify | §4 *Workspace switching* step 5 | 5 |

Deliberately unchanged, and expected to stay green: `session.ts` and `WorkspaceSwitcher.tsx` (the
rule keys on the session, not the menu); `ChannelView.tsx`; `ChatLayout.tsx` (its arrival effect
opens the drawer when the landing is `/`); `DesignView.tsx`; `App.narrow.test.tsx:429` (the landing
is `/c/<GENERAL>` there, so the drawer stays closed and the shell is reconciled);
`App.cycle.test.tsx`; `App.designs.test.tsx:257-360`; `App.settings.test.tsx:221,313`;
`ChatLayout.test.tsx` and `ChatLayout.attachments.test.tsx` (they mount `ChatLayout` without
routes). Sweep results: no sibling branch unmerged; no caller of a changed signature.

Paths below are relative to `src/frontend/src/` where shortened.

## How this plan runs

| Phase | Tasks | Who | Ends with |
|---|---|---|---|
| **RED** | 1–3 | test-writer | failing Vitest and the changed scenario, each failing for the reason given; `tsc` clean — **test-reviewer gate** |
| GREEN | 4 | code-writer | Tasks 1–2 pass |
| Finish | 5–6 | code-writer | the record, then verification (the journey's first run) |

One red phase: nothing is generated, so every red test compiles against code that exists.

---

## Task 1: The rule and the harness (RED)

**Files:** `features/channels/workspaceLanding.test.ts` (create), `test/render.tsx` (modify)

**Interfaces** — Task 4 implements, in `features/channels/workspaceLanding.ts`:
- `export const LANDING_CHANNEL = 'general'`
- `export function landingPath(channels: readonly Pick<Channel, 'id' | 'name'>[]): string` —
  `` `/c/${id}` `` of the channel whose `name === 'general'`, else `'/'`. `Channel` from
  `lib/api/messaging`.

| Test | Proves | Expected red |
|---|---|---|
| `lands on the channel named general, not the first` — `[random, general]` | exact match; a "first channel" build fails | `Failed to resolve import "./workspaceLanding"` — the whole file; every test needs it |
| `a near name is not general` — `General`, `general-chat`, `generally` → `'/'` | exact, case-sensitive; fails a `startsWith`/`toLowerCase` build | same |
| `an empty list lands on root` | the fallback | same |

**Harness** — add to what `setUp` returns (so both `renderWithProviders` and
`renderHookWithProviders` have it):
- `visited(): string[]` — `pathname + search` of every location `LocationSpy` saw, in order, the
  initial one included. A replace to the same path is a new location object and is recorded.
- `back(): Promise<void>` — the router's `navigate(-1)` inside `act`, from a spy component beside
  `LocationSpy` that holds `useNavigate()` in a ref.

Existing callers are untouched (additive). `npm --prefix src/frontend run typecheck` stays clean.

- [ ] Leave uncommitted.

## Task 2: Every path, through the real App (RED)

**Files:** `src/App.switch.test.tsx` (create), `lib/auth/session.test.ts` (modify)

**Fixture** (in the file; copy the shape of `App.cycle.test.tsx`'s `aDemoDeploy`, don't import it):
- Workspaces `A` = `WORKSPACE_ID` "Home", `B` "Away", `C` "Empty"; tokens carry `wsp`, read back
  per request by `workspaceOf(request)` as `App.cycle.test.tsx:69-73` does.
- Lists by workspace: A = `[xFiles, aGeneral, aDm]` (`aDm`: `kind: 'dm'`), B = `[bRandom,
  bGeneral]` (`random` first, so "first channel" ≠ `general`), C = `[cNotes]`. Each list can be
  held per workspace, or made to fail (500 Problem) for decision 11.
- `GET /api/v1/channels/:channel_id` — a raw `server.use(http.get(…))` handler (the typed stub can't
  answer a problem): the channel if it is in the **bearer's** workspace list, else a 404
  `{ title: 'Not found', detail: 'No such channel.' }` **and a push onto `misses`**. This is what
  tells "never fetched" from "fetched and hidden".
- Messages per channel: `bGeneral` holds "welcome to Away", `aGeneral` "welcome home", `xFiles` a
  root with one reply (`?thread=`), everything else empty. Members, preferences, thread stubs as
  `App.narrow.test.tsx:113-141` does.
- `POST /auth/switch-workspace` answers `pair(body.workspaceId)`; `Refused` where a test says so.
  `/auth/refresh` per test.
- Each test imports a fresh `App` and `session` after `vi.resetModules()` (`App.settings.test.tsx`).
  Real clocks; wait with a real-time `until` (`App.cycle.test.tsx:151-157`). "Never shown" is a
  `MutationObserver` watch for `No such channel.` over the whole test (`watchFor`,
  `App.cycle.test.tsx:162-170`), checked after the positive landing.
- Switch through the wordmark menu (`button` named for the workspace, then `menuitemradio`) where
  the test is about the user; through `act(() => session.changeWorkspace(id))` where it races.

| Test | Path / requirement | Expected red (today the address stays and `ChannelView` refetches) |
|---|---|---|
| `a switch on a channel lands in the new workspace's general` — at 1024: `/c/xFiles` → Away | Req 1, 2, 4; row 1 | `never happened: lands on /c/bGeneral`; and the watch saw "No such channel." |
| — asserts: path `/c/bGeneral`, `search === ''`, "welcome to Away" shown, `misses` empty, watch never saw the 404, and `visited()` ends `[…, '/c/xFiles', '/c/bGeneral']` with no `'/'` between (decision 7) | | |
| `a switch to a workspace with no general lands on Pick a channel` → Empty | Req 3; row 2 | timeout on path `/` |
| — asserts `/`, "Pick a channel, or create one.", `misses` empty, no 404 seen | | |
| `at phone width, no general: the drawer opens on Pick a channel` — 390, drawer opened, menu → Empty | Req 3; row 2 | path stays `/c/xFiles`; no dialog **Sidebar** |
| `at phone width, a general: the drawer stays closed` — 390 → Away | the other side of the drawer rule; decision 7 | timeout on `/c/bGeneral` |
| — asserts the landing, no dialog **Sidebar** at the end *and* a watch for it never fired after the menu closed it, `visited()` has no `'/'` | | |
| `a thread or a message anchor is dropped` — `it.each` over `?thread=<root>` and `?message=<root>` | Req 2; row 3 | timeout on `/c/bGeneral` |
| — asserts `search === ''` and no complementary **Thread** | | |
| `a DM is left like any channel` — `/c/aDm` → Away | row 4 | timeout |
| `the old channel is never fetched, even while the new list loads` — hold B's list, switch | Req 4; decision 8 | the alert "No such channel." appears |
| — while held, after the menu names "Away": no `alert`, no heading `x-files`, no "Pick a channel" text, `misses` empty, path still `/c/xFiles`. Release: lands `/c/bGeneral` | | |
| `other pages stay put` — `it.each` over `/`, `/mentions`, `/search`, `/settings` | Req 6; row 5 | **green at red, by design** — fails a build that lands from any page |
| — positive in each: the switcher names "Away" and B's sidebar list shows `random`; then `settle()` and the path is unchanged | | |
| `a refused switch signs out from where the user was` — switch-workspace refused 404 | Req 7; row 7 (`main`) | **green at red, by design** — ends `/sign-in` with `location().state.from === '/c/xFiles'`; fails a build that moved the address before the sign-out |
| `in demo, a refused switch keeps the channel, and the next one lands` — viewer `Refused(403)` for Northwind once, then accepted | Req 7, 8; rows 7 and the viewer | first half green; second half times out on `/c/nwGeneral` |
| — first half: after the viewer request is recorded and settled, path `/c/general`, heading `general`, `visited()` unchanged | | |
| `the demo viewer's switch lands in Northwind's general` — demo, `/` → `/c/general`, menu → Northwind Studio | Req 5, 8 | `/c/general` 404s under Northwind's token: alert shown, no landing |
| `two quick switches land in the last: empty, then general` — hold C's list; switch to C; switch to B; land; *then* release C | *Where the rules meet* 2; row 8 | timeout on `/c/bGeneral` |
| — asserts `/c/bGeneral`, and after release + `settle()`, still there and `visited()` has no `'/'` | | |
| `two quick switches land in the last: general, then empty` — hold B's list; B then C; land `/`; release B | the other order | timeout on `/` |
| — after release + `settle()`: still `/`, `visited()` has no `/c/bGeneral` | | |
| `away and back before the list loads lands in the first workspace's general` — hold B's list; A→B→A | decision 9 | timeout on `/c/aGeneral` (today it shows `x-files` again, under A) |
| `a renewal that comes back in another workspace lands too` — refresh now answers `pair(B)`; `act(() => session.restore())` | Req 5; row 9 | timeout on `/c/bGeneral` |
| `a switch during a renewal lands once, when the switch is adopted` — hold `/auth/refresh`; start `session.restore()`; choose Away; release the refresh with `pair(A)` | *Where the rules meet* 1 | timeout |
| — asserts `visited()` after the start is exactly `['/c/xFiles', '/c/bGeneral']`; fails a build that lands on any adopt (it would visit `/c/aGeneral`) | | |
| `Back after a landing goes to the page before the channel` — start `/`, click link `x-files` (a push), switch to Away, land, `await back()` | row 10; decision 3 | timeout on `/c/bGeneral`; a push-landing build fails at `back()` → `/c/xFiles` |
| `a list that fails lands on Pick a channel` — B's list answers 500 | decision 11 | timeout on `/` |

`session.test.ts`, in `describe('renewal')`:

| Test | Proves | Expected red |
|---|---|---|
| `a renewal answered in another workspace moves the session there` — restore in HOME; refresh now answers `pair(AWAY)`; `restore()` again | the issue's first assumption: `adopt` takes `wsp` from the renewal | **green at red, by design** — it confirms what Req 5 leans on; fails a `session.ts` that kept the old workspace on renewal |

- [ ] Run `npm --prefix src/frontend test -- src/App.switch.test.tsx src/lib/auth/session.test.ts src/features/channels/workspaceLanding.test.ts`
  and record each failure in the red report; then the typecheck.
- [ ] Leave uncommitted.

## Task 3: The journey (RED)

**Files:** `tests/bdd/features/session.feature`, `tests/bdd/steps/test_session_steps.py`,
`tests/bdd/pages/chat_page.py`

The changed scenario, in full (one line added after the first `Then`):

```gherkin
  Scenario: Ada switches workspace and leaves the demo channels behind
    Given Ada is signed in
    And Ada has created a public channel named "general"
    When Ada switches to the "ada's Workspace" workspace
    Then Ada sees the "ada's Workspace" workspace
    And Ada is asked to pick a channel
    And "general" is not in Ada's channel list
    When Ada reloads CollabHub
    Then Ada sees the "ada's Workspace" workspace
    And "general" is not in Ada's channel list
```

- Creating `general` leaves Ada in it (`channels.feature`'s "creates a public channel and lands in
  it"), so the switch starts on a channel page. Ada's own workspace has no channels: the suite
  truncates the messaging tables before every scenario.
- New phrase (list it in the red report): **`Then Ada is asked to pick a channel`**, in
  `test_session_steps.py` beside `Ada is asked to sign in`, asserting
  `ada.is_asking_to_pick_a_channel()`.
- `ChatPage.is_asking_to_pick_a_channel() -> bool` — retrying: `no-channel-selected` visible
  (`App.tsx:146`, exists) **and** `channel-error` count 0 **and** the URL path is `/`. The selectors
  live only here.
- Expected red: the step returns False — the page stays on `/c/<general's id>` showing
  `channel-error`. It cannot run before the code-writer; prove it binds with
  `uv run pytest tests/bdd --generate-missing --feature tests/bdd/features` (prints nothing) and
  `--collect-only -q`.
- [ ] Leave uncommitted.

## Task 4: The landing (GREEN)

**Files:** `features/channels/workspaceLanding.ts`, `features/channels/WorkspaceLanding.tsx`,
`App.tsx`

**Interfaces**, in `features/channels/WorkspaceLanding.tsx`:
- `export function useSwitchedAway(workspaceId: string | null): boolean` — true once the active
  workspace has differed from the one held when the current location was entered; stays true
  until the next navigation (decisions 9, 10).
- `export function WorkspaceLanding({ accessToken, workspaceId }: { accessToken: string;
  workspaceId: string | null }): JSX.Element | null` — `useChannels(accessToken, workspaceId)`;
  pending → `null`; error → `<Navigate to="/" replace />`; data → `<Navigate
  to={landingPath(data)} replace />`.

```tsx
// useSwitchedAway — derived state, set during render (the pattern ChatLayout.tsx:79 uses).
const { key } = useLocation()
const [entered, setEntered] = useState({ key, workspaceId, left: false })
if (entered.key !== key) { setEntered({ key, workspaceId, left: false }); return false }
// Sticky: A→B→A before the list arrives is still a switch (decision 9).
if (!entered.left && entered.workspaceId !== workspaceId) { setEntered({ ...entered, left: true }); return true }
return entered.left
```

- [ ] `workspaceLanding.ts` to Task 1's interface. Task 1 passes: 3 passed.
- [ ] `ChannelRoute` (`App.tsx:156-168`): call `useSwitchedAway(session?.activeWorkspaceId ??
  null)` before the signed-in check (hooks first); when true render `WorkspaceLanding` with the
  session's token and workspace, else `ChannelView` as now. `ChannelView` is never rendered with the
  new workspace, so its detail query, `MessageList`, `ThreadPanel` and `MemberPanel` never ask.
- [ ] `Home` (`App.tsx:134-142`): `landingPath(channels.data ?? [])` instead of its own `find`;
  `'/'` renders `NoChannelSelected` (never a `<Navigate to="/">` onto itself). `App.demo.test.tsx`
  stays green.
- [ ] Task 2 passes; `App.narrow`, `App.cycle`, `App.demo`, `App.designs`, `App.settings` stay
  green; typecheck clean.
- [ ] Leave uncommitted.

## Task 5: The record

- [ ] Doc 06 §4 *Workspace switching*: a **step 5** — where a switch from a channel page lands
  (`#general` by exact name else `/`, by replace; keyed on the active workspace so renewals and the
  viewer's switch count; the old channel is never fetched under the new token; the address waits
  for the list with an empty pane; a refused switch moves nothing; other pages stay; `/d/:id` →
  `/d` as before). Name `landingPath` as the one rule `Home` shares.
- [ ] Sweep: `grep -rn "navigates nowhere\|No such channel" docs/design src/frontend/src --include=*.md --include=*.ts --include=*.tsx`
  for text saying a switch leaves the user on the old channel; fix only what does.
- [ ] Leave uncommitted.

## Task 6: Verification

- [ ] `scripts/test.sh lint unit`, then `scripts/test.sh e2e` (the whole layer once — it is the
  changed scenario's first run; `-- -k switches` only to iterate on a failure). No `integration`:
  no service code, SQL or stream changes. Counts at or above the baseline.
- [ ] `python3 .claude/hooks/checks/conventions.py $(git diff --name-only HEAD)` and
  `.claude/hooks/security.sh`.
- [ ] **First real run**, `docker compose up -d --build`, as the issue's acceptance: (1) Ada on the
  shared `general` switches to "ada's Workspace" → `/`, "Pick a channel"; (2) Grace on `notes` in
  her own switches to the shared one → its `general` with messages; (3) at 390×844 with a thread
  open → drawer open, no `?thread=`; (4) Back after (2). Fix anything found with a test, and record
  it below.
- [ ] Fill in *Found while building*. Leave the worktree dirty and report.

## Found while building

- **File split (no test).** The plan put `useSwitchedAway` and `WorkspaceLanding` in
  `features/channels/WorkspaceLanding.tsx`. That path differs from `workspaceLanding.ts` only by case
  (breaks a checkout on macOS), and a hook beside a component trips `react-refresh/only-export-components`.
  Built as `useSwitchedAway.ts` (hook) and `SwitchLanding.tsx` (the `WorkspaceLanding` component, same name
  and props). Pinned by every `App.switch.test.tsx` test.
- **`JSX.Element`** return type left inferred (plan review finding 1).
- The scenario vocabulary (`docs/plans/ch06/gherkin/00-scenario-vocabulary.md`) was not updated with
  `Ada is asked to pick a channel`: it is a closed ch06 plan document, not this delivery's record.

## Not in this plan

- Links to a channel, message or design in another workspace (stay not-found).
- Remembering the last channel per workspace; a default `#general` per workspace.
- Paging the channel list past its first page to find `general` (the issue's second assumption).

## Self-review

- **Requirements:** Req 1 → Task 4 `ChannelRoute`; tests "lands in general", "thread or anchor",
  "DM", "Back". Req 2 → `landingPath` (Task 1 unit) and "thread or anchor" (`search === ''`), "lands
  in general" (B's message shown: newest, fresh `MessageList`). Req 3 → "no general", both phone
  tests. Req 4 → "never fetched while the list loads", and every landing test's `misses`/watch. Req
  5 → "renewal … lands too", "demo viewer's switch", menu tests. Req 6 → "other pages stay put";
  `/d/:id` by `App.designs.test.tsx:257-360` (unchanged). Req 7 → "refused … signs out", "in demo, a
  refused switch". Req 8 → "demo viewer's switch"; `Home` by `App.demo.test.tsx` (unchanged).
- **Where the rules meet:** renewal in flight → "a switch during a renewal lands once"; two switches
  → both orders; cycle notice → `App.cycle.test.tsx` `from_northwind_…` (Corrections); unread
  divider → nothing new marks read (*What no test covers*).
- **Paths:** rows 1–10 each named in Task 2's table; row 9 also by the `session.test.ts` assumption
  test; the BDD scenario covers row 2 in a real browser.
- **Decided already:** exact name, no first/remembered channel → `a near name…`, `…not the first`;
  only channel pages, keyed on the workspace → "other pages", "renewal"; replace → "Back".
- **Interfaces:** `landingPath` → Task 1; `useSwitchedAway` → "away and back", "two quick switches",
  and `App.narrow.test.tsx:429` (same-id landing); `WorkspaceLanding` → every landing test and "a
  list that fails"; `visited`/`back` → used by four tests.
- **Expected reds** are worked from today's code: `ChannelRoute` renders `ChannelView`, whose detail
  key carries the workspace (`ChannelView.tsx:104-108`), so a switch refetches the old id under the
  new token and renders `channel-error` (`:125-131`); nothing navigates. Only `workspaceLanding.test.ts`
  is a load failure, and every test in it needs the module.
- **Write scope:** Tasks 1–3 are tests and test helpers (test-writer); 4–6 are `src/` and docs
  (code-writer). No existing test is changed except by addition.
