# Plan review — gh-41, round 2: approved

All seven round-1 findings are fixed in the plan, and I checked each fix against the code. The
three majors now each have a decision row and tests that pin them. The rework adds no new
critical or major finding. The plan is 623 lines without *Review responses*, which is over the
600 limit. That is minor and goes below with the other notes for later stages.

## Responses checked

| Earlier finding | Writer's response | Outcome |
|---|---|---|
| 1. A live drag width is in the saved fields (major) | Decision 12a: `live: {panel, px}` kept apart from the saved widths, and `writeLayout` writes only the saved fields. Unmount mid-drag calls `onCancel` → `clearLive`. Another commit during a drag leaves the drag running. Tests: store `a commit during a drag…` (`{256,320,true}` then `{256,336,true}`, `live` kept), handle `unmounting mid-drag…` (with the at-rest positive), shell `the chord mid-drag…` (stored 256, Show → 256px, no `data-resizing`), ChannelView `a DM's thread closing mid-drag…` and `closing a thread over members mid-drag keeps the drag going` | **resolved.** Cases (a), (b) and (c) from round 1 each have a stated answer and a test that a wrong build fails. I checked that the right slot stays mounted when a thread swaps for members: `hasRight = threadId !== null \|\| !isDm(channel)` matches `ChannelView.tsx:112,177-201` |
| 2. The 44px targets cover two scrollbars (major) | Decision 14: each target sits on the side with no scrollbar. The sidebar's reaches 42px into `<main>`, the right column's 42px into the column. The cost is recorded as **assumed**, and Task 10 plus *What no test covers* check it on a real run | **resolved.** I checked that the wide aside has no `overflow` (`ChatLayout.tsx:256`), so a child positioned outside it is not clipped. The scrollers have their scrollbars on the right: `<main>` `:315`, `<nav>` `:273`, the message list `MessageList.tsx:439`. The row is `relative` (`ChannelView.tsx:141`) and the column is its last child, so `right: right − 44` starts the target on the column's left edge |
| 3. `ChannelView.keys` start value (major) | Task 3: the start position is set after the first load. `giveLayout` with `scrollTop: 1000` on the mounted list, or `layoutEveryElement` followed by `scrollTop = 1000`. The numbers are reworked from 1000 | **resolved.** I checked `test/layout.ts:30-36,67-74`: writes are remembered per element. The list re-pins only when `messages.length` grows (`MessageList.tsx:378-384`), and the replies only when `replies.length` grows (`ThreadPanel.tsx:111-115`). No key in these tests adds a row, so 1000 holds |
| 4. Where Hide and the handle go (minor) | Decision 15: `ChatLayout` wraps the unchanged `WorkspaceSwitcher` in a row that is always rendered. The handle is the aside's last child | **resolved.** `ChatLayout.sidebar.test.tsx:68` reads `aside.firstElementChild` for the workspace name, and the wrapper keeps that true. The drawer's Close (`:259-270`) comes first only when narrow, as it does now |
| 5. A paper dot on a paper button (minor) | 2px ink ring on both fills. Added to the Task 3 markup, the dot test and doc 08 | **resolved.** The `--color-you`, `--color-ink` and `--color-surface-sunken` tokens exist (`index.css:18,21,27`) |
| 6. An arrow at the reach overwrites the saved width (minor) | Decision 11: commit only on change, **assumed**. Handle tests at the limit and at a reach the window sets, a press that doesn't move, and ChannelView `an arrow at a reach the window set…` | **resolved.** The numbers check out: 900 − 320 − 256 = 324, Right at 324 → nothing, Left → 308 saved |
| 7. Stale citation (minor) | `setup.ts:36` is cited as the `CanvasStage` mock, and `CanvasStage.tsx:41` as the observer | **resolved.** Both confirmed. `CanvasStage` is the only `ResizeObserver` in `src` |

## Findings

### 1. Over length — minor
**Where:** whole plan · **Checked:** `wc -l` gives 634 lines. *Review responses* starts at line 624,
so the plan itself is 623 lines, against the workflow's 250–600. The rework added about 40 lines
answering round 1, and none of them is padding. Not worth another round.

## Left for later stages

- **Code-writer — the unmount cancel effect.** Write `ResizeHandle`'s "an effect cleanup that sees
  a drag in progress" so it runs only on unmount. An effect whose dependencies include an
  `onCancel` that changes on every render would run its cleanup on each re-render. Every
  `setLive` causes a re-render, so the drag would cancel after its first move. The shell test
  `a drag moves the grid live and saves on release` would catch this. The handle's own tests
  use a stable `vi.fn()` and would not.
- **Acceptance — the cost of decision 14.** A press in the first 42px of `<main>` (the channel
  header's title, the left edge of the composer, the design editor's left edge on `/d`) or of
  the right column now starts a drag instead of a click or a text selection. Try those on the
  preview. The plan records the cost as assumed, and the alternative is written down.
- **For the human — assumptions.** These are carried from round 1: decisions 9, 10, 11, 12, 15,
  16, 17, 21 and 22. Round 2 adds three: 11 (save only on change), 12a (a drag cut short by an
  unmount is cancelled, not saved) and 14 (each target lies on the side away from the scrollbar).
- Carried from round 1: the focus ring on the message list's left edge may be clipped by
  `<main>` (acceptance). Check that the Show button stays in view in a scrolling `<main>` on
  `/d` and `/search` (code-writer).

## Checked and sound

- Base `477aeea` is `git merge-base HEAD main`, and `main` is at it.
- The only diff since round 1 is the plan (`git diff 2125058 eb253bf --stat`, plus run state).
  Untouched sections were not re-reviewed.
- The new interfaces (`setLive`, `clearLive`, `shownWidth`, `onCancel`) each have a named test,
  and each guard test also proves its positive case: `unmounting at rest does not`,
  `a second drag then commits`, `Left in the same test → onCommit(368)`.
- The expected red results are unchanged. The new tests sit in files that fail to load
  (`./layout`, `./ResizeHandle`, `../../test/panels`), and every test in those files needs
  that module.
- Every file-map row is still in its stage's scope. `ChatLayout.sidebar.test.tsx` and
  `WorkspaceSwitcher.tsx` are explicitly unchanged.
