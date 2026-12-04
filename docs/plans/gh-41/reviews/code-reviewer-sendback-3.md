# Send-back — gh-41, from the code-reviewer (round 1) to the test-writer

Two behaviours the issue requires are wrong in the built code, and no approved test covers either. One approved test pins
the second wrong. This repo fixes bugs test-first (D32), so each needs a red test from the test pair before the
code-writer fixes it. Finding 2 also needs a plan decision: the plan-writer has to settle it, so pass it on.
The full review, with everything else checked and sound, is `reviews/code-reviewer-1.md`.

## 1. The chord shows the sidebar and drops focus to `<body>` when focus was on Show (review finding 1, major)

**What is wrong.** Req 5: "Ctrl+\ … toggles between the two. Hiding moves focus to Show; showing moves it to Hide."
Plan decision 16: the chord moves focus "only when it would otherwise be lost". `ChatLayout`'s `onChord` covers only
*hiding* with focus in the sidebar. The common keyboard path is: press **Hide sidebar** (focus moves to Show), then press
Ctrl/Cmd+\. That unmounts the focused Show button, and focus drops to `<body>`.

**What ran.** A probe in the sketch, against the real code. It renders the shell as `ChatLayout.panels` does and runs
`openTab()`. It clicks Hide, waits until Show has focus, then sends `fireEvent.keyDown(show(), { key: '\\', ctrlKey: true })`.
The sidebar shows, but `document.activeElement` is `<body>` (`expected <body> not to be <body>`). The neighbouring case
passes: a chord from a page textarea keeps focus there.

**Why not my stage.** No approved test pins it. `keeps focus where it is, unless the sidebar held it` starts the
chord-show from the textarea. A fix with no test is a bug fix without its red.

**Smallest test** (`ChatLayout.panels.test.tsx`, Hiding or Chord block):
`openTab()`, render, `user.click(hide())`, `await waitFor(() => expect(show()).toHaveFocus())`, `chord(show())`, then
`expect(isHidden(aside)).toBe(false)` and `await waitFor(() => expect(hide()).toHaveFocus())`.
It is red today, with focus on body. It goes green with the fix: in `onChord`, when showing and
`showButton.current?.contains(document.activeElement)`, set `focusAfterToggle.current = 'hide'`. The effect on
`sidebarHidden` already focuses Hide for `'hide'`. The existing `keeps focus where it is…` test stays green.

## 2. A hidden sidebar's 56px `<main>` inset isn't counted: the message pane falls below 20rem (review finding 2, major)

**What is wrong.** Req 2: "The message pane (or whatever `<main>` shows) is never narrower than 20rem". Plan decision 15
gives `<main>` `pl-14` (56px) while Show sidebar shows. Decision 10 (`fitPanels`, `reach`, in `usePanelWidths`) treats a
hidden sidebar as taking no room. So with the sidebar hidden, the right column may take `window − 320`, and the pane gets
`320 − 56 = 264` in the worst case.

**What ran.** A probe against the real code. It runs `openTab({ sidebarHidden: true, rightWidth: 640 })`, then
`setViewportWidth(800)`, then opens a channel with members. The pane is window − 56 (`main` has `pl-14`) − grid sidebar (0)
− member `style.width` (480), so **264**. The neighbouring case passes: `openTab({ sidebarWidth: 384, rightWidth: 640 })`
at 800 gives a pane of exactly 320.

**The approved test that pins it.** `ChannelView.panels.test.tsx:175` · `a hidden sidebar leaves the right column its full
width`: hidden, 1000 wide, right 640, and it expects `640px`. That leaves `1000 − 56 − 640 = 304`, under 320. No build that
keeps both decision 15's inset and Req 2 can pass it.

**What the plan has to decide** (decision 10 or 15, recorded):
- **(a) Count the inset.** It is the smaller change and keeps decision 15. While the sidebar is hidden, `usePanelWidths`
  fits and reaches against `windowWidth − 56` (or `Fit` gains an inset). The test changes to `624px` at 1000, or keeps
  `640px` at a window of 1016 or wider. Add a red case that pins Req 2 with the sidebar hidden: at 800 the member panel is
  `424px` (`800 − 56 − 320`), and `aria-valuemax` on "Resize panel" is 424. The unit tests in `panels.test.ts` can stay as
  they are, since `fitPanels` is unchanged.
- **(b) Drop the inset.** Show overlays `<main>`'s top-left, which reverses decision 15's recorded cost: it covers the
  channel header's start. The test stays as it is, and doc 06 and D57 lose the "3.5rem padding" wording.

Under (a), the fix to name for the code-writer is `usePanelWidths` passing
`windowWidth: windowWidth - (state.sidebarHidden ? 56 : 0)` into the `Fit` it gives both `fitPanels` and `reach`.
Check: at 1000, hidden, right 640 → `min(640, 1000 − 56 − 320 = 624)` = 624. At 800 → 424. Both agree with the tests above.
Doc 06 §3 (*Fit*) and D57 should then say that a hidden sidebar's Show inset counts as taken room.
