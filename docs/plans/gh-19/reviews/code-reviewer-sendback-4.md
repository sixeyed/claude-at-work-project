# Send-back to the test-writer — gh-19, from the code-reviewer (round 1)

One major bug has no approved test covering it. Per D32 it is fixed test-first: the test pair
writes the red test, the test-reviewer gates it, and the code-writer fixes the code against it.
Everything else is reviewed, and the full review is `reviews/code-reviewer-1.md` (finding 1 here;
finding 2 is minor and left for the human). The plan doesn't need to change: decision 18, Req 6
and doc 06 §5.2 ("starts at its newest message") already say what is right.

## What is wrong

`MessageList.tsx`: `returnToPresent` resets history to the latest page. The scroller is replaced
while it loads, and the new one mounts at `scrollTop` 0. The layout effect sticks it to the bottom
only if `wasAtBottom.current` is true. **Jump to latest** sets that flag first (`onJumpToLatest`).
The other two callers don't:

1. **Decision 18, a send from a detached window.** The reader is anywhere but the window's
   bottom. The list returns to the present at the latest page's *top*, and the confirmed message
   sits out of view below.
2. **Req 6, a missing link followed on an open list the reader has scrolled up.** `around` → 404 →
   `missing` → `returnToPresent`. The notice shows over the latest page's oldest row. The old
   give-up path scrolled to the bottom explicitly, so this is a regression.

## What ran

I wrote probes in the sketch, on the approved files' own helpers. In each, the present's plain
request is held about 300 ms, as a network would hold it. Without the hold, jsdom answers before
React renders the loading state, and the same fault shows as `scrollTop` staying where the reader
left it.

- `MessageList.window.test.tsx` helpers: `serveHistory({ plain: held })`, `openWindow()`. Then
  `scrollerEl().scrollTop = 300` and `fireEvent.scroll`; the send acks after 50 ms with
  `m(17, …)` (as `sending while detached…` does); click **send**, wait for "sent from the window".
  Result: `expected +0 to be 1200`. **The same with `scrollTop = 700`** (the window's bottom)
  passes, at 1200.
- `MessageList.jump.test.tsx` helpers: `layoutEveryElement({ clientHeight: 500, scrollHeight: 1200,
  scrollTop: 0 })`, `renderList({ nav: [target] })` on the plain latest page, wait for
  "message 60". Then `scrollTop = 300` and scroll; `server.use` a handler that answers
  `around=<unknown>` with `problem(404, 'No such message.')` and holds the plain request; then
  `go(target)`, wait for the `status` notice and "message 60". Result: `expected +0 to be 1200`.
  From `700` it passes.

With `wasAtBottom.current = true` as the first line of `returnToPresent`, both probes pass. So do
`MessageList.jump`, `.window`, `MessageList.test.tsx` and `ChannelView.link`: 46 of 46.

## Why it is not mine to fix

A reviewer never edits code. And this is a behaviour no approved test covers, which this repo
fixes test-first (CLAUDE.md, D32).

## The smallest fix I'd expect

- **Tests (RED, test-writer):** add two tests, each with its positive, in the files above:
  - `.window`: `sending from the middle of a window returns to the present with the newest
    message in view`. The reader is at 300, the present is held, and afterwards the new
    scroller's `scrollTop` is 1200 and "sent from the window" is shown.
  - `.jump`: `a missing link followed on a scrolled list opens at the present, at the newest`.
    The reader is at 300, `around` answers 404, the present is held; the notice shows, and
    afterwards `scrollTop` is 1200.

  Each should fail today with `expected +0 to be 1200`. Reuse the probes' shape above.
- **Code (GREEN, code-writer):** in `MessageList.tsx`'s `returnToPresent`, set
  `wasAtBottom.current = true` before the state updates. `onJumpToLatest`'s own line then becomes
  redundant and may go. I ran this fix against both tests' shapes and they pass.
