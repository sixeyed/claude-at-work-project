# Resizable, hideable panels, and page keys in every pane

## Summary

On a wide screen, a person drags the sidebar and the right-hand panel (thread or members) to the widths they want, hides the sidebar when they want the room, and the browser remembers both. PageUp, PageDown, Home and End scroll whichever list has focus, the thread's replies as well as the messages, and PageUp/PageDown work from a composer. Below 768px nothing changes.

## Services touched

**The SPA only.** Read `docs/design/06-frontend-spa.md` §3 (layout, including "Layout below 768px", register D48) and its Threads section, and `docs/design/08-design-system.md` (Pop: the focus ring, 44px targets, no breakpoint variants).

## What exists already

- **The shell:** `ChatLayout.tsx` lays out a grid, `grid-cols-[16rem_1fr]` when wide: the sidebar `<aside data-testid="sidebar">` and `<main>`. `useNarrow()` (`lib/layout/useNarrow.ts`, `NARROW_BELOW = 768`) picks wide or narrow; narrow makes the sidebar a drawer behind ☰ (`data-testid="drawer-open"`).
- **The right column:** in `ChannelView.tsx`, `ThreadPanel` (`w-80`, 20rem, `<aside aria-label="Thread">`) when `?thread=` is set, otherwise `MemberPanel` (`w-64`, 16rem) for a non-DM channel. Never both.
- **The lists:** the message scroller in `MessageList.tsx` (`data-testid="message-list"`, `tabIndex={-1}`, no key handling); the thread's replies, `role="log" aria-label="Replies"` in `ThreadPanel.tsx`, not focusable. There is no PageUp/PageDown handling anywhere: in the message list it works only through the browser, after a click.
- **Counts:** a channel's `unreadCount` from `useChannels` (polled every 30 s), shown by `ChannelList`/`DirectMessageList`; mention counts from `useMentionCount` (`features/mentions/useMentions.ts`), shown on the sidebar's Mentions row.
- **The canvas** sizes itself to its container with a `ResizeObserver` (`CanvasStage.tsx`).
- **Nothing is persisted:** the SPA uses no `localStorage` (only `sessionStorage`, for sign-in).
- Pop: one global `:focus-visible` ring, components set no `outline-*`, and no `sm:`/`md:` variants (`designSystem.test.ts`).

## Requirements

1. **Two edges resize.** On a wide screen, the sidebar's right edge and the right column's left edge each have a handle. Dragging it changes that panel's width. The thread and member panels share one width, so switching between them doesn't change it.
2. **Limits.** The sidebar is 12–24rem, default 16rem; the right column 16–40rem, default 20rem. The message pane (or whatever `<main>` shows) is never narrower than 20rem: when the window is too narrow for both panels at their widths, the panels shrink toward their minimums first.
3. **A handle by keyboard.** Each handle is in the Tab order, with `role="separator"`, `aria-orientation="vertical"`, an accessible name ("Resize sidebar", "Resize panel") and its current value. Left and Right arrows move it 16px; Enter, and a double-click, reset it to the default. Its grab area is at least 44px wide; it draws as Pop's 2px ink edge.
4. **Dragging.** The panel follows the pointer live; the width is saved when the pointer is released. Text isn't selected during a drag, and the resize cursor holds even off the handle. Escape during a drag puts the width back where the drag began.
5. **Hide the sidebar.** A "Hide sidebar" button at the top of the sidebar hides it; `<main>` takes the width. A "Show sidebar" button then sits at the top left of `<main>`. Ctrl+\ (Cmd+\ on a Mac) toggles between the two. Hiding moves focus to Show; showing moves it to Hide. The sidebar's width is kept while hidden.
6. **What hiding would hide.** Show sidebar carries a dot: lime when the person has a new mention (`useMentionCount` above zero), otherwise paper when any channel or DM has unread messages, otherwise none. Its accessible name says so: "Show sidebar, new mentions" or "Show sidebar, unread messages".
7. **Remembered.** The two widths and whether the sidebar is hidden are kept per browser, in `localStorage`. A tab reads them when it opens; a change in one tab doesn't move another open tab. If storage can't be read or written, the defaults apply and nothing breaks.
8. **Everywhere wide.** Resizing and hiding apply on every page `ChatLayout` wraps: channels, designs, search and Mentions. The right column's handle appears only where there is a right column.
9. **Narrow is unchanged.** Below 768px there are no handles and no hide button, the drawer works as now, and the remembered values are ignored but kept; back above 768px they apply again.
10. **Page keys.** PageUp, PageDown, Home and End scroll whichever list has focus: the message list or the thread's replies. Both lists are in the Tab order and show the focus ring. In a channel or thread composer, PageUp and PageDown scroll that composer's list, while Home and End stay in the text; while the mention picker is open, the picker keeps its keys.

## Where the rules meet

- **Limits and the window (Req 2, Req 1):** a saved sidebar of 24rem and right column of 40rem in a 1000px window: the panels shrink toward 12rem and 16rem so `<main>` keeps 20rem. The saved values don't change; a wider window shows them again.
- **Hide and resize (Req 5, Req 1):** a hidden sidebar has no handle; shown again, it has its kept width.
- **Hide and narrow (Req 5, Req 9):** a hidden sidebar crossing below 768px: the drawer works as now; back above 768px, the sidebar is hidden again.
- **Thread and members (Req 1):** opening a thread over the member panel, or closing it back, keeps the right column's width.
- **Page keys and the picker (Req 10):** with the mention picker open in a composer, its own keys win; closed, PageUp/PageDown scroll the list.
- **Page keys and the focus fallback (Req 10):** the "⋯" focus fallback still lands on the message list or thread panel (`data-focus-fallback`).

## Paths each rule holds on

| Path | What must be true |
|---|---|
| First visit, nothing stored | defaults: 16rem, 20rem, sidebar shown |
| A reload | the stored widths and hidden state |
| A second tab opened after a change | the latest stored values |
| Private browsing, storage refused | defaults, no error |
| A design page | the sidebar resizes and hides; the canvas follows (its `ResizeObserver`) |
| A thread opened, closed, swapped for members | the right column keeps its width |
| Rotating a tablet across 768px | Req 9; an open thread stays open (D48) |
| A mention arriving while the sidebar is hidden | the dot turns lime when the count updates |

## What this assumes — check before building on it

- **Ctrl+\ and Cmd+\ have no default action** in current Chrome, Firefox and Safari, so the app may take them; the plan checks, and picks another chord only if one does.
- **`useMentionCount` and the channel list can be read outside the sidebar's components** without a second fetch: they are TanStack queries with shared keys.
- **The replies box is the thread's scroller** (`role="log"`, `min-h-0 flex-1 overflow-y-auto`), so making it focusable gives PageUp/PageDown to the right element.
- **Pointer capture** (`setPointerCapture`) keeps a drag going when the pointer leaves the handle.

## Timing

```
t0     pointerdown on a handle   → drag starts; width W0 noted
t1…tn  pointermove               → width follows, clamped to Req 2
tn     pointerup                 → width saved to localStorage
or tn  Escape                    → width back to W0; nothing saved
```

## Decided already

1. Scope is Req 1–10; *Not in this issue* stays out.
2. The limits and defaults in Req 2, the 16px keyboard step and Ctrl/Cmd+\ (subject to its assumption).
3. Layout is remembered per browser, not per account.
4. This is wide-screen work; gh-35 (phone layout) comes later and builds on it. No register entry this depends on is 🔴; D48 (the narrow layout) is kept as is.

Left to the plan on purpose: where layout state lives (a Zustand store with its own storage key, or a hook), how the grid takes the widths, and the handle's exact drawing within Pop.

## Tests

- **Vitest below the journey:** clamping (each limit, the 20rem rule, a narrow window), the keyboard step and reset, Escape mid-drag, saved on release only, storage refused, the hide toggle and its focus moves, the dot's three states and names, narrow ignoring both, PageUp/PageDown in each list and from each composer, the picker keeping its keys.
- **One BDD journey:** Ada widens the sidebar, hides it, reloads, and finds it hidden with the width kept when she shows it.

## Record in this slice

- Register: a new entry **D57**, "Resizable, hideable panels": the limits, per-browser memory, Ctrl/Cmd+\, wide only. 🟢 once built.
- Doc 06 §3: the wide layout's two edges, limits, hiding, what is stored and under what key, and the page keys; the Threads section's "20rem wide" becomes the default.
- Doc 08: the resize handle and the Show sidebar dot, if they add a component rule.

## Not in this issue

- The phone layout (gh-35).
- Separate widths for the thread and member panels.
- Syncing layout across tabs or devices, or to the account.
- Any other keyboard shortcut.
- gh-40 (links in messages) touches `MessageText`, not the layout; the two can be built in either order.

## Acceptance — on the branch's preview

With Ada and Grace, each in their own browser profile so their stored layouts are their own. Each check fails on `main`, which has no handles, no hide and no page keys in the thread. First, Ada creates a public channel `#panels-<n>` (a new `<n>` each run) and Grace joins it.

1. Ada drags the sidebar's edge to about 20rem and reloads: the sidebar is still about 20rem.
2. With the keyboard only, Ada tabs to the sidebar's handle: Right Arrow widens it by 16px; Enter puts it back to 16rem.
3. Ada opens a thread in `#panels-<n>`, widens the right column to about 30rem, closes the thread so the member panel shows: it is the same width.
4. Ada hides the sidebar: `<main>` fills the window. Ctrl/Cmd+\ shows it again. She hides it and reloads: it is still hidden.
5. With Ada's sidebar hidden, Grace posts `@ada look` in `#panels-<n>`: Ada's Show sidebar button gets the lime dot within the count's next update.
6. Ada posts a message and 40 replies to it (by the API), opens the thread, tabs to the replies: PageDown scrolls them. In the thread composer, PageUp scrolls them up.
7. In `#panels-<n>`'s composer, PageUp scrolls the messages up.
8. At 600px wide: no handles, no hide button, ☰ opens the drawer. Back at 1280px: Ada's widths and hidden state return.

## References

- `docs/design/06-frontend-spa.md` §3 and Threads; `docs/design/08-design-system.md`; register D48, D55
- `docs/adr/261123-a-responsive-layout-below-768px.md`
- gh-9 (PR #14), the narrow layout; gh-34 (PR #38), the sidebar as Pop draws it
