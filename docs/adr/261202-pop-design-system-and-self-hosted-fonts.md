# Pop as the design system, with its fonts served from our own origin

- **Status:** Accepted
- **Date:** 2026-12-02

## Context

Issue gh-31 gives every screen of the SPA one look. Two candidate designs were drawn: **Ledger**
(navy, a serif, thin rules, soft shadows) and **Pop** (paper, 2px ink outlines, hard offset
shadows, violet and lime, a rounded grotesque). The product is a team chat and a shared canvas
used all day, mostly by people who skim; and the SPA is deployed to a k3d lab, a preview per branch
and wherever else a person points it. Its fonts could come from Google's CDN or from our own origin.
The theme tokens had been `@theme` names in `index.css` since D26, and D28's preferences hold no theme.

## Decision

Pop, light only. Its values go into the existing `@theme` names (`surface-sunken` is Pop's paper,
`ink-muted` its muted), with new names only for what Pop adds — `you` for the lime "about you" colour,
named for the rule and not the hue. Shared components in `src/components/` (`Button`, `IconButton`,
`CountPill`, `Avatar`, `TextField`, `Popover`, icons) replace hand-built controls; no headless UI
library. The fonts are `@fontsource-variable/bricolage-grotesque` and `@fontsource-variable/dm-sans`,
bundled by Vite into `/assets/` and served from our origin with `font-display: swap`. No dark palette,
theme setting or `prefers-color-scheme` is added. Narrow styling hangs on one `data-narrow` attribute
on `<html>`, set by `App` from `useNarrow()`, so JavaScript stays the only judge of narrow.

## Consequences

Contrast and target size were chosen into the palette: the ink outline and offset shadows read at
a glance, and every interactive thing is 44px. The fonts load with no outside request, so an offline lab,
the e2e stack and a strict network all look the same, and no CSP or header changes. The cost is about
210 kB of woff2 in the bundle, served `immutable`, and a flash of the fallback font on a cold, throttled
load. Pop has no weight 600 and no danger button: `font-semibold` renders 700, and a destructive action is
an outlined danger card whose text says what it does. One presence colour, `#0c8599`, reaches 4.5:1 with
neither ink nor white; presence colours are content and stay unchanged. Adding a dark theme later is a
palette and a stored preference, not a rewrite of the components, because they use tokens.

## Alternatives Considered

- **Ledger.** Navy with a serif and soft shadows. It reads as a document tool; the chat and canvas want
  a livelier surface, and soft shadows cost contrast on the small targets the phone needs.
- **Google Fonts.** One `<link>` and no bytes in our bundle, but every page load asks a third party, which
  fails offline in the lab and the test stack, and leaks the visitor's address to Google.
- **Static `@fontsource/*` packages**, per weight. More files and no variable axes; kept as the
  fallback if the variable packages are unavailable.
- **Our own `@font-face` over files copied into `public/`.** Works, but is more to maintain than a
  package that updates with its own version.
- **A headless UI library for the components.** The message menu's keyboard and ARIA behaviour is already
  built and pinned by tests; a library would replace it for no new behaviour.
- **`lime` and `violet` as token names.** They name a colour, so a later palette change would rename
  every use; `you` and `accent` name the rule.
