# Plan review — gh-31, round 1: changes_requested

A careful plan. It settles nearly every expectation in a decision row, and its claims about
Vitest, the hash vectors and the existing tests check out. Three major findings remain, each
cheap to fix. On a phone, the portalled message menu sits outside `[data-narrow]`, so its
shadow doesn't shrink. Req 7's ring would come out ink, not violet, on the composer box and on a pressed fill
swatch. Violet is used in two places Pop doesn't allow, and only in task text.

## Expectations                 (round 1 — written before the plan was opened)

Read first: the issue, both text attachments (`pop-components.md`, `pop-tokens.json`),
`src/frontend/src/index.css`, doc 06 §2–§3, register D26/D28/D48/D54, and greps of the SPA
for default Tailwind colours, `outline-none` and literal hex colours. HEAD is `b318032`
over `1d409ff` (gh-29 merged).

### Decisions any plan must make
1. **Token mapping, req 1.** `surface` and `surface-raised` both card `#FFFFFF`; `surface-sunken`
   paper. The body background today is `var(--color-surface)` (white) — does the page become
   paper (acceptance 1 says `#FFF7E8`), and by changing `body` or by re-pointing `surface`? A
   plan that makes `surface` paper breaks "keeping their meaning".
2. **`border` is ink.** Every existing `border-border` 1px line becomes ink — is each one
   widened to 2px (Pop: "no 1px border anywhere"), and how is that swept?
3. **`danger-surface`.** Req 9 says no soft background fill for errors — is the token deleted,
   repointed, or left unused? Who still uses it?
4. **New token names** for lime, its ink, muted-on-ink, ink-raised, avatar-1..3, radii,
   shadows, sizes (`target`), fonts and text sizes — named in a decision row; do Tailwind v4
   namespaces (`--radius-*`, `--shadow-*`, `--font-*`, `--text-*`) collide with defaults
   (`rounded-lg`, `shadow-lg`, `text-sm`) the SPA already uses, silently changing them?
5. **Fonts packaging, req 3.** Which packages (variable vs static), which weights/axes are
   imported, and is "the assumption the Fontsource variable packages carry opsz" checked
   against the installed package? `font-display: swap` — does the package set it?
6. **Default Tailwind colours that exist** — the issue says only `bg-black/40`; the code also
   has `text-white` in `UnreadBadge`, `MentionsLink` (on `bg-danger`), `PresenceBar`,
   `RemoteCursors`, `LayersPanel`. Which are chrome (change) and which presence content (stay)?
   A *Corrections to the issue* entry?
7. **`CanvasStage.DRAFT_STROKE = '#2f5bd7'`** — the old accent hard-coded in the canvas. Chrome
   (change to violet) or drawing content (req 10: unchanged)?
8. **Unread and mention pills.** Today both are `bg-danger` red. Pop: unread paper/ink on the
   sidebar, mentions lime `@N`, "hidden on the open channel", "over 99 shows 99+", mentions
   pill *before* unread. Which of these are behaviour changes (hiding on the open channel, 99+),
   and does the plan say so in a decision row, since "nothing a user does changes"?
9. **Lime only "about you" (req 6)** against the tokens file's "the current channel's shadow"
   (`pop-sm` lime) and "your current place" — current channel is lime shadow; the mention
   *total* lime but the entry violet. Reactions "yours: lime". Each placement settled?
10. **Avatar hash, req 11** — which hash, over which id string; does it avoid the presence
    palette's function (different palette) or share the hash? Where avatars appear today (do
    any exist? sidebar, messages, picker) — adding avatars where none exist is a layout change
    ("Not in this issue: a new layout").
11. **Focus ring, req 7** — `focus-visible` (keyboard) vs `focus` ("when focused from the
    keyboard"); global base rule or per component? The composer's "focus inside: ring on the
    composer" — `focus-within` would show on mouse click too; which reading?
12. **Targets, req 8** — 44px on every clickable: inline links in message text, mention chips,
    reaction pills (Pop says 32px!), thread link (32px) — these contradict req 8's "everything
    you click is ≥44px". Which side does the plan take?
13. **Phone rules, req 12** — shadows shrink to 3px and heading to 24px chosen in JS from
    `useNarrow` how — a class per component, or a CSS variable set on a root element?
14. **"Every screen uses them instead of its own copy"** — how much of the SPA is rewritten
    to the shared components, and which hand-built pieces are left (canvas Toolbar, FillPalette)?
15. **Emoji/glyph icons** — Pop: "icons are stroke SVG, no emoji in the interface"; today ☰, ⋯
    and reactions exist. Are glyph buttons replaced with SVG (accessible names unchanged)?

### Conflicts
- C1. Req 8 (≥44px everything clickable) vs `pop-components.md` 32px reactions and thread
  links, 22px pills, inline mention chips.
- C2. Req 6 / pop-components "lime: … your current place" vs req 6's "never as decoration" —
  fine; but `pop-tokens.json` lime on the current channel's shadow vs "Mentions entry violet".
- C3. Issue *What exists*: "no default Tailwind colour anywhere but `bg-black/40`" vs the code
  (`text-white` ×5).
- C4. Req 4 "existing keyboard and ARIA behaviour kept exactly" vs moving `MessageActions`
  and the drawer onto shared components.
- C5. "Nothing a user does changes" (Tests) vs pill behaviour changes (hidden on the open
  channel, 99+) and any new avatars.
- C6. Req 1 `surface` = card vs acceptance 1 page background paper.

### Tests that must exist
- Each shared component: variants and disabled/pressed/selected states by role/label; a guard
  for "no shadow when disabled" proving the enabled one has it.
- Focus ring: present on keyboard focus — what can jsdom see? (`:focus-visible` isn't computed
  by jsdom; a class assertion vs computed style.) Not present on… (if the plan pins it).
- Avatar hash: stable for an id, *different* ids reach all three colours (two ids, not one).
- `ChannelList`/`DirectMessageList` `font-semibold` tests kept or re-expressed (not deleted).
- Count pill `99+` boundary: 99 and 100.
- Lime only on mentions: a non-mention message has no accent shadow.
- Fonts: something proving no Google URL (a source grep test? the built CSS?) — or declared
  as acceptance-only.
- Narrow: shadows/heading switch by `useNarrow`, both sides.
- Canvas colours unchanged: existing `toHaveStyle` tests still pass.

### Risks
- R1. Tailwind v4 `@theme` overrides of `--radius-*`/`--shadow-*`/`--text-*` collide with
  defaults already in use; `--font-sans` override changes every element.
- R2. `index.css` is not loaded in Vitest (or is it?) — any computed-style assertion on tokens
  sees nothing.
- R3. The e2e suite "must pass unchanged" — markup moves can break `data-testid` placement
  or role/text the page objects depend on.
- R4. Changing `border` to ink makes every existing hairline a heavy line — a sweep risk.
- R5. Fontsource import in `main.tsx` also runs in Vitest (CSS import) — harmless?
- R6. Nginx serves `/assets/` immutable; fonts are emitted there — fine, but does the chart's
  ingress allow-list cover them?
- R7. Scope: every screen, one issue — plan length and phase count within 600 lines.

## Coverage

| Issue item or expectation | Plan | Outcome |
|---|---|---|
| Req 1 tokens, meanings kept | T1 `@theme` block, T4; dec. 9–10 | covered |
| Req 2 light only, `color-scheme: light` | T1 `the page is light only` (positive half), T3 Settings guard | covered |
| Req 3 fonts self-hosted, swap | dec. 12, T1 font tests, T9 build grep | covered (package files unverified — see Left for later) |
| Req 4 shared components, no headless lib, ARIA kept exactly | T2, T5–7; menu/drawer tests unchanged | covered |
| Req 5 every screen and its states | T3, T6–7, acceptance 6 | covered, except finding 3 |
| Req 6 lime only about you | dec. 17, T3 chip/pills/picker/reaction/marker | covered |
| Req 7 3px violet ring offset 2px on keyboard focus | dec. 13, T1 rule + scan | **misread** for the composer box and pressed swatch — finding 2 |
| Req 8 44px / 40px rows; 4.5:1 | dec. 19, T1 contrast, `min-h-11` tests | covered; `#0c8599` short, recorded (dec. 21) |
| Req 9 danger, 2px, no fill, not colour alone | T2 ProblemBanner/TextField, dec. 10 | covered (finding 5, minor) |
| Req 10 canvas colours are content | dec. 7, 26; hex scan; existing `toHaveStyle` | covered |
| Req 11 avatar by stable hash | dec. 15, T1 vectors, T2 Avatar | covered |
| Req 12 phone: gutters, 3px shadows, 24px heading via `useNarrow` | dec. 14, T1, T3 `App.narrow` | **misread** for portalled surfaces — finding 1 |
| Decided already 1–7 | Decisions 1–8 | covered |
| Tests (Vitest per component, ring, hash, class tests updated) | T1–3; ring as a CSS-rule test, dec. 23 | settled — jsdom cannot see `:focus-visible` styles (verified) |
| Record (doc 08, doc 06 §2, register, ADR, `index.css` comment) | T8, T4 | covered |
| Not in this issue | *Not in this plan* | covered |
| E1 `surface` vs page paper (C6) | body → `surface-sunken`, `surface` card | settled |
| E2 hairlines become ink | scan forbids bare `border` | settled |
| E3 `danger-surface` | dec. 10 | settled (finding 5) |
| E4 Tailwind namespace overrides | dec. 9 radius/font overrides, intended | settled |
| E5 font packaging | dec. 12 with fallback | settled |
| E6 / C3 default colours in use | Correction 1 | settled |
| E7 `DRAFT_STROKE` | dec. 26, assumed | settled |
| E8 / C5 pills: hidden on open channel, 99+ | existing behaviour (`ChannelList.tsx:65-67`, tests :137-138) | settled — nothing changes |
| E9 / C2 lime placements | dec. 17, current channel `shadow-pop-sm` | settled |
| E10 avatars where none exist | dec. 16, Correction 2 | settled |
| E11 focus-visible vs focus; composer focus-within | dec. 13, `has-[:focus-visible]` | settled (ring colour: finding 2) |
| E12 / C1 32px pills vs 44px | dec. 19 | settled |
| E13 phone rules mechanism | dec. 14 | settled (finding 1) |
| E14 how far the sweep goes | T6–7 by file; scan | settled |
| E15 glyph icons | Correction 5, scan | settled |
| C4 keyboard/ARIA kept vs refactor | Global constraints, unchanged tests | settled |
| R2 CSS not loaded in Vitest | dec. 23 — verified at `vitest/dist/chunks/index.DzobfTyw.js:8022-8043` | settled |
| R3 e2e unchanged | Global constraints, `...rest` | settled |
| R6 fonts under `/assets/` | Global constraints | settled |

## Findings

### 1. The message menu's shadow doesn't shrink on a phone — major
**Where:** Decision 14, Task 1's `[data-narrow]` block, Task 3 `App.narrow`, Task 6 Shell ·
**Checked:** `MessageActions.tsx:250-261`. The menu is `createPortal(…)` into `document.body`,
so it sits outside the shell's root `<div>`.
`data-narrow` is set only on the shell root and the sign-in `<main>`. Task 6 gives the menu
`Popover`'s `shadow-pop-lg`, and `var(--pop-lg)` resolves at the menu itself, which inherits
from `:root`. So on a phone the menu keeps its 6px shadow, and Req 12's "offset shadows shrink to 3px"
fails for the one surface the drawer journey uses most. Anything portalled later has the same
gap. Settle where the attribute lives so that it reaches portalled surfaces. One option is the
document element, set from `useNarrow()` in an effect, which is still decided in JavaScript.
Another is a portal target inside the shell. Pin it with a test that holds the menu open at
375px.

### 2. Req 7's ring comes out ink, not violet, on the composer and a pressed swatch — major
**Where:** Task 3 `MessageComposer.test.tsx` "the ring is drawn on the composer's box", Task 1
scan `no suppressed focus ring…`, Task 7 `FillPalette` · **Checked:** Tailwind v4's
`outline-3` sets width and style only. The global rule is in `@layer base`, which Tailwind
orders below `utilities`.
- The composer box is not itself focused, so the global `:focus-visible` rule never applies to
  it. The plan pins only `has-[:focus-visible]:outline-3`, with no colour and no offset. The
  outline then takes the box's text colour, ink, at offset 0, which breaks "3px violet outline
  offset 2px". Both the test and the scan accept that build.
- The pressed swatch gets `outline-3 outline-offset-2 outline-ink`. Those utilities beat the
  base-layer `:focus-visible` rule, so a keyboard-focused pressed swatch shows an ink ring that
  can't be told from "pressed".

Settle both. The composer test should pin the colour and offset (`outline-accent`,
`outline-offset-2`), or the plan should give one shared ring class. The pressed state needs a
look that is not an outline, or a `focus-visible:` override, recorded in a decision row.

### 3. Violet outside Pop's three places, set only in task text — major
**Where:** Task 6 List ("Jump to latest a `primary` Button"), Task 7 `Toolbar` ("pressed
`bg-accent text-accent-ink`") · **Checked:** `pop-components.md`: "Violet is the one primary
action on a screen, plus thread links and the Mentions entry"; "Lime means … your selection".
Send is already the chat screen's primary action, so Jump to latest makes a second violet
button. A pressed tool is either the user's selection (lime) or a plain state. Pop never
makes it violet. Both are defensible readings, but each is taken silently in a task. Add a
decision row for each, or change them to match Pop.

### 4. A guard test kept apart from its positive — minor
**Where:** Task 3 `MessageItem.mentions.test.tsx` "one that mentions someone else, or nobody,
is not" (passes at red). The shared context asks a guard to prove its positive in the same
test. Render a message that mentions the reader in that test too, and assert that it does
get the shadow.

### 5. `bg-danger-surface` left behind would fail silently — minor
**Where:** Decision 10, Task 1 scan · **Checked:** Grep finds it in `CreateChannelDialog.tsx:99`,
`MessageEditor.tsx:110`, `DesignEditor.tsx:236` and `ProblemBanner.tsx:32`. Once the token is
removed, a leftover class renders nothing and every test passes. Add `danger-surface` to the
scan.

### 6. Decision 24's "no new visible text" doesn't hold — minor
`SearchBox` becomes a `TextField` with a visible label, and `TextField` always renders its
label. The rename field gains "Channel name", and the picker gains "Can see #…". Today the
search input has only an `aria-label` (`SearchBox.tsx:131-141`). Reword the claim, and check
`getByText` collisions.

### 7. Sidebar rows at 40px sit in a list with a gap — minor
`ChannelList.tsx:63` is `flex flex-col gap-0.5`. Pop allows 40px "only where they sit in a list
with no gap". Task 6 should drop the gap, or make the rows 44px.

## Left for later stages
- Findings 4–7, for the test and code pairs.
- Decision 12: the Fontsource packages aren't installed anywhere, so `opsz.css`, the family
  names and the `swap` setting are **unverified**. `designSystem.test.ts` reads
  `node_modules/@fontsource-variable/<pkg>/opsz.css` by name. If Task 4 falls back to the static
  packages, that test can't pass and needs a send-back. The test-writer could read the
  package path from a constant, with one place to change.
- **Assumed, for the human:** decisions 11, 12, 16, 17, 20 (new day dividers), 21 (`#0c8599`
  under 4.5:1), 22, 24 (no preferences button), 25, 26 (draft stroke stays the old blue).
- Task 9's `conventions.py` "over `git diff --name-only HEAD`" can't be written with `$(…)`
  under the code-writer's rules. List the files instead.

## Checked and sound
- Header base `1d409ff` is HEAD's parent (`git log`); gh-29 merged; no sibling worktree.
- 545 lines; the exemplar's sections in order; *Found while building* empty; no task commits.
- All RED tasks (1–3) come before GREEN; no RED task needs code that GREEN generates.
- Decision 23: `vitest:css-disable` blanks CSS (installed source, lines 8022-8043).
- FNV-1a vectors and `avatarTone` arithmetic recomputed by hand; `presence.colourFor` is the
  same FNV-1a (`presence.ts:59-66`), so sharing `fnv1a32` keeps presence colours.
- Contrast claims for `#0c8599` (4.35 / 4.31) and `#767676` (4.54) recomputed.
- Decision 14's `@theme inline` reasoning: the shadow utility reads `--shadow-*` from the theme
  (Tailwind `lib.mjs`). Inline places `var(--pop)` on the element.
- Correction 1 verified by grep (`text-white` ×5, `bg-black/40`).
- Only class assertions today: `ChannelList.test.tsx:114`, `DirectMessageList.test.tsx:143`,
  `AttachmentList.test.tsx:80`, `MessageText.test.tsx:59`. Each is handled.
- `MessageComposer` has `channelTitle`, `MessageItem` has `userId`, `mentionsOf` is at
  `mentionTokens.ts:34`, `presence.initials` exists. Interfaces match the code.
- Commands are in scope: code-writer `npm --prefix src/frontend install`/`run build`,
  `scripts/test.sh lint unit` (multi-layer parse, `test.sh:32-48`). The Compose first run
  follows the exemplar.
- No 🔴 entry is built on; D55 is free; Record tasks match the issue's list.
