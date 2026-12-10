# A workspace switch lands in the new workspace's #general

## Summary

Switching workspace while a channel is open leaves the browser on the old workspace's channel address, and the main pane says **"No such channel."** — the channel belongs to the workspace just left, so the new token can't see it. A switch should take you somewhere in the workspace you chose: its `#general`, or the "Pick a channel" page when it has none.

Found by gh-50's acceptance pass (the demo viewer switching to Northwind); the same happens to a signed-in user on `main`.

## Services touched

**The SPA only.** Read `docs/design/06-frontend-spa.md` §4 *Workspace switching* and §2 (D24, workspace-keyed queries), `src/frontend/src/lib/auth/session.ts` (`changeWorkspace`, `adopt`), `src/frontend/src/features/channels/WorkspaceSwitcher.tsx`, `ChatLayout.tsx`, `ChannelView.tsx`, `src/frontend/src/App.tsx` (`Home`, from gh-50) and `src/frontend/src/features/canvas/DesignView.tsx` (the one view that already moves on a switch).

## What exists already

- **Routes** are all in `App.tsx`'s `<Routes>`. A channel is `/c/:channelId`; a thread or a linked message is the same address with `?thread=` / `?message=`; a DM is a channel. `/` renders `Home`: for a signed-in user it is `NoChannelSelected`, "Pick a channel, or create one."; for gh-50's demo viewer it waits for the channel list and redirects to the channel named `general`, falling back to `NoChannelSelected`.
- **A switch** is `session.changeWorkspace(id)`: it waits for any renewal in flight, swaps the whole session in `adopt` (a new token, `activeWorkspaceId` from its `wsp` claim), and navigates nowhere. On `main` a refused switch signs the user out; in demo mode (gh-50) it keeps the old session. `WorkspaceSwitcher.choose()` fires it without awaiting and calls `onNavigate` (the phone shell closes its drawer).
- **Queries are keyed by workspace** (`['channels', ws]`, `['channel', ws, id]`, …), so after a switch `ChannelView` refetches the old channel id under the new token, gets 404, and renders the server's detail, "No such channel." (`ChannelView.tsx`, `data-testid="channel-error"`).
- **`DesignView`** already handles this for designs: it remembers the workspace it opened in and, when that changes, replaces the address with `/d`.
- **`/mentions`, `/search`, `/d` and `/settings`** already show the new workspace's data after a switch.
- **No channel is guaranteed.** Nothing creates a default channel. Every account on an ordinary deploy belongs to the shared workspace and one of its own, "<name>'s Workspace", which starts with no channels. The seed's two workspaces each have a `general`.
- On a phone, arriving at `/` opens the channel drawer (`ChatLayout`).

## Requirements

1. **A switch leaves a channel page.** When the session's active workspace changes while the address is a channel page (`/c/…`, with or without `?thread=` or `?message=`), the SPA replaces the address — `replace`, not a new history entry — with a page in the new workspace, as Req 2 and Req 3 say.
2. **It lands in `#general`.** The page is the new workspace's channel whose name is exactly `general`, as the new workspace's channel list returns it, opened at its newest messages with no thread and no message anchor.
3. **Or on "Pick a channel".** When the new workspace's channel list has no channel named `general`, the page is `/`, exactly as arriving there by any other route: "Pick a channel, or create one." for a signed-in user, and on a phone the drawer opens as it does on arriving at `/`.
4. **"No such channel." is never shown for the channel just left** — not after the switch, and not for a moment between the new session arriving and the landing page rendering. Until the new workspace's channel list is known, the main pane shows what `/` shows while it loads.
5. **Any change of workspace counts, not just the menu.** Req 1–4 apply whenever `activeWorkspaceId` changes under a channel page — the wordmark menu, the demo viewer's switch (gh-50), and a renewal that comes back in another workspace (another tab switched, and this tab's renewal adopted the rotated cookie's workspace).
6. **Other pages stay put.** A switch on `/`, `/mentions`, `/search`, `/d`, `/d/:id` or `/settings` behaves as it does today (`DesignView` keeps its own move to `/d`).
7. **A refused switch moves nothing.** If the switch is refused, the address is not changed by this rule: on `main` the user is signed out as today; in demo mode the old session and the open channel stay.
8. **The demo viewer** lands by the same rule as everyone else; its first-load redirect from `/` (gh-50's `Home`) is unchanged.

## Where the rules meet

- **A switch while a renewal is in flight** (the `spending` queue in `session.ts`): the switch waits its turn as today; the landing happens once, when the switch's session is adopted — not when the renewal's is, since the renewal keeps the workspace.
- **A switch, then another before the first list loads:** the landing follows the latest workspace; the first switch's list, if it answers late, does not navigate.
- **The demo's cycle notice (gh-51)** drops the cache and goes to `/` on a new cycle; it does not change the workspace, so this rule does not fire. If both happen together, the user ends on the landing page of the workspace they now hold, with the notice shown.
- **An unread divider in the landing `#general`** is whatever it is for that user and channel today; the landing marks nothing read beyond what opening a channel already does.

## Paths each rule holds on

| Path | What must be true |
|---|---|
| On `#x` in A, switch to B with a `general` | address `/c/<B's general>`, its messages, no "No such channel." |
| On `#x` in A, switch to B with no `general` | address `/`, "Pick a channel"; on a phone the drawer opens |
| A thread open (`?thread=`) or a message link (`?message=`) in A | same as above; the landing has no thread or anchor |
| On a DM in A | same as above |
| On `/mentions`, `/search`, `/settings`, `/` | unchanged by this issue |
| On `/d/:id` | `DesignView`'s move to `/d`, unchanged |
| The switch refused | address unchanged; sign-out on `main`, old session in demo mode |
| Two switches in quick succession | lands in the last one's workspace only |
| Another tab switched; this tab's renewal adopts B | this tab, if on a channel page, lands as above |
| Back button after a landing | goes to the page before the channel in A, not to A's channel (the landing replaced it) |

## What this assumes — check before building on it

- **Assumption:** a renewal that comes back in another workspace changes `activeWorkspaceId` through `adopt`, as the code reads (session.ts) — confirm with a test, since Req 5 leans on it.
- **Assumption:** the channel list's first page includes a channel named `general` when the workspace has one; the list is not paginated past it for workspaces of today's size.
- **Checked:** `DesignView` replaces `/d/:id` with `/d` on a switch; queries are keyed by workspace; a new account's own workspace has no channels (`auth/identities.py`).

## Timing

```
t=0      user picks B in the wordmark menu; POST /auth/switch-workspace
t≈100ms  session adopted: activeWorkspaceId = B
         same render: the address leaves /c/<A's channel>; the main pane shows / while loading
t≈100ms  GET channels for B
t≈250ms  list arrives: has general → replace with /c/<B's general>
                       no general  → stay on / ("Pick a channel"; drawer opens on a phone)
```

At no point between t=100 and t=250 is the old channel fetched with B's token and its 404 shown.

## Decided already

- Land in `#general` by exact name, else `/` — no "first channel", no remembered last channel per workspace (both considered and declined for now).
- Only channel pages move; the rule keys on the active workspace changing, not on the menu.
- The landing replaces the history entry.

## Tests

Vitest, at `App` level with MSW: a switch on a channel lands in B's `general`; a switch to a workspace with no `general` lands on "Pick a channel" (and opens the drawer at phone width); the old channel's 404 is never rendered (the stub for the old id under B's token answers 404, and the test asserts "No such channel." never appears); a thread or message anchor is dropped; `/mentions` and `/settings` stay; a refused switch leaves the address; two quick switches land in the second; a renewal that adopts another workspace lands too; the demo viewer's switch lands in Northwind's `general`. Update `tests/bdd/features/session.feature`'s switch scenario so its expectation includes the landing.

## Record in this slice

- `docs/design/06-frontend-spa.md` §4 *Workspace switching* — a step 5: where a switch from a channel page lands.

## Not in this issue

- Opening a link to a channel, message or design in another workspace you belong to (links carry no workspace; they stay not-found).
- Remembering the last channel per workspace.
- A default `#general` created with every workspace.

## Acceptance — on the branch's preview

An ordinary preview (no `preview:demo`). Each check signs in fresh; Ada and Grace each belong to the shared workspace and their own.

1. Ada, in the shared workspace, creates `general` if it is missing and opens it, then switches to "ada's Workspace" from the wordmark menu. The address is `/` and the page says "Pick a channel, or create one."; "No such channel." never appears. *On `main`: the address stays on the shared `general` and the pane says "No such channel."*
2. Grace creates a channel `notes` in "grace's Workspace" and opens it, then switches to the shared workspace. The address is the shared workspace's `general` and its messages show. *On `main`: "No such channel."*
3. At phone width (390×844), Ada opens the shared `general`, opens a thread on any message there (post one if none), and switches to "ada's Workspace". The channel drawer is open and the address has no `?thread=`. *On `main`: the drawer is closed and the pane says "No such channel."*
4. `scripts/smoke.sh` passes.

## References

- gh-50 (`Home`, the viewer's switch), gh-51 (the cycle notice), gh-34 (the wordmark menu), gh-40 (`DesignView`'s move to `/d`).
- ADR `260727-single-active-workspace-per-token`, D24.
