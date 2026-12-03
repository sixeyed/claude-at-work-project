# Red tests — gh-31, round 1

TDD, Vitest only (no BDD, as the plan says). 14 new test files and 16 existing files extended. Of the
tests that run, **38 fail as planned** (15 in new files, 23 in extended ones) and **6 pass by design**
(`designSystem` · `nothing asks Google`, `reads the app`, `no breakpoint variants`, `hex colours only where
the canvas draws`; `ProblemBanner` · `says nothing when there is no error`; `SettingsPage` · `offers no
theme`). Another **60 tests in 11 new files** don't run: the file fails to load because every test in it needs
a module GREEN creates (right, per the plan). Every one of the 218 tests that passed before still passes.

## Baseline
Existing files changed, run before any edit (`npm --prefix src/frontend ci` first): **21 files, 218
passed** (the 14 changed files plus `src/features/mentions/`). After: the same 21 files — **242 tests, 219
pass, 23 fail**. The 218 old ones all pass; the 24 new ones are 23 red and 1 green by design
(`SettingsPage` `offers no theme`). One old assertion was *adjusted* (see Departures 4).

## Tests
Observed red = the first line of the failure, abridged. "Load" = `Failed to resolve import "<module>"`
for the whole file, right because every test in it needs the module.

| File · test | Layer | Task | Proves | Observed red | Match |
|---|---|---|---|---|---|
| `designSystem.test.ts` · every token has Pop's value | unit/source | 1 | Req 1 | `--color-accent` is `#2f5bd7`, not `#5b2ee5` (and 17 more) | ✔ |
| · the tokens Pop adds exist, danger-surface gone | | 1 | Req 1, d.10 | `--color-you` undefined | ✔ |
| · shadows are hard offsets … shrink | | 1 | Req 12 | `{}` — no `@theme inline` block | ✔ |
| · the page is light only | | 1 | Req 2 | body background is `var(--color-surface)`, not `…-sunken` (positive half; negatives pass first) | ✔ |
| · the focus ring is one global rule | | 1 | Req 7 | no `:focus-visible` rule | ✔ |
| · body text is DM Sans …, headings Bricolage | | 1 | Req 3 | `--font-sans` undefined | ✔ |
| · the fonts come from the two packages, and swap | | 1 | Req 3 | `main.tsx` lacks `@fontsource-variable/bricolage-grotesque/opsz.css` | ✔ |
| · nothing asks Google for fonts | | 1 | Req 3 | **passes** — guard; positive half asserts the scan holds `App.tsx` and `main.tsx` | ✔ green by design |
| · reads the app (added) | | 1 | the scan isn't blind | **passes** — `App.tsx`, `ChatLayout.tsx` found, > 500 class words | added, green by design |
| · no default Tailwind colour | | 1 | issue assumption | `LayersPanel:66 text-white`, `ChatLayout:235 bg-black/40`, `UnreadBadge:11`, `MentionsLink:44`, `PresenceBar:37`, `RemoteCursors:56` | ✔ |
| · no 1px border and no soft shadow | | 1 | Pop's rules | 50 offenders, from `AttachmentChips:30 border` to `ThreadPanel:210 border-b`; includes `ChatLayout:211`, `MessageList:401`, `MessageActions:261 shadow`, `MentionPicker:17 shadow-lg` | ✔ |
| · no breakpoint variants | | 1 | Req 12 | **passes** — guard; positive half finds `aria-pressed:` in `Toolbar.tsx` | ✔ green by design |
| · no suppressed focus ring … | | 1 | Req 7, d.13 | `MessageActions.tsx:73` and `:273 focus:outline-none` | ✔ |
| · no class names a removed or unknown token | | 1 | d.10, Corr. 1 | the six files the plan lists (`ProblemBanner:32`, `DesignEditor:236`, `CreateChannelDialog:99`, `MessageEditor:110`, `MessageList:401,494`) | ✔ |
| · no glyph icons | | 1 | Corr. 5 | `ChatLayout:223 ☰`, `MessageActions:247 ⋯`, `MessageComposer:209 📎`, `DirectMessageList` lone `+` | ✔ |
| · hex colours only where the canvas draws | | 1 | Req 10 | **passes** — guard; positive half finds `#2f5bd7` in `CanvasStage.tsx` | ✔ green by design |
| `theme.contrast.test.ts` (16 pairs) | unit | 1 | Req 8 | Load: `./lib/contrast` | ✔ |
| `lib/contrast.test.ts` (5) · `lib/hash.test.ts` (5) · `components/avatarTone.test.ts` (4) | unit | 1 | pure functions | Load: `./contrast`, `./hash`, `./avatarTone` | ✔ |
| `components/{Button,IconButton,CountPill,Avatar,TextField,Popover}.test.tsx` (9+4+2+3+6+2) | Vitest | 2 | each component | Load: `./Button` … `./Popover` | ✔ |
| `components/ProblemBanner.test.tsx` · is an alert with Pop's outline | Vitest | 2 | Req 9 | `border-2 border-danger text-danger` expected; got `rounded bg-danger-surface px-3 py-2 text-sm text-danger` | ✔ |
| · says nothing when there is no error | | 2 | guard | **passes** | ✔ green by design |
| `dayDivider.test.ts` (4) | unit | 3 | day label/key | Load: `./dayDivider` | ✔ |
| `MessageList.days.test.tsx` · a separator before each day's first message | Vitest | 3 | Req 5, d.20 | `separator('Yesterday')` is `null` | ✔ |
| · the New messages divider is still one | | 3 | | `separator('Today')` is `null` | ✔ |
| `MessageItem.mentions.test.tsx` · only a message that mentions the reader … | | 3 | d.18 | article lacks `shadow-pop-accent …` (got `flex flex-col gap-0.5 px-6 py-2 …`) | ✔ |
| · shows the author's initials | | 3 | Req 11 | no element with text `AL` | ✔ |
| `MessageText.test.tsx` · every mention is a lime chip | | 3 | d.17 | wants `bg-you …`; got `rounded bg-accent/15 …` | ✔ |
| `ChannelList.test.tsx` · pills; open channel; rows 40px, no gap | | 3 | Req 6, 8, d.30 | `bg-you` missing (got `bg-accent`); open row `bg-accent …`; `min-h-10` missing | ✔ |
| `DirectMessageList.test.tsx` · same look; no gap; New DM icon button | | 3 | | `bg-accent` on the open row; list is `mt-1 flex flex-col gap-0.5`; button lacks `size-11` | ✔ |
| `MentionsLink.test.tsx` · violet entry, lime total | | 3 | Req 6 | not current: `text-ink hover:…`, wants `bg-accent text-accent-ink` | ✔ |
| `MentionsPage.test.tsx` · New marker is lime | | 3 | | got `rounded bg-accent …`, wants `bg-you` | ✔ |
| `MessageComposer.mentions.test.tsx` · popover, heading, lime selection | | 3 | Req 5, 6, 8 | `list.closest('.shadow-pop-lg')` is `null` | ≈ (first assertion is the popover, before `Can see #general`) |
| `MessageComposer.test.tsx` · Send primary, attach icon | | 3 | | Send got `rounded bg-accent px-4 py-2 …` | ✔ |
| · the ring is drawn on the composer's box | | 3 | d.13 | textarea lacks `focus-visible:outline-none` | ✔ |
| `ReactionBar.test.tsx` · my reaction lime; 44px target with 32px pill | | 3 | d.19 | `.bg-you` inside the pressed chip is `null` | ✔ |
| `MessageItem.thread.test.tsx` · thread link is a violet pill | | 3 | d.19 | summary lacks `min-h-11` | ✔ |
| `ChannelHeader.test.tsx` · the name is the display heading | | 3 | Req 3 | got `text-lg font-semibold …` | ✔ |
| `App.narrow.test.tsx` · only while narrow, ⋯ menu under it | | 3 | d.14 | `menu.closest('[data-narrow]')` is `null`, expected `<html>` | ✔ |
| · reverse order; gone on unmount | | 3 | d.14 | after `setViewportWidth(390)`: `data-narrow=""` expected, got `null` (the wide-first assertions before it pass) | ✔ |
| `App.test.tsx` · Sign in is the primary button | | 3 | | got `rounded bg-accent px-4 py-2 …` | ✔ |
| `PresenceBar.test.tsx` · initials legible on their colour | | 3 | d.21 | `color` not set inline | ✔ |
| `DesignEditor.test.tsx` · every tool and swatch is 44px; wrap | | 3 | Req 8, 12 | tool lacks `min-h-11` | ✔ |
| · pressed is lime, never an outline | | 3 | d.29 | the **tools'** `aria-pressed:bg-you` is missing first (the plan said the swatch's `ring-2`; the swatch assertions come after and still bind) | ≈ plan-reviewer's note, as predicted |
| `SettingsPage.test.tsx` · offers no theme | | 3 | Req 2 × D28 | **passes** — positive half: `Automatic` and `12-hour` radios are there | ✔ green by design |

| `MessageList.days.test.tsx` · the message column takes the gutter variable (round 2) | Vitest | 3 | Req 12 | `expected null not to be null` — no row or wrapper carries `px-(--gutter)` | ✔ |
| `ProblemBanner.test.tsx` · leads with a warning icon (round 2) | Vitest | 2 | Req 9 | `expected null not to be null` — no `svg` in the alert | ✔ |

## Types
`npm --prefix src/frontend run typecheck`: 13 errors, all from a module a test imports that GREEN
creates: `./Avatar`, `./Button`, `./CountPill`, `./IconButton`, `./icons`, `./Popover`, `./TextField`,
`./avatarTone`, `./dayDivider`, `./contrast` (twice, `lib/` and `theme.contrast.test.ts`), `./hash`; plus
`Button.test.tsx(122): TS7006 'node' implicitly has an 'any' type` — the ref callback's parameter has no
type while `Button` is missing, and goes away with it. `designSystem.test.ts` and every extended file type-check.

## BDD
None written, none changed (plan decision 8). The e2e suite is Task 9's, unchanged.

## Departures from the plan
1. **File reads use a path, not `new URL('…', import.meta.url)`.** The plan said to read `index.css` with
   `new URL(…, import.meta.url)`. In Vitest's jsdom environment Vite rewrites that literal into
   `new URL("/src/index.css", self.location)`, and `readFileSync` throws `The URL must be of scheme file`
   (observed). `designSystem.test.ts` and `theme.contrast.test.ts` use `dirname(fileURLToPath(import.meta.url))`
   and `node:path` instead. Both files say why.
2. **The scan reads string literals, not whole lines**, with comments blanked, so prose like "a border"
   can't trip it; each offender is `file:line class`. The default-palette rule is applied to the class word
   (`bg-black/40` matches). `FONT_PACKAGES` is one constant (plan-reviewer's note for a fallback to the static packages).
3. **Tests added** that the plan did not name: `designSystem.test.ts` · `reads the app`; `Button` · `passes its
   other attributes and its ref`; `IconButton` · `passes its other attributes`; `TextField` · `passes the input's own
   attributes through` and `two fields keep their own labels`; `dayDivider` · `is YYYY-MM-DD, zero-padded`;
   `DirectMessageList` · `has no gap between its rows` (decision 30's other half). Each is a plain extension of a planned test.
4. **One existing assertion adjusted** (`MessageComposer.mentions.test.tsx` `@gr lists grace`, line 66). It asserted
   the option's `textContent` is `['Grace Hopper']`; Pop's row also holds the initials and the active row's `Tab`
   hint, so it can never hold. It now asserts the same rule — one option, accessible name `Grace Hopper` — and the
   next assertion (`getByRole('option', { name: 'Grace Hopper' })`, unchanged) already forces the hint and avatar
   out of the name. It passes before and after. Nothing else existing was touched.
5. **`MessageComposer.mentions` red** fails on the popover shadow before the `Can see #general` heading the plan
   named; both are asserted. **`DesignEditor` pressed** fails on the tools first (plan-reviewer's note).
6. **`MessageItem.mentions` · authored by the reader.** The fixture's author and reader are both Ada, as the file
   always was; the mention check holds regardless of author.
7. Test names carry `(gh-31 …)` references where the file is older; none departs in meaning.

## Picked up from earlier reviews
- Plan-reviewer round 2, finding 1: `App.narrow.test.tsx`'s existing tests are untouched; two tests added.
- Font package paths unverified: kept in one constant `FONT_PACKAGES`; a fallback to the static packages needs a
  send-back of this one test, as the review said.
- `DesignEditor` pressed red recorded above.

## For the code-writer
- **Class contracts** are exactly the utility classes in the plan's tables; the tests use `toHaveClass`, so extra
  classes are fine. `ProblemBanner` must lose `bg-danger-surface` (scan and unit test).
- **`MentionPicker` row**: the option's accessible name must stay exactly the person's name — the avatar and the
  `<kbd>Tab</kbd>` must be `aria-hidden` (existing `@gr lists grace` test and my new one). Initials are `^[A-Z]{2}$`
  text in an `aria-hidden` element; `Tab` appears only inside the `aria-selected` option.
- **Message row**: the first `<p>` in a message `article` must remain the body (`ThreadPanel.test.tsx:68`,
  `MessageList.test.tsx:45`), so the `Avatar` is a `span`. The author name's element text is exactly the name.
- **Composer ring**: find the box by walking up from the textarea to the first ancestor carrying `rounded-2xl`; that
  element carries all of `border-2 border-ink rounded-2xl shadow-pop-md bg-surface` and the three `has-[:focus-visible]:` classes.
- **Thread link / reaction chip**: the 32px pill is the descendant with `rounded-full` (`h-8 border-2 border-ink`); the
  reaction's lime/paper background is on or under it (`querySelector('.bg-you')` from the button).
- **Sidebar**: `ChannelList`'s only `<ul>` is the channel list; the DM rows' `<ul>` is the nearest `ul` of a row link.
  Neither may carry a `gap-*`.
- **`data-narrow`**: `""` while narrow, absent when wide and after unmount; the test crosses both ways and unmounts.
- **Day dividers**: `role="separator"` named exactly `Today` / `Yesterday` / the date; `MessageList.days` fakes `Date`
  only, and `new Date(2026, 8, 15, 12)` is "now".
- `designSystem.test.ts` finds `index.css` blocks by header: `@theme {`, `@theme inline {`, `:root {`,
  `:root[data-narrow] {`, `body {` as its own rule, and `:focus-visible {`. Values compare whitespace-collapsed and
  lower-cased; the `:root` and `:root[data-narrow]` blocks hold **exactly** the variables the plan lists, and the
  stylesheet must contain no `@media`.
- A `new Date(…)` fixture in `dayDivider.test.ts` runs in the machine's zone; `dayKey` is tested by assigning
  `process.env.TZ` (probed: the worker honours it) and restoring it.
- **Gutter** (round 2): each message `article` must be, or sit inside, an element with `px-(--gutter)` (row or list wrapper), and the article must not keep `px-6`.
- **ProblemBanner**: the first child of the alert is the decorative `svg` with `aria-hidden="true"`.

## Review responses
1. Fixed: `MessageList.days` · `the message column takes the gutter variable` asserts every message `article` has itself or an ancestor with `px-(--gutter)` and lacks `px-6`. Fails a build that defines `--gutter` but leaves `px-6`. Red: `expected null not to be null`.
2. Left for a later stage (the code-reviewer reads `LayersPanel`/`RemoteCursors` for `textOn`; the scan already bans `text-white`).
3. Fixed: `ProblemBanner` · `leads with a warning icon` asserts an `aria-hidden` svg as the alert's first child. Fails an outline-only banner. Red: `expected null not to be null`.
4. Accepted by the reviewer; no change.

Reran both files: 5 failed (3 earlier, plus these 2 new), 1 passed by design. Overall: 40 running new tests fail, 6 pass by design, 60 load failures.
