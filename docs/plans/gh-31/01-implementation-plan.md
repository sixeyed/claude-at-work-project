# Pop design system on every screen — implementation plan

> **For agentic workers:** this plan is executed by `scripts/deliver.sh`: the test-writer does every
> RED task, the code-writer every GREEN one. Three project rules override the superpowers skills.
> **Never commit** — every task ends with the worktree dirty. **Red first** — no production code
> until the test-reviewer has approved the failing tests. **Plans live in `docs/plans/`.**

**Goal:** Every screen of the SPA wears Pop — paper, ink outlines, hard offset shadows, violet for
the one primary action, lime for "about you", Bricolage Grotesque and DM Sans served from our own
origin — built from a small set of shared components, light only.

**Architecture:** Pop's values go into the existing `@theme` names in `src/frontend/src/index.css`,
with new names only for what Pop adds. Offsets, the channel heading size and the message gutter
are CSS custom properties that one `data-narrow` attribute on `<html>`, set by `App` from
`useNarrow()` in an effect, shrinks — so narrow is still decided in JavaScript, and portalled
surfaces (the message menu) are under it too. One global `:focus-visible` rule draws the
ring. Six shared components in `src/components/` replace the hand-built buttons, pills, avatars,
fields and popovers. Fonts are two Fontsource variable packages that Vite bundles into
`/assets/`. A unit test reads `index.css` and every `.tsx` source and holds the rules that no
component test can (no default palette, no 1px borders, no soft shadows, no `md:`, no suppressed
focus ring).

**Tech Stack:** React 19, TypeScript, Tailwind CSS v4 (`@tailwindcss/vite`), Vite 6, Vitest 5 +
Testing Library + MSW, `@fontsource-variable/*` · pytest-bdd + Playwright (unchanged, run as the
regression proof).

**Issue:** `docs/plans/gh-31/00-issue.md`, with its attachments under `build/issue-attachments/`
(`35766546-pop-components.md` and `35766569-pop-tokens.json` are the specification). Read them
first. This plan argues from them and does not repeat them.

**Worktree:** `/home/runner/work/claude-at-work-project/caw-gh-31`, branch `feature/gh-31`, from
`main` at `1d409ff` (gh-29, mentions, is merged: the issue's precondition holds).

## Decisions

Decided by the issue:

| # | Question | Answer |
|---|---|---|
| 1 | Scope | Every screen of the SPA, in this one slice (Req 1–12) |
| 2 | Theme | Light only; no dark palette, theme setting or `prefers-color-scheme`; D28 gains no key |
| 3 | Fonts | Self-hosted, from our own origin, `font-display: swap`; never Google |
| 4 | Token names | Today's names keep their meaning with Pop's values; new names only for what Pop adds |
| 5 | Components | Shared components in `src/components/`, no headless UI library; keyboard and ARIA behaviour kept exactly |
| 6 | Specification | `pop-components.md` and `pop-tokens.json`; the mockups are for feel |
| 7 | Canvas colours | Fills, strokes, palette swatches and presence colours stay literal and unchanged |
| 8 | Tests | Vitest only; no new BDD journey, no visual snapshots; the e2e suite passes unchanged |

Taken in this plan — each needs the plan-reviewer's yes or no:

| # | Question | Answer | Why, and the alternative |
|---|---|---|---|
| 9 | New token names | `you`, `you-ink`, `muted-on-ink`, `ink-raised`, `avatar-1..3`; radii by overriding Tailwind's `--radius-sm/md/lg/xl/2xl`; shadows `pop-sm`, `pop`, `pop-md`, `pop-lg`, `pop-accent`, and `pop-focus` (the 4px violet "pop-accent at 4px" of a focused field); `--font-display`, `--font-sans` (overrides Tailwind's default sans); `--text-heading-xl`, `--text-heading` | `you` names the rule ("about you"), not the hue, as `accent` does; Pop's `paper`/`card`/`muted` are already `surface-sunken`/`surface`/`ink-muted` (Req 1). Alternative `lime`/`violet`: names a colour, so a later palette change renames every use |
| 10 | `danger-surface` | Removed from `@theme` | Req 9 forbids a soft error fill, so nothing would use it, and `index.css` defines only used tokens. Alternative: keep it unused |
| 11 | Weight 600 — **assumed** | `--font-weight-semibold: 700` in `@theme` | Pop has no 600 (weights 400/500/700, 500/700/800), and `ChannelList.test.tsx:114` / `DirectMessageList.test.tsx:143` assert `font-semibold` for unread rows — this keeps them passing by keeping the behaviour (*Where the rules meet*, Req 4). Alternative: `font-bold` everywhere and those assertions changed in RED; costs two test edits and a sweep of ~40 `font-semibold` uses |
| 12 | Font packages — **assumed** | `@fontsource-variable/bricolage-grotesque` and `@fontsource-variable/dm-sans`, their `opsz.css` (wght + opsz axes), imported in `main.tsx`; stacks `'Bricolage Grotesque Variable', 'Bricolage Grotesque', system-ui, sans-serif` and `'DM Sans Variable', 'DM Sans', system-ui, sans-serif` | Fontsource registers the family with a ` Variable` suffix; listing the plain name second keeps acceptance check 1's "computes to Bricolage Grotesque" true by substring and lets an installed static copy match. If either package's `opsz.css` is missing or lacks `font-display: swap`, Task 4 uses the static `@fontsource/*` packages for the listed weights and records it. Alternative: our own `@font-face` naming the plain family over files copied into `public/` — more to maintain |
| 13 | The focus ring | One rule, `:focus-visible { outline: 3px solid var(--color-accent); outline-offset: 2px }` in `@layer base`; components never set an `outline-*` utility of their own, except the composer box below | One place makes Req 7 true for every focusable element, including ones a later slice adds. Base-layer rules lose to utilities, so any `outline-*` utility on a focusable element would override the ring — hence the scan forbids them. Only the two composers suppress it on the textarea (`focus-visible:outline-none`) and draw it on their box with the full ring, all three classes: `has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-accent has-[:focus-visible]:outline-offset-2` (`outline-3` is solid: `--tw-outline-style` is registered with initial `solid`, `node_modules/tailwindcss/dist/lib.js:12`) — `pop-components.md`: "focus inside: the focus ring on the composer". Alternative: a `focus-visible:` utility on every control — forgettable |
| 14 | Phone rules | `App` sets `data-narrow=""` on `document.documentElement` from `useNarrow()` in an effect, and removes it when wide and on unmount; `index.css` shrinks `--pop*` to 3px, `--heading-xl` to 1.5rem and `--gutter` to 1rem under `:root[data-narrow]`; shadows and `heading-xl` are `@theme inline` so the variables resolve on the element | `<html>` is the one element every surface sits under, the portalled message menu (`MessageActions.tsx:251`, `createPortal` into `document.body`) and sign-in included — an attribute on the shell's root would miss the menu. Narrow is still decided by `useNarrow` (doc 06 §3, D48) — CSS only reads the attribute JS set, so CSS and JS cannot disagree at 767/768. `:root[data-narrow]` outranks `:root` by specificity, not by source order. `@theme inline` is needed because a theme variable on `:root` would inherit an already-substituted 4px. The first paint before the effect runs is wide (4px) for one frame on a phone. Alternatives: a portal target inside the shell — every later portal must remember it; `useNarrow()` in every component that draws a shadow |
| 15 | Avatar colour | `avatarTone(userId) = fnv1a32(userId) % 3 + 1` → `bg-avatar-{n}`; `fnv1a32` moves to `lib/hash.ts`, and `presence.colourFor` calls it unchanged | The same id gives the same colour on every device (Req 11), and one hash serves both, so they never drift. `presence.test.ts` proves presence colours are unchanged (Req 10) |
| 16 | Where avatars go — **assumed** | Message rows (the thread panel's too) 44px; `@` picker rows 28px; the signed-in user in the sidebar 24px. Not DM rows | `pop-components.md` names those three sizes. A group DM has several partners, so a DM row has no single avatar. Adding one later is a prop and a test |
| 17 | Every mention chip is lime — **assumed** | Lime for every `@Name` chip, whoever it names; the reader's own mention is set apart by the message's violet shadow | `pop-components.md` says the chip is "the same for every reader", *Where the rules meet* says "the mention chip … [is] lime" without a condition, and acceptance check 4 asks for lime. Req 6's "the reader's mentions (chips …)" could be read as only chips naming the reader; the two more specific texts outweigh it. Changing it is one condition in `MessageText` and one test |
| 18 | A message that mentions the reader | `mentionsOf(message.body).includes(userId)` → the row is a card: `bg-surface border-2 border-ink rounded-xl shadow-pop-accent` | Reuses gh-29's parser (`mentionTokens.ts:34`), so the rule is computed once |
| 19 | 32px pills vs 44px targets | A reaction chip and the thread link are a 32px pill drawn inside a button at least 44px tall (`min-h-11`, transparent above and below) | `pop-components.md` says both "32px" and "everything you click … at least 44px". The hit area satisfies Req 8; the drawn pill keeps the look |
| 20 | Day dividers — **assumed** | Added to the channel's message list: a `role="separator"` named "Today", "Yesterday" or the local date, before the first message of each local day; not in the thread panel; the label is computed at render | Req 5 lists them and `pop-components.md` specifies them, but none exist today (grep for `Today`/`Yesterday` finds nothing). A list left open past midnight keeps "Today" until it re-renders. Dropping them later is one component |
| 21 | Text on presence colours — **assumed** | `textOn(hex)`: ink or white, whichever contrasts more; used by `PresenceBar`, `LayersPanel`'s chips and `RemoteCursors`' labels | Today they are `text-white`, which is 2.1:1 on `#f59f00`. One colour, `#0c8599`, reaches neither 4.5:1 (white 4.35, ink 4.31); Req 10 forbids changing it, so it stays short — the person's name is also the element's accessible name and tooltip. Alternative: draw presence as a coloured ring around ink-on-card initials — changes three existing `backgroundColor` assertions |
| 22 | Destructive actions — **assumed** | `Button variant="danger"`: card, `text-danger`, `border-2 border-danger`, no shadow — Archive's confirm and Remove member | Pop has no danger button; this is Req 9's error look applied to an action. The text says what it does, so colour is not the only sign |
| 23 | What Vitest asserts for a look | The token utility class (`bg-you`, `shadow-pop`, `min-h-11`) — behaviour stays by role and label | Vitest blanks every CSS import (`node_modules/vitest/dist/chunks/index.DzobfTyw.js:7993-8043`, `vitest:css-disable`), so jsdom computes no Tailwind style; the class is all a unit test can see. Inline styles (presence) are asserted with `toHaveStyle` |
| 24 | Sidebar order and copy — **assumed** | Unchanged: search, workspace and user, Mentions, channels, DMs, Designs, create channel, sign out. Pop's wordmark is a lime "C" tile (`aria-hidden`) before the workspace name and before the top bar's "CollabHub"; no preferences icon button (your name already links to Settings); the thread link keeps "N replies · last reply HH:MM" | "Not in this issue: a new layout, navigation or information architecture". The only new visible text is what Pop's components show: `TextField`'s labels ("Search messages", "Channel name" on rename, the Settings field), the picker heading, day dividers and the `Tab` hint. Each label names an input that today carries the same `aria-label`, so its accessible name is unchanged; a grep of `src/frontend/src` and `tests/bdd` finds no `getByText`/`ByText(/…/)` query for any of them, so none gains a second match. The wordmark tile is `aria-hidden` and adds no text (the fixtures' workspace is named "CollabHub") |
| 25 | `@` picker heading — **assumed** | `MentionPicker` takes `heading?: string`; the channel composer passes `` `Can see ${channelTitle}` ``; the thread composer has no channel title among its props and passes none | `pop-components.md`'s "Can see # channel". Threading the title into `ThreadComposer` is one prop if wanted |
| 26 | The canvas's draft outline — **assumed** | `CanvasStage.tsx:30` `DRAFT_STROKE = '#2f5bd7'` unchanged | It is drawn on the canvas, which Req 10 keeps as content, and Konva never runs in jsdom; the scan allows hex only in that file |
| 27 | The register | New **D55** (Pop), 🟢 once built; D26 notes the tokens; D28 notes no theme key | Record in the slice that makes it |
| 28 | Jump to latest — **assumed** | A `plain` Button (card, ink outline, no shadow) | `pop-components.md`: "Violet is the one primary action on a screen"; Send is the chat screen's. Alternative: `primary` — a second violet button beside Send; one variant to change |
| 29 | Pressed canvas controls — **assumed** | The pressed tool is lime: `aria-pressed:bg-you aria-pressed:text-you-ink`. The pressed swatch keeps its colour and gains the lime offset `aria-pressed:shadow-pop-sm`; no swatch or tool sets any `outline-*` | `pop-components.md`: "Lime means … your selection", and the menu's "selected: lime" is the nearest component. Neither uses an outline, so the global violet ring (decision 13) still shows on a focused pressed control — an `outline-ink` utility would beat the base-layer rule and make focus look like "pressed". Alternatives: violet (Pop never makes a state violet); an ink fill (loses the "yours" meaning); a few classes either way |
| 30 | Sidebar rows at 40px | Each sidebar list (`ChannelList`, `DirectMessageList`) drops its `gap-0.5`; rows `min-h-10` | Pop allows 40px only "in a list with no gap" (Req 8). Alternative: 44px rows with the gap kept — a taller sidebar |

Nothing here touches a 🔴 entry. The nearest is **D20** (React Native vs. PWA): the phone rules
restyle the D48 responsive layout and add no manifest or service worker. D37/D38 (session) are
not touched — sign-in changes only its look.

## Corrections to the issue

1. **"No default Tailwind colour is used anywhere"** is not quite so: `text-white` is in
   `UnreadBadge.tsx:11`, `MentionsLink.tsx:44`, `PresenceBar.tsx:37`, `LayersPanel.tsx:66` and
   `RemoteCursors.tsx:56`, besides `bg-black/40` (`ChatLayout.tsx:235`). And `MessageList.tsx:401`
   and `:494` use `border-line`, a token that does not exist (those borders render in
   `currentColor`). All become tokens in Tasks 6–7; the scan in Task 1 keeps them out.
2. **Messages have no avatar and the list has no day dividers today.** Both are built (decisions
   16, 20).
3. **`pop-components.md` contradicts itself on 32px pills vs 44px targets** — decision 19.
4. **Req 8 and Req 10 cannot both hold for `#0c8599`** — decision 21.
5. **Icons:** `☰` (`ChatLayout.tsx:223`), `⋯` (`MessageActions.tsx:247`), `📎`
   (`MessageComposer.tsx:209`) and the `+` of New direct message (`DirectMessageList.tsx:91`) are
   glyphs; Pop wants stroke SVG in `currentColor`. They become `components/icons.tsx`, each
   `aria-hidden`, with their buttons' accessible names unchanged.

## Test approach — recommendation to the test pair

**TDD.** Nothing a user does changes, and the issue rules out a new journey: the whole existing
e2e suite, run unchanged in Task 9, proves no `data-testid` moved and no journey broke. Everything
else is a rule, a mapping or a component state, proven in Vitest.

| Behaviour | Layer | File |
|---|---|---|
| Tokens and their values; light only; the focus rule; font stacks and `swap`; no Google | unit (source) | `src/designSystem.test.ts` |
| No default palette, 1px border, soft shadow, `md:`, `focus:outline-none`, glyph icon or stray hex in any `.tsx` | unit (source) | `src/designSystem.test.ts` |
| Every text/background pair Pop uses meets 4.5:1 | unit | `src/theme.contrast.test.ts` |
| Contrast maths; `textOn`; FNV-1a; `avatarTone` | unit | `lib/contrast.test.ts`, `lib/hash.test.ts`, `components/avatarTone.test.ts` |
| Each shared component's variants and states | Vitest | `components/*.test.tsx` |
| Screens use them: pills, chips, current channel, mention shadow, avatars, picker, reactions, thread link, day dividers, errors, narrow, presence text, Settings has no theme | Vitest | existing files, extended (Task 3) |
| Keyboard and ARIA of the message menu and the drawer kept exactly | Vitest | existing `MessageActions.test.tsx`, `ChatLayout.test.tsx`, `App.narrow.test.tsx` — **unchanged**, and must stay green |
| No `data-testid` moved; every journey still passes | e2e | the whole existing suite, unchanged |

**What no test here covers**, and what does instead:
- How anything *looks* in a browser — computed fonts, shadows, the ring, 44px measured, no
  sideways scroll at 360px. jsdom has no layout and no Tailwind (decision 23). Acceptance checks
  1–6 measure them on the preview, and Task 9's first real run looks before that.
- That the fonts load from our origin with no outside request: Task 9 checks the built
  `dist/assets/` and the network panel; acceptance check 2 proves it on the preview.
- Empty states' type and colour beyond the scan's token rules: the screenshots of check 6.

**Baseline**, from `docs/test-report.md` at `e3a85392db4d-dirty` (gh-29's branch before it was
squashed into `1d409ff`): frontend Vitest 1141 passed; unit layer 2813; end-to-end 34 passed.
Expected counts are "N or more".

## Global constraints

- **Every accessible name, role, `data-testid` and the element it sits on stays as it is.** A
  shared component passes `...rest` to its root element, so a `data-testid` given to `Button` or
  `TextField` lands on the `<button>` or `<input>`, as the page objects expect.
- **Exact text the existing tests pin must not grow:** the `channel-header-name` `<h2>`
  (`ChannelHeader.test.tsx:111-137`, `ChannelView.test.tsx:531`: `"# general"`), a mention's
  `container.textContent` (`MessageText.test.tsx:62`), a count pill's `^99$`/`^99\+$`
  (`ChannelList.test.tsx:137-138`), the search status lines (`SearchPage.test.tsx:245,490-524`), a
  layer button's text (`DesignEditor.test.tsx:471`). Icons are `<svg aria-hidden="true">` with no
  `role`, so `LayersPanel.test.tsx:167,183` and `DesignEditor.presence.test.tsx:323` keep their
  `img` counts; the fill group keeps exactly 8 buttons (`DesignEditor.test.tsx:283`).
- **`useNarrow` stays the only source of narrow; no `sm:`/`md:`/`lg:` variant** (doc 06 §3). The
  element tree stays the same at every width: `data-narrow` is an attribute, never a wrapper.
- No headless UI library, no new runtime dependency besides the two font packages. No `style=`
  colour except the canvas and presence data colours and the text colour `textOn` picks for them.
- No service, chart, API or environment variable changes. No CSP exists (`docker/frontend/nginx.conf`,
  `charts/` grep — checked), so self-hosted fonts need no header. `/assets/` is already served
  `immutable` by `nginx.conf:18-21`, where the fonts land.

## File map

Paths under `src/frontend/` and shortened to `src/…` where clear.

| File | Change | Responsibility | Task |
|---|---|---|---|
| `src/designSystem.test.ts` | create | tokens, CSS rules, source scan | 1 |
| `src/theme.contrast.test.ts` | create | contrast of every Pop pair | 1 |
| `src/lib/contrast.test.ts` · `src/lib/hash.test.ts` · `src/components/avatarTone.test.ts` | create | the pure functions | 1 |
| `src/components/{Button,IconButton,CountPill,Avatar,TextField,Popover,ProblemBanner}.test.tsx` | create | each component's variants and states | 2 |
| `src/features/channels/dayDivider.test.ts` · `MessageList.days.test.tsx` | create | day dividers | 3 |
| `ChannelList.test.tsx` · `DirectMessageList.test.tsx` · `ChannelHeader.test.tsx` · `MessageItem.mentions.test.tsx` · `MessageItem.thread.test.tsx` · `ReactionBar.test.tsx` · `MessageComposer.test.tsx` · `MessageComposer.mentions.test.tsx` (all in `features/channels/`) | modify | the chat screens' Pop rules | 3 |
| `features/mentions/MessageText.test.tsx` · `MentionsLink.test.tsx` · `MentionsPage.test.tsx` | modify | lime chip, violet entry, lime total | 3 |
| `features/presence/PresenceBar.test.tsx` · `features/settings/SettingsPage.test.tsx` · `features/canvas/DesignEditor.test.tsx` · `App.narrow.test.tsx` · `App.test.tsx` | modify | presence text, no theme, toolbar targets, `data-narrow`, sign-in | 3 |
| `package.json` · `package-lock.json` | modify | the two font packages | 4 |
| `src/index.css` · `src/main.tsx` | modify | tokens, phone variables, focus rule, body, font imports | 4 |
| `src/lib/hash.ts` · `src/lib/contrast.ts` | create | `fnv1a32`; `contrastRatio`, `textOn` | 4 |
| `features/presence/presence.ts` | modify | `colourFor` calls `fnv1a32` — colours unchanged | 4 |
| `src/components/{Button,IconButton,CountPill,Avatar,TextField,Popover,icons}.tsx` · `avatarTone.ts` | create | the shared layer | 5 |
| `src/components/ProblemBanner.tsx` | modify | Pop's error look | 5 |
| `features/channels/{ChatLayout,ChannelList,DirectMessageList,WorkspaceSwitcher,UnreadBadge,MentionBadge,ChannelHeader,ChannelView,MemberPanel,CreateChannelDialog,MessageList,MessageItem,MessageActions,MessageEditor,MessageComposer,ReactionBar,TypingIndicator}.tsx` | modify | chat in Pop | 6 |
| `features/channels/dayDivider.ts` | create | `dayKey`, `dayLabel` | 6 |
| `features/mentions/{MessageText,MentionsLink,MentionPicker,MentionsPage}.tsx` · `features/threads/{ThreadPanel,ThreadComposer,ThreadSummary}.tsx` · `features/attachments/{AttachmentChips,AttachmentList}.tsx` | modify | mentions, threads, files | 6 |
| `features/search/*.tsx` · `features/settings/SettingsPage.tsx` · `features/canvas/{DesignsPage,DesignView,DesignTitle,DesignEditor,Toolbar,FillPalette,LayersPanel,TextEditor}.tsx` · `features/presence/{PresenceBar,RemoteCursors}.tsx` · `src/App.tsx` | modify | the other screens and sign-in | 7 |
| `docs/design/08-design-system.md` · `06-frontend-spa.md` · `07-open-decisions-register.md` · `docs/adr/261202-pop-design-system-and-self-hosted-fonts.md` | create · modify · modify · create | the record | 8 |

Deliberately unchanged: `features/canvas/shapes.ts` and `presence.ts`'s `PRESENCE_COLOURS` (Req
10); `CanvasStage.tsx` (decision 26); every `tests/bdd` file, because no `data-testid` moves;
`lib/layout/useNarrow.ts`; `docker/`, `charts/`, `.env.example`. `AttachmentList.test.tsx:80`'s
`max-h-60 max-w-80` stay on the image. No sibling branch is in flight (`git worktree list`: `main`
and this one).

## How this plan runs

| Phase | Tasks | Who | Ends with |
|---|---|---|---|
| **RED** | 1–3 | test-writer | failing unit and Vitest tests, each failing for the reason given; the guards marked "passes at red" passing — **test-reviewer gate** |
| GREEN — foundation | 4–5 | code-writer | Tasks 1–2 pass |
| GREEN — screens | 6–7 | code-writer | Task 3 passes, and every existing Vitest test still does |
| Finish | 8–9 | code-writer | the record, then verification |

One RED phase: nothing in RED is typed from code GREEN generates. `tsc` is red only where a RED
file imports a module GREEN creates — the same reason as its tests.

---

## Task 1: The theme and the rules over the source (RED)

**Files:** `src/designSystem.test.ts`, `src/theme.contrast.test.ts`, `src/lib/contrast.test.ts`,
`src/lib/hash.test.ts`, `src/components/avatarTone.test.ts` (all create)

**Interfaces** — produces what Task 4 implements:
- `lib/hash.ts`: `fnv1a32(text: string): number` — FNV-1a, 32 bits, over UTF-16 code units, unsigned.
- `lib/contrast.ts`: `contrastRatio(a: string, b: string): number` — WCAG 2.x, `#rrggbb` either
  case; `textOn(background: string): '#121212' | '#ffffff'` — whichever contrasts more.
- `components/avatarTone.ts`: `avatarTone(userId: string): 1 | 2 | 3` = `fnv1a32(userId) % 3 + 1`.
- `index.css` holds exactly this (the values are the specification; comments may differ):

```css
@theme {
  --color-surface: #ffffff;         /* card */
  --color-surface-sunken: #fff7e8;  /* paper */
  --color-surface-raised: #ffffff;
  --color-border: #121212;
  --color-ink: #121212;
  --color-ink-muted: #4a463f;
  --color-accent: #5b2ee5;
  --color-accent-ink: #ffffff;
  --color-danger: #b3261e;
  --color-you: #c8f25a;
  --color-you-ink: #121212;
  --color-muted-on-ink: #c9c2b4;
  --color-ink-raised: #262626;
  --color-avatar-1: #ffd45c;
  --color-avatar-2: #7fd3ff;
  --color-avatar-3: #ff8fc4;
  --radius-sm: 6px; --radius-md: 10px; --radius-lg: 12px; --radius-xl: 16px; --radius-2xl: 18px;
  --font-display: 'Bricolage Grotesque Variable', 'Bricolage Grotesque', system-ui, sans-serif;
  --font-sans: 'DM Sans Variable', 'DM Sans', system-ui, sans-serif;
  --font-weight-semibold: 700;      /* Pop has no 600 — decision 11 */
  --text-heading: 1.375rem;         /* 22px */
}
/* inline: the utility carries var(--pop…) itself, so [data-narrow] below reaches it. A
   theme variable on :root would inherit an already-substituted 4px. */
@theme inline {
  --shadow-pop-sm: var(--pop-sm) var(--pop-sm) 0 var(--color-you);
  --shadow-pop: var(--pop) var(--pop) 0 var(--color-ink);
  --shadow-pop-md: var(--pop-md) var(--pop-md) 0 var(--color-ink);
  --shadow-pop-lg: var(--pop-lg) var(--pop-lg) 0 var(--color-ink);
  --shadow-pop-accent: var(--pop-md) var(--pop-md) 0 var(--color-accent);
  --shadow-pop-focus: var(--pop) var(--pop) 0 var(--color-accent);
  --text-heading-xl: var(--heading-xl);
}
:root { --pop-sm: 3px; --pop: 4px; --pop-md: 5px; --pop-lg: 6px; --heading-xl: 2rem; --gutter: 1.5rem; }
/* Set on <html> by App from useNarrow() — never a media query (doc 06 §3). */
:root[data-narrow] { --pop: 3px; --pop-md: 3px; --pop-lg: 3px; --heading-xl: 1.5rem; --gutter: 1rem; }
@layer base {
  :focus-visible { outline: 3px solid var(--color-accent); outline-offset: 2px; }
}
```

`body` keeps `color-scheme: light`, and takes `background: var(--color-surface-sunken)`,
`color: var(--color-ink)`, `font-family: var(--font-sans)`. `main.tsx` imports
`@fontsource-variable/bricolage-grotesque/opsz.css` and `@fontsource-variable/dm-sans/opsz.css`.

**`designSystem.test.ts` reads files with `node:fs`**, from `new URL('…', import.meta.url)`: a
`?raw` import of a `.css` file is blanked to `""` by `vitest:css-disable` (cited in decision 23),
and `node:fs` types reach the program through `vite.config.ts` → `vite/dist/node/index.d.ts:1`
(`/// <reference types="node" />`). It must not import any module GREEN creates, so none of its
tests is hidden by a load error. The source scan walks `src/**/*.tsx`, skipping `*.test.tsx`
and `src/test/`; each scan test reports the offending `file:line`s.

| Test | Proves | Expected red |
|---|---|---|
| `every token has Pop's value` | Req 1: each `--color-*`, radius and font line above, by name | assertion: `--color-surface-sunken` is `#f6f7f9`, not `#fff7e8` |
| `the tokens Pop adds exist, and danger-surface is gone` | Req 1, decision 10 | assertion: `--color-you` not found |
| `shadows are hard offsets that the narrow variables shrink` | `pop*` values above, `:root` offsets, and `:root[data-narrow]` setting `--pop`, `--pop-md`, `--pop-lg` to 3px and `--heading-xl` to 1.5rem, `--gutter` to 1rem (Req 12) | assertion: no `@theme inline` block |
| `the page is light only` | Req 2: `color-scheme: light` present **and** no `prefers-color-scheme`, no `dark` variant or `.dark` selector anywhere in `index.css` | assertion: `body` background is `var(--color-surface)` (the positive half fails, so the test is not passing on absence alone) |
| `the focus ring is one global rule` | Req 7: a `:focus-visible` rule with `outline: 3px solid var(--color-accent)` and `outline-offset: 2px` | assertion: no `:focus-visible` rule |
| `body text is DM Sans with a fallback, headings Bricolage` | Req 3: both stacks end `system-ui, sans-serif`; `body` uses `var(--font-sans)` | assertion: `--font-sans` not found |
| `the fonts come from the two packages, and swap` | Req 3: `main.tsx` imports both `opsz.css` files; each file, read from `node_modules/@fontsource-variable/<pkg>/opsz.css`, has `font-display: swap` and no `http` URL | assertion: `main.tsx` has no `@fontsource-variable` import (the file reads come after; at red they would be ENOENT) |
| `nothing asks Google for fonts` | Req 3: no `fonts.googleapis.com` / `fonts.gstatic.com` in `index.html`, `index.css` or any source — and the scan finds `main.tsx` (positive: the file list is non-empty and includes `App.tsx`) | **passes at red** — a guard on what is true today; the positive half stops it passing on an empty scan |
| `no default Tailwind colour in any class` | the issue's assumption: `/(?:^|[\s"'\`:])(?:bg|text|border|ring|outline|fill|stroke|from|to|via|divide|decoration|caret|placeholder|shadow)-(?:black|white|slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)\b/` | assertion: `UnreadBadge.tsx:11 text-white` and five more |
| `no 1px border and no soft shadow` | Pop's rules: no bare `border`, `border-t/b/l/r/x/y` (any variant prefix); no `shadow`, `shadow-sm/md/lg/xl/2xl/inner` — only `border-2…` and `shadow-pop*`/`shadow-none`. This also catches `MessageList.tsx:401`'s `border-b border-line` (Correction 1) | assertion: `ChatLayout.tsx:211 border-b` … |
| `no breakpoint variants` | Req 12: no `sm:`/`md:`/`lg:`/`xl:`/`2xl:` | **passes at red** — a guard; positive half: the same scan does find `aria-pressed:` variants in `Toolbar.tsx`, so the class reader works |
| `no suppressed focus ring without a replacement` | Req 7 and decision 13: `focus:outline-none` nowhere; `focus-visible:outline-none` only in a file that also has all three of `has-[:focus-visible]:outline-3`, `has-[:focus-visible]:outline-accent`, `has-[:focus-visible]:outline-offset-2`; no other `outline-*` utility (any variant prefix but `has-[:focus-visible]:`) in any file but `CanvasStage.tsx` (its React key `` `outline-${shape.id}` `` at :238 is not a class), so nothing outranks the base ring | assertion: `MessageActions.tsx:73` |
| `no class names a removed or unknown token` | decision 10, Correction 1: no `danger-surface` and no `border-line` in any class — a leftover renders nothing and no other test would see it | assertion: `CreateChannelDialog.tsx:99 bg-danger-surface` (also `MessageEditor.tsx:110`, `DesignEditor.tsx:236`, `ProblemBanner.tsx:32`, `MessageList.tsx:401,494`) |
| `no glyph icons` | `☰`, `⋯`, `📎` appear in no `.tsx`, and no JSX text node is a lone `+` (`/>\s*\+\s*</`) | assertion: `ChatLayout.tsx:223 ☰` |
| `hex colours only where the canvas draws` | Req 1 × Req 10: a `#rgb`/`#rrggbb` literal in a `.tsx` only in `CanvasStage.tsx` | **passes at red**; positive half: the scan finds `CanvasStage.tsx`'s `#2f5bd7` |

`theme.contrast.test.ts` parses the same `@theme` block (a helper in the file that throws
`no --color-<name> in index.css` when a token is missing) and imports `contrastRatio`. One test
per pair, ≥ 4.5: ink on paper and on card; ink-muted on paper and on card; accent on paper;
accent-ink on accent; you-ink on you; paper on ink; muted-on-ink on ink; paper and muted-on-ink
on ink-raised; ink on each avatar; danger on paper and on card. Expected red: `Failed to resolve
import "./lib/contrast"` for the whole file — every test needs it.

`lib/contrast.test.ts` — expected red for all: load failure, `./contrast` missing.

| Test | Proves |
|---|---|
| `black on white is 21, a colour on itself is 1` | both ends of the scale |
| `is the same either way round` | symmetric |
| `#767676 on white is just over 4.5` | `toBeCloseTo(4.54, 2)`: the linearisation threshold, not a rounded shortcut |
| `reads upper and lower case` | `#C8F25A` = `#c8f25a` |
| `textOn picks ink on amber and white on blue` | `textOn('#f59f00') === '#121212'`, `textOn('#3b5bdb') === '#ffffff'` — one of each, so neither constant answer passes |

`lib/hash.test.ts` — published FNV-1a 32 vectors: `''` → `0x811c9dc5`, `'a'` → `0xe40c292c`,
`'b'` → `0xe70c2de5`, `'foobar'` → `0xbf9cf968`; and the result is never negative. Red: load
failure.

`components/avatarTone.test.ts` — `'a'` → 2, `'c'` → 3, `'foo'` → 1 (from those hashes: `0xe40c292c
% 3 = 1`, `0xe60c2c52 % 3 = 2`, `0xa9f37ed7 % 3 = 0`), so all three tones and a build that forgets
the `+ 1` both fail; the same id twice gives the same tone. Red: load failure.

## Task 2: The shared components (RED)

**Files:** `src/components/{Button,IconButton,CountPill,Avatar,TextField,Popover}.test.tsx`
(create), `src/components/ProblemBanner.test.tsx` (create)

**Interfaces** — Task 5 implements; all are named exports, all pass `...rest` and `ref` (React
19 prop) to their root element:

```ts
type ButtonVariant = 'primary' | 'secondary' | 'plain' | 'danger'
Button(props: { variant?: ButtonVariant } & ButtonHTMLAttributes<HTMLButtonElement>)  // default primary, type="button"
IconButton(props: { label: string; tone?: 'paper' | 'ink'; children: ReactNode }      // children: an icon
           & Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'aria-label'>)              // label → aria-label
CountPill(props: { tone: 'unread' | 'you'; children: ReactNode } & HTMLAttributes<HTMLSpanElement>)
Avatar(props: { userId: string; name: string; size: 24 | 28 | 44 })                   // aria-hidden span
TextField(props: { label: string; error?: string; id?: string }
          & InputHTMLAttributes<HTMLInputElement>)                                     // visible <label>
Popover(props: HTMLAttributes<HTMLDivElement> & { ref?: Ref<HTMLDivElement> })
// icons.tsx: MenuIcon, MoreIcon, PaperclipIcon, PlusIcon, CloseIcon — <svg aria-hidden="true"
//   fill="none" stroke="currentColor" stroke-width="2"> at 20px
```

The classes below are what the tests pin (decision 23). Each test file's red is a load failure
for the whole file — every test needs the component — except `ProblemBanner.test.tsx`, whose
component exists and whose tests run.

| Test | Proves |
|---|---|
| **Button** `is a button named by its text, and type="button" unless told` | a form is never submitted by accident; `type="submit"` passes through |
| `primary is violet with an ink outline and the pop shadow` | `bg-accent text-accent-ink border-2 border-ink rounded-lg shadow-pop min-h-11 px-5 font-bold` |
| `secondary is lime with ink text` | `bg-you text-you-ink shadow-pop`, **not** `bg-accent` |
| `plain is a card with no shadow, paper on hover` | `bg-surface border-2 border-ink hover:bg-surface-sunken`, no `shadow-pop` |
| `danger is an outlined card in danger` | `text-danger border-danger`, no `bg-danger` |
| `hover lifts and pressed sinks` | `hover:-translate-x-0.5 hover:-translate-y-0.5 hover:shadow-pop-lg active:translate-x-1 active:translate-y-1 active:shadow-none` on primary and secondary |
| `disabled cannot be clicked and drops its shadow` | `toBeDisabled()`, a click calls nothing, `disabled:opacity-40 disabled:shadow-none` |
| `never suppresses the focus ring` | no `outline-none` in its class (Req 7 × shadow) |
| **IconButton** `is named by its label, and the icon is hidden` | `getByRole('button', { name })`; the `<svg>` is `aria-hidden` |
| `is 44 by 44` | `size-11 rounded-lg` |
| `on paper it is outlined; on ink it is transparent and lifts on hover` | `tone="paper"`: `bg-surface-sunken border-2 border-ink`; `tone="ink"`: `bg-transparent hover:bg-ink-raised`, no `border-ink` |
| **CountPill** `shows its children as text and keeps its label` | text exactly the children; `aria-label` passes through |
| `unread is paper with ink text; you is lime` | `bg-surface-sunken text-ink` vs `bg-you text-you-ink`; both `rounded-full font-bold min-w-[22px] h-[22px]` |
| **Avatar** `shows initials, hidden from assistive tech` | `Ada Lovelace` → text `AL`, `aria-hidden="true"` |
| `colour comes from the id, not the name` | ids `'a'`, `'c'`, `'foo'` → `bg-avatar-2`, `-3`, `-1`; the same name with two ids gives two tones |
| `sizes and corners` | 44 → `size-11 rounded-xl`; 28 → `size-7 rounded-md`; 24 → `size-6 rounded-md`; all `border-2 border-ink text-ink font-bold` |
| **TextField** `has a visible label tied to the input` | `getByLabelText(label)` is the `<input>`; the label text is visible; `label` is `font-bold` |
| `an error is text, described and marked invalid` | `aria-invalid="true"`, `toHaveAccessibleDescription(error)`, the text shown, `border-danger` on the input |
| `no error, nothing invalid` | `aria-invalid` absent and no description — the same render without `error` |
| `is a 44px card field with the focused pop` | `bg-surface border-2 border-ink rounded-lg min-h-11 focus-visible:shadow-pop-focus` |
| **Popover** `passes role, name and ref through` | `role="menu" aria-label="X"` → `getByRole('menu', { name: 'X' })`; the ref is that element |
| `is a card with the large pop shadow` | `bg-surface border-2 border-ink rounded-xl shadow-pop-lg` |
| **ProblemBanner** `is an alert with Pop's outline and no fill` | role `alert`, the problem's text; `border-2 border-danger text-danger`, no `bg-danger-surface` — red: assertion, `border-danger` missing |
| `says nothing when there is no error` | renders nothing for `null` — **passes at red**, a guard beside the one above |

## Task 3: The screens use them (RED)

**Files:** the Task 3 rows of the file map. Every new test in an existing file imports only what
exists today, so it runs and fails on its assertion. A test needing a known avatar tone uses the
literal class, never `avatarTone`.

**Interfaces** — Task 6 implements:
- `features/channels/dayDivider.ts`: `dayKey(iso: string): string` — the *local* `YYYY-MM-DD`;
  `dayLabel(iso: string, now: Date): string` — `"Today"`, `"Yesterday"`, else
  `toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })`, with
  `year: 'numeric'` added when the year is not `now`'s.
- `MentionPicker({ picker, heading?: string })`.
- `document.documentElement` carries `data-narrow=""` while `useNarrow()` is true under a mounted
  `App`, and no attribute while wide or once `App` unmounts (decision 14).

| Test (file) | Proves | Expected red |
|---|---|---|
| `dayDivider.test.ts`: `today and yesterday by the local day` | a message at 00:00:00 today is "Today" and one at 23:59:59.999 the day before is "Yesterday", both built with local `new Date(y, m, d, …)` | load failure, module missing |
| `… an older day is its date, with the year only when it differs` | 3 days back has no year; last December from January has one | same |
| `… keys by the local day, not the UTC one` | with `process.env.TZ = 'America/Los_Angeles'` (restored after), `2026-12-02T03:00:00Z` keys as `2026-12-01`. Node rereads `TZ` on assignment; if a probe shows the Vitest worker does not, the test-writer records it as a departure | same |
| `MessageList.days.test.tsx`: `a separator before the first message of each day` | two messages yesterday, two today → separators named "Yesterday" then "Today", each before its day's first `article` (`compareDocumentPosition`); fake `Date` only (`toFake: ['Date']`) | assertion: no separator "Yesterday" |
| `… the New messages divider is still one, after the day's` | with an unread marker on today's first message: one "New messages" separator, after "Today" | same |
| `MessageItem.mentions.test.tsx`: `only a message that mentions the reader is a violet-shadowed card` | one test, three renders with the same `userId=me`: body `<@me>` → the `article` has `shadow-pop-accent border-2 border-ink rounded-xl bg-surface` (the positive); `<@other>` and plain text → no `shadow-pop-accent`. The fixture tells "has a mention" from "mentions me"; a build that marks every message, or every message with a mention, fails | assertion: no `shadow-pop-accent` on the `<@me>` row |
| `… shows the author's initials beside the name` | `authorName="Ada Lovelace"` → `AL` inside the `article`, `aria-hidden`; `message-author` text unchanged | assertion: no `AL` |
| `MessageText.test.tsx`: `every mention is a lime chip` | `bg-you text-you-ink font-bold rounded-sm`, for the reader and for someone else | assertion: class is `bg-accent/15 …` |
| `ChannelList.test.tsx`: `the mention pill is lime and the unread pill is paper` | by their existing labels (`'2 mentions'`, `'3 unread messages'`): `bg-you` / `bg-surface-sunken` | assertion: `bg-accent` / `bg-danger` |
| `… the open channel is paper with the lime shadow` | the `aria-current="page"` link has `bg-surface-sunken text-ink shadow-pop-sm`; another read row has `text-muted-on-ink` | assertion: `bg-accent` |
| `… rows are at least 40px, in a list with no gap` | every channel link `min-h-10`; the `channel-list` `<ul>` (by its role `list`) has no `gap-` class (decision 30) | assertion: no `min-h-10` |
| `DirectMessageList.test.tsx`: `pills and the open DM as in channels` · `New direct message is an icon button` | the same classes; `getByRole('button', { name: 'New direct message' })` is `size-11` with an `svg`, text not `+` | assertion |
| `MentionsLink.test.tsx`: `the entry is violet and its total lime` | the link `bg-accent text-accent-ink` both when current and when not; the count (by label `'3 new mentions'`) `bg-you` | assertion: `text-ink` when not current |
| `MentionsPage.test.tsx`: `a new mention's marker is lime` | the "New" marker `bg-you` | assertion: `bg-accent` |
| `MessageComposer.mentions.test.tsx`: `the picker is a popover with a heading; the selected person is lime, with Tab` | the listbox (name unchanged) is, or sits in, an element with `shadow-pop-lg` (`closest('.shadow-pop-lg')`); text `Can see #general`; the `aria-selected` option `bg-you` and contains `Tab`; each option `min-h-11` with the person's initials | assertion: no `Can see #general` |
| `MessageComposer.test.tsx`: `Send is the primary button and attach an icon button` | Send `bg-accent border-2 border-ink shadow-pop min-h-11`; "Choose files to attach" `size-11`, no `📎` text | assertion |
| `… the ring is drawn on the composer's box` | the textarea is `focus-visible:outline-none`; its box has the whole ring — `has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-accent has-[:focus-visible]:outline-offset-2` — and `border-2 border-ink rounded-2xl shadow-pop-md bg-surface`. A build with width only (an ink ring at offset 0, decision 13) fails | assertion |
| `ReactionBar.test.tsx`: `my reaction is lime; every chip is a 44px target with a 32px pill` | `aria-pressed="true"` chip contains `bg-you`; the other `bg-surface-sunken`; buttons `min-h-11`, pills `h-8 rounded-full border-2 border-ink` | assertion |
| `MessageItem.thread.test.tsx`: `the thread link is a violet pill` | the summary button `min-h-11`; its pill `bg-accent text-accent-ink rounded-full h-8`; text unchanged | assertion |
| `ChannelHeader.test.tsx`: `the name is the display heading` | the `<h2>` `font-display font-extrabold text-heading-xl`; `textContent` still `# general` | assertion |
| `App.narrow.test.tsx`: `the page is marked narrow only while narrow, the open ⋯ menu under it` | `renderApp('/c/GENERAL', 390)`; open the first "Message actions" menu with `fireEvent.click` (as the existing menu test does); `getByRole('menu').closest('[data-narrow]')` is `document.documentElement`; then `setViewportWidth(1024)` → `<html>` has no `data-narrow`. Drives the real portal through the real `App`, so an attribute on the shell's root fails it | assertion: `closest` is `null` at 390 |
| `… and the reverse order, wide first; gone on unmount` | `renderApp('/c/GENERAL', 1024)`, the menu opened the same way: `<html>` has no attribute and the menu's `closest('[data-narrow]')` is `null`; `setViewportWidth(390)` → `<html>` has it; `unmount()` → it has none (a leftover would leak into the next test and the next page). Nothing here leans on the menu surviving a resize | assertion: no attribute at 390 |
| `App.test.tsx`: `Sign in is the primary button on paper` | the Sign in button `bg-accent shadow-pop min-h-11`; the heading `font-display` | assertion |
| `PresenceBar.test.tsx`: `initials are legible on their colour` | a person whose colour is amber gets `toHaveStyle({ color: '#121212' })`, one on blue `#ffffff`; backgrounds unchanged (the existing assertions at :118-121 stay) | assertion: `color` is not set inline |
| `DesignEditor.test.tsx`: `every tool and swatch is a 44px target, and the swatches wrap` | the four tools `min-h-11`; the eight swatches `size-11`; the fill group `flex-wrap` | assertion |
| `… pressed is lime, never an outline` | the tools carry `aria-pressed:bg-you aria-pressed:text-you-ink`, the swatches `aria-pressed:shadow-pop-sm`; no tool's or swatch's class contains `outline` or `ring-` (decision 29), and the pressed swatch's inline `backgroundColor` is unchanged | assertion: swatch class has `aria-pressed:ring-2` |
| `SettingsPage.test.tsx`: `offers no theme` | the Clock group is there (positive) and no control is named `/theme|dark|appearance/i` | **passes at red** — Req 2 × D28's guard |

## Task 4: The tokens, the fonts and the pure functions (GREEN)

- [ ] `npm --prefix src/frontend install @fontsource-variable/bricolage-grotesque @fontsource-variable/dm-sans`
  (dependencies, caret ranges as the others). Open each package's `opsz.css`: record its file:line
  for the family name, the axes and `font-display: swap` in *Found while building*. If either has
  no `opsz.css`, follow decision 12's fallback and say so.
- [ ] `index.css` as Task 1's block; update the header comment: light only is now Pop's, and D28's
  preferences exist but hold no theme (Req 2). `main.tsx` imports the two files.
- [ ] `lib/hash.ts`, `lib/contrast.ts`; `presence.colourFor` calls `fnv1a32` (its tests unchanged
  prove the colours did not move).
- [ ] Task 1 passes except the scan tests, which need Tasks 6–7. Leave uncommitted.

## Task 5: The shared components (GREEN)

- [ ] The six components, `icons.tsx` and `avatarTone.ts` to Task 2's interfaces; `Avatar` takes
  initials from `presence.initials` (one rule). `ProblemBanner`: `border-2 border-danger
  rounded-lg bg-surface text-danger`, a leading warning icon, no fill.
- [ ] Task 2 passes. Leave uncommitted.

## Task 6: Chat, mentions, threads and files (GREEN)

Every hand-built button, field, pill and menu surface in these files becomes the shared one; each
keeps its `data-testid`, accessible name and element. Following `pop-components.md` row by row:

- [ ] **Shell** (`ChatLayout`): no `data-narrow` here (decision 14 puts it on `<html>`, Task 7); sidebar `bg-ink
  text-surface-sunken` (wide and drawer); backdrop `bg-ink/40`; ☰ and Close are `IconButton
  tone="ink"` with `MenuIcon`/`CloseIcon` (names "Open sidebar"/"Close sidebar" unchanged — Close
  loses its visible word); `<main>` paper; sign out a plain link styled for ink; the wordmark tile.
  Drawer focus, `inert`, Escape and Tab wrap untouched.
- [ ] **Sidebar rows** (`ChannelList`, `DirectMessageList`, `MentionsLink`, `WorkspaceSwitcher`):
  each list loses its `gap-0.5` (decision 30); rows `min-h-10 rounded-md`; read `text-muted-on-ink`, unread paper and `font-semibold`; current
  `bg-surface-sunken text-ink shadow-pop-sm`; section labels `text-xs font-bold uppercase
  tracking-[0.12em] text-muted-on-ink`; `UnreadBadge`/`MentionBadge` render `CountPill` (`unread`/
  `you`) with their testids and labels; Mentions always violet with a lime total; the user block
  `bg-ink-raised rounded-xl` with a 24px `Avatar`; `+` → `IconButton tone="ink"` + `PlusIcon`.
- [ ] **Header** (`ChannelHeader`): `<h2>` `font-display font-extrabold text-heading-xl
  tracking-[-0.03em]`, muted topic, `border-b-2 border-ink`; Members/Rename `plain`, Archive and
  its confirm `danger`, rename field `TextField` (label "Channel name").
- [ ] **List** (`MessageList`, `dayDivider.ts`): day separators (decision 20) — 2px ink rules
  either side of a card pill `border-2 border-ink rounded-full`; New messages keeps its role and
  name, in Pop; `border-line` → `border-ink` at 2px; Jump to latest a `plain` Button (decision 28); gutters
  `px-(--gutter)`.
- [ ] **Message** (`MessageItem`, `MessageText`, `ReactionBar`, `ThreadSummary`, `MessageActions`,
  `MessageEditor`): 44px `Avatar` then the existing column; name `font-bold`; hover `bg-surface
  rounded-xl`; decision 18's card; lime chips; reactions and thread link per decision 19;
  `MessageActions`' trigger an `IconButton` with `MoreIcon`, its menu a `Popover` (ref, id, role,
  style, key handler unchanged), items `min-h-11 rounded-md hover:bg-surface-sunken
  focus:bg-surface-sunken` — no `outline-none`; the editor's Save `primary`, Cancel `plain`, error
  as `ProblemBanner`'s look.
- [ ] **Composer** (`MessageComposer`, `ThreadComposer`, `MentionPicker`, `TypingIndicator`):
  Task 3's box and ring; attach `IconButton` + `PaperclipIcon`; Send `primary`; picker a
  `Popover`-styled 340px surface with the heading, 44px rows, a 28px `Avatar`, the active row
  `bg-you` with `<kbd>Tab</kbd>` (Tab picks: `useMentionPicker.ts:96`).
- [ ] **The rest of chat** (`MemberPanel`, `CreateChannelDialog`, `AttachmentChips`,
  `AttachmentList`, `ChannelView`): `TextField` for the channel name, the member select with the
  field's classes, `Button`s, remove-file and download as `IconButton`/`plain`; files in
  `border-2 border-ink rounded-lg`.
- [ ] Task 3's chat, mention and thread tests pass, and every existing Vitest file still does.
  Leave uncommitted.

## Task 7: Search, settings, Designs, presence and sign-in (GREEN)

- [ ] `SearchBox` (a `TextField` labelled "Search messages", label `text-muted-on-ink` on ink),
  `SearchPage`, `SearchResult` (hover card), `SearchFilterChips` (chip `border-2`, remove an
  `IconButton`); `MentionsPage` and `ThreadPanel` headings `font-display text-heading
  font-extrabold`, buttons shared.
- [ ] `SettingsPage`: display name a `TextField`, Save `primary`, the clock radios 44px rows; no
  theme control.
- [ ] Designs: `DesignsPage` (New design `primary`, rows cards with `border-2`), `DesignView`,
  `DesignTitle` (inline rename keeps its `aria-label`, field classes), `DesignEditor` (notices in
  `ProblemBanner`'s look, the canvas frame `border-2`), `Toolbar` (`min-h-11`, pressed
  `aria-pressed:bg-you aria-pressed:text-you-ink`), `FillPalette` (`size-11 border-2 border-ink`,
  `flex flex-wrap`, pressed `aria-pressed:shadow-pop-sm` in place of today's `ring-2`, the swatch
  colour untouched; no `outline-*` — decision 29), `LayersPanel` (selected
  `bg-you`, chip text `textOn`), `TextEditor` (field classes).
- [ ] `PresenceBar`, `RemoteCursors`: `style={{ backgroundColor: c, color: textOn(c) }}`, no
  `text-white`.
- [ ] `App.tsx`: sign-in on paper — a card (`bg-surface border-2 border-ink rounded-xl
  shadow-pop-lg`) with the wordmark heading in `font-display`, Sign in `primary`, the error a
  `ProblemBanner`-look alert keeping `data-testid="sign-in-error"` and its text; Loading, NotFound
  and "Pick a channel" in Pop's type.
- [ ] `App` (the exported component, above `<Routes>`, so sign-in and the shell both get it):
  `const narrow = useNarrow()` and an effect on `[narrow]` that calls
  `document.documentElement.toggleAttribute('data-narrow', narrow)` and, in its cleanup, removes
  the attribute (decision 14).
- [ ] All of Tasks 1–3 pass, `npm --prefix src/frontend run typecheck` is clean. Leave uncommitted.

## Task 8: The record

- [ ] `docs/design/08-design-system.md` (new): principles; the token table — Pop's name → token →
  value, from `pop-tokens.json`; the components and their states, naming each file in
  `src/components/`; the phone rules and `data-narrow`; the focus rule; what Vitest can and cannot
  see (decision 23); decisions 11, 17, 19, 21 as Pop's recorded exceptions.
- [ ] Doc 06 §2 Styling row: Pop, the shared components, the fonts (packages, self-hosted), and a
  pointer to doc 08; §3's `/components` line names them. The "Light palette only" sentence
  says preferences now exist (D28) and still hold no theme.
- [ ] Register: **D55** Pop, 🟢, Frontend table, built-against list (the components, `index.css`,
  `lib/hash.ts`, `lib/contrast.ts`, `dayDivider.ts`, `designSystem.test.ts`) and every **assumed**
  row of this plan for a person to confirm (11, 12, 16, 17, 20, 21, 22, 24, 25, 26, 28, 29); D26 notes the
  new tokens and doc 08; D28 notes no theme key.
- [ ] ADR with the `adr-writer` skill: `docs/adr/261202-pop-design-system-and-self-hosted-fonts.md`
  — Pop over Ledger (navy and serif), self-hosted Fontsource over Google Fonts.
- [ ] Sweep: `Grep "light palette|surface-sunken|danger-surface|#2f5bd7|system font" docs/design
  src/frontend/src` for text that describes the old palette; fix each that is stale.

## Task 9: Verification

- [ ] `scripts/test.sh lint unit`, then `scripts/test.sh e2e` — the whole layer, once, unchanged
  features: green, Vitest at or above 1141 plus this plan's new tests, e2e 34 or more. No
  `integration`: no service's Python, SQL or stream changes.
- [ ] Run `git diff --name-only HEAD` and `git ls-files --others --exclude-standard`, then
  `python3 .claude/hooks/checks/conventions.py <each path they printed>` — the paths written out,
  never a `$(…)` — and `.claude/hooks/security.sh`.
- [ ] `npm --prefix src/frontend run build`: `dist/assets/` holds the `.woff2` files, and no built
  file contains `googleapis` or `gstatic`.
- [ ] **First real run**, `docker compose up -d --build`, in a browser:
  1. Tab through the sidebar, a message's ⋯ menu and the composer — the ring on each, the
     composer's on its box.
  2. At 360px: the drawer, the composer and a design's toolbar — no sideways scroll; shadows 3px,
     heading 24px. Back at 1024px, 4px and 32px.
  3. The network panel on a cold load: both families from the origin with `font/woff2`
     (nginx's `mime.types`); with the cache disabled and throttled, text shows in the fallback
     first.
  4. A mention of you, a mention of someone else, your reaction; the Designs presence chips.

  Expect this to find something the tests didn't; fix it with a test and record it below.
- [ ] If `main` moved, merge it and rerun the above. Fill in *Found while building*.

## Found while building

**Fonts (Task 4).** Both packages ship `opsz.css`, so decision 12's fallback was not needed.
`@fontsource-variable/bricolage-grotesque/opsz.css` line 3: `font-family: 'Bricolage Grotesque Variable'`,
line 5 `font-display: swap`, line 6 `font-weight: 200 800`, `format('woff2-variations')` (opsz + wght axes);
`@fontsource-variable/dm-sans/opsz.css` line 3 `font-family: 'DM Sans Variable'`, line 5 `font-display: swap`.
Both are the first `@font-face` of several (one per unicode-range subset); every one has `swap`. The build
puts five `.woff2` in `dist/assets/` and no built file contains `googleapis` or `gstatic`. Pinned by
`designSystem.test.ts` · `the fonts come from the two packages, and swap`.

**Departures from the plan**
1. **`Wordmark` component** (`components/Wordmark.tsx`), not in the file map: the lime "C" tile is used
   by the sidebar, the narrow top bar and sign-in, so one component. `aria-hidden`, no text. No test of
   its own: the scan and the existing name queries cover it.
2. **`sidebarRow.ts`**, not in the file map: the row classes shared by `ChannelList` and
   `DirectMessageList`, so they cannot drift. Pinned by those two files' Pop tests.
3. **`TextField` takes `labelClassName`** (for the label on the ink sidebar: Search, New channel). Interface
   otherwise as planned.
4. **`WarningIcon`** added to `icons.tsx` for `ProblemBanner`'s leading icon (the round-2 test requires one).
5. **`MessageList`'s gutter** is on the scroller (`px-(--gutter)`), not on each row; the test accepts a wrapper.
6. **`MessageActions`: the menu is a plain square `<div role="menu">` (ref, id, testid, position, key handler)
   around a `Popover` card**, not a `Popover` carrying `role="menu"`. *Found by the first e2e run*: nine
   scenarios failed in `chat_page.py::_open_actions` waiting on `_CORNERS_HIT_THE_MENU`, which hit-tests the
   menu's four corners inset 2px. Browsers hit-test a rounded box inside its curve, so a `role="menu"` element
   with Pop's 16px radius can never pass it. The square outer keeps `existing MessageActions.test.tsx` (which
   reads `top`/`left` off `getByRole('menu')`) green and the card Pop's. Pinned by the e2e scenarios, not by a
   Vitest test (jsdom has no hit-testing).
7. **`ChannelHeader`'s button group wraps** (`shrink-0` removed, `channel-controls` gains `flex-wrap`).
   *Found by the first e2e run*: `On a phone, Ada picks a channel…` failed with `these scroll sideways at 360px:
   {'channel': ['main'], 'drawer': ['main']}` — Members + Rename + Archive at 44px are 335px in a 328px column,
   and an admin's header is the only one with all three. No Vitest test (no layout); pinned by that scenario.
8. **Attachment chips' remove, search filter chips' remove and the DM picker** use `IconButton` /
   44px/40px rows rather than the old glyph `✕`/`×`; accessible names unchanged.
9. **The create-channel form's Create button is `plain`**, not `primary`: it sits on the ink sidebar beside Send.
   The mention-picker heading and `ThreadComposer` per decision 25.

## Not in this plan

- A dark theme, a theme setting, or a preferences key for one (Req 2, D28).
- New layout or navigation; DM row avatars; a preferences icon button in the user panel.
- Visual snapshot tests; any change to canvas or presence colours.
- Uploaded profile pictures in `Avatar` — `avatarAsset` exists on the profile, unused here.

## Self-review

- **Requirements:** 1 → T1, T4; 2 → T1, T3 (Settings), T4; 3 → T1, T4, T9; 4 → T2, T5–7 and the
  unchanged menu/drawer tests; 5 → T3, T6–7, acceptance 6; 6 → T3 (chip, pills, total, picker,
  reaction, Mentions marker); 7 → T1 (rule, scan), T2 (Button), T3 (composer); 8 → T1 contrast,
  T2/T3 `min-h-11`, acceptance 3, 5; 9 → T2 ProblemBanner, TextField, T1 (`danger-surface` gone);
  10 → T1 hex scan, existing `toHaveStyle` tests; 11 → T1 `avatarTone`, T2 Avatar; 12 → T1
  `[data-narrow]`, T3 `App.narrow`, T3 toolbar wrap.
- **Where the rules meet:** Req 1 × 10 → hex scan + existing colour assertions; Req 4 × tests →
  decision 11, `AttachmentList.test.tsx:80` untouched; Req 6 × gh-29 → MessageText, MentionsLink,
  MessageItem's shadow; Req 7 × shadows → `never suppresses the focus ring`; Req 2 × D28 →
  `offers no theme`.
- **Paths:** fonts not loaded → `swap` test, fallback stacks; offline k3d/e2e → bundled fonts,
  T9 build check, e2e; keyboard → focus rule and scan; 360px → toolbar wrap test, T9 run,
  acceptance 5; empty states → scan, acceptance 6; another device → hash vectors.
- **Names:** `you`/`you-ink` everywhere, never `lime`; `pop-focus` only for a focused field;
  `data-narrow` on `<html>` only, set by `App`.
- **Known ripple:** no existing assertion is weakened; every existing test file that gains a test
  is listed in Task 3 for the test-writer, so no GREEN task writes a test.

## Review responses

Round 1 (`reviews/plan-reviewer-1.md`):

1. **Fixed.** `data-narrow` moves to `<html>`, set by `App` from `useNarrow()` in an effect and
   removed on unmount (decision 14, Architecture, Task 7). CSS reads `:root[data-narrow]`. Two
   `App.narrow` tests replace the old one: the ⋯ menu, opened at 390px through the real `App`,
   sits under `[data-narrow]`, and at 1024px it doesn't; the attribute follows both crossings and
   is gone on unmount.
2. **Fixed.** The composer box pins the whole ring (`outline-3`, `outline-accent`,
   `outline-offset-2` under `has-[:focus-visible]:`). Solid style is checked in Tailwind's source
   (decision 13). The scan now forbids every other `outline-*` utility, so nothing can outrank
   the base ring. The pressed swatch drops the outline for a lime `aria-pressed:shadow-pop-sm`
   (decision 29), with a new `DesignEditor` test.
3. **Fixed.** New decision rows: Jump to latest is `plain` (28, assumed). Pressed tools are
   lime, Pop's "your selection" (29, assumed). Task 6 and Task 7 follow them.
4. **Fixed.** The guard and its positive are now one test, `only a message that mentions the
   reader is a violet-shadowed card`.
5. **Fixed.** A new scan test, `no class names a removed or unknown token`, covers
   `danger-surface` and `border-line`, and its expected red lists the files.
6. **Fixed.** Decision 24 now names the new visible text and says why no query collides
   (grep of `src/frontend/src` and `tests/bdd`).
7. **Fixed.** Decision 30: the sidebar lists drop `gap-0.5`. The `ChannelList` row test also
   asserts the list has no gap.
- *Left for later stages*, Task 9's `$(…)`: **fixed**. The paths are listed and then passed by
  name.
