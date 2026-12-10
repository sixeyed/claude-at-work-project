# Plan review — gh-57, round 1: approved

Approved. Every requirement, *Decided already* item, path row and *Where the rules meet* case
has a task and a named test. The three places where the plan departs from the issue's wording
are each a decision row marked **assumed** or a *Corrections* entry, and each holds up: the
timeline's "address leaves in the same render" (decision 7), the empty pane while loading
(decision 8), and the demo cycle that does change the workspace. The only findings are three
minor ones.

## Expectations

Written from the issue, doc 06 §4, `session.ts`, `App.tsx` (`Home`), `ChatLayout.tsx`,
`ChannelView.tsx`, `DesignView.tsx`, `WorkspaceSwitcher.tsx`, `useChannels.ts`,
`useDemoCycle.ts` and `session.feature`, before the plan was opened.

**Decisions**

- E1. Where does the rule live? It has to outlive the route it moves off (`ChannelRoute`
  unmounts on the first navigation), so: `ChatLayout`, `App`, or a hook beside `Home`? And does
  it key on the URL being `/c/…` at the moment `activeWorkspaceId` changes?
- E2. "Changes": what is the previous value at first load (`loading` → `signedIn` on a `/c/…`
  deep link must not fire), after a sign-out and sign-in again, and when a renewal re-adopts the
  same workspace (must not fire)?
- E3. Req 4 / *Timing*: "the address leaves /c/… in the same render; the main pane shows / while
  loading". Does the plan navigate to `/` at once and then replace again with `/c/<general>`
  (two replaces), or hold the old path and render the loading pane over it? Which one is "what /
  shows while it loads" for a signed-in user — `Home` shows "Pick a channel" at once, without
  waiting for the list, so the pane flashes "Pick a channel" before `#general`?
- E4. Phone: arriving at `/` opens the drawer (`ChatLayout`'s effect on `pathname`). If the
  landing passes through `/` on its way to `#general`, does the drawer open over B's
  `#general`? Req 3 wants the drawer only when there is no `general`. And
  `WorkspaceSwitcher.choose()` closes it synchronously via `onNavigate` before the adopt.
- E5. Does the old channel id get fetched with B's token at all (the *Timing* line says "fetched
  … and its 404 shown"), or only never shown? `DesignView` disables its query; `ChannelView`'s
  query re-keys to `['channel', B, oldId]` in the very render the session changes, before any
  effect can navigate.
- E6. A pending landing vs the user moving first: after the switch, before B's list arrives, the
  user clicks a B channel or goes to `/mentions`. Does the late list still drag them to
  `#general`?
- E7. B's channel list fails (error, not empty) — where does the user end?
- E8. "named exactly `general`": a DM, an archived channel, case (`General`)? Taken from
  `useChannels`' first page (assumption 2).
- E9. Viewer path: does the landing reuse `Home`'s own redirect for a viewer, and is gh-50's
  first-load redirect left byte-for-byte unchanged (Req 8)?

**Conflicts**

- C1. *Where the rules meet* says the demo cycle restart "does not change the workspace". The
  code says otherwise: `restartViewer` asks a **bare** viewer token, which lands in `CollabHub`
  "whichever workspace the visitor had switched to" (`session.ts` 341–360, doc 06 §4). A
  visitor in Northwind on a `/c/…` page has `activeWorkspaceId` change under it, so Req 5 fires.
  Does the plan correct the issue, and say what happens when the landing and `useDemoCycle`'s
  `navigate('/')` race (and `resetQueries` refetching the list mid-landing)?
- C2. Req 4 ("shows what / shows while it loads") against Req 3/*paths* table (drawer only when
  there is no `general`) and the *Timing* ("same render: the address leaves /c/"). See E3/E4.
- C3. Req 1 "replaces the address … with a page in the new workspace, as Req 2 and 3 say" (one
  replace) against *Timing* (leave at once, then replace again).

**Tests**

- T1. App-level Vitest per the issue's list: lands in B's `general`; no `general` → "Pick a
  channel" + drawer at phone width; old id under B answers 404 and "No such channel." never
  appears (asserted across the interval, not only at the end); `?thread=` / `?message=` dropped;
  `/mentions` and `/settings` stay (each guard with a positive in the same test — a switch that
  does move from `/c/…`); refused switch leaves the address (main signs out; demo keeps the
  channel); two quick switches with the first list held and answered late; a renewal that
  adopts another workspace lands (and one that keeps it does not move); demo viewer → Northwind
  `general`.
- T2. A test that the landing used `replace` (history length / back), and one that a `/c/…`
  deep link at first load is not moved.
- T3. With `general` at phone width: is the drawer closed (E4)?
- T4. The `session.feature` switch scenario ends on server state: the address is `/` and "Pick a
  channel" after the switch, and the reload step already there.
- T5. A `/d/:id` row stays with `DesignView` (Req 6).

**Risks**

- R1. The first render after adopt re-keys `ChannelView`'s query: the 404 can arrive and render
  before a passive effect navigates (E5).
- R2. Two writers of the address: the landing and `useDemoCycle`'s `navigate('/')`, and gh-50's
  `Home` `<Navigate>` for a viewer; each pair in either order.
- R3. State captured once: the "previous workspace" ref — when is it captured, does it survive
  `ChatLayout` remounting (sign-out unmounts it)?
- R4. A late list for an earlier workspace (keyed queries mean B's list can resolve after the
  session is on C).
- R5. Req 5 relies on `renew` → `adopt` changing `activeWorkspaceId` (assumption 1) — a test
  must confirm it, not the plan's reading.

## Coverage

| Issue item or expectation | Plan | Outcome |
|---|---|---|
| Req 1 — a switch leaves a channel page, by `replace`, `?thread=`/`?message=` too | Task 4 `ChannelRoute`; tests "lands in general", "thread or anchor" (`it.each`), "DM", "Back" | covered |
| Req 2 — exactly `general`, from the new list, newest, no thread/anchor | `landingPath` unit (`[random, general]`, near names); "lands" asserts `search === ''` and B's message | covered |
| Req 3 — no `general` → `/`, Pick a channel, drawer on a phone | "no general"; "phone, no general: drawer opens" | covered |
| Req 4 — "No such channel." never, not even for a moment; the pane while loading | "never fetched, even while the list loads" (held list, `misses`, `MutationObserver` watch); decision 8 (`null`) | covered; reading settled (decision 8, assumed) |
| Req 5 — any change: menu, demo viewer, renewal in another workspace | "renewal … lands too", "demo viewer's switch", `session.test.ts` assumption test | covered |
| Req 6 — other pages stay; `/d/:id` keeps its own move | "other pages stay put" with a positive in each; `App.designs.test.tsx:257-360` unchanged | covered |
| Req 7 — refused switch moves nothing (main: sign-out; demo: stays) | two tests, both orders of the demo case | covered |
| Req 8 — the viewer lands by the same rule; `Home` redirect unchanged | "demo viewer's switch"; `Home` shares `landingPath` (decision 12), `App.demo` stays green | covered |
| Meet 1 — switch during a renewal lands once, on the switch's adopt | "a switch during a renewal lands once" (exact `visited()`) | covered |
| Meet 2 — two switches, latest wins, late list doesn't navigate | both orders, late list released after the landing | covered |
| Meet 3 — cycle notice "does not change the workspace" vs `restartViewer`'s bare token (C1) | *Corrections* entry; `App.cycle.test.tsx:364` stays green | settled — issue corrected, verified |
| Meet 4 — unread divider | nothing new marks read; *What no test covers* | settled |
| Paths rows 1–10 | each named in Task 2 | covered |
| Decided already — exact name, no first/remembered | decisions 1, 12; unit tests | covered |
| Decided already — keys on the workspace, not the menu | decision 2; renewal and viewer tests | covered |
| Decided already — replace | decision 3; "Back" test | covered |
| Tests section (Vitest list + `session.feature`) | Tasks 2, 3 — every item in the list present | covered |
| Record — doc 06 §4 step 5 | Task 5 | covered |
| Not in this issue | *Not in this plan* | covered |
| E1 where the rule lives | decision 6 (`ChannelRoute`) | settled |
| E2 first load / same-workspace renewal | `ChannelRoute` mounts only once signed in; "switch during a renewal" pins that an A→A adopt doesn't move | settled |
| E3 / C2 / C3 timeline vs one replace | decision 7 (assumed) + *Corrections*; address waits for the list | settled |
| E4 drawer when `general` exists | decision 7; "phone, a general: drawer stays closed" | settled |
| E5 old id fetched at all | decision 6: never fetched (`misses` empty) | settled |
| E6 user navigates during the wait | structure: every navigation resets `useSwitchedAway`/unmounts `ChannelRoute`; the sidebar reads the same pending query, so no B channel is clickable yet | settled (no test — see *Checked and sound*) |
| E7 list fails | decision 11 (assumed) → `/` | settled |
| E8 DM / case | `a near name…` (case-sensitive); DMs are `dm:…` names | settled |
| E9 viewer reuses `Home` | decision 12 | settled |
| R2 address writers: landing vs cycle `navigate('/')` vs `Home` | *Corrections*; both end on CollabHub's general | settled |
| R3 captured state | `entered` reset per location key; sign-out unmounts | settled |
| R4 late list | the landing component re-renders on the new key; old query has no navigator | settled |
| R5 renewal assumption | `session.test.ts` test | covered |

## Findings

### 1. `JSX.Element` is not a global type under the installed React types — minor
**Where:** Task 4 *Interfaces*, `WorkspaceLanding(...): JSX.Element | null` · **Checked:** the
primary checkout's `@types/react` is 19.2.17. Its `namespace JSX` sits inside `React`
(`index.d.ts:4132`), and nothing in `src/` writes `JSX.Element`. As written, the signature fails
`tsc`. Use `React.JSX.Element` or `ReactElement`, or leave the return type inferred. The
code-writer's typecheck will catch it either way.

### 2. The new step phrase isn't recorded in the scenario vocabulary — minor
**Where:** Task 3 ("list it in the red report") · **Checked:**
`docs/plans/ch06/gherkin/00-scenario-vocabulary.md` records each issue's new phrases in their own
§ (33–43), and the switch scenario's existing phrase is there at line 71. `Ada is asked to pick a
channel` would be the only phrase in `session.feature` that appears nowhere in the vocabulary.
Neither the test-writer's nor the code-writer's task writes that file. Either add it to Task 5's
record, or say why not.

### 3. Decision 11's fallback waits out the production retries — minor
**Where:** decision 11 · **Checked:** `main.tsx:17-28` retries a non-4xx query error, while the
tests' client has `retry: false`. A 5xx list in production leaves the pane blank through
TanStack's backoff before it lands on `/`. That is acceptable, but decision 11 should say so,
so the green report doesn't read the delay as a bug.

## Left for later stages

- **Assumed decisions for the human** (each recorded and defensible; listed so the human sees
  them). 7: the address stays on `/c/<A's channel>` with an empty pane until B's list is known,
  against the issue's timeline. 8: the pane shows nothing, not "Pick a channel", while loading.
  9: A→B→A before B's list arrives lands in A's `#general`, not back on the channel the user
  left. 11: a failed list lands on `/`.
- Findings 1–3 above: the code-writer picks up 1 and 3, and whoever owns the vocabulary picks
  up 2.
- A switch back to a workspace visited earlier lands from its cached list at once. That list can
  be up to 30 s stale, so an archived `general` would open its own 404. This fits Req 2's "as the
  list returns it", and Req 4 only guards the channel the user just left.

## Checked and sound

- Base commit `8f894b0` is `main`'s head under the plan commit (`git log`); 365 lines; the
  exemplar's sections in order; RED 1–3 before GREEN 4, test-reviewer gate; *Found while
  building* empty; no task commits; Task 6 names `lint unit` and `e2e`, as an SPA-only plan should.
- Router claims: `createKey()` on every push/replace (`chunk-KS7C4IRE.mjs:219,245`); `<Navigate>`
  navigates in `useEffect` (`:7021-7023`) — so a same-path landing gets a fresh key and
  `useSwitchedAway` resets.
- Decision 7's reasons: `/` and `/c/:channelId` each wrap their own `<Protected>`
  (`App.tsx:261-276`), so going through `/` remounts `ChatLayout`, and its arrival effect
  (`:122-124`) would open the drawer; `App.narrow.test.tsx:429-441` asserts no remount and has one
  list for both workspaces, so it lands on the same `/c/GENERAL`.
- *Corrections*: `restartViewer` takes a bare viewer token (`session.ts:350-360`);
  `App.cycle.test.tsx:364-380` starts on Northwind's `/c/…`.
- The rule never renders `ChannelView` under the new workspace: `ChannelRoute` is the only
  session subscriber above it, and it swaps the subtree in the same render. Today's red is real:
  `ChannelView`'s detail key carries the workspace (`:104-108`), and `ProblemError`'s message is
  the `detail` (`client.ts:69`).
- Ripple: the other tests that switch (`App.settings` from `/` and `/settings`, `App.designs` from
  `/d…`, `WorkspaceSwitcher`/`ChatLayout`/`ChannelView` unit tests without routes) are untouched
  by a rule on `/c/…`. `session.feature:37-45` is the only BDD switch;
  `create_channel_and_wait` leaves Ada in the channel, so the scenario really starts on `/c/…`; no
  smoke pack switches workspaces.
- Expected reds: only `workspaceLanding.test.ts` fails to load, and all its tests need the
  module. The three green-at-red tests ("other pages", "refused signs out", the session
  assumption) each say so, and each carries its positive.
- Fixtures keep the readings apart: `random` comes before `general` in B, near names are tested,
  lists are held per workspace, both orders of two switches are tested, `misses` tells "never
  fetched" from "hidden", and `visited()` catches a pass through `/`.
- No 🔴 touched; D24 holds (component state and TanStack only).
