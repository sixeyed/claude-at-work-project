# A reader at the bottom stays at the bottom when a message grows

## Summary

A reader watching the newest messages loses them when a message already on screen gets taller. A reaction chip, a "N replies" summary, an edit or an image finishing loading pushes the content down, the list stays where it was, and the newest message is cut off below its author's name. The message list and the thread panel both re-scroll only when a message is *added*, never when one *grows*. A reader at the bottom should stay at the bottom, whatever made the content taller.

Seen constantly on gh-52's demo, where the replay adds a reaction 5–90 s after each message; the same happens on `main` whenever someone reacts or replies.

## Services touched

**The SPA only.** Read `docs/design/06-frontend-spa.md` §5.2 — *Read state* (when a channel counts as read, "the bottom is measured … never assumed"), the jump and "Jump to latest" rules, and the thread panel's *Scroll* rule — and `src/frontend/src/features/channels/MessageList.tsx` and `src/frontend/src/features/threads/ThreadPanel.tsx`.

## What exists already

- **The message list** (`MessageList.tsx`) is a plain scrolling element, not virtualised. Its `useLayoutEffect` keyed on `messages.length` (and `isPending`, `jump.jumping`, `detached`) does two things: after an older page is prepended it adds the height gained to `scrollTop`, so what the reader was looking at stays put; otherwise, when the count grew and `wasAtBottom` was true (and no jump is running and the window has reached the present), it sets `scrollTop = scrollHeight`. Then it measures and sets `atBottom`.
- **"At the bottom"** is `scrollHeight − scrollTop − clientHeight < STICK_THRESHOLD` (80px), measured on every scroll event (`onScroll`, `onScrolled`) into `wasAtBottom` and `atBottom`.
- **Read marking** follows `atBottom`: `beingRead = attending && atBottom && !jump.jumping && !detached`.
- **The thread panel** (`ThreadPanel.tsx`) has the same shape: a `useLayoutEffect` keyed on `replies.length` anchors a prepend, and sticks to the bottom when a reply is added and the reader was at the bottom or the reply is their own. It imports `STICK_THRESHOLD` and `LOAD_THRESHOLD` from `MessageList`.
- **What grows a row after it is drawn:** a reaction chip (`MessageItem`), the thread summary under a root, an edited body, a link or mention re-rendering with a new name, an attachment image loading (`AttachmentList`, its URL fetched first), and the unread divider appearing or going.
- **Growth fires no scroll event**, so `wasAtBottom` and `atBottom` stay `true` after it although the bottom is now out of view.
- `CanvasStage.tsx` already uses a `ResizeObserver`; jsdom has none, so Vitest tests of one stub it.

## Requirements

1. **A reader at the bottom stays at the bottom.** In the message list and in the thread panel, when the scrolled content's height changes for any reason, and the reader was within 80px of the bottom (`STICK_THRESHOLD`) as last measured before the change, the list is scrolled to the bottom again.
2. **Any cause counts.** Req 1 keys on the content's size, not on what changed it: a reaction, a thread summary, an edit, an image loading, the unread divider, a font loading, or anything added later.
3. **A reader who has scrolled up is never moved** by Req 1 — the same as today for a new message.
4. **No pull-down while seeking.** In the message list, Req 1 does nothing while a jump to a message is running or while the loaded window is detached from the present — the same conditions under which a new message does not pull the reader today.
5. **A prepend keeps its anchor.** Loading an older page above still adds the height gained to `scrollTop`; Req 1 never scrolls to the bottom because of a prepend.
6. **The bottom stays measured.** After a re-scroll under Req 1, `atBottom` and `wasAtBottom` are measured again, as after any programmatic scroll (doc 06, *Read state*).
7. **Shrinking needs nothing.** When content gets shorter (a reaction removed, a message deleted), the browser's own clamping is enough; this issue adds nothing for it.

## Where the rules meet

- **Req 1 and a new message in the same render:** one scroll to the bottom, not two, and the newest message is fully in view once the render and any growth it caused have settled.
- **Req 1 and read marking:** today growth leaves `atBottom` true while the newest message is out of view, so a channel counts as read with its newest message unseen. With Req 1 and Req 6 the reader really is at the bottom whenever `atBottom` says so. Nothing about *when* a channel counts as read changes.
- **Req 1 and the reader scrolling at the same moment:** a scroll event is the reader's latest word. If it leaves them more than 80px up, Req 1 does not fire for a growth after it.
- **Req 1 and the thread panel's own-reply rule:** your own reply still sticks to the bottom as today, wherever you were; Req 1 then keeps you there as the reply's row settles.

## Paths each rule holds on

| Path | What must be true |
|---|---|
| At the bottom of a channel; someone reacts to the newest message | the chip is in view; the list is at the bottom |
| At the bottom; someone replies in a thread whose root is on screen | the root's "N replies" line grows; the newest message stays in view |
| At the bottom; a message with an image arrives and the image loads after | the whole image and the row are in view once it loads |
| At the bottom; a message on screen is edited longer | the newest message stays in view |
| Scrolled up more than 80px; anything grows | the reader's `scrollTop` is unchanged |
| Opened from a `?message=` link (jump running) | no pull to the bottom while it runs |
| A detached window ("Jump to latest" showing) | no pull to the bottom |
| Older page loading above | the prepend anchor holds; no jump to the bottom |
| Thread panel at the bottom; a reaction on its last reply | the chip is in view |
| Thread panel scrolled up; a reaction on its last reply | the panel's `scrollTop` is unchanged |
| Phone layout | the same rules, in whichever pane is showing |

## What this assumes — check before building on it

- **Assumption:** a `ResizeObserver` on the scrolled content (not the scroller, whose own box does not change) reports every growth above; confirm the plan's choice of element with a test for at least a reaction and an image.
- **Assumption:** re-scrolling inside the observer's callback does not loop (scrolling does not resize the content).
- **Checked:** growth fires no scroll event, so `wasAtBottom` holds the value from before the growth (`MessageList.tsx`, `onScroll`).
- **Checked:** both components share `STICK_THRESHOLD`.

## Timing

```
t=0      reader at the bottom of #general (gap 0, wasAtBottom = true)
t=0      a reaction lands on the newest message; its row grows 38px
         same frame: the content's size changes → scroll to the bottom → measure (gap 0)
t=0      painted: the chip and the whole newest message are in view
```

At no point after the growth is a frame painted with the newest message cut off, beyond what a single `ResizeObserver` callback allows.

## Decided already

- The rule keys on the content's size, not on a list of causes (Req 2).
- The 80px threshold is unchanged and shared by both lists.
- Content shifting for a reader who has scrolled up is not in this issue.

## Tests

Vitest, beside each component, with `giveLayout` and a stubbed `ResizeObserver` the test can fire: in `MessageList`, a reader at the bottom is scrolled to the bottom when the content grows; a reader scrolled up is not; no re-scroll while a jump runs or the window is detached; a prepend still anchors; `atBottom` is measured again after the re-scroll. In `ThreadPanel`, at the bottom it re-scrolls on growth and scrolled up it does not. Add a `tests/bdd` scenario to `reactions.feature` only if the plan finds a key journey Vitest cannot reach.

## Record in this slice

- `docs/design/06-frontend-spa.md` §5.2: the stick-to-bottom rule for the message list (beside *Read state*) and the thread panel's *Scroll* rule — growth while at the bottom keeps the reader there.

## Not in this issue

- Holding what a scrolled-up reader is looking at when content above it grows.
- Changing `STICK_THRESHOLD` or when a channel counts as read.
- Virtualising the list.

## Acceptance — on the branch's preview

An ordinary preview (no `preview:demo`). Grace and Ada both belong to the shared workspace; each check signs both in fresh, at a desktop width of 1280×800.

1. Ada posts messages in the shared `#general` until it scrolls (create the channel if missing), then posts one more. Grace opens `#general` and is at the bottom. Ada reacts to her newest message. In Grace's window, without Grace scrolling, the reaction chip is inside the message list's visible area and the list is within 1px of the bottom. *On `main`: the chip is below the visible area and the list sits about one chip's height above the bottom.*
2. Ada opens a thread on a message in `#general` and replies until the thread panel scrolls. Grace opens the same thread and is at the bottom of the panel. Ada reacts to the last reply. In Grace's panel, without scrolling, the chip is in view and the panel is at the bottom. *On `main`: the chip is below the panel's visible area.*
3. `scripts/smoke.sh` passes.

## References

- gh-52 (the demo replay, where it was seen), gh-19 (message links and the jump), gh-41 (panels).
- `docs/design/06-frontend-spa.md` §5.2; register D31 (read state).
