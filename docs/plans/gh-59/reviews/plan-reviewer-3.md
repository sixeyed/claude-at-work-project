# Plan review — gh-59, round 3: approved

Round 2's only finding is fixed. Both cancelled-page tests now grow without a scroll event
after the cancel. That leaves no path that starts a new older-page fetch, so a correct build
passes them, and their expected reds still hold. No critical or major finding is open.

## Responses checked

| Earlier finding | Writer's response | Outcome |
|---|---|---|
| R2-1. The two cancelled-page tests fail a correct build | Task 3 *an older page cancelled before it lands…* and Task 4 *a page fetch cancelled by a thread refetch…* now grow with **no scroll event** after the cancel, and say why. The Task 4 *refetch* test keeps its scroll | **resolved** |

What I checked, in `src/frontend/src/features/channels/MessageList.tsx`:
- Without that scroll, nothing else in the list starts an older page after the cancel:
  - The refetch-landed effect (`:303-314`) calls `loadOlder` only when `olderWanted` is set.
  - `olderWanted` is set only by a scroll during a refetch (`:360-366`).
  - The test's one scroll comes before any refetch, so `olderWanted` is false.
- The plan says "no layout effect reruns" (the anchor effect's deps are `:417`). This doesn't
  matter either way. If the effect reran, `settle()` would measure gap 50 (list) or 50 (panel),
  so `wasAtBottom` stays true. It would also record the pre-growth pair, and the +40 growth
  then changes that pair. The expected 240 (panel) and new `scrollHeight` (list) hold either way.
- The panel's layout effect (`ThreadPanel.tsx:112-128`, deps `replies.length, …`) does not run
  again for a refetch that returns the same two replies.

## Findings

None.

## Left for later stages

Carried from rounds 1 and 2, for the test and code pairs, and for the human to read at the end:
- Decision 9 (**assumed**): the scroller's own height is observed as well as its rows.
- Decision 16 (**assumed**): content that grows during a jump's highlight is not caught up when
  the jump ends. The reader is pulled down only if a later measurement shows them at the bottom.
- Decision 18 (**assumed**): the thread panel's reply-link jump does not hold Req 1 off.
- Decision 12 changes when `wasAtBottom` is written. If an existing test breaks because of it,
  the code-writer sends it back to the test-writer; it is not a GREEN edit.
- `ThreadPanel.loadOlder` now returns early while the thread is fetching. So a scroll to the top
  during a thread refetch is dropped. `MessageList` remembers the same request (`olderWanted`);
  the panel doesn't. The Task 4 positive proves that a later scroll loads, and the code-writer may
  mirror `olderWanted` if it is cheap.
- The cancelled-page tests' claim that "no layout effect reruns" is not what the tests rest on
  (see above). The test-writer need not assert it.

## Checked and sound

- Review responses: present for rounds 1 and 2, one line per finding, numbered as in each review.
- Length is 418 lines before *Review responses*, within 250–600. The structure is unchanged:
  RED 1–4, GREEN 5, then the record and verification. *Found while building* is empty.
- Head commit `ea9dd20` is the round-3 plan-writer commit. The base `8f894b0` was checked in round 2.
