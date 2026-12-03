# 08 — The design system: Pop

CollabHub looks like **Pop**: paper, ink outlines, hard offset shadows, violet for the one
primary action, lime for "this is about you". Register **D55**; the decision is recorded in
[ADR 261202](../adr/261202-pop-design-system-and-self-hosted-fonts.md). It was specified by two
files — the components table and the token list — and this doc is the in-repo record of how the SPA
builds them. Where a mockup and the specification disagree, the specification wins.

Light only. There is no dark palette, no `prefers-color-scheme` and no theme setting; D28's
preferences exist and hold no theme key.

## Principles

- Outlines are 2px ink. There is no 1px or grey border anywhere.
- Shadows are hard offsets with no blur. Nothing has a soft drop shadow.
- **Lime means "about you"** — your mentions, your selection, your current place. Nothing else is lime.
- **Violet is the one primary action** on a screen, plus thread links and the Mentions entry.
- Everything you click or tap is at least 44px tall. Sidebar rows are 40px only because they sit in
  a list with no gap between them.
- Every focusable thing shows one focus ring: 3px violet, offset 2px. The offset shadow is not it.
- Icons are stroke SVG in `currentColor`, hidden from assistive tech; there is no emoji or glyph icon.
- Tokens, never literal colours. Hex appears in `.tsx` only where the canvas draws (`CanvasStage.tsx`).

## Tokens

Today's `@theme` names keep their meaning with Pop's values; new names exist only for what Pop adds.
All of them live in `src/frontend/src/index.css`, and `src/designSystem.test.ts` holds the file to this table.

| Pop's name | Token | Value |
|---|---|---|
| paper | `--color-surface-sunken` | `#fff7e8` |
| card | `--color-surface`, `--color-surface-raised` | `#ffffff` |
| ink | `--color-ink`, `--color-border` | `#121212` |
| muted | `--color-ink-muted` | `#4a463f` |
| violet | `--color-accent` (`--color-accent-ink` white) | `#5b2ee5` |
| danger | `--color-danger` | `#b3261e` |
| lime | `--color-you` (`--color-you-ink` ink) | `#c8f25a` |
| muted-on-ink | `--color-muted-on-ink` | `#c9c2b4` |
| ink-raised | `--color-ink-raised` | `#262626` |
| avatar 1–3 | `--color-avatar-1..3` | `#ffd45c` · `#7fd3ff` · `#ff8fc4` |
| radii | `--radius-sm/md/lg/xl/2xl` | 6 · 10 · 12 · 16 · 18 px |
| display font | `--font-display` | Bricolage Grotesque Variable, system-ui |
| body font | `--font-sans` | DM Sans Variable, system-ui |
| weight 600 | `--font-weight-semibold` | 700 — Pop has no 600 (decision 11) |
| heading | `--text-heading` | 22px; `--text-heading-xl` is 32px, 24px on a phone |
| shadows | `shadow-pop-sm/pop/pop-md/pop-lg/pop-accent/pop-focus` | 3/4/5/6/5/4 px offsets |

`danger-surface` is gone: an error is a danger outline and danger text on a card, with an icon, never a
soft fill. `pop-focus` is only for a focused field. The shadows are `@theme inline` so they carry
`var(--pop…)` themselves and the phone rule below can shrink them.

## Components

All are in `src/frontend/src/components/`; each passes `...rest` (and `ref`) to its root element, so a
`data-testid` lands on the `<button>` or `<input>`.

| Component | What it is |
|---|---|
| `Button` | `primary` (violet), `secondary` (lime), `plain` (card), `danger` (outlined card). Hover lifts and the shadow grows; pressed sinks; disabled is 40% with no shadow. 44px. `type="button"` unless told |
| `IconButton` | 44×44, named by `label`; `paper` is outlined, `ink` is transparent and lifts on hover |
| `CountPill` | `unread` (paper) and `you` (lime) |
| `Avatar` | initials on one of three tones chosen from a hash of the **id** (`avatarTone`, FNV-1a in `lib/hash.ts`), so a person is the same colour on every device; 44, 28 or 24px; `aria-hidden` |
| `TextField` | a visible label, a 44px card field, an error as text that is tied to the field and marks it invalid |
| `Popover` | the one menu surface: card, ink outline, the large shadow |
| `ProblemBanner` | the error look, with a warning icon |
| `Wordmark` | the lime "C" tile, `aria-hidden` |
| `icons.tsx` | `MenuIcon`, `MoreIcon`, `PaperclipIcon`, `PlusIcon`, `CloseIcon`, `WarningIcon` |

Screens use them; none builds its own button, pill, avatar, field or popover. A destructive action is
`Button variant="danger"`: Pop has no danger button, so this is its error look applied to an action.

## The phone

Narrow is decided in JavaScript, by `useNarrow()` (doc 06 §3, D48). `App` sets `data-narrow` on
`<html>` from it, in an effect, and removes it when wide and on unmount. `index.css` reads it:
`:root[data-narrow]` sets the shadow offsets to 3px, the large heading to 24px and the gutter to 16px.
It is on `<html>` because that is the one element every surface sits under — the message menu is
portalled into `<body>`, and sign-in has no shell. CSS and JavaScript cannot disagree at 767/768. No
component uses a `sm:`/`md:`/`lg:` variant. The first paint, before the effect runs, is wide for one frame.

## The focus ring

One rule, in `@layer base`: `:focus-visible { outline: 3px solid var(--color-accent); outline-offset: 2px }`.
Components never set an `outline-*` utility of their own, because a utility outranks a base-layer rule.
The composers are the one exception: the textarea gives its outline up and the composer's box draws the
whole ring (`has-[:focus-visible]:outline-3 … outline-accent … outline-offset-2`).

## Fonts

Bricolage Grotesque and DM Sans, from Fontsource's variable packages (`@fontsource-variable/…`, their
`opsz.css`), imported in `main.tsx` and bundled by Vite into `/assets/`, served from our own origin
with `font-display: swap`. Nothing asks Google, and no CSP exists to change. The family is registered
with a ` Variable` suffix, so the plain name is listed second in each stack.

## What a test can and cannot see

Vitest blanks every CSS import and jsdom has no layout, so a component test sees only the utility
**class** (`bg-you`, `shadow-pop`, `min-h-11`) and behaviour by role and label. `designSystem.test.ts`
reads `index.css` and every `.tsx` as text and holds the rules no component test can: no default palette
colour, no 1px border, no soft shadow, no breakpoint variant, no suppressed focus ring, no glyph icon, no
stray hex. How anything *looks* — computed fonts, shadows, the ring, 44px measured, no sideways scroll at
360px — is checked in a browser, on the preview.

## Recorded exceptions

- **Weight 600 is 700** (decision 11): two existing tests assert `font-semibold` for unread rows.
- **Every mention chip is lime**, whoever it names (17); the reader's own mention is set apart by the
  message's violet shadow.
- **32px pills in a 44px target** (19): a reaction chip and the thread link are a 32px pill drawn inside
  a button at least 44px tall.
- **Text on presence colours** (21): `textOn(hex)` picks ink or white, whichever contrasts more. One colour,
  `#0c8599`, reaches 4.5:1 with neither (white 4.35, ink 4.31); canvas and presence colours are content
  and stay unchanged, so it stays short. The person's name is also the element's accessible name and tooltip.
- **Canvas colours** are literal and unchanged: fills, strokes, swatches, presence, and the draft outline.
