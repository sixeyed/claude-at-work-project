# CollabHub — Frontend SPA

> React + TypeScript single-page app: chat, collaborative canvas, presence.
> Read [Platform Conventions](./00-platform-conventions.md) first.

**Status:** Draft · **Stack:** React + TypeScript (Vite) · React Native / PWA path for mobile
**Talks to:** Auth, Messaging, Canvas, Asset services (REST + Socket.IO), Garage (direct uploads)

---

## 1. Purpose & Responsibilities

The single client application. Combines a Slack-like chat experience and a Figma-like
collaborative canvas in one app. Communicates over **REST** for standard CRUD and **Socket.IO**
for all real-time interactions; runs the **Yjs CRDT** locally for the canvas (the backend is a
relay — Canvas doc §1).

**Owns:** all UI, client-side CRDT state, optimistic updates, presence rendering, the OIDC
login flow (PKCE), and direct-to-Garage uploads.
**Does NOT own:** merge conflict resolution beyond what Yjs provides; any persistence
(everything authoritative lives server-side).

---

## 2. Tech & Key Libraries

| Concern | Choice | Notes |
|---------|--------|-------|
| Framework | React 19 + TypeScript | |
| Build | Vite | Fast dev, PWA plugin for the mobile path. |
| Routing | React Router | |
| Server state / data fetching | **TanStack Query** | 🟢 Decided 2026-08-15 (D24). Owns *all* server state — no channel or message list is copied into the client store. Query keys carry the workspace id, so a workspace switch cannot serve the previous workspace's cache. [ADR](../adr/260815-tanstack-query-and-zustand-for-spa-state.md) |
| Client/UI state | **Zustand** | 🟢 Decided 2026-08-15 (D24). Client state only: active channel, connection status, per-channel drafts. |
| Real-time | `socket.io-client` | Two connections: messaging (`/messaging`) + canvas (`/canvas`, path `/canvas/socket.io`, D50). |
| CRDT | `yjs` + a Socket.IO provider (custom, see §5.3) | Canvas document state. |
| Canvas rendering | `konva` via `react-konva` | 🟢 D21 (2026-12-01). Only `CanvasStage.tsx` imports it. |
| Auth | *(no library — hand-written)* | See below. |
| Forms / validation | React Hook Form + Zod | Zod schemas mirror `collabhub-contracts` (Pydantic models). |
| Styling | **Tailwind CSS v4** | 🟢 Decided 2026-08-15 (D26), via `@tailwindcss/vite`. No `tailwind.config.js` or PostCSS config — the theme is `@theme` tokens in `src/index.css`. **Light palette only** — user preferences exist now (§9, D28) but hold no theme key, so there is still nothing to override the OS setting with, and following it would mean maintaining two schemes. The theme is **Pop** (register D55, [doc 08](08-design-system.md)): paper, ink outlines, hard offset shadows, violet for the one primary action and lime for "about you". Six shared components in `src/components/` (`Button`, `IconButton`, `CountPill`, `Avatar`, `TextField`, `Popover`) replace hand-built controls, and the fonts — Bricolage Grotesque and DM Sans, Fontsource variable packages bundled by Vite — are served from our own origin. Components use tokens (`text-ink-muted`), never literal colours. [ADR](../adr/260815-tailwind-v4-for-spa-styling.md), [ADR](../adr/261202-pop-design-system-and-self-hosted-fonts.md) |
| Acceptance tests | **Gherkin + pytest-bdd + Playwright** | 🟢 Decided 2026-08-15 (D27). Run against `docker compose up`. Selectors are `data-testid` only and live in page objects — a step definition never holds one. [ADR](../adr/260815-pytest-bdd-and-playwright-for-acceptance-tests.md) |

**No OIDC library.** Earlier drafts named `oidc-client-ts`; it was not used, and the reason is
structural rather than a preference. That library assumes the *browser* is the OIDC client
talking directly to a provider — it manages tokens in web storage, performs silent renewal
through hidden iframes, and expects to own the whole authorization-code flow.

None of that is our shape. The SPA's counterparty is CollabHub's own Auth service, which is
itself the relying party (register D5); the code the SPA exchanges is a CollabHub code, not the
provider's. And since D22 the refresh token is an `HttpOnly` cookie the SPA cannot read, so a
library whose core job is storing and renewing tokens has nothing left to store. What remains
is a PKCE verifier, one redirect and one `fetch` — about sixty lines in `/lib/auth`, and
fewer moving parts than configuring a library out of doing the things it exists to do.

---

## 3. App Structure

```
/src
  App.tsx          # routes and the auth guard
  main.tsx         # bootstrap and providers
  /lib
    /api          # typed REST clients per service (generated from OpenAPI ideally)
    /realtime     # Socket.IO connection managers (messaging, canvas)
    /auth         # PKCE, the code exchange, the session store, refresh-ahead, auth guard
    /yjs          # Yjs doc factory + Socket.IO sync provider
  /features
    /channels     # channel list, channel view, composer
    /threads
    /canvas       # document view, toolbar, layers, cursors
    /presence     # online users, live cursors, awareness
    /assets       # upload widget, image/file rendering
    /settings     # the Settings page: display name, clock preference (register D28, D46)
  /stores          # Zustand — client state only (register D24)
  /components      # shared UI: Pop's Button, IconButton, CountPill, Avatar, TextField, Popover, Dialog, icons (doc 08)
  /types           # generated DTO types (register D23) — never hand-edited
```

**Corrected 2026-08-16.** There is no `/src/app`: the router and the providers
are `App.tsx` and `main.tsx` at the root of `/src`, which is small enough not to
need a folder of its own. `/features/presence`, `/features/assets` and `/lib/yjs` are the
eventual shape and do not exist yet. **Updated 2026-11-30:** `/features/canvas` exists as of
issue gh-12 — the Designs page (`/d`) and an open design (`/d/:documentId`) with its
in-place rename. **Updated 2026-12-01 (gh-16):** the canvas itself is built there (§5.3) —
shapes, provider, editor, layers. **Updated 2026-12-01 (gh-17):** `/features/presence` exists —
cursors, selections and who is here (§5.3).
`/features/threads` exists as of 2026-10-02 (§5.2, *Threads*).

### Layout below 768px — added 2026-11-23 (register D48)

A viewport under 768px is the phone layout; 768px and over is the desktop layout, unchanged.
Responsive web only: no manifest, no service worker (D20 stays open).

- **One hook, one tree.** `useNarrow()` (`lib/layout/useNarrow.ts`) reads
  `matchMedia('(min-width: 768px)')` through `useSyncExternalStore` and is the only source of
  "narrow". The shell and the channel view choose classes and attributes from it in
  JavaScript, never with `md:` variants, so CSS and JS cannot disagree at 767/768 and a test
  can move the line (jsdom evaluates no media query). **The element tree is the same at every
  width**: narrow changes classes, attributes and leaf siblings, never the type or position of
  an ancestor of the route's content, `MessageList`, `MessageComposer` or `ThreadPanel`, so a
  rotation re-renders and never remounts — drafts and scroll positions survive.
- **The drawer.** `ChatLayout` shows a top bar with ☰ (**Open sidebar**) on every shell screen
  (`/`, a channel, a DM, `/search`, `/settings`, `/d`, a design). The sidebar is the same `<aside>` at every
  width; narrow and open it is a modal `role="dialog"` named **Sidebar** over a **Dismiss
  sidebar** backdrop, with `<main>` and the top bar `inert`; narrow and closed it carries
  `hidden`. Opening focuses **Close sidebar**; Tab and Shift+Tab wrap inside; every close
  (Close sidebar, the backdrop, Escape, or a navigation made from the drawer) returns focus to
  ☰ — **but only if focus is still in the sidebar or on `<body>`**: a navigation can land focus
  somewhere else first (`/search`'s field takes it on arrival), and ☰ does not take it back.
  Closing on navigation is an `onNavigate` prop on the channel list, DM list, the nav rows
  (**Mentions**, **Search**, **Designs**; `/d` and `/d/:documentId` are shell screens too), the user
  panel (the name, Settings) and the wordmark menu (a workspace choice), plus
  `CreateChannelDialog`'s `onCreated` — not a location listener, which would miss a workspace
  switch. There is no search box in the drawer. **Escape closes the top layer first**: an open
  workspace menu or the new-channel dialog (which is portalled out of the drawer) takes the key
  and stops it, and a second Escape closes the drawer. A new DM closes the
  drawer once it opens, not at the pick; a refused create leaves it open. It opens on arrival
  whenever the path becomes `/` while narrow (the first load, the return from sign-in, an
  archive), not on a rotation; opening it closes an open "⋯" menu.
- **Covering panels.** The thread panel (button **Back to channel**) and the member panel
  (opened from a **Members** button in the channel header, closed by default; not offered in a
  DM) cover the message column with an absolutely positioned overlay. The column stays mounted
  and laid out and is `inert` while covered — never `display:none`, which can lose its scroll
  position. Back to channel focuses the channel composer. The browser's Back still closes a
  thread and adds nothing to history; the member panel adds no history entry.
- **Crossing the breakpoint** keeps the open thread, both drafts and the list's scroll
  position. The drawer and the member panel take each width's default: crossing to wide
  closes both (wide shows the member panel beside the list); crossing to narrow leaves the
  drawer closed, with focus moved to ☰ if it was in the sidebar.
- **The viewport.** `interactive-widget=resizes-content` in the viewport meta and `#root` at
  `100dvh`, so the composer stays above an on-screen keyboard. Only a device proves that, and
  a real rotation.

### Wide layout: resizable, hideable panels — added 2026-12 (register D57)

768px and over only; below it nothing here applies, the stored values are kept and come back on
return to wide. State is `stores/layout.ts` (client state, D24); the rules are pure, in
`lib/layout/panels.ts`.

- **Two edges.** The sidebar is 12–24rem (default 16rem), the right column 16–40rem (default 20rem),
  `<main>` never under 20rem. The right column is the thread or the members, **one shared width**, and
  exists only in a channel (a DM only while a thread is open); the design editor's layers panel is its
  own. Code works in pixels (1rem = 16px). `ChatLayout` gives the grid its sidebar width inline, and
  `ChannelView` gives the thread and member panels one inline width.
- **Fit.** When both do not fit beside `<main>`, the right column gives way first, down to 16rem, then
  the sidebar down to 12rem (`fitPanels`). While the sidebar is hidden the 3.5rem Show inset on
  `<main>` counts as taken room, so the pane still keeps 20rem. That changes only what shows, never what is saved. A drag or a
  key goes only as far as fits now (`reach`, also `aria-valuemax`); what is saved is what was shown, and
  only when it changed — an arrow at the reach, Enter at the default and a release where the drag began
  save nothing.
- **The handle** (`ResizeHandle`) is a focusable `role="separator"`: Left and Right move 16px (the right
  column's edge the other way), Enter or a double-click puts the default back, a drag follows the
  pointer and saves on release. Escape, `pointercancel` and unmounting mid-drag put the start width back
  and save nothing. A drag lives in the store's `live` field, never written, so no other commit can save
  a width nobody released. During a drag `<html data-resizing>` holds the `col-resize` cursor and stops
  text selection everywhere.
- **Memory.** `localStorage["collabhub.layout"]` = `{sidebarWidth, rightWidth, sidebarHidden}`, per
  browser, read once when the module loads and written on each commit; each field is validated alone;
  every storage touch is in `try/catch`. No sync between tabs. Storage refused: the defaults, and the
  controls still work.
- **Hiding.** **Hide sidebar** sits in the sidebar's first row; **Show sidebar** is fixed at the page's
  top-left (so a scrolling page keeps it) and `<main>` takes left padding while it shows. Ctrl or Cmd +
  `\` toggles from anywhere, wide only. The buttons move focus to each other; the chord moves it only
  when it would be lost (hiding with focus in the sidebar puts it on Show; showing with focus on Show
  puts it on Hide). The sidebar is `hidden`, not
  removed, so its queries keep running; Show reads the same two, `useMentionCount` and `useChannels`
  (lime dot for a new mention, paper for unread outside the channel being read, none otherwise) and its
  name says which.
- **Page keys.** The message list (`role="region"`, "Messages") and the replies (`role="log"`) are in the
  Tab order. PageUp and PageDown move seven-eighths of the height, Home and End the ends, from the list
  or a button in it — never from a text field, a menu or a dialog, never with a modifier. From a
  composer PageUp and PageDown scroll the list above it, Home and End stay in the text, and while the
  `@` picker is open it keeps every key.

---

## 4. Auth Flow (OIDC + PKCE)

1. Unauthenticated → redirect to Auth service `/auth/login/{provider}`.
2. After provider callback, the SPA receives an auth code at its redirect URI.
3. SPA exchanges code + PKCE verifier at `POST /auth/token` → an access token in the body,
   plus a refresh cookie the response sets.
4. **Token storage — decided 2026-07-28 (register D22),
   [ADR](../adr/260728-refresh-token-in-an-httponly-cookie.md).** The access token lives in
   memory and dies with the tab. The refresh token is an `HttpOnly; Secure; SameSite=Strict`
   cookie scoped to `/api/v1/auth`: the SPA cannot read it, does not store it, and never
   sends it explicitly — the browser does that.

   Three consequences for this application:

   - Every `fetch` to the Auth service must set `credentials: 'include'`, or the browser
     drops the cookie on a cross-origin call and every renewal fails as though the session
     had expired.
   - Nothing in the SPA may keep a refresh token anywhere. There is no "token store" to
     write; a signed-in page holds no token or secret in `localStorage` or `sessionStorage`.
     The one `localStorage` entry is `collabhub.layout`, the panel widths (§3, D57).
   - **The SPA and the API must be deployed same-site** — one registrable domain, or one
     origin behind a single ingress. Under `SameSite=Strict` a genuinely cross-site split
     stops the cookie being sent, and the symptom is a silent sign-out rather than an error.

   The only things the SPA persists are two `sessionStorage` entries, for the seconds between
   redirecting to the provider and returning. The PKCE verifier is single-use, useless without
   the matching authorization code, and cleared before that code is spent. **The return path**
   (`collabhub.returnTo`, added 2026-10-21) is the route a signed-out visitor asked for: a path
   only, no secret. `Protected` passes it to `/sign-in`, `signIn(provider, returnTo)` stores it
   only if it is a safe same-origin path (not `//host`, `/\host`, `/sign-in` or `/auth/…`), and
   `/auth/callback` navigates to `takeReturnPath()` — the stored path once, else `/`. It applies
   to every protected route.
5. An Axios/fetch interceptor attaches `Authorization: Bearer`. Renewal is **ahead of expiry
   on a timer**, not reactive on a 401: waiting for a failure means every call site needs
   retry logic, whereas renewing early means they only ever see a valid token. Rotation makes
   a failed renewal non-retryable, so it signs the user out rather than looping.

   Rotation also means two requests carrying the same cookie look like theft, and the server
   revokes the session. So **within one tab, spending the cookie is single-flight**: callers
   that ask for a renewal while one is in flight share it, and a workspace switch waits for
   any renewal in flight to settle (a renewal that starts during a switch shares the switch).
   **Cross-tab coordination is not handled yet** — two tabs of the same session hold the same
   rotating cookie, and a renewal in each at once still spends it twice.
6. Socket.IO connections pass the access token in the handshake `auth` payload (per Conventions
   §6) and re-acquire it on reconnect.

### Demo mode (register D58)

The SPA's first act is `GET /auth/config`. With `demoMode: false`, or when the call cannot be made, it
does what it always did: `restore()` from the refresh cookie. With `demoMode: true` nobody signs in: it
takes a token from `POST /auth/viewer` and holds it as an ordinary session whose `roles` claim holds
`viewer` (`Session.readOnly`). A viewer token spends no cookie, so:

- **Renewal** is the same timer, 60 s before expiry, asking `POST /auth/viewer` for the workspace the
  session is in *now*. A failure keeps the session (or stays `loading`) and retries every 5000 ms on the
  renewal timer, so any successful token cancels a pending retry; it **never signs out and never shows a
  sign-in page**. Viewer calls stay in the single-flight queue for ordering: a switch waits for a renewal
  in flight, and a renewal that fires mid-switch joins it.
- **Switching workspace** asks `POST /auth/viewer` with the target; a refused switch leaves the session
  where it was.
- `/sign-in` and `/auth/callback` send to `/`, which opens `#general` (else *Pick a channel*);
  `/settings` and `/mentions` send to `/`. `completeSignIn` waits for `start()` and in demo mode touches
  no state.

**The cycle (register D59).** While it holds a viewer session, `App` polls `GET /auth/config` every 60 s
through TanStack Query (`useDemoCycle`, in the background too). The cycle it holds is a ref, not store
state. A different, non-null `cycleId` — never a first one, never null — means `seed reset` has started the
demo over: the session asks a **bare** `POST /auth/viewer` (`session.restartViewer`, which waits its turn like
a switch, so a visitor in Northwind lands in `CollabHub`), every query is reset (`resetQueries`, not awaited
before the navigation), the app goes to `/` — `#general` — and `DemoRestartedNotice` says `The demo started
again from the beginning.` until dismissed. It sits outside the routes, so it survives the navigation.

A viewer is offered nothing it cannot do. `ChatLayout` shows `A read-only demo of CollabHub.` on every
screen and offers `ReadOnlyContext` (`useReadOnly()`), which hides: New channel, New direct message,
Settings, Sign out and the email, Mentions, the composers and their `typing`, rename and archive, a
channel's member controls, a message's react, edit and delete (Reply and Copy link stay), reaction
buttons (counts stay as text), New design, the design title as a rename button, Share, and in the editor
the toolbar, fill and every edit. The writes that fire by themselves are silent too: read markers,
`thread/seen`, `sync_update` (not even a handshake's delete-set diff) and presence. The viewer is not in
its own *People here*.

### Workspace switching

Access tokens are scoped to one workspace (Conventions §5.4,
[ADR](../adr/260727-single-active-workspace-per-token.md)), so switching is a real state
transition, not a UI filter. It is done from the wordmark's menu at the head of the sidebar, shown
only to someone in more than one workspace (gh-34). The SPA must:

1. `POST /auth/switch-workspace` with the target workspace ID — the session comes from the
   refresh cookie, which the browser attaches and the SPA never handles.
2. Cancel in-flight requests and **clear the TanStack Query cache** — cached data belongs to
   the old workspace.
3. **Tear down and re-establish both Socket.IO connections.** A connection authenticated for
   one workspace must never keep serving another; this is the most likely source of bugs
   here and is worth an explicit test.
4. Reset Yjs documents and awareness state for any open canvas.
5. **Leave the old workspace's channel page** (gh-57). A channel belongs to the workspace it was
   opened in, so when the active workspace changes under a `/c/…` address — from the menu, the
   demo viewer's switch, or a renewal that adopts another workspace — the SPA replaces the address
   with the new workspace's channel named exactly `general`, else `/` (Pick a channel). The rule is
   `landingPath` (`features/channels/workspaceLanding.ts`), which `Home`'s viewer redirect shares.
   It is keyed on `activeWorkspaceId`, not the menu, through `ChannelRoute`: the old channel is
   never fetched under the new token, so "No such channel." never shows. The address waits for the
   new list with an empty pane (it does not pass through `/`, which would open the phone drawer and
   remount the shell), and a list that fails lands on `/`. The landing replaces the history entry,
   and drops `?thread=` and `?message=`. A refused switch moves nothing. Other pages stay put;
   `/d/:id` keeps its own move to `/d`.

Cross-workspace views (an all-workspaces unread badge) cannot be served by a single token
and are out of scope until a dedicated aggregate endpoint exists. **Search is one
workspace — the token's — as of 2026-10-02** (§5.4); a *unified* search across workspaces
still needs an aggregate endpoint.

---

## 5. Real-Time Integration

### 5.1 Connection management
Two long-lived Socket.IO connections — namespaces `/messaging` and `/canvas` — created lazily,
with automatic reconnect (Socket.IO's built-in exponential backoff). **As built:** Messaging's
lives in `ChatLayout`; the canvas socket is opened by the open design and closed on leaving
it (§5.3). On reconnect, re-join the
rooms/documents the user was in and re-sync. A single shared "connection state" surfaces
offline/reconnecting UI.

### 5.2 Messaging
- On entering a channel: emit `join_channel`; load history via REST
  `GET /channels/{id}/messages` (cursor paginated, newest-first) and merge.
- Send via the `send_message` event; render **optimistically** with a temp id, reconcile on the
  acknowledged `Message` / `message_received`.
- Subscribe to `message_received`/`message_edited`/`message_deleted`, `reaction_changed`,
  `read_receipt_updated`, `user_typing` and update TanStack Query caches.
- Debounce `typing`.

**Mentions — added 2026-12 (gh-29, register D54; server side in doc 02 §3.1.8).**

- **The picker.** `@` at the start of a box or after whitespace opens a `listbox` named "People to
  mention" (message box, thread box and edit box alike): at most 8 people sorted by name, matched at
  the start of any word with **its own fold** — NFD, combining marks dropped, lower-cased — so `jose`
  finds `José`. Search's `fold` is not used: it keeps accents and matches whole names. Arrow keys
  move and wrap; Enter or Tab insert `@Name ` and **never send or save**; Escape closes the list and
  the next Escape cancels an edit as before. A public channel offers the workspace directory; a
  private channel or DM offers its members (first page, fetched once the picker opens).
- **The boxes show `@Name`.** `encodeMentions` turns each `@` + the exact display name of a member
  (longest first, then a non-letter/digit or the end) into `<@id>` on send; the edit box is seeded by
  `decodeMentions`, which keeps a token it cannot name raw so it survives the save. A refused send
  puts the `@Name` text back.
- **Rendering.** `<MessageText>` shows a token as `@` + the directory's current name, styled, in
  messages, search results and the Mentions list; an id the directory lacks is `@unknown`.
  `MentionDirectoryContext` is provided once in `ChatLayout`, `MentionChannelContext` by `ChannelView`.
- **Links (gh-40, D56).** `<MessageText>` renders `segmentBody` (`features/links/`): every `http://` or
  `https://` URL in the text is a link, shown as written, ended at whitespace and trimmed of trailing
  punctuation. Triple-backtick blocks and single-backtick pairs on one line keep their URLs as text;
  a `<@id>` token is a chip everywhere. A URL whose origin is `window.location.origin` is a router
  `<Link>` to its path (a plain click navigates in place; a ctrl-, cmd- or middle-click is the
  browser's); any other is `target="_blank" rel="noopener noreferrer"` — including this origin's URL whose
  path starts `//` (react-router would read that as another host). Search and Mentions rows are
  no longer anchors, because a URL inside them is one: the meta line is the message's `<Link>` and a
  plain click elsewhere on the row follows it (`opensRow`); a URL click in a Mentions row posts no
  "seen".
- **Counts and entry.** A channel or DM row shows `@N` beside the unread pill, hidden on the channel
  being read. **Mentions** is the first of the sidebar's three rows (with Search and Designs) with the server's total
  (`GET /mentions/count`, polled with the channel list and refetched on a return to the tab).
  `/mentions` lists newest first with a **New** marker and a **Load older** button; following an
  entry posts its "seen" and goes to `messageLink`, even when the post is refused. The list is never
  cached (`gcTime: 0`).
- **Live.** `mentions_changed` invalidates the channel list, the Mentions list and the total; a
  reconnect invalidates the last two. Opening a thread posts `POST /messages/{root}/thread/seen`, and
  again for each loaded reply that mentions the reader and appears or changes while it is open.

**Read state — added 2026-10-02.** What the SPA does with the server's read marker
(register D31; the polling choice is in `docs/adr/261002-unread-state-polls-rather-than-pushes.md`):

- **When a channel counts as read.** The open channel's page is visible **and** the
  window is focused **and** its list is measured within 80px of the bottom
  (`STICK_THRESHOLD`, `<`, not `≤`). The bottom is measured — after a scroll and after
  any programmatic scroll — never assumed.
- **Staying at the bottom (gh-59).** When the list's content or viewport height changes and
  the reader was within 80px of the bottom as last measured, the list goes to the bottom and
  measures again; never while a jump runs, the window is detached, or an older page is being
  anchored. Keyed on size (a `ResizeObserver` on the scroller and its rows), not on what
  grew. The end of every layout the list makes is measured too.
- **Target.** The newest non-pending loaded message, the user's own and tombstones
  included. A `temp:` send is never a target.
- **Throttle and timing.** `mark_read` over the socket, per channel, leading and trailing:
  the first read goes at once and opens a 1 s window; reads inside it are held, the latest
  kept, and sent when it ends, which opens the next. A window opens only when something
  was emitted. Leaving a channel (or unmounting) sends a held read at once; changing the
  socket or the workspace drops it. No queue and no retry: a read not sent is not sent
  later by itself, and the forward-only marker makes the next one cover it. Each emit has a
  5 s ack timeout.
- **Local write and hold.** As it emits, the SPA writes `lastReadId` and `unreadCount: 0`
  into the channel list and detail caches, never moving a marker back, and holds that
  write against any fetch that began earlier until the ack, an error ack, or the timeout. Leaving a channel does not release it; a
  socket change does, because the socket library answers each pending ack with an error.
- **Polling.** The channel list refetches every 30 s while the tab is visible, once on
  return to the tab or window, on every socket connect, and on every channel switch.
- **Receipts.** The user's own `read_receipt_updated` writes the caches when it covers the
  newest cached message, and refetches the list otherwise. Another user's is ignored.
- **The divider.** A "New messages" separator sits above the first message after the
  marker, by someone else, not deleted, among those that existed when the channel was
  opened. It is captured once per visit, after the channel detail and the history have both
  settled, then pinned for the visit. It waits for the older page that holds the marker.
- **One mount per channel.** `ChannelView` keys `MessageList` by channel, so each channel is
  a fresh mount: it starts at its newest message, takes its own divider and flushes its own
  pending read as it unmounts.

**History windows — added 2026-12-01** (gh-19, register D53). A link opens the history *around*
a message, however old, so the list may hold a **window** that stops short of the present.

- **One query.** A window is the channel's one history query (`['messages', ws, channelId]`)
  started from `{ around }` instead of the present, so every cache writer finds it. The anchor
  is component state in `MessageList`; a new window is a `resetQueries` after the render that set
  it. The first page's param is `LATEST` (a real value) once it reaches the present, so **an
  attached list always refetches from the latest page** and then pages older by `nextCursor`;
  a window refetches from its own first param.
- **Detached** is `pages[0].prevCursor !== null` (`hasPreviousPage`). While detached: **Jump to
  latest** (a button under the list, no count) returns to the present; a scroll to the bottom
  loads the next newer page (`fetchPreviousPage({ cancelRefetch: false })`, under the same
  one-fetch-at-a-time rule as older pages) and never sticks the reader; a live
  `message_received` is not inserted (the one rule is in `upsertMessage`, so a send and its ack
  obey it too) while edits and deletes still apply; **nothing is read** and the open channel's
  badge keeps counting; and a read receipt from another tab refetches the channel list instead
  of zeroing the count.
- **Sending while detached** returns the list to the present first, so no optimistic row shows
  meanwhile — "Loading messages…" until the latest page lands, then the confirmed message (the
  ack is applied again after a fetch in flight). **Leaving the channel drops a detached
  window**: Back returns to the present.
- **A race** the rule creates: a `message_received` that arrives while the newer page that
  reaches the present is in flight is applied again when that page lands.
- **Message actions** now include **Copy link** — see *Message actions* below.

**Direct messages — added 2026-10-05** (register D8b, doc 02 §3.1.2):

- **The sidebar** has a *Direct messages* section under the channels (`DirectMessageList`).
  `ChannelList` shows `kind !== 'dm'` rows only and never reads the directory. DM rows are
  `NavLink`s named after the other person, in name order (`localeCompare`), with the channel
  list's count pill and bold name; the one being read shows no count.
- **Naming.** A DM is named after `dmPartnerId`, resolved through the workspace directory
  (`shortId` while unknown — the directory refetches once for an id it lacks; see *Names*) — never the stored pair key. `channelLabel` is the bare name
  (`general`, or the person's name) for `data-channel-name`, `data-dm-name` and the header;
  `channelTitle` adds the `#` for a channel only, for the composer's `Message …` and a search
  result. The header shows no `#`, topic or controls for a DM, and `ChannelView` no member panel.
- **The picker.** The **+** opens everyone in the workspace but the caller, by display name
  (sorted; an assumption, one line to change). Picking `POST`s `/channels/dm` and navigates to the
  channel it returns. The mutation records the workspace it started in and navigates only if that
  is still current, invalidating only that workspace's list key.
- **`channel_added { channelId }`** invalidates the channel list, which cancels a fetch in flight
  when the list has data. With no data yet, TanStack joins the first load rather than cancelling
  it, and that load may predate the message — so the handler invalidates again when it settles.
- **Badge.** A pill (`99+` above 99) and a bold name for a channel with unread messages,
  hidden on the open channel only while it is being read (`readingChannelId`, client state).

**Added 2026-08-16, while building live delivery.** Four rules the bullets above
leave implicit, each of which is a bug that only shows up in a running app:

- **One socket for the shell, not one per channel view.** It is mounted where the
  layout is, so navigating between channels emits `join_channel` /
  `leave_channel` and never reconnects. A hook mounted in the channel view would
  cost a handshake, a token verification and a room join for something the user
  experiences as clicking a link.
- **Every connect re-joins *and* refetches.** Re-entering a room replays nothing
  — the server has no connection-state recovery — so everything broadcast while
  the client was away is gone. Invalidating that channel's message query is the
  recovery; the re-join only resumes the live stream from that point.
  **Since 2026-10-02 the refetch waits for an older-page fetch in flight** (`refetchHistory`),
  then refetches everything loaded: a refetch that cancelled the page fetch lost the page.
  **Corrected 2026-09-15: the refetch waits for the join's acknowledgement**, on a
  reconnect and on entering a channel alike. The server enters the room only after
  authorizing the join, so a refetch sent alongside it could finish first, and a
  message sent in between reached neither the history nor the room — seen as an
  intermittent failure in the live-delivery journeys. `join_channel` is emitted
  with an ack; on `ok` the store's `joinedChannelId` is set (rendered as
  `data-joined-channel`, which the acceptance suite waits on) and the channel is
  refetched. A disconnect or leaving the channel clears it.
  **And an event that arrives while that history is being fetched is applied again
  when the fetch lands.** A resolving fetch replaces the cached pages with what it
  read, which predates the event — so without the re-apply, a message broadcast
  during a load or refetch disappeared until a reload.
- **`connect_error` disconnects; a transport drop does not.** A handshake the
  server refused will be refused identically on every retry, so Socket.IO's
  backoff would loop forever against a service that has already said no.
  Recovery comes from the socket being re-created with a fresh token, which is
  the only thing that could change the answer — and that happens on its own,
  because the access token is the connection's dependency.
- **An inbound event for a channel with no cached history is dropped.** Writing
  into an empty infinite-query key stores whatever the updater returns, so a
  handler that built a page there would invent a one-message history with no
  cursor — and the real history would never load. Handlers key on the *event's*
  `channelId`, so a background channel that is cached still updates.

The three message events all carry the full `Message` — including
`message_deleted`, which carries the tombstone — and all three go through one
upsert helper keyed on the message id. **Idempotent, never appending:** the
sender receives its own broadcast and there is no id to skip it by, so an append
renders every message twice in its author's own window.

**Optimistic send — added 2026-08-16.** The bullet above says "reconcile on the
acknowledged `Message` / `message_received`", and the slash hides a race:
Socket.IO gives **no ordering guarantee between a broadcast and an ack**, and
the sender is in the room, so `message_received` for your own message can arrive
before your own acknowledgement does. Reconciling on the ack alone renders it
twice.

- The optimistic entry is a complete `Message`-shaped object with
  `id = "temp:<uuid>"`, so the ordinary message component renders it with no
  branch and no second component. **The `temp:` prefix is the pending marker**
  — nothing goes in the Zustand store, because a map of in-flight sends keyed by
  temp id is a second copy of the message list wearing a hat.
- **Reconciliation is remove-then-upsert**: drop the `temp:` row, then upsert
  the real message by id. Idempotent, so it does not matter which of the ack and
  the broadcast arrived first — and it is the same idempotency a reconnect
  refetch needs anyway.
- **Every emit carries a five-second ack timeout.** `emit` on a closed socket
  does not fail — it buffers, and the callback never fires — so without one the
  bubble would sit greyed forever with no error and no way out.
- **A timed-out or refused send is never retried automatically.** It rolls back,
  puts the text back in `drafts[channelId]` and the files back among the chips (§6), and
  says why. `send_message` carries no idempotency key, so an automatic retry is how one
  message becomes two — and a send that *was* saved has claimed its files, so the retry
  is refused anyway. The timeout's wording is therefore "The server did not confirm that
  message — it may still arrive.", not "Nothing was sent."
- **Everything a send writes keys on the send's own channel** — `variables.channelId`,
  never the hook's `channelId` argument. TanStack takes the observer's new options when
  the component re-renders, so a closure over the channel the hook was rendered for cleans
  up the wrong cache once the user has moved to another channel mid-send. The restore is in
  the hook-level `onError` for the same family of reasons: Query keeps one `mutate`-level
  callback, the latest call's, so a per-call `onError` misses an earlier send when a later
  one is in flight.
- **A refusal is per channel** (`sendErrors[channelId]`): it shows in the composer it came
  from, not in another, comes back when the user returns, and is cleared when the next send
  *for that channel* starts.
- **There is no offline send queue** (§7 lists one as an aspiration). It would
  need ordering, durable storage and dedupe against a write that cannot be
  deduped, and the composer is disabled with a visible reason while the socket
  is down instead. The reconnect-and-refetch path above already covers what
  matters: nothing said while you were away is lost.

**Typing** is a leading-edge throttle — one `typing` emit per 2s window, first
keystroke immediately, because a trailing debounce would delay the indicator by
its own window. There is no stop event: the receiver drops a name 4s after its
last `user_typing`. Names are resolved through the workspace directory like
every other name in the UI; the event carries only a user id.

**Names — added 2026-10-15.** The directory is one query per workspace, stale
after 5 minutes. An id it doesn't hold refetches it once, joining a fetch already
in flight (`cancelRefetch: false` — TanStack's default cancels and restarts it);
the short id shows meanwhile. An id seen before a fetch that lands without it is
*departed* and asks for nothing more until a fetch for another reason lands (a
mount, a window focus, a reconnect — a reconnect counts even when it joins the
tracker's own fetch; a stale mount or focus refetch that joins one does not).
Every socket connect refetches the directory. **Renames are not pushed to other people**: a
changed name shows at the next refetch after the 5 minutes are up (a mount, a
window focus, a reconnect, or an unknown id). Code: `features/channels/directoryRefresh.ts`.

**Names — the renamer's own tab updates at once (added 2026-10-21).** On a successful rename
(`features/settings/useProfile.ts`), `applyRename` writes the new name into the session profile,
the cached `['me', id]` and every cached workspace directory, so the sidebar and the user's own
messages agree immediately. It runs from the mutation's own `onSuccess`, so leaving Settings
mid-save still renames. In order and synchronously it cancels directory and profile reads in
flight (their answers are discarded), writes, then invalidates every cached directory so each is
re-read after the commit. A renewal or switch whose `GET /users/me` was answered before the
rename keeps the session's profile (`updateProfile` in `session.ts`); a read begun after it is
adopted as it is. The `name` claim in the access token stays stale for up to its life.

**Threads — added 2026-10-02** (register D8a, ADR 261002). Single-level; the code
is in `/features/threads`.

- **The panel** is `<aside aria-label="Thread">`, 20rem by default and resizable (§3), in the channel's
  right column **in place of** the member panel (below 768px it covers the message
  view instead — §3, *Layout below 768px*). It shows the root, the replies
  oldest first, then a composer, and never touches the channel's read state.
- **The URL owns it**: `?thread=<rootId>`. Opening pushes (Back steps A → B → none);
  closing replaces and deletes only `thread`, so `?message=` survives and Back does
  not reopen it. Switching channel drops it; a channel that 404s renders no panel.
- **The cache**: one infinite query per root at
  `['messages', ws, channelId, 'thread', rootId]`, nested under the channel's
  history key. The join ack refetches history by its exact key (§5.4) and then
  invalidates `['messages', ws, channelId, 'thread']`, which refetches an open
  thread. Each page carries the root and its slice of replies.
- **Event routing** by `threadRootId`: a reply goes to its thread's cache and
  never into history; a top-level event goes to history and replaces the root in
  its own thread entry. History takes a **new** row only from `message_received`
  and its own sends — edits, deletes, summaries and the panel's results use
  `replaceMessage`, which adds nothing. `thread_summary_changed` *sets*
  `replyCount`/`lastReplyAt`, never adds, and — like every live event — is applied
  again when a history or thread fetch in flight resolves, since that fetch may have read
  the root before the reply; a reply's send makes no optimistic
  count bump.
- **Scroll**: older replies load at `scrollTop < 120` and hold position by the
  height added; a new reply sticks to the bottom when it is yours or when the
  reader was within 80px of it, measured before the render; and a reader at the bottom
  stays there when a reply, the root or the panel changes height, except while an older
  page is being anchored.
- **Drafts**: `threadDrafts[rootId]` in the store, apart from the channel's.
- **A thread that is not there** (no data and an error, or a root from another
  channel) shows "This thread isn't available."; a failed refetch over loaded data
  keeps showing the thread.

**Message actions — added 2026-11-23** (register D47, ADR 261123). Code: `features/channels`.

- **One "⋯" at every width**, in the channel and the thread panel; no hover row. It appears on
  every message that allows an action and on none that doesn't: `offeredActions`
  (`actionRules.ts`) is the rule — react always, reply for a top-level row with a thread to open,
  **Copy link** (gh-19) for every confirmed message, edit for the author, delete for the author
  or a channel admin; **a deleted message offers Copy link alone**, a pending one nothing. The
  order is always react, reply, Copy link, edit, delete. Hiding is a courtesy; the server
  decides. Delete is immediate.
- **Copy link** writes the absolute link (`absoluteMessageLink`) to the clipboard and shows
  "Link copied" (`role="status"`) beside "⋯" for 2 s, a new copy restarting the timer; a
  rejected write shows "Couldn't copy the link." for 2 s.
- **Markup and keys**: a WAI-ARIA menu button — `aria-label="Message actions"`,
  `aria-haspopup="menu"`, `aria-expanded`, `aria-controls` — and a `role="menu"` of `menuitem`
  buttons. Opening focuses the first item; ArrowDown/ArrowUp and Tab/Shift+Tab move, wrapping;
  Home/End jump; Enter and Space choose. Tab stays in the menu, which is a portal at the end of
  `<body>`.
- **React** swaps the menu's items for the six emoji in the same popup (`aria-label="Add a
  reaction"`), focus on the first.
- **Placement**: a portal on `document.body`, `position: fixed`, so the scrolling list and panel
  cannot clip it. `placeMenu` opens it below "⋯" if it fits, otherwise above, clamped 8px inside
  the viewport, right-aligned to "⋯"; it is placed again on any scroll or resize. A scroll does
  not close it.
- **Closing**: a `pointerdown` outside (DOM containment against the portal's node), Escape, or a
  choice — never blur, which races the option's click. Closing returns focus to "⋯". On an
  outside press with focus in the menu, "⋯" takes focus first and the press's own default then
  applies (a press on an input focuses it).
- **One at a time**: `openMessageMenu` in the chat store holds the open instance's id (client
  state, D24). The offered actions changing under an open menu closes it, compared by value.
- **Focus when "⋯" goes away**: when a message's "⋯" is removed with its row, focus moves to the
  nearest `[data-focus-fallback]` — the message list's scroller, or the thread panel — never the
  body. A **live delete** no longer removes it (a tombstone keeps "⋯", Copy link): it is a change
  to the offered actions, which keeps "⋯", closes the menu and returns focus to "⋯" (gh-19). A
  change to the offered actions (a role change) does the same. Closing the thread or switching channel takes the menu away with its surface and
  claims nothing about focus. After editing, saved or cancelled, focus returns to "⋯", which stays while editing.

### 5.4 Search — added 2026-10-02

Over `GET /api/v1/search/messages` (doc 02, D8c, D52).

- **The box** is at the top of `/search` (`role="search"`), in every state of the page, and
  focused on arrival — and again whenever it remounts (below). The sidebar has a **Search** row
  that opens the page, not a field (gh-34). Enter submits the trimmed
  text (at most 200 characters) to `/search?q=…` from any route; blank submits nothing unless
  the page already holds filters. It shows the words of the query on `/search` and is empty
  elsewhere (it remounts when the query string changes). Submitting the search already on
  screen refetches it and adds no history entry.
- **Filter syntax — added 2026-12-01 (D52).** The box turns `from:@name`, `in:#channel`,
  `in:@name` (the DM with that person), `after:YYYY-MM-DD` and `before:YYYY-MM-DD` into the
  query parameters `from`, `in`, `after`, `before`; the rest is `q`. The syntax exists only
  here — the server takes parameters (`features/search/searchSyntax.ts`). Prefixes are
  case-insensitive; names are display names, case-insensitive and Unicode-normalised, **exact
  match only**; an unquoted name takes the longest run of words that is a name, and quotes
  (`from:@"Grace Hopper"`) end it. A date is local midnight in the browser's zone starting that
  day: `after:` includes it, `before:` excludes it. A token that does not resolve is never
  dropped: it stays in `q` as words and shows a warning ("No one called @gracy") derived from
  the text, so a reload shows it too.
- **Resolution happens in the box**, on submit, against the directory and the channel list the
  shell already caches (the first page of the list: `in:#name` for a channel beyond it stays
  as words). If a `from:`/`in:` token misses — no data yet, or a name newer than the cache — the
  box refetches **both** once (joining a fetch in flight, a failure swallowed), parses again,
  and only then leaves what still misses as words; text with no miss navigates at once. A
  submit still waiting when the workspace changes goes nowhere.
- **Filters live in the URL** (`/search?q=&from=&in=&after=&before=`, an empty `q` omitted), so
  a reload or a shared link searches the same thing. On `/search` a submit keeps the filters
  already there and adds the new ones (`from`/`in` unioned, a typed date replaces); from any
  other route it starts fresh. Each filter shows above the results as a removable chip
  ("Search filters": `from: <name>` or `from: Unknown person`, `in: #general` or the partner's
  name, `in: #…` for a channel that cannot be named, `after: YYYY-MM-DD`); × searches again
  without it. A workspace switch drops all four filters (ids belong to the old workspace) and
  keeps `q`. Too many filters is the server's 400, shown through the problem banner. With no
  words the empty page reads "No messages match these filters."
- **The results route** `/search` is protected and inside the shell. The cache key is
  `['search', workspaceId, q, filters]`, so a workspace switch reads a different entry. Results are
  newest first as served, plain text, no match highlighting; "Load more" follows `nextCursor`
  (a short page with a cursor still has a next page). The list is a snapshot: focus and
  reconnect refetches are off, and a return to the page shows the cached list then refetches
  it. A failed first fetch shows the problem with Retry; a failed later page keeps the list.
  A blank `q` with no filter fetches nothing. Channel names come from the channel list, and from the channel
  detail (once per channel) for channels outside it, `#…` while unknown. A result in a direct
  message shows the other person's name, with no `#` (`channelTitle`, §5.2).
- **A result is a link** to the message, built by `messageLink` — `/c/<channelId>?message=<id>`
  — and **every message has one** (gh-19, D53; a reply's is `/c/<channelId>?thread=<rootId>&message=<id>`).
  **The jump** lives in `MessageList` (`useMessageJump`): it decides only while history is idle.
  A target not already loaded is **one request for the window around it** (`?around=`), however
  far back — there is no page cap — then it centres the target and highlights it for 2 s
  (`data-highlighted="true"` on the `message-item`, a tombstone too), and removes `?message=`
  with `replace`. A target that is not there (a 404 on the window, or a window without it) returns
  to the present with "That message isn't here any more." and never the list's error; any other
  failed fetch ends it with the list's own error. Leaving the channel or navigating the
  parameter away abandons it; a different target restarts it (latest wins).
- **A reply link** loads the channel around the **root**, highlighting it as well, and the thread
  panel (`useThreadJump`) pages the replies back with no cap to the reply and highlights it; a
  reply the thread doesn't hold shows the same notice in the panel. `?message=` is removed by the
  channel's jump alone and `?thread=` stays; the thread's jump captures its target and is not
  abandoned by that removal.
- **Exception to the read rule:** while a jump runs nothing is marked read and a new message
  does not pull the list to the bottom; a read held by the throttle when the jump starts is
  sent at once, and reading resumes when the highlight ends.
- **Page fetches never cancel a refetch, and a refetch never cancels a page fetch** (§5.2).

### 5.3 Canvas (Yjs over Socket.IO)
- One `Y.Doc` per open document. A **custom Socket.IO provider** bridges Yjs ↔ the `/canvas`
  namespace:
  - On `join_document`, perform the sync handshake (`sync_step1`/`sync_step2`, Canvas doc §3.2),
    feeding the server's state into the local `Y.Doc`.
  - Local Yjs `update` events → emit `sync_update(documentId, update)`.
  - Incoming `update` → `Y.applyUpdate(doc, update)`.
  - **Presence** is not Yjs awareness (register D51) — see *Presence (gh-17)* below.
- Initial load may also use REST `GET /documents/{id}/snapshot` to seed before the handshake
  on slow connections.
- The renderer subscribes to the `Y.Doc` and redraws on change; all editing mutates the
  `Y.Doc`, never local-only state.

**Sharing a design (gh-40, D56).** An open design's header has **Share** and **Copy link**. Copy link
puts `<origin>/d/<id>` on the clipboard and says "Copied" for two seconds. Share opens a dialog over the
channel list the sidebar already loads, narrowed to the caller's memberships (`myRole !== null`, because
`GET /channels` also returns public channels the caller never joined) — channels in server order, then DMs
by name — with a substring filter and a text box seeded `<name> <absolute link>` when it opens. Ctrl+Enter
or Cmd+Enter sends, as a top-level message over the live socket (`emitSend`); a socket that is not
connected refuses at once, so Share says "not connected" while the socket is down rather than waiting
out the acknowledgement timeout. A person removed from a *public* channel can still share to it: the
server does not refuse that send. A failure keeps the dialog,
text and choice; success closes it and says "Shared to <where>", linking to the message, for five seconds.

**As built (gh-16).** `features/canvas/`:
- **The document** is `doc.getMap('shapes')`: shape id (UUID v7) → a `Y.Map` of `type`
  (`rect`/`ellipse`/`text`), `x`, `y`, `width`, `height`, `rotation`, `fill`, `stroke`, `text?`,
  `z`. `shapes.ts` is the only code that reads or writes it: fields are set on the shape's
  existing map (never replaced, so a move concurrent with a delete ends deleted), one
  `transact` per operation, an unknown type is left alone and counted for `z`. Text is a plain
  string, last commit wins. D24: no shape in React state or Zustand.
- **The provider** (`canvasSync.ts`): every local update goes into `pending`; the first into an
  empty one opens a 50 ms window and the merged updates are sent **if joined**. The server emits
  `sync_step1` before the join ack, so an edit between the diff and the ack is kept and sent by
  the ack. A disconnect clears `pending` (the next handshake's diff covers it). The handshake
  sends a diff unless it has no structs *and* an empty delete set — not "vectors equal", which
  would lose an offline delete — so a doc holding any delete appends one extra row per
  handshake, harmlessly. **Nothing over `MAX_UPDATE_BYTES` is sent**: such a window or diff is
  dropped and treated as the server's 413, so engine.io never closes the socket on it.
- **A refusal** (413) discards the `Y.Doc`, makes a fresh one, rejoins on the same socket and
  shows "That change was too large and was undone" until dismissed.
- **The canvas socket's lifetime** (`useCanvasDoc`, plan decision 17): opened by the open design,
  keyed on the access token, closed on leaving `/d/:id`; a token rotation keeps the same doc.
  This is "created lazily" of §5.1, and is why Messaging's lives in `ChatLayout` and this does not.
- **Konva** is imported only by `CanvasStage.tsx`; Vitest stubs it. Keys are heard on `document`,
  as Konva's container takes no focus. The layers panel lists the frontmost shape first.
  Pan and zoom (25%–400%) are the viewer's own and are never sent.

**Presence (gh-17; register D51).** `features/presence/`:
- **Wire.** `awareness_update(documentId, {cursor, selection})`, JSON, never with an ack; the
  server stamps `userId` and `connectionId`. `peer_joined` makes everyone re-send their state at
  once (so an idle peer shows without waiting), `peer_left` removes a connection. Presence keys
  on the **connection**; the header on the person.
- **Where it lives.** `PresenceStore`, a small external store read through
  `useSyncExternalStore` — not TanStack Query (nothing to fetch; the server holds none) and not
  Zustand (D24). `DesignView` creates one per open design; the header and the editor read it.
  `AwarenessClient` binds it to the design's socket. **Incoming events are never gated on the
  join ack** (`peer_joined` goes out before it, and peers' answers land first); only *sending*
  waits for it.
- **Timings.** Pointer: at most one send per 50 ms, leading and trailing; `null` (pointer
  left) at once, dropping a trailing point. Selection: at once. Heartbeat: a fixed 15 s from the
  ack. A peer silent for 30 s is dropped — a client rule, mirroring
  `CANVAS_AWARENESS_TIMEOUT_SECONDS`. On the socket's own `disconnect` every peer is cleared.
- **The pointer** is heard on the editor's DOM wrapper (`onPointerMove`/`onPointerLeave`, so
  touch too), not through Konva, which sends no stage events while a shape is dragged.
- **Drawing.** Cursors are a DOM layer over the stage placed with the editor's own `View`; a
  selection outlines the shape in Konva (`remoteOutlines`, under the `Transformer`, not
  listening) and puts an initials chip beside the layers row. Names come from the directory
  (`useWorkspaceMembers`), never from a payload. When two people have a shape selected, the
  outline is the colour of whoever's selection **changed** last — a heartbeat repeating one does
  not swap it.
- **Colour** is `PRESENCE_COLOURS[fnv1a32(userId) % 12]`, none of them in the fill palette.
  **Initials** are the first character of the first and last word of the name. **The header**
  shows you first ("{name} (you)"), then others in the order they arrived, at most five people
  and then "+N".

---

## 6. Assets (direct upload)
1. `POST /assets/upload-url` → presigned PUT.
2. `PUT` the file bytes **directly to Garage** (show progress).
3. `POST /assets/{id}/confirm`.
4. Reference the returned `assetId` in a message (`attachments`) or canvas image node.
5. Render through a URL **Messaging** mints —
   `GET /messages/{id}/attachments/{assetId}/download-url` (register D43; Asset has no public
   download route). `thumbnail-url` is not built.

**Message attachments — built 2026-10 (issue 4).**

- **Attach by the paperclip, a drop or a paste.** Each file becomes a *chip* (client state,
  Zustand, keyed by channel) that uploads while the person keeps typing. The runner
  (`features/attachments/uploads.ts`) is plain async code **outside React**, so a channel
  switch cannot stop it and the finished upload lands in the chips of the channel it began in.
- **Rules are checked before anything is requested**, in the server's words: PNG, JPEG, GIF,
  WebP or PDF (no SVG), 1 byte to 50 MB, a name of 1–255 characters. A file that breaks one
  becomes a `failed` chip saying why, counts towards ten until removed, and is never uploaded.
- **All or none for a batch.** A batch that would take the message past ten adds nothing and
  says "At most 10 files per message — 3 attached, 8 added."
- **Paste.** A clipboard with text and a file (Excel, Word) pastes the text and attaches
  nothing; files and no text attach. Only the browser's generic `image.png` is renamed
  `Pasted image <yyyy-mm-dd hh.mm.ss>.png`, in local time.
- **Send waits for every chip to be `ready`**, and for there to be no more than ten; a message
  may be only files. The chips leave with the send and come back if it is refused, **in front
  of** anything attached since, even past ten — then Send is off and the composer says "At most
  10 files per message — remove 1." Nothing a person chose is dropped. Restored text goes in
  front of what was typed since, joined by one line break.
- **✕** on a chip cancels its upload (an `AbortController` per upload, checked before each of
  the three steps and passed to each request) and removes it. A workspace switch, or the shell
  unmounting on sign-out, cancels every upload and empties every channel's chips: a token is
  scoped to one workspace. The asset stays `pending` in Asset (register D16).
- **Showing a message's files.** Images inline, capped at 240 × 320 px; PDFs as a chip with
  the name, the size and a Download button. Name, type and size are the message's own, so a
  chip renders with no request and still does when Asset is down. A message still pending
  (`temp:` id) shows the chips' metadata and fetches no URL; a tombstone shows nothing.
- **A URL is stale at 780 s** (it lives 900 s), and staleness matters at three moments only: a
  **mount** that finds it stale refetches and shows no `src` until the new one lands; a
  **click** uses the cached URL only if it is fresh; an `<img>` that fails to load refetches
  **once**, then offers "Couldn't load — retry". A *mounted* image keeps its URL — the query
  refetches on no focus, no reconnect and no interval.
- **A click opens the window synchronously**, then sends it to the URL once a fresh one has
  arrived (`window.open` after an `await` loses its user activation in Safari and is
  blocked). A PDF navigates the page to a URL signed `Content-Disposition: attachment`, which
  downloads and leaves the page where it is.

---

## 7. Cross-Cutting
- **Error handling:** parse RFC 7807 Problem Details (Conventions §4.2) into typed UI errors;
  show `errors` map on forms.
- **Offline / reconnect:** queue outgoing chat sends while disconnected; Yjs naturally
  reconciles canvas edits on reconnect.
  **Neither half is built — noted 2026-08-16.** There is no outgoing send queue:
  the composer is disabled while the socket is down, and a send that is refused
  or times out rolls back and surfaces its problem detail (§5.2). A queue would
  need ordering, durable storage and dedupe against a write with no idempotency
  key, and the reconnect-and-refetch path already covers what matters — nothing
  said while you were away is lost. Yjs reconciliation is Canvas's, and Canvas
  is scaffold.
- **Observability:** browser OTel SDK → collector; propagate `traceparent` on REST calls so
  traces stitch across SPA → service → worker.
- **Accessibility & i18n:** plan from the start (Open Decision on i18n lib).

## 8. Non-Functional & Limits
- First meaningful paint and channel-switch should feel instant (optimistic + cached).
- Canvas target 60 fps with N live cursors; throttle awareness broadcasts (~30–60 ms).
- ~~Respect server limits (message length, attachment count/size) client-side before sending.~~
  **Corrected 2026-08-16, for message length specifically.** The composer does
  **not** pre-check the body against `MESSAGING_MAX_BODY_CHARS`, and the
  textarea carries no `maxlength`. Two reasons, and the first is the one that
  generalises: a second copy of a server rule is a copy that drifts from the one
  guarding the database, which is the same call `CreateChannelDialog` makes for
  channel names. The second is that pre-validating would mean the over-long send
  never leaves the browser — no optimistic row, nothing to roll back, and the
  behaviour the rejected-send path exists to provide could not be exercised at
  all. Attachment count and size are untouched by this and stay as written — and built as
  written (§6): a *file's* type, size and name are checked before an upload starts, because
  there the answer is not a send to roll back but a chip that says why.
- PWA/offline shell for the mobile path; service worker caches the app shell, not data.

## 9. Open Decisions
- **User preferences — decided 2026-10-21 (register D28), built for the clock.** They are
  Auth's: `user_preferences`, `GET`/`PATCH /users/me/preferences` (doc 01 §3–4), per user and
  not per workspace. The SPA holds them in TanStack Query only (`features/settings`);
  `ChatLayout` provides the clock to the three places a time is shown (`MessageItem`,
  `ThreadSummary`, `SearchResult`) through `ClockContext`, so a choice re-renders cached
  messages without refetching them. The Settings page (`/settings`, inside the chat shell,
  reached from your name in the sidebar — in the drawer below 768px) offers Automatic / 12-hour / 24-hour and reads the
  profile and preferences from the server on every visit. A theme toggle, a locale and
  notification settings (Worker D18) are each one more validated key — none is built, and the
  palette is light-only: preferences exist and hold no theme (D55, doc 08).
- **React Native vs. PWA** for mobile — separate codebase vs. shared (the architecture lists
  both). Affects how much of `/lib` is platform-agnostic.
- ~~**Canvas renderer:** Konva vs. PixiJS/WebGL vs. custom.~~ — 🟢 **Decided 2026-12-01
  (register D21):** Konva via `react-konva`.
- ~~**Styling:** Tailwind vs. CSS Modules.~~ — 🟢 **Decided 2026-08-15 (register D26).**
  Tailwind CSS v4. See §2 and the
  [ADR](../adr/260815-tailwind-v4-for-spa-styling.md).
- ~~**Refresh-token storage:** HttpOnly cookie vs. in-app secure storage.~~ — 🟢 **Decided
  2026-07-28 (register D22).** `HttpOnly; Secure; SameSite=Strict` cookie; the SPA stores no
  token at all. See §4 and the
  [ADR](../adr/260728-refresh-token-in-an-httponly-cookie.md).
- **Typed clients:** 🟡 generated, and now implemented for Messaging (2026-08-15).
  `python -m messaging.openapi` writes `src/frontend/openapi/messaging.json`,
  `npm run generate:api` turns it into `src/types/messaging.ts`, and
  `openapi-fetch` provides the client. Generating from a committed file rather
  than a live service keeps `npm run build` free of a running stack. The other
  services follow the same shape when they gain an API.
- ~~State manager choice (Zustand vs. Redux Toolkit).~~ — 🟢 **Decided 2026-08-15
  (register D24).** TanStack Query for server state, Zustand for client state.
  See §2 and the
  [ADR](../adr/260815-tanstack-query-and-zustand-for-spa-state.md).
