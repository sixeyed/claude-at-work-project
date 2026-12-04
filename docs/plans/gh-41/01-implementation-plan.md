# Resizable, hideable panels, and page keys in every pane — implementation plan

> **For agentic workers:** this plan is executed by `scripts/deliver.sh`: the test-writer does every
> RED task, the code-writer every GREEN one. Three project rules override the superpowers skills.
> **Never commit** — every task ends with the worktree dirty. **Red first** — no production code
> until the test-reviewer has approved the failing tests. **Plans live in `docs/plans/`.**

**Goal:** On a wide screen the sidebar and the right column are dragged (or arrowed) to the widths a
person wants, the sidebar hides behind Ctrl/Cmd+\ or a button, the browser remembers all three, and
PageUp/PageDown/Home/End scroll whichever list has focus — from the composers too. Narrow is unchanged.

**Architecture:** A new Zustand store, `stores/layout.ts`, holds the two widths and the hidden flag
(client state, D24), read from `localStorage["collabhub.layout"]` once when the module loads and
written only on a commit (release, a key, a reset, hide/show). A drag in progress lives in a separate
`live` field that is never written, so no other commit can save it. Pure rules in `lib/layout/panels.ts`
clamp each width to its limits and fit both into the window so `<main>` keeps 320px. One
`ResizeHandle` component (a focusable `role="separator"`) serves both edges. `ChatLayout` takes the
sidebar width as an inline `gridTemplateColumns`; `ChannelView` gives the thread and member panels one
inline width. Page keys are one handler in `lib/layout/keys.ts`, used by both lists and both composers.

**Tech Stack:** React 19, TypeScript, Zustand 5, TanStack Query, Tailwind v4 · Vitest 5 + jsdom 29 +
Testing Library + MSW · pytest-bdd + Playwright.

**Issue:** `docs/plans/gh-41/00-issue.md` — read it first. This plan argues from it and does not
repeat it.

**Worktree:** `/home/runner/work/claude-at-work-project/caw-gh-41`, branch `feature/gh-41`, from
`main` at `477aeea`.

## Decisions

Decided by the issue:

| # | Question | Answer |
|---|---|---|
| 1 | Scope | Req 1–10; *Not in this issue* stays out |
| 2 | Limits | sidebar 12–24rem, default 16rem; right column 16–40rem, default 20rem; `<main>` ≥ 20rem; 16px keyboard step; Ctrl/Cmd+\ |
| 3 | Where it is remembered | per browser, `localStorage`; not per account, no cross-tab sync |
| 4 | Narrow | below 768px nothing changes (D48 kept); stored values ignored but kept |
| 5 | Thread and members | one shared right-column width |
| 6 | Record | register **D57** 🟢 once built; doc 06 §3 and Threads; doc 08 if a component rule is added |

Taken in this plan — each needs the plan-reviewer's yes or no:

| # | Question | Answer | Why, and the alternative |
|---|---|---|---|
| 7 | Where layout state lives | A Zustand store `useLayoutStore` (`stores/layout.ts`) with hand-written load/save, **not** zustand's `persist` middleware | The issue leaves it to the plan. `persist` writes on every `set`, and Req 4 saves only on release — a live drag would write on every move. A hook-only state would need a provider to share the width between `ChatLayout` and `ChannelView` |
| 8 | Units | Pixels everywhere in code and storage: sidebar 192–384 (256), right 256–640 (320), main 320, step 16 | 1rem = 16px: `index.css` sets no root `font-size` (checked). Keys and drags are pixel events; rem only in the docs |
| 9 | Storage shape | key `collabhub.layout`, JSON `{"sidebarWidth":n,"rightWidth":n,"sidebarHidden":b}`; each field validated alone (bad → default, out of range → clamped); the whole object written on each commit | Per-field so one corrupt value doesn't lose the others. **Assumed:** two tabs each committing write whole objects, last write wins — the issue rules out sync. Changing to per-field writes later is one function |
| 10 | Fitting the window (Req 2) | **assumed:** the right column gives way first, down to 256; then the sidebar, down to 192. An absent right column takes no room; a hidden sidebar's grid column takes none, **but its Show inset does**: while hidden, `usePanelWidths` fits and reaches against `windowWidth − 56` (`SHOW_INSET`, the `pl-14` decision 15 gives `<main>`). `fitPanels` and `reach` are unchanged — the hook passes the smaller window | The issue says only that both shrink toward their minimums. Right-first keeps the navigation steady and makes a drag follow the pointer (row 11). The alternative, shrinking both in proportion, is one function (`fitPanels`) and its tests. The inset follows from Req 2 ("never narrower than 20rem") and decision 15 (round 3, the code-reviewer's finding): not counted, a hidden sidebar left a 264px pane at 800 wide. The alternative — dropping the inset so Show overlays `<main>` — reverses decision 15's recorded cost (it covers the header's start) |
| 11 | How far a drag or key may go | **assumed:** to the Req 2 limits *and* to what fits now: sidebar ≤ `window − 320 − (256 if a right column shows)`, right ≤ `window − 320 − shown sidebar width`. What is saved is what is shown — **and only when it differs from what was shown**: an arrow at the reach, Enter at the default, or a release where the drag began saves nothing | Otherwise a drag in a tight window saves a width nobody saw and the panel stops following the pointer. `aria-valuemax` is this reach. **Assumed:** without the "only when it differs" rule, Right at a window-made reach (saved 384, shown 324) would save 324 although nothing moved, against *Where the rules meet* ("the saved values don't change"). Changing it is one comparison in `ResizeHandle` and two tests |
| 12 | Saving | Release saves; Escape and `pointercancel` restore the starting width and save nothing; each arrow press and each reset (Enter, double-click) saves at once; hide/show saves | Req 4 and 7. **Assumed** for `pointercancel` (a touch drag taken over by the browser) — it is a drag that never ended, like Escape |
| 12a | A drag cut short, or another commit during one | The dragged width lives in the store's `live: { panel, px } \| null`, apart from the saved `sidebarWidth`/`rightWidth`; `writeLayout` serialises only the saved fields. A handle that unmounts mid-drag — Ctrl/Cmd+\ hiding the sidebar, a DM's thread closing (live delete, Back), crossing below 768px — cancels as Escape does: `live` is cleared, the width shown is the start width again, nothing saved. Another commit during a drag (the chord, the other panel's arrow) saves the saved fields and leaves the drag running | **Assumed.** Req 4 saves on release only; a release never came. The alternative — saving the dragged width on unmount — is a one-line change in `ResizeHandle`'s unmount effect and two tests |
| 13 | How the grid takes the widths | Inline style: `gridTemplateColumns: "<n>px minmax(0, 1fr)"` wide-shown, `"minmax(0, 1fr)"` wide-hidden; thread and member panels `style={{ width: n }}` when not covering | Tailwind can't take a runtime value. The narrow classes stay as they are |
| 14 | The handle's drawing and where its target lies | A transparent 44px-wide (`w-11`) target, `cursor-col-resize touch-none`, starting on the panel's existing 2px ink edge and lying **on the side with no scrollbar**: the sidebar's reaches 42px into `<main>` (`absolute inset-y-0 left-[calc(100%-2px)] z-10` inside the `relative` aside); the right column's reaches 42px into the right column (in `ChannelView`'s `relative` row, `style={{ right: right − 44 }}`, `absolute inset-y-0 z-10`). The focus ring is the global one (lime on ink via `focus-on-ink`, violet on paper) | Centred, the strip would lie over the sidebar `<nav>`'s scrollbar and its `+` buttons (`ChatLayout.tsx:273`, `flex-1 overflow-y-auto`) and over the message list's scrollbar (`MessageList.tsx:439`), which classic scrollbars (Windows, most Linux) draw at a scroller's right edge (`index.css` has no `scrollbar-*` rule). `<main>`'s, the message list's, the replies' and the member panel's scrollbars are all at their *right* edges, so these two sides are clear. **Assumed** cost: a press in the first 42px of `<main>` (its 24px `--gutter` and 18px of content) or of the right column (its padding and the start of each row) starts a drag; one that doesn't move saves nothing (decision 11). The alternative, centred with the scrollers given a 22px right margin, narrows the sidebar's content. The 2px ink edge already exists; drawing a second would double it. During a drag `<html data-resizing>` and one `index.css` rule hold `col-resize` and `user-select: none` over everything |
| 15 | Hide and Show controls | `IconButton` with a new `SidebarIcon`. **Hide sidebar** (`tone="ink"`): `ChatLayout` wraps `<WorkspaceSwitcher>` in a row `div` (`flex items-start`, the switcher in a `min-w-0 flex-1` box) whose last slot is `{!narrow && !sidebarHidden && <IconButton …/>}`; `WorkspaceSwitcher` is unchanged. The row is always rendered, so it stays the aside's first element child wide (the drawer's Close still comes before it narrow, as now) and `ChatLayout.sidebar.test.tsx:68`'s `aside.firstElementChild` holds the workspace name. The sidebar's `ResizeHandle` is the aside's **last** child, after `UserPanel`, positioned absolutely, so it never becomes the first. **Show sidebar** (`tone="paper"`) absolutely at `<main>`'s top-left (`absolute left-2 top-2 z-10`), with `<main>` given `pl-14` while it shows so it covers nothing. **The dot** is `absolute -top-1 -right-1 size-3 rounded-full border-2 border-ink`, filled `bg-you` (lime) or `bg-surface-sunken` (paper): the 2px ink ring is what makes the paper dot visible on the paper button (`IconButton.tsx:15`) | **Assumed** for the inset and the dot's ring: the issue places the button and names the colours, not what it may cover or how paper shows on paper. Wrapping in `ChatLayout` keeps a component with its own tests out of the change |
| 16 | Focus on the chord (Req 5) | **assumed:** the buttons always move focus as Req 5 says. Ctrl/Cmd+\ moves it only when it would otherwise be lost — hiding while focus is in the sidebar puts it on Show; showing while focus is on Show (it unmounts) puts it on Hide; otherwise focus stays where it was (a composer keeps it) | Req 5's sentence reads as the buttons'. Taking focus out of the composer every time the chord is pressed would make the chord useless while typing. Changing it is one branch in `ChatLayout` and two tests |
| 17 | The chord | `isSidebarChord`: `key === "\\"`, Ctrl **or** Meta, no Alt, no Shift, not a repeat; on any platform; `preventDefault`; a window `keydown` listener only while wide | No platform sniffing to get wrong. **Assumed** (the issue's own assumption): Chrome, Firefox and Safari bind neither chord by default — no installed browser here to check; the acceptance-reviewer tries it on the preview. Layouts where `\` needs AltGr are out |
| 18 | The dot's "unread" | `sidebarDot()`: lime if `useMentionCount` > 0; else paper if any row of `useChannels` (channels and DMs are one list) has `unreadCount > 0` **and is not `readingChannelId`**; else none | The same rule the rows use for their badges (`ChannelList.tsx:67`, `DirectMessageList.tsx:117`), so the dot never claims an unread the sidebar wouldn't show |
| 19 | Which pages have a right column | Only `ChannelView`'s thread/member column. `ChannelView` reports it to the store (`setRightColumn`) so the sidebar's fit knows | The design editor's layers panel is the editor's own. Leaving a channel clears the flag |
| 20 | Page step | `pageTarget`: PageDown/PageUp move `round(clientHeight × 0.875)`, Home to 0, End to `scrollHeight − clientHeight`, clamped; `preventDefault` | Browsers natively page about 87.5%; doing it ourselves makes it testable and the same from a composer |
| 21 | Which focus a list answers | **assumed:** the list itself, or a button/link inside it; never a text field (an open edit box keeps Home/End), never inside `[role="menu"]` or `[role="dialog"]` (React portals bubble), never with a modifier held | The "⋯" button sits in every row: PageDown from it should page, as a browser would |
| 22 | Picker open (Req 10) | The composer leaves PageUp/PageDown alone while `mentions.open` — no list scroll, no `preventDefault` | "The picker keeps its keys". The picker binds no page keys today; giving it some is out of scope |
| 23 | Naming the lists | Message scroller: `role="region" aria-label="Messages"`, `tabIndex={0}`. Replies: already `role="log" aria-label="Replies"`, now `tabIndex={0}`. Both keep `data-focus-fallback` where they have it | A focusable scroller needs a name. `role="log"` on the channel list would make a screen reader announce every message; Replies already is a log |
| 24 | Narrow and the chord | Does nothing below 768px (no listener) | Req 9: no hide button narrow; the chord opening the drawer would be another shortcut (*Not in this issue*) |
| 25 | The register | D57 as the issue says, 🟢; no ADR | The register entry and doc 06 carry it, as gh-34 did; D56 is unused in the tree (checked), left for whoever reserved it |

Nothing here touches a 🔴 entry. The nearest is **D20** (React Native vs. PWA): this is wide web layout
only — no manifest, no service worker. **D22** (🟢, refresh token in a cookie) is close in words only:
the layout key holds no token or secret (see *Corrections*).

## Corrections to the issue

- **Doc 06 §4 says "a signed-in page holds nothing in `localStorage` or `sessionStorage` at all"**
  (`06-frontend-spa.md:153-154`), in the token-storage bullet. Req 7 contradicts that sentence, not
  D22's intent: Task 9 narrows it to "no token or secret", naming `collabhub.layout` as the one
  `localStorage` entry.
- "What exists already" calls the replies box "not focusable" and the message list `tabIndex={-1}` —
  true; both become `tabIndex={0}` here.

## Test approach — recommendation to the test pair

**BDD outside-in, one journey.** This changes the shell every journey runs in, and only a real browser
proves a drag, a reload and `localStorage` together. Write the journey first; everything under it
goes down to Vitest. No service changes, so no Python layer.

| Behaviour | Layer | File |
|---|---|---|
| Ada drags the sidebar wider, hides it, reloads: hidden; shown, the width is kept | **BDD** | `tests/bdd/features/panels.feature` |
| Limits, fit, reach, storage parsing/writing | unit (Vitest, pure) | `lib/layout/panels.test.ts` |
| Page targets, which focus a list answers, the chord | unit | `lib/layout/keys.test.ts` |
| Load at module start, save only on commit, storage refused, no cross-tab move | unit | `stores/layout.test.ts` |
| The handle: ARIA, keys, reset, live drag, Escape, cancel, `data-resizing` | Vitest | `components/ResizeHandle.test.tsx` |
| The dot's three states and names | unit | `features/channels/sidebarDot.test.ts` |
| Shell: widths, hide/show/focus, chord, narrow, dot through the real queries, Req 8 routes | Vitest | `features/channels/ChatLayout.panels.test.tsx` |
| Right column: shared width, DM, narrow, window fit, leaving the channel | Vitest | `features/channels/ChannelView.panels.test.tsx` |
| Page keys in the message list and from its composer | Vitest | `MessageList.keys.test.tsx`, `ChannelView.keys.test.tsx` |
| Page keys in the replies and from the thread composer | Vitest | `features/threads/ThreadPanel.keys.test.tsx` |
| The `data-resizing` CSS rule | Vitest (source) | `designSystem.test.ts` |

**What no test here covers:** the canvas following a hidden or resized sidebar (`setup.ts:36` mocks
`CanvasStage`, the only `ResizeObserver` user — `CanvasStage.tsx:41` — so its observer never runs in
Vitest); that the focus ring really draws on the two lists and the handles; real pointer capture off
the handle; the chords' absence of a browser default; that both scrollbars beside a handle still drag
(decision 14 — jsdom draws no scrollbar). The first four are the acceptance-reviewer's checks on the
preview (issue *Acceptance* 1–8); the scrollbars are Task 10's first real run and the acceptance
pass.

**Baseline**, from `docs/test-report.md` at `4d5156473f6b`: Unit 2992 passed (frontend Vitest 1299);
end-to-end 34 passed. Expected counts are "N or more".

## Global constraints

- Server state stays in TanStack Query: the dot reads `useMentionCount` and `useChannels` — the same
  keys, no copy in the store (D24). The layout store holds no server state.
- No `sm:`/`md:` variants, no `outline-*` utility, no hex, no 1px border (`designSystem.test.ts`).
  Narrow stays `useNarrow()`'s alone (doc 06 §3).
- **The element tree is the same at every width and in every hide state** (doc 06 §3): new elements
  are leaf siblings in conditional slots (`{cond && <X/>}`) that always occupy their position, so
  `children`, `MessageList`, `MessageComposer` and `ThreadPanel` never remount.
- Every `localStorage` touch is inside `try/catch` — access, `getItem`, `setItem` (private modes,
  sandboxed frames), as `lib/auth/storage.ts:30-54` does for `sessionStorage`.
- jsdom has `PointerEvent` (`jsdom/lib/jsdom/living/interfaces.js:178`) but **no
  `setPointerCapture`** (absent from `living/nodes`, checked): call it as `setPointerCapture?.(id)`.
- No service, chart, env var, OpenAPI or Ingress change.

## File map

Paths under `src/frontend/src/` unless rooted.

| File | Change | Responsibility | Task |
|---|---|---|---|
| `lib/layout/panels.test.ts` · `keys.test.ts` | create | pure rules | 1 |
| `stores/layout.test.ts` | create | the store | 1 |
| `features/channels/sidebarDot.test.ts` | create | the dot | 1 |
| `components/ResizeHandle.test.tsx` | create | the handle | 2 |
| `test/panels.ts` | create | `openTab`, `refuseStorage`, `storedLayout` helpers | 2 |
| `test/setup.ts` | modify | `window.localStorage.clear()` after each test | 2 |
| `designSystem.test.ts` | modify | the `data-resizing` rule | 2 |
| `features/channels/ChatLayout.panels.test.tsx` · `ChannelView.panels.test.tsx` | create | the shell and the right column | 3 |
| `features/channels/MessageList.keys.test.tsx` · `ChannelView.keys.test.tsx` · `features/threads/ThreadPanel.keys.test.tsx` | create | page keys | 3 |
| `tests/bdd/features/panels.feature` · `tests/bdd/steps/test_panel_steps.py` · `tests/bdd/pages/chat_page.py` | create · create · modify | the journey | 4 |
| `lib/layout/panels.ts` · `lib/layout/keys.ts` · `lib/layout/usePanelWidths.ts` | create | rules, keys, the effective widths hook | 5 |
| `stores/layout.ts` | create | `useLayoutStore` | 5 |
| `features/channels/sidebarDot.ts` | create | `sidebarDot`, `showSidebarLabel` | 5 |
| `components/ResizeHandle.tsx` · `components/icons.tsx` · `index.css` | create · modify · modify | the handle, `SidebarIcon`, `:root[data-resizing] *` | 6 |
| `features/channels/ShowSidebarButton.tsx` | create | Show sidebar with its dot | 7 |
| `features/channels/ChatLayout.tsx` | modify | grid width, sidebar handle, hide/show, chord, focus | 7 |
| `features/channels/ChannelView.tsx` · `MemberPanel.tsx` · `features/threads/ThreadPanel.tsx` | modify | right handle, shared width, `setRightColumn`, scroller ref | 7 |
| `features/channels/MessageList.tsx` · `MessageComposer.tsx` · `features/threads/ThreadComposer.tsx` | modify | page keys, `tabIndex={0}`, names | 8 |
| `docs/design/06-frontend-spa.md` · `08-design-system.md` · `07-open-decisions-register.md` · `docs/plans/ch06/gherkin/00-scenario-vocabulary.md` | modify | the record | 9 |

**Deliberately unchanged:** `ChatLayout.sidebar.test.tsx` (decision 15 keeps its order test true —
if the build can't, that is a send-back, not a GREEN edit); `App.narrow.test.tsx` (narrow renders no
new control); `MessageList.days.test.tsx:82` counts separators in a bare `MessageList`, where no
handle lives; `tests/bdd/conftest.py` (the journey uses the existing `ada_own_context`, so the shared
Ada context never carries a hidden sidebar into another scenario); `App.tsx` (every route already
goes through `ChatLayout`); `WorkspaceSwitcher.tsx` (`ChatLayout` wraps it, decision 15). No sibling branch is in flight (`git branch --no-merged main` is empty);
gh-40 touches `MessageText` only.

## How this plan runs

| Phase | Tasks | Who | Ends with |
|---|---|---|---|
| **RED** | 1–4 | test-writer | every test below failing for the reason given; the feature collecting — **test-reviewer gate** |
| GREEN — rules | 5 | code-writer | Task 1 passes |
| GREEN — components | 6–8 | code-writer | Tasks 2–3 pass, `tsc` clean |
| Finish | 9–10 | code-writer | the record, then verification (the journey's first run) |

One RED phase: nothing here is typed from a generated contract.

**Round 3 (after the code-reviewer's send-back):** RED — the test-writer changes and adds the two
`ChannelView.panels` rows marked *round 3* (the chord-from-Show row in `ChatLayout.panels` is already
written) → test-reviewer gate → GREEN — the code-writer makes Task 5's `usePanelWidths` inset change,
Task 7's chord focus branch and Task 9's two doc lines, then reruns Task 10's `lint unit` and `e2e`
(the shell every journey drives changed).

---

## Task 1: The rules (RED)

**Files:** `lib/layout/panels.test.ts`, `lib/layout/keys.test.ts`, `stores/layout.test.ts`,
`features/channels/sidebarDot.test.ts` (all create). Values in tests are **literals**, never the
imported constants (a missing module is `undefined`, not a number).

**Interfaces** — Task 5 implements them:

```ts
// lib/layout/panels.ts
export type Panel = 'sidebar' | 'right'
export const SIDEBAR = { min: 192, max: 384, default: 256 } as const
export const RIGHT = { min: 256, max: 640, default: 320 } as const
export const MAIN_MIN = 320
export const KEY_STEP = 16
export const LAYOUT_KEY = 'collabhub.layout'
export interface StoredLayout { sidebarWidth: number; rightWidth: number; sidebarHidden: boolean }
export const DEFAULT_LAYOUT: StoredLayout            // 256, 320, false
export function clampWidth(panel: Panel, px: number): number   // non-finite → the default
export interface Fit { sidebarWidth: number; rightWidth: number; sidebarShown: boolean; rightShown: boolean; windowWidth: number }
export function fitPanels(fit: Fit): { sidebar: number; right: number }   // integers; decision 10
export function reach(panel: Panel, fit: Fit): { min: number; max: number } // decision 11
export function readLayout(storage?: () => Storage): StoredLayout           // default () => window.localStorage
export function writeLayout(layout: StoredLayout, storage?: () => Storage): void

// lib/layout/keys.ts
export type PageKey = 'PageUp' | 'PageDown' | 'Home' | 'End'
export function pageTarget(key: string, el: { scrollTop: number; clientHeight: number; scrollHeight: number }): number | null
type KeyLike = { key: string; ctrlKey: boolean; metaKey: boolean; altKey: boolean; shiftKey: boolean; repeat?: boolean; target: EventTarget | null }
export function listPageKey(event: KeyLike): PageKey | null      // decision 21
export function composerPageKey(event: KeyLike, pickerOpen: boolean): 'PageUp' | 'PageDown' | null  // decision 22
export function isSidebarChord(event: KeyLike): boolean          // decision 17
export function onListKeyDown(event: React.KeyboardEvent<HTMLElement>): void   // listPageKey → set scrollTop, preventDefault
export function pageList(event: React.KeyboardEvent, list: HTMLElement | null, pickerOpen: boolean): boolean // composers; true when handled

// stores/layout.ts
interface LayoutState extends StoredLayout {    // sidebarWidth/rightWidth: the saved widths only
  rightColumn: boolean                        // the open page shows a right column; never stored
  live: { panel: Panel; px: number } | null   // a drag in progress (decision 12a); never stored
  setLive(panel: Panel, px: number): void     // memory only, clamped to limits; saved fields untouched
  clearLive(): void                           // a drag cancelled: the saved width shows again
  commitWidth(panel: Panel, px: number): void // saved field + writeLayout(saved fields); clears `live` if it is this panel's
  setSidebarHidden(hidden: boolean): void     // + writeLayout(saved fields); `live` untouched
  setRightColumn(shown: boolean): void
}
export function shownWidth(state: LayoutState, panel: Panel): number  // live px for that panel, else the saved one
export const useLayoutStore  // initial state: { ...readLayout(), rightColumn: false }, read at module load

// features/channels/sidebarDot.ts
export type SidebarDot = 'mention' | 'unread' | null
export function sidebarDot(mentionCount: number | undefined, channels: readonly { id: string; unreadCount: number }[] | undefined, readingChannelId: string | null): SidebarDot
export function showSidebarLabel(dot: SidebarDot): string  // "Show sidebar" | "Show sidebar, new mentions" | "Show sidebar, unread messages"
```

Expected red for **every** test in these four files: the file fails to load — `Failed to resolve
import "./panels"` / `"./keys"` / `"./layout"` / `"./sidebarDot"`. Every test in each needs that module.

`panels.test.ts`:

| Test | Proves |
|---|---|
| `the limits, the step and the key` | 192/384/256, 256/640/320, 320, 16, `"collabhub.layout"` |
| `clampWidth holds each panel to its limits on both sides` | sidebar 191→192, 192→192, 384→384, 385→384; right 255→256, 641→640; `NaN`→default |
| `fitPanels leaves saved widths alone when they fit` | 384/640 at 1344 → 384/640 |
| `fitPanels gives way one pixel past the fit, right column first` | 384/640 at 1343 → 384/639 |
| `the issue's window: 384 and 640 in 1000px keep main at 320` | → sidebar 384, right 296 |
| `the sidebar gives way once the right column is at its minimum` | 384/640 at 900 → 324/256 |
| `at 768 both are at their minimums` | → 192/256 |
| `a hidden sidebar takes no room` | sidebarShown false, 384/640 at 1000 → right 640 (sidebar returned clamped, 384) |
| `no right column: the sidebar fits alone` | rightShown false, 384 at 768 → 384; right returned clamped |
| `reach is the limits and what fits now, for each panel` | sidebar max at 1000 with right shown = 384, at 800 = 224, at 800 without right = 384; right max at 1000 with sidebar 384 = 296, hidden sidebar = 640; mins 192/256 |
| `readLayout gives the defaults when nothing is stored` | 256/320/false |
| `readLayout reads what was stored` | `{"sidebarWidth":300,"rightWidth":400,"sidebarHidden":true}` |
| `readLayout keeps each good field and repairs each bad one, alone` | three cases, one bad field each: `"wide"`→256 (others kept), `9999`→640, `"yes"`→false |
| `readLayout falls back to defaults when storage refuses or holds junk` | access throws; `getItem` throws; `"{not json"`; `"null"` |
| `writeLayout writes the whole layout under the key, and survives a refusal` | the JSON under `"collabhub.layout"`; `setItem` throwing and access throwing both return quietly |

`keys.test.ts`:

| Test | Proves |
|---|---|
| `pageTarget pages by seven-eighths and clamps at both ends` | client 400, height 2000: PageDown 0→350, 1500→1600; PageUp 1000→650, 100→0; Home→0; End→1600; `ArrowDown`→null |
| `a list answers page keys from itself and from a button in it` | target the list `div`, a `button` inside → key returned |
| `a list leaves page keys to a text field, a menu and a dialog` | `textarea`, `input`, `[contenteditable]`, a button inside `[role="menu"]`, inside `[role="dialog"]` → null; same key from a plain button → key (positive in the same test) |
| `a list ignores a page key with a modifier, each modifier alone` | Shift, Ctrl, Alt, Meta each alone → null; none → key |
| `a composer pages the list with PageUp and PageDown only, and not while the picker is open` | PageUp/PageDown → key; Home/End → null; PageDown with `pickerOpen` → null |
| `the chord is backslash with Ctrl or Meta, and nothing else` | Ctrl+\ and Meta+\ → true; plain `\`, Ctrl+Alt+\, Ctrl+Shift+\, Ctrl+`|`, a repeat → false, each alone |

`stores/layout.test.ts`:

| Test | Proves |
|---|---|
| `a tab reads the stored layout when it opens` | seed the literal key, `vi.resetModules()`, `await import('./layout')`: state is the stored values |
| `setLive shows a dragged width and writes nothing` | `setLive('sidebar', 300)`: `shownWidth(…, 'sidebar')` 300, `sidebarWidth` still 256, storage `null`; `setLive('sidebar', 999)` → 384 (clamped); `clearLive()` → `shownWidth` 256, `live` null |
| `commitWidth writes the whole layout and ends that panel's drag` | after `setLive('sidebar', 300)`, `commitWidth('sidebar', 300)`: stored `{300, 320, false}`, `live` null |
| `a commit during a drag saves the saved widths, never the dragged one` | `setLive('sidebar', 300)` then `setSidebarHidden(true)`: stored `{256, 320, true}`, `live` still sidebar 300; then `commitWidth('right', 336)`: stored `{256, 336, true}`, `live` still sidebar 300. Fails a build that writes `shownWidth` or keeps the drag in `sidebarWidth` |
| `hiding and showing are written, and keep both widths` | `sidebarHidden` true then false in storage; widths unchanged |
| `a change in another tab moves nothing here` | dispatch a `StorageEvent('storage', { key: 'collabhub.layout', newValue })`: state unchanged; re-import (`resetModules`) does read `newValue` — the event's value is a real layout |
| `a refused write changes the screen anyway` | `setItem` throws: `commitWidth` and `setSidebarHidden` update state, nothing thrown |
| `the right column flag is never stored` | `setRightColumn(true)`: state true, storage `null` |

`sidebarDot.test.ts`:

| Test | Proves |
|---|---|
| `a new mention is lime, even with unread messages too` | count 1 + an unread row → `mention` |
| `unread is paper when there are no new mentions` | count 0 + a channel row unread → `unread`; a DM-kind row alone → `unread` |
| `the channel being read does not count` | its row unread alone → null; plus another unread row → `unread` |
| `nothing new is no dot, and nothing loaded is no dot` | all zero → null; `undefined, undefined` → null |
| `each dot names the button` | the three exact strings |

Leave uncommitted.

## Task 2: The handle, the helpers and the CSS rule (RED)

**Files:** `components/ResizeHandle.test.tsx` (create), `test/panels.ts` (create), `test/setup.ts`,
`designSystem.test.ts` (modify).

**Interface:**

```tsx
// components/ResizeHandle.tsx
export interface ResizeHandleProps {
  label: string                 // "Resize sidebar" | "Resize panel"
  value: number                 // the width shown, px
  min: number; max: number      // reach (decision 11); also aria-valuemin/max
  defaultValue: number          // Enter and double-click
  grows: 'right' | 'left'       // sidebar grows rightwards, the right column leftwards
  onChange: (px: number) => void // live, during a drag → the store's setLive
  onCommit: (px: number) => void // release, an arrow, a reset — only when px !== value (decision 11); the caller saves
  onCancel: () => void           // Escape, pointercancel, a release where it began, unmount mid-drag → clearLive
  className?: string; style?: CSSProperties; 'data-testid'?: string
}
```

Renders `<div role="separator" aria-orientation="vertical" aria-label={label} aria-valuenow={value}
aria-valuemin={min} aria-valuemax={max} tabIndex={0}>` with `w-11 cursor-col-resize touch-none`. A
drag: `pointerdown` notes `clientX` and the start width, sets `data-resizing` on
`document.documentElement`, calls `setPointerCapture?.(pointerId)`; `pointermove` calls
`onChange(clamp(start ± dx))`; `pointerup` calls `onCommit(last)` if `last !== start`, else
`onCancel()`, and clears `data-resizing`; a window `keydown` Escape (capture phase, `preventDefault` +
`stopPropagation`) or `pointercancel` calls `onCancel()`, clears it, commits nothing; unmounting
mid-drag (an effect cleanup that sees a drag in progress) calls `onCancel()` and clears it
(decision 12a). An arrow or a reset whose result equals `value` calls nothing.

`test/panels.ts` (imports `stores/layout` and `lib/layout/panels`, so its importers fail to load at red):
- `openTab(stored?: Partial<StoredLayout> | string)` — writes the key (JSON, or a raw string), then
  `useLayoutStore.setState({ ...readLayout(), rightColumn: false })`: "this tab opens now".
- `refuseStorage({ read = true, write = true })` — `vi.spyOn(Storage.prototype, 'getItem' | 'setItem')`
  throwing `DOMException('denied', 'SecurityError')`, restored with `onTestFinished`.
- `storedLayout(): StoredLayout | null` — the parsed key.

`setup.ts`: `window.localStorage.clear()` in the `afterEach` (one line; no store import — the store
doesn't exist at red, and module isolation per file keeps its state from crossing files).

| Test | Proves | Expected red |
|---|---|---|
| `is a vertical separator in the Tab order, named, with its value and reach` | role, orientation, name, now/min/max, `tabIndex` 0, `w-11`, `cursor-col-resize` | `Failed to resolve import "./ResizeHandle"` (all below too) |
| `Right and Left move a sidebar edge 16px` · `…a right-column edge the other way` | 256 → `onCommit(272)` / `(240)`; `grows="left"`: Right → 240 | |
| `an arrow stops at the reach and saves nothing there` | value 384, max 384: Right → no `onCommit`; Left in the same test → `onCommit(368)`; value 192, min 192: Left → nothing, Right → `onCommit(208)`. Fails a build that commits the clamped value unchanged | |
| `an arrow at a reach the window set leaves the saved width alone` | value 324, max 324 (a 384 saved, shown narrower): Right → no `onCommit`; Left → `onCommit(308)` | |
| `Enter and a double-click put the default back` | from 300 → `onCommit(256)` each; at 256, Enter → no `onCommit` | |
| `a drag follows the pointer and saves only on release` | `pointerDown` x=100, `pointerMove` x=140 → `onChange(296)`, `onCommit` not yet; `pointerUp` → `onCommit(296)` once, `onCancel` never | |
| `a press that doesn't move saves nothing` | down and up at x=100 → `onCancel` once, no `onCommit`; a move back to the start (x=140 then x=100) then up → the same | |
| `a drag is held to the reach` | move +500 → `onChange(384)` | |
| `Escape mid-drag puts the start width back and saves nothing` | after a move, Escape → `onCancel` once; a later `pointerUp` commits nothing; positive: a second drag then commits | |
| `a cancelled pointer is an Escape` | `pointerCancel` → `onCancel` once, no commit | |
| `unmounting mid-drag cancels it; unmounting at rest does not` | down + move, `unmount()` → `onCancel` once, no `onCommit`; a second render with no drag, `unmount()` → `onCancel` not called | |
| `the page shows resizing only during a drag` | `<html>` has `data-resizing` after down, not after up, not after Escape, not after unmount mid-drag | |
| `captures the pointer where the browser can` | a `setPointerCapture` spy defined on the element is called with the `pointerId`; without it the drag still commits | |
| `other keys do nothing` | ArrowUp, Space → no `onCommit` (Right in the same test does) | |

`designSystem.test.ts` adds `a drag holds the resize cursor and selects no text everywhere`:
`declarations(/:root\[data-resizing\] \*/)` has `cursor` `col-resize !important` and `user-select`
`none !important`. Expected red: both `undefined` — the block doesn't exist.

Leave uncommitted.

## Task 3: The shell, the right column and the page keys (RED)

**Files:** the five Vitest files in the map (create). Shell and channel files render the **real
parents** — `ChatLayout` around children, and `ChatLayout` around `ChannelView` under
`<Route path="/c/:channelId">` as `ChannelView.narrow.test.tsx` does — with Auth and Messaging stubbed
at the network edge and `openTab(...)` in each test. Widths are read from what Task 7 pins:
the grid `div`'s `style.gridTemplateColumns` (`getByRole('main').parentElement`), the panels'
`style.width` (the `complementary` "Thread"; the member panel is the `<aside>` holding the "Members"
heading), `aria-valuenow`. Vitest reads no `data-testid` (CLAUDE.md); the ids below are for Task 4.

**Markup Task 7 must match:** `separator` "Resize sidebar" (`data-testid="sidebar-resize"`) inside
the `<aside>`; `separator` "Resize panel" (`panel-resize`) in `ChannelView`'s row; button "Hide
sidebar" (`sidebar-hide`) in the `<aside>`; button "Show sidebar…" (`sidebar-show`) inside
`getByRole('main')`, holding `<span aria-hidden="true" data-dot="mention|unread">` with `border-2
border-ink` and `bg-you` or `bg-surface-sunken` when there is a dot (decision 15).

`ChatLayout.panels.test.tsx` — expected red for all: `Failed to resolve import "../../test/panels"`
(its `stores/layout` import). Every test needs the store.

| Test | Proves |
|---|---|
| `first visit: a 256px sidebar with its handle and Hide` | `"256px minmax(0, 1fr)"`; valuenow 256; Hide in the aside |
| `a stored width is the width` | `openTab({ sidebarWidth: 320 })` → 320px, valuenow 320 |
| `an arrow widens the sidebar and is saved` | Right → 272px; `storedLayout().sidebarWidth` 272 |
| `a drag moves the grid live and saves on release` | after move: 296px, `storedLayout()` null; after up: 296 stored |
| `Hide hides it, Show brings it back at its width, and focus follows` | after Right (272): Hide → aside `hidden`, grid `"minmax(0, 1fr)"`, no "Resize sidebar", Show in `main` and focused, stored hidden true; Show → 272px again, Hide focused, stored false |
| `a stored hidden sidebar opens hidden` | `openTab({ sidebarHidden: true })` → Show shown, aside hidden |
| `Ctrl+\ and Cmd+\ toggle it; a plain backslash types` | Ctrl+\ hides, Meta+\ shows; `\` typed in a content textbox leaves it shown and the text has `\`; Ctrl+Shift+\ does nothing |
| `the chord keeps focus where it is, unless the sidebar held it` | focus in a content textbox: chord hides, focus stays; shown again, focus in a sidebar link: chord → focus on Show |
| `showing with focus on Show moves it to Hide, not to the page body` (round 3) | click Hide, Show focused; chord from Show → aside shown, Hide focused. Red against the round-1 build: focus on `<body>` |
| `narrow ignores all of it, and wide brings it back` | stored 320 + hidden, `setViewportWidth(600)`: no separator, Hide or Show, ☰ opens the drawer, Ctrl+\ changes nothing; `setViewportWidth(1024)`: hidden again, Show → 320px |
| `a hidden sidebar's drawer closing into wide hands focus to Show` | hidden, narrow, drawer open with focus inside, cross to wide → Show focused |
| `the chord mid-drag hides the sidebar and saves the width the drag began at` | `pointerDown` on "Resize sidebar", move +40 (grid 296px), Ctrl+\: aside hidden, `storedLayout()` `{256, 320, true}`, `<html>` has no `data-resizing`; Show → 256px. Fails a build that keeps the drag in `sidebarWidth` (stores 296) or leaves `live` set (Show → 296px) |
| `the dot: lime for a mention, paper for unread, none for nothing` | stub count 1 → name "Show sidebar, new mentions", `data-dot="mention"`, `bg-you`, `border-ink`; count 0 + an unread channel → "…, unread messages", `bg-surface-sunken`, `border-ink`; neither → "Show sidebar", no `[data-dot]` |
| `a mention arriving while hidden turns the dot lime` | count 0 → name "Show sidebar"; re-stub 1, `latestSocket().serverEmit('mentions_changed')` → name "Show sidebar, new mentions" |
| `the button reads the sidebar's own queries` | hidden from the start: `requests()` has one `GET /api/v1/channels` and one `GET /api/v1/mentions/count` once both are answered |
| `hiding, showing and dragging never remount the page` | a child counting its mounts stays at 1 |
| `refused storage: defaults, and Hide still hides` | `refuseStorage()` before `openTab()`: 256px; Hide works, nothing thrown |
| `every page the shell wraps resizes and hides` (`it.each` `/search`, `/mentions`, `/d`) | "Resize sidebar" and Hide present; no "Resize panel" |

`ChannelView.panels.test.tsx` — expected red for all: same load error.

| Test | Proves |
|---|---|
| `the member panel is 320px with its handle` | the member panel's `style.width` 320px; "Resize panel" valuenow 320 |
| `thread and members share one width` | thread open: 320px; Left on "Resize panel" → 336 (thread width, stored `rightWidth`); close thread → member panel 336px; reopen → 336px |
| `a DM has a right column only while a thread is open` | DM: no "Resize panel"; `?thread=` → present |
| `narrow: no handle, a full-screen thread, and the width back on return` | 336 stored, thread open, `setViewportWidth(600)`: no "Resize panel", thread has no inline width; back to 1024: 336px and the thread still open |
| `a narrow window shrinks the right column first, and a wider one restores it` | `openTab({ sidebarWidth: 384, rightWidth: 640 })`, `setViewportWidth(1000)`: grid 384px, member 296px; 1400 → 640px; `storedLayout()` unchanged |
| `leaving the channel gives the sidebar its room back` | 800 wide, sidebar 384 stored: in the channel grid 224px; navigate to `/search` → 384px |
| `a hidden sidebar leaves the right column all but the Show inset` (round 3, was `…its full width`, 640px) | hidden, 1000 wide, right 640 → 624px (`1000 − 56 − 320`). Red against the round-1 build: `640px` |
| `a hidden sidebar still keeps the pane at 20rem` (round 3) | `openTab({ sidebarHidden: true, rightWidth: 640 })`, 800 wide, a channel with members → member panel 424px, "Resize panel" `aria-valuemax` 424; positive in the same test: 1100 wide → 640px. Red against the round-1 build: 480px and 480. Fails a build that ignores the inset, or subtracts it while shown |
| `a DM's thread closing mid-drag puts the width back and saves nothing` | DM with `?thread=`: down on "Resize panel", move −40 (thread 360px), navigate to the DM without `?thread=`: no "Resize panel", `storedLayout()` `null`, `<html>` no `data-resizing`; reopen the thread → 320px. Fails a build that saves on unmount or leaves `live` set |
| `closing a thread over members mid-drag keeps the drag going` | channel with `?thread=`: down, move −40, navigate without `?thread=` → member panel 360px, "Resize panel" still there; `pointerUp` → stored `rightWidth` 360 |
| `an arrow at a reach the window set keeps the saved width` | `openTab({ sidebarWidth: 384, rightWidth: 640 })`, 900 wide: grid 324px; Right on "Resize sidebar" → still 324px, `storedLayout().sidebarWidth` 384; Left → 308px, stored 308 |

**Start positions are set after the first load:** a fresh list's first load writes `scrollTop =
scrollHeight` (`MessageList.tsx:375-384`, `ThreadPanel.tsx:113-114`) and `test/layout.ts` remembers
writes (`:30-36`, `:72-74`). Client 400, height 2000 throughout; once the rows show, `giveLayout(list,
{…, scrollTop: 1000 })` (`MessageList.keys`) or `layoutEveryElement` before render and `list.scrollTop =
1000` after (the other two, and again on a switched-to list). Every number below is from 1000.

`MessageList.keys.test.tsx` (imports nothing new; `giveLayout` on the list once its rows show):

| Test | Proves | Expected red |
|---|---|---|
| `the list is in the Tab order, named, and still the focus fallback` | `region` "Messages", `tabIndex` 0, `data-focus-fallback` | `tabIndex` is -1; no region |
| `PageDown, PageUp, Home and End scroll the focused list` | 1350, 1000, 0, 1600 | scrollTop stays 1000 |
| `a page key from a row's ⋯ pages; from its open menu it does not` | from the button → 1350; menu open, PageDown in it → unchanged | the first half |
| `a page key with Shift held does nothing` | Shift+PageDown unchanged; plain → 1350 | the plain half |
| `Home in an edit box stays in the text` | editing a message, Home → unchanged; focus the list, Home → 0 | the second half |

`ChannelView.keys.test.tsx` (`layoutEveryElement`, then `scrollTop = 1000` on the list once loaded):

| Test | Proves | Expected red |
|---|---|---|
| `PageUp and PageDown in the composer scroll the messages` | PageUp → 650; PageDown → 1000; the event `defaultPrevented` | stays 1000 |
| `Home and End in the composer stay in the text` | list stays 1000, not prevented; then PageUp → 650 | the second half |
| `with the picker open its keys win; closed, the list pages` | type `@`, list option shown: PageDown → list stays 1000, picker still open; Escape, PageDown → 1350 | the second half |
| `after switching channel the composer pages the new list` | navigate to another channel, set its list to 1000; PageUp → 650 on the new list | stays 1000 |

`ThreadPanel.keys.test.tsx` (`layoutEveryElement`, then `scrollTop = 1000` on the Replies log once
the replies show):

| Test | Proves | Expected red |
|---|---|---|
| `the replies are in the Tab order and the panel is still the fallback` | log "Replies" `tabIndex` 0; the aside keeps `data-focus-fallback`, `tabIndex` -1 | no `tabindex` on the log |
| `page keys scroll the focused replies` | PageDown → 1350, End → 1600 | stays 1000 |
| `PageUp in the thread composer scrolls the replies; Home stays in the text` | PageUp → 650, prevented; Home → stays 650, not prevented | the first half |
| `with the picker open in the thread composer its keys win` | as the channel's | the second half |

Leave uncommitted.

## Task 4: The journey (RED)

**Files:** `tests/bdd/features/panels.feature`, `tests/bdd/steps/test_panel_steps.py` (create),
`tests/bdd/pages/chat_page.py` (modify).

```gherkin
@bdd
Feature: Resizable, hideable panels

  On a wide screen Ada sets the sidebar to the width she wants and hides it, and her
  browser remembers both. The limits, the right column, the keyboard, the dot and the
  page keys are proven lower down.

  Background:
    Given Ada is signed in

  Scenario: Ada's wider sidebar stays hidden across a reload and comes back at its width
    When Ada drags the sidebar's edge 64 pixels to the right
    Then Ada's sidebar is 320 pixels wide
    When Ada hides the sidebar
    And Ada reloads CollabHub
    Then Ada's sidebar is hidden
    When Ada shows the sidebar
    Then Ada's sidebar is 320 pixels wide
```

- Reused verbatim: `Given Ada is signed in`, `When Ada reloads CollabHub` (`steps/conftest.py:38,131`).
  New: the other four phrases.
- **The module overrides `ada`** with `ada_own_context`, as `test_session_steps.py:44-49` does: the
  shared session context would carry a hidden sidebar into every later scenario. Its fresh
  `localStorage` is "nothing stored"; Playwright's default 1280×720 viewport is wide.
- `ChatPage`: `drag_sidebar_edge(dx)` — `page.mouse` down at the centre of `sidebar-resize`, move in
  steps, up; `sidebar_width()` — `get_by_test_id("sidebar").bounding_box()["width"]`, asserted within
  ±2px through a retrying wait; `hide_sidebar()` (`sidebar-hide`); `show_sidebar()` (`sidebar-show`);
  `sidebar_is_hidden()` — `expect(sidebar).to_be_hidden()` and `sidebar-show` visible.
- Expected red: the `When` times out waiting for `sidebar-resize`. Before the code-writer it can only
  be collected: `uv run pytest tests/bdd --collect-only -q` lists it, and `--generate-missing` prints
  nothing.

Leave uncommitted.

## Task 5: The rules and the store (GREEN)

**Files:** `lib/layout/panels.ts`, `lib/layout/keys.ts`, `lib/layout/usePanelWidths.ts`,
`stores/layout.ts`, `features/channels/sidebarDot.ts`.

- [ ] `panels.ts` and `keys.ts` to Task 1's interfaces. `fitPanels` floors, so `sidebar + right +
  320 ≤ window` always holds.
- [ ] `stores/layout.ts`: initial state `{ ...readLayout(), rightColumn: false, live: null }` at
  module load; no `storage` listener; `commitWidth`/`setSidebarHidden` call `writeLayout` with
  `{ sidebarWidth, rightWidth, sidebarHidden }` picked from the state — never `live`, never
  `shownWidth` (decision 12a).
- [ ] `usePanelWidths()`: window width from `useSyncExternalStore` on `resize` reading
  `window.innerWidth` (what `test/viewport.ts` sets), the store's `shownWidth` for each panel,
  `fitPanels` and `reach`, both given `windowWidth − (sidebarHidden ? 56 : 0)` (decision 10; a
  `SHOW_INSET = 56` constant beside the hook, commented as `<main>`'s `pl-14`); returns
  `{ sidebar, right, sidebarReach, rightReach, sidebarHidden, rightColumn }`.
- [ ] `sidebarDot.ts`. Task 1: all pass.
- [ ] Leave uncommitted.

## Task 6: The handle, the icon and the CSS (GREEN)

- [ ] `ResizeHandle.tsx` to Task 2's interface; `SidebarIcon` (a panel outline with a left bar) in
  `icons.tsx`.
- [ ] `index.css`, beside the `:root[data-narrow]` block:

```css
/* A drag in progress (ResizeHandle): the cursor holds and no text is selected, over everything —
   a button under the pointer would otherwise take its own cursor back. */
:root[data-resizing] * { cursor: col-resize !important; user-select: none !important; }
```

- [ ] Task 2's tests pass. Leave uncommitted.

## Task 7: The shell and the right column (GREEN)

- [ ] `ChatLayout`: wide grid takes `style={{ gridTemplateColumns }}` (decision 13); the aside gets
  `relative`, and `hidden={(narrow && !shown) || (!narrow && sidebarHidden)}`. `<WorkspaceSwitcher>`
  goes inside the always-rendered row `div` with the **Hide sidebar** slot (decision 15). After
  `<UserPanel>`, as the aside's last child: `{!narrow && !sidebarHidden && <ResizeHandle …/>}`
  (`absolute inset-y-0 left-[calc(100%-2px)] z-10`, decision 14; `grows="right"`, `onChange` →
  `setLive('sidebar', px)`, `onCommit` → `commitWidth('sidebar', px)`, `onCancel` → `clearLive`).
  Conditional on `!sidebarHidden` so the chord mid-drag unmounts it and cancels (decision 12a). In
  `<main>` (`relative`, `pl-14` while it shows): `{!narrow && sidebarHidden && <ShowSidebarButton
  …/>}` as the slot before `{children}`.
- [ ] Focus: Hide → Show and Show → Hide after the commit that renders them (an effect on
  `sidebarHidden`, asked for by the press, as `focusHamburger` does); the chord asks only when focus
  is inside the aside, or showing with focus on Show (decision 16); the narrow→wide layout effect moves focus to Show when hidden
  and focus was in the aside.
- [ ] Chord: a window `keydown` listener while `!narrow`, `isSidebarChord` → `preventDefault`, toggle.
- [ ] `ShowSidebarButton`: `useMentionCount` and `useChannels` (same keys as the sidebar), the store's
  `readingChannelId`, `sidebarDot`, `showSidebarLabel`; the dot span per Task 3's markup.
- [ ] `ChannelView`: before the early returns, `hasRight = !narrow && channel !== undefined &&
  (threadId !== null || !isDm(channel))`, reported by `useEffect(() => { setRightColumn(hasRight);
  return () => setRightColumn(false) }, [hasRight])`. A `{hasRight && <ResizeHandle label="Resize
  panel" grows="left" …/>}` slot in the row (the row gets `relative`), `absolute inset-y-0 z-10` with
  `style={{ right: right − 44 }}` so its target starts on the column's `border-l-2` and lies over the
  column (decision 14); `onChange`/`onCommit`/`onCancel` → `setLive('right', …)`/`commitWidth('right',
  …)`/`clearLive`. The slot stays mounted while a thread swaps for members. `ThreadPanel` and
  `MemberPanel` take `width?: number`, applied as `style.width` only when not covering; their
  `w-80`/`w-64` classes go.
- [ ] Task 3's `*.panels` tests and `ChatLayout.sidebar.test.tsx` pass. Leave uncommitted.

## Task 8: The page keys (GREEN)

- [ ] `MessageList`: the scroller `role="region" aria-label="Messages" tabIndex={0}`,
  `onKeyDown={onListKeyDown}`; a new `scrollerRef?: RefObject<HTMLDivElement | null>` prop assigned
  beside its own `scroller` ref (one callback ref).
- [ ] `ChannelView` holds `listScroller` and passes it to `MessageList` (`scrollerRef`) and
  `MessageComposer` (`pageScroller`). `MessageComposer.onKeyDown`: after `mentions.onKeyDown`,
  `if (pageList(event, pageScroller?.current ?? null, mentions.open)) return`.
- [ ] `ThreadPanel`: the Replies log `tabIndex={0}`, `onKeyDown={onListKeyDown}`; passes `scroller` to
  `ThreadComposer` as `pageScroller`, which does the same as the channel's composer.
- [ ] Docstrings: `MessageList.tsx` and `ThreadPanel.tsx` say the lists take page keys and focus.
- [ ] Task 3's `*.keys` tests pass; `npm --prefix src/frontend run typecheck` clean. Leave uncommitted.

## Task 9: The record

- [ ] Register: **D57** "Resizable, hideable panels (raised 2026-12, issue gh-41)", 🟢 decided and
  built: the limits, right-first fit, `collabhub.layout` per browser with no sync, Ctrl/Cmd+\, wide
  only; after D55.
- [ ] Doc 06 §3: a subsection *Wide layout: resizable, hideable panels — added 2026-12 (D57)* —
  the two edges, limits and fit, what saves when, hiding and its focus, the dot, the key and its
  shape, the chord, page keys and decisions 20–22; *Fit* and D57 say a hidden sidebar's Show inset
  counts as taken room, and *Hiding* that the chord from Show puts focus on Hide. Threads (`:442`): "20rem wide" → "20rem by
  default, resizable (§3)". §4 (`:153-154`): the correction above.
- [ ] Doc 08: `ResizeHandle` (44px target on the panel's 2px ink edge, lying on the side with no
  scrollbar — decision 14) and the Show sidebar dot (a 2px ink ring, lime or paper fill — decision
  15) in *Components*; `SidebarIcon` in the icon list;
  the `data-resizing` rule under *What a test can and cannot see*.
- [ ] Vocabulary: a §42 *Resizable panels — four phrases, one journey (issue gh-41)*, as §41 is laid out.
- [ ] Sweep: `grep -rn "w-80\|16rem_1fr\|tabIndex={-1}\|20rem wide\|localStorage" src/frontend/src docs/design`
  for anything still describing the old layout.

## Task 10: Verification

- [ ] `scripts/test.sh lint unit`, then `scripts/test.sh e2e` — the whole layer once, since a journey
  is added and the shell every journey drives changed. Vitest 1299 + the new tests or more; e2e 35 or
  more. `-- -k panels` only to iterate if it fails. No `integration`: no service changes.
- [ ] `python3 .claude/hooks/checks/conventions.py $(git diff --name-only HEAD)` and
  `.claude/hooks/security.sh`.
- [ ] **First real run** on the Compose stack at 1280 wide: drag both edges; arrow and Enter on each;
  open a thread over members and back; hide with Ctrl+\ and with the button; reload; at 1000px with
  both panels wide; at 600px and back; PageDown in a 40-reply thread and PageUp from both composers;
  a design page with the sidebar hidden (the canvas follows); where scrollbars are drawn
  (classic scrollbars, a channel list long enough to scroll), drag the sidebar `<nav>`'s and the
  message list's scrollbars and click the Channels `+` — none starts a resize (decision 14); the
  unread dot visible on the paper Show button. Expect this to find something the tests
  didn't; fix it with a test and record it below.
- [ ] Fill in *Found while building*. Leave the worktree dirty and report.

## Found while building

Code-writer, round 1:

- **The sidebar's `ResizeHandle` is between `<nav>` and `<UserPanel>`, not last** (plan decision 15 said
  last). `ChatLayout.sidebar.test.tsx:105` asserts the user panel is the aside's `lastElementChild` and
  is deliberately unchanged; it failed with the handle after it. Test: that file.
- **The narrow→wide focus move reads a flag, not `contains(activeElement)`.** The drawer's Close button
  is removed in the very commit that crosses, so focus is on `<body>` by the layout effect. The aside's
  `onFocus`/`onBlur` keep `drawerHeldFocus` (a blur to an outside element clears it; a removal sends no
  `relatedTarget`). Test: `ChatLayout.panels` `a hidden sidebar's drawer closing into wide hands focus to Show`.
- **Show sidebar is `fixed top-2 left-2`, not `absolute` in `<main>`**, so a page that scrolls inside
  `<main>` (`/search`, `/d`) keeps it in view (plan-reviewer-2's note). No test: jsdom has no layout.
- **`setRightColumn` runs in a layout effect**, so the first paint of a channel already has the fit.
- **`MemberPanel` loses its `w-64`, gets `style.width`**; no other class changed.
- No real first run by hand was possible (no browser session here); the journey ran green on the Compose stack.
  Pre-existing, unrelated: `testkit/tests/unit/test_cloudflare_script.py` (4 tests) fails on this date
  with and without this branch.

## Not in this issue

- The phone layout (gh-35); separate thread and member widths; syncing across tabs, devices or the
  account; any other shortcut; page keys bound inside the mention picker.

## Self-review

- **Requirements:** 1 → Tasks 2, 3 (`ChatLayout.panels`, `ChannelView.panels` "share one width"), 7;
  2 → Task 1 (`clampWidth`, `fitPanels`, `reach`), Task 3 (window tests); 3 → Task 2 (ARIA, keys,
  reset, `w-11`), Task 3 (valuenow); 4 → Task 2 (live, release, Escape, `data-resizing`), Task 2 CSS;
  5 → Task 3 (Hide/Show, focus, chord); 6 → Task 1 (`sidebarDot`), Task 3 (dot, names, live
  mention); 7 → Task 1 (store, read/write, refusal, other tab), Task 3 (refused), Task 4 (reload);
  8 → Task 3 (`it.each` routes, right handle only in `ChannelView`); 9 → Task 3 (narrow tests);
  10 → Task 1 (`keys`), Task 3 (`*.keys`).
- **Where the rules meet:** limits and window → `the issue's window…`, `a narrow window shrinks…`;
  hide and resize → `Hide hides it…` (no handle, width kept); hide and narrow → `narrow ignores all of
  it…`; thread and members → `thread and members share one width`; picker → `with the picker open…`
  ×2; focus fallback → `…still the focus fallback` ×2.
- **Paths:** first visit → `first visit…`; reload → store `a tab reads…` + journey; second tab → `a
  change in another tab…` + `a tab reads…`; storage refused → `refused storage…` + store/panels tests;
  design page → `it.each` (`/d`) + canvas on the preview; thread opened/closed/swapped →
  `ChannelView.panels`; rotating → narrow tests in both files (thread stays open); mention while
  hidden → `a mention arriving while hidden…`.
- **Names:** `collabhub.layout`, `useLayoutStore`, `ResizeHandle`, `sidebar-resize`/`panel-resize`/
  `sidebar-hide`/`sidebar-show` the same in Tasks 2–4 and 7.
- **Known ripple:** `setup.ts` is a test helper, so its one line is RED work (Task 2).

## Review responses

Round 1 (`reviews/plan-reviewer-1.md`):

1. Fixed — the drag lives in the store's never-serialised `live` field (decision 12a); unmount mid-drag calls `onCancel`. Tests: store `a commit during a drag…`, handle `unmounting mid-drag…`, shell `the chord mid-drag…`, ChannelView `a DM's thread closing mid-drag…`, `closing a thread over members mid-drag…`.
2. Fixed — decision 14 puts each target on the side with no scrollbar (sidebar's into `<main>`, the right column's into the column), the cost recorded as assumed; Task 10 and *What no test covers* check the scrollbars.
3. Fixed — every `*.keys` test sets `scrollTop = 1000` after the first load (reason and `test/layout.ts` lines in Task 3); numbers reworked from it.
4. Fixed — decision 15: `ChatLayout` wraps the unchanged `WorkspaceSwitcher` in an always-rendered row with the Hide slot; the handle is the aside's last child.
5. Fixed — the dot has a 2px ink ring on both fills (decision 15, Task 3 markup and dot test, Task 9).
6. Fixed — commit only on change (decision 11, assumed); handle tests at the reach, a still press, and ChannelView `an arrow at a reach the window set…`.
7. Fixed — `setup.ts:36` cited as the `CanvasStage` mock; `CanvasStage.tsx:41` is the observer.

Round 3 (`reviews/test-writer-sendback-3.md`, passing on `reviews/code-reviewer-sendback-3.md` finding 2):

1. Fixed — option (a): decision 10 now counts the hidden sidebar's 56px Show inset; `usePanelWidths` gives
   `fitPanels` and `reach` `windowWidth − 56` while hidden (Task 5), which keeps decision 15. Tests: the
   `ChannelView.panels` row becomes `…all but the Show inset` (624px at 1000), and `a hidden sidebar still
   keeps the pane at 20rem` adds 424px / `aria-valuemax` 424 at 800 with a 1100-wide positive. `panels.test.ts`
   is unchanged. Task 9 records it in doc 06 *Fit* and D57. Code-reviewer finding 1 (the chord from Show)
   is in decision 16, Task 3's table and Task 7, matching the test the test-writer has already added.
