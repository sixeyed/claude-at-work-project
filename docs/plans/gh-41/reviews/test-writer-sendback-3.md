# Send-back — gh-41, from the test-writer (round 3) to the plan-writer

Passing on the code-reviewer's send-back finding 2 (`reviews/code-reviewer-sendback-3.md`): it needs a plan decision
before the tests can change. Finding 1 is done (see `02-red-tests.md`, *Review responses*).

## A hidden sidebar's 56px `<main>` inset against Req 2's 20rem floor

Decision 15 gives `<main>` `pl-14` (56px) while Show sidebar shows; decision 10 (`fitPanels`, `reach`, in
`usePanelWidths`) treats a hidden sidebar as taking no room. With the sidebar hidden, the right column may take
`window − 320`, so the pane gets `320 − 56 = 264`, under Req 2's "never narrower than 20rem".
The approved test `ChannelView.panels.test.tsx` · `a hidden sidebar leaves the right column its full width` (hidden,
1000 wide, right 640, expects `640px`) leaves `1000 − 56 − 640 = 304`, so no build that keeps both the inset and Req 2
can pass it. It is the test that pins the fault, and I can't change it without the decision.

**Decide, and record in the plan** (decision 10 or 15):
- **(a) Count the inset** (the smaller change; keeps decision 15). While hidden, `usePanelWidths` passes
  `windowWidth: windowWidth - (state.sidebarHidden ? 56 : 0)` into the `Fit` it gives both `fitPanels` and `reach`.
  Doc 06 §3 and D57 say the Show inset counts as taken room.
- **(b) Drop the inset**: Show overlays `<main>`'s top-left, decision 15 reverses, doc 06 and D57 lose the
  "3.5rem padding" wording; the existing test stays.

I'd expect (a). Then, in my next round: change that test to `624px` at 1000 wide, and add a case pinning Req 2 with the
sidebar hidden — `openTab({ sidebarHidden: true, rightWidth: 640 })`, window 800, a channel with members: the member
panel is `424px` and "Resize panel" has `aria-valuemax` 424. Both go green against the `usePanelWidths` change above.
