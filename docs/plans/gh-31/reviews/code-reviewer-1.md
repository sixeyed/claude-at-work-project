# Code review — gh-31, round 1: approved

Approved. The build does what the plan says on every screen. Vitest (1248), the typecheck, lint
and the build are green when I run them, and the e2e evidence shows all 34 scenarios passed on this
tree. The record is written, and every premise I listed holds in the code. Five minor points are
left for the human. Two mutants survived, both on behaviour the tests don't pin and the code gets right.

## Expectations                 (round 1 — written before the code was opened)

Read first: the issue and both attachments' text (`pop-components.md`), the plan, the red report,
plan-reviewer-1/2, test-reviewer-1/2, and the pre-change `index.css`, `useNarrow.ts`, `App.tsx`
and `MessageActions.tsx` at `74a763c`. Note: the plan file now carries the writer's *Found while
building*, which I read with the plan before writing this (it sits in the plan); nothing else of
the writer's was opened.

**Task 4 — tokens, fonts, pure functions.**
- No test pins: the `index.css` header comment rewritten (light only is Pop's; D28 preferences exist,
  hold no theme); `presence.colourFor` really calling `fnv1a32` rather than a copy (presence tests
  only prove the colours); `npm ci`-safe lockfile change with caret ranges; fonts in `dependencies`.
- Takes for granted: Tailwind v4 `@theme inline` keeps `var(--pop)` in the generated utility so
  `:root[data-narrow]` reaches it; `--font-weight-semibold` override is honoured by `font-semibold`;
  Tailwind's preflight in `@layer base` comes before our `:focus-visible`, so the ring is not reset.
  Check in the built CSS (`dist/assets/*.css`), not from memory.
- Wrong: shadows in plain `@theme` (test catches); `font-display` lost because the import is a
  different file than `opsz.css` (test catches); fonts imported but `--font-display` never used on
  headings (only `ChannelHeader`/App sign-in pinned).

**Task 5 — shared components.**
- No test pins: `Avatar` using `presence.initials` (one rule); `IconButton` on paper hover; icons at
  20px, `stroke-width=2`, `currentColor`; `TextField` id from `useId` when none given; `Popover`
  hover/selected item looks; `ProblemBanner` `rounded-lg bg-surface`.
- Takes for granted: `...rest` lands on the root, so every `data-testid` given to `Button`,
  `IconButton`, `TextField` reaches the `<button>`/`<input>` the page objects select. A
  `TextField` that spreads `rest` onto a wrapper would move testids silently — only e2e catches it.
  An input that already had `aria-label` keeps that name.
- Wrong: `className` passed by a caller replacing rather than merging the variant classes;
  `disabled` dropping `type`; `IconButton` letting a caller's `aria-label` override `label`.

**Task 6 — chat, mentions, threads, files.**
- No test pins: the sidebar `bg-ink text-surface-sunken` in both wide and drawer; backdrop
  `bg-ink/40`; Close sidebar losing its word but keeping its name; sign-out/MentionsLink/
  WorkspaceSwitcher/Search/Designs row heights (40/44); user block `bg-ink-raised` with a 24px
  avatar; header `border-b-2`, Archive and its confirm `danger`, rename `TextField`; Jump to
  latest `plain`; message hover `bg-surface rounded-xl`; menu items `min-h-11`, emoji-picker
  targets ≥ 44px; `MessageEditor`'s Save/Cancel and error; `ThreadComposer`'s ring and picker
  (no heading); `TypingIndicator`; `MemberPanel`, `CreateChannelDialog`, attachments.
- Takes for granted: `MessageList`'s scroll anchoring, unread marker and "jump" logic don't depend
  on every child of the scroller being a message row — day separators inserted between rows would
  break any `children[i]`/first-child arithmetic or `querySelector('article')` assumptions; keys
  stay unique when a separator and a message share a position; `MessageItem` has the reader's
  `userId` on every path (channel list *and* thread panel) to compute the mention card; the ⋯
  trigger stays visible when keyboard-focused (if it is hover-revealed, focus must reveal it too,
  or the ring is drawn on an invisible button); `placeMenu` still measures the menu's real box
  after it is wrapped in `Popover`.
- Could go wrong: the ⋯ menu's key handler/focus code relying on `menu.current` being the
  `role="menu"` node while a wrapper takes the ref; Escape/Tab wrap of the drawer; separators read
  by screen readers as "separator Today" between every day — intended; older pages prepended
  re-label the top separator (fine). Lime used decoratively (a `secondary` Button anywhere that is
  not "about you" — Req 6); violet used for more than one primary per screen.
- Wrong build tests miss: `ThreadComposer` without the box ring (scan is per file, so a file
  without `focus-visible:outline-none` passes); `ThreadPanel` messages without the mention card or
  avatar; `textOn` missing from `LayersPanel`/`RemoteCursors` (only `PresenceBar` pinned).

**Task 7 — other screens, sign-in, `data-narrow`.**
- No test pins: SearchBox `TextField`, filter chips' remove `IconButton`; `SettingsPage` display
  name `TextField`, clock radio rows 44px; Designs rows, `DesignTitle`, notices in banner look,
  `LayersPanel` selected lime + `textOn`, `TextEditor`; `RemoteCursors` `textOn`; sign-in card,
  sign-in error keeping `data-testid="sign-in-error"`; Loading/NotFound/"Pick a channel" type.
- Takes for granted: `App` is the component `main.tsx` renders (so the effect runs in production,
  not only under the test's `renderApp`); `useNarrow` re-renders on crossing (it does — 
  `useSyncExternalStore` on a `matchMedia` change).
- Could go wrong: effect cleanup removing the attribute between two runs is harmless; but if the
  attribute is set anywhere else too (shell) it can outlive `App`.

**What the record must say (Task 8).** Doc 08 new: principles, Pop → token → value table matching
`index.css` exactly, components naming each file, phone rules + `data-narrow` on `<html>`, focus
rule, decision 23, decisions 11/17/19/21 as exceptions. Doc 06 §2 Styling row and §3
`/components` line; "Light palette only" sentence updated. Register: D55 🟢 with built-against
list and every assumed row (11, 12, 16, 17, 20, 21, 22, 24, 25, 26, 28, 29); D26 and D28 notes.
ADR `261202-pop-design-system-and-self-hosted-fonts.md` with Ledger as the alternative. Sweep of
stale "light palette / system font / danger-surface" text. *Found while building* with every
departure and its test or "no test".

**Task 9.** `docs/test-report.md` at this tree's revision showing lint, unit and e2e passed,
Vitest ≥ 1141 + new, e2e ≥ 34; `build/test-results/e2e.xml`; built `dist/assets` with woff2 and no
Google.

## What ran

- `npm --prefix src/frontend test`: 113 files, **1248 passed**, 0 failed.
- `npm --prefix src/frontend run typecheck`: clean. `… run lint`: clean.
- `npm --prefix src/frontend run build`: built. `dist/assets/` holds five `.woff2` files
  (Bricolage latin, latin-ext and vietnamese; DM Sans latin and latin-ext) served from our origin.
- Built CSS (`dist/assets/index-*.css`) has `:focus-visible{outline:3px solid
  var(--color-accent);outline-offset:2px}` inside `@layer base`, after preflight. `.shadow-pop*`
  emits `var(--pop…)`, so `@theme inline` keeps the variable and `:root[data-narrow]` reaches it.
  The composer's `focus-visible:outline-none` is a separate utility, as planned.
- `python3 .claude/hooks/checks/conventions.py` over the 24 main changed files (App, CSS, every
  component, MessageList/Item/Actions, ChatLayout, dayDivider, sidebarRow, presence, Settings, doc 08):
  no findings.
- scripts/test.sh evidence: `docs/test-report.md` at `74a763c9cdd9-dirty` shows Lint ✅, Unit ✅ 2941
  (frontend 1248), End-to-end ✅ 34. That revision is the tree the runner then committed as
  `0b18720`, and the only change since is this review. `build/test-results/e2e.json` says passed at
  the same revision, and `e2e.xml` has `tests="34" failures="0" errors="0"`. Integration shows
  "not run", which is right: the plan names no integration layer (no service changed).
- `git diff --stat 74a763c HEAD`: only production files in the plan's map, the departures' new files
  (`Wordmark.tsx`, `sidebarRow.ts`), the docs, the report and the run state. No test, helper or fixture.
- **Mutants** (`build/sketch/frontend`, cleaned afterwards):
  1. `ThreadComposer.tsx`: the three `has-[:focus-visible]:outline-*` classes removed, `outline-none`
     kept → `designSystem.test.ts` **caught** it (`ThreadComposer.tsx:106 focus-visible:outline-none`).
     In the sketch, `nothing asks Google for fonts` also failed, with ENOENT on `index.html`. That is
     an artefact of the sketch, which doesn't copy `index.html`; the test passes in the real tree.
  2. `LayersPanel.tsx`: the chip's colour comes from `textOn('#000000')` instead of the person's
     colour → canvas and presence suites, 276 passed: **survived**.
  3. `MessageList.tsx`: no separator before the first loaded message (`index > 0 &&`) →
     `MessageList.days` **caught** it (2 failed).
  4. `App.tsx`: the `data-narrow` effect returns no cleanup → `App.narrow` **caught** it (`… gone on
     unmount`).
  5. `MentionsLink.tsx`: `min-h-11` swapped for `py-1` → mentions suite and `ChatLayout.test`, 51
     passed: **survived**.
- No probes. Both survivors are styling that jsdom can't measure, and I walked the real code for
  each (see *Unpinned*).

## Conformance

| Plan task or decision | Code | Outcome |
|---|---|---|
| T4 `index.css` block, body, header comment (d.9–11, 13, 14) | `index.css` matches the plan's block line for line; comment updated for Pop and D28 | as planned |
| T4 fonts (d.12) | `main.tsx` imports both `opsz.css`; `^5.3.0` in `dependencies` | as planned |
| T4 `fnv1a32`, `contrastRatio`, `textOn`; `colourFor` calls `fnv1a32` | `lib/hash.ts`, `lib/contrast.ts`, `presence.ts:60` | as planned |
| T5 six components, icons, `avatarTone`, `ProblemBanner` | `components/*`; `Avatar` uses `presence.initials` | as planned; `labelClassName`, `WarningIcon`, `Wordmark` are departures (recorded) |
| d.13 ring; only composers suppress | both composers suppress and draw the full ring on the box; no other `outline-*` | as planned |
| d.14 `data-narrow` on `<html>` from `App` | `App.tsx:212-217` toggle plus cleanup | as planned |
| d.15/16 avatars on message (44), picker (28), sidebar user (24) | `MessageItem:159`, `MentionPicker:50`, `WorkspaceSwitcher:36` | as planned |
| d.17/18 lime chip; reader's mention is a card with the violet shadow | `MessageText:29`; `MessageItem:110,151-155` | as planned (a tombstone is excluded, which is sound) |
| d.19 32px pill in a 44px target | `ReactionBar`, `ThreadSummary` | as planned |
| d.20 day dividers in the channel list only | `MessageList:455-468`, `dayDivider.ts` | as planned |
| d.21 `textOn` on presence, layer chips, cursors | `PresenceBar:40`, `LayersPanel:70`, `RemoteCursors:58` | as planned |
| d.22 danger variant: Archive, its confirm, Remove member | `ChannelHeader`, `MemberPanel` | as planned |
| d.24/25 order unchanged, wordmark, picker heading in the channel composer only | `ChatLayout`, `WorkspaceSwitcher`, `MessageComposer:214`, `ThreadComposer` | as planned |
| d.28 Jump to latest `plain` | `MessageList:515` | as planned |
| d.29 pressed tool lime, pressed swatch lime shadow, no outline | `Toolbar:29`, `FillPalette:27` | as planned |
| d.30 sidebar lists with no gap, 40px rows | `ChannelList`, `DirectMessageList`, `sidebarRow.ts` | as planned |
| T6 shell, header, list, message, composer, the rest of chat | each file read | as planned; departures 6, 7 and 9 recorded with reasons that hold (the e2e corner probe; 360px overflow; Create sits beside Send) |
| T7 search, settings, Designs, presence, sign-in | each file read | as planned |
| T8 doc 08, doc 06 §2/§3/§9, D55, D26, D28, ADR, sweep | all present; the claims match the code | as planned (minor points 3–4) |
| T9 lint, unit, e2e, conventions, build | evidence above | as planned |

## Findings

No critical or major findings. The minor points are under *Left for the human*.

## Unpinned

- **`textOn` on layer chips and remote cursors** (mutant 2 survived). Only `PresenceBar` pins it.
  `LayersPanel.tsx:70` and `RemoteCursors.tsx:58` both pass the person's own colour to `textOn`, so
  only reading protects them.
- **Sidebar targets other than channel and DM rows** (mutant 5 survived). The Mentions entry
  (`min-h-11`), the Designs link (`min-h-11`), sign-out (`min-h-11`), the current-user link and the
  workspace options (`min-h-10`, in gapless lists) and the DM picker rows (`min-h-10`) all read right.
- **`ThreadComposer`'s ring.** The scan catches a suppressed ring with no replacement (mutant 1).
  It wouldn't catch a build that drops both, but that build would fall back to the global ring, so
  focus would still show.
- **The ⋯ menu's square outer `role="menu"`** (departure 6) is pinned only by the e2e corner probe.
  Keyboard handling, `placeMenu`'s measurement and the focus queries all run on the outer node
  (`MessageActions.tsx:132,193`). Its `querySelector` finds the items inside the `Popover`, so
  behaviour is unchanged.
- **Day dividers and older pages.** Scroll anchoring and jumping query `[data-message-id]`
  (`useMessageJump.ts:126`), never child positions, so the inserted separators can't shift them.
  When an older page loads, the separator above its first message moves up with it.

## Left for the human

1. **Field-level errors don't use `TextField`'s error state** (minor). The create-channel name,
   rename, display name, design title, editor body and thread reply errors are still a `role="alert"`
   line of danger text below the field. They keep their `data-testid`s, and the field keeps its ink
   outline. `TextField`'s `error` prop (danger outline, `aria-describedby`) is built and tested but
   no screen uses it. Pop's own field rule ("a muted message below, never colour alone") is met, so
   I read Req 9 as satisfied. If a field should also turn its outline red, the fix is to pass the
   error into `TextField` and keep the testid'd alert.
2. **Two rings inside the composer** (minor). `has-[:focus-visible]` matches any descendant, so a
   keyboard-focused attach or Send button gets its own ring *and* the box's. Using
   `has-[textarea:focus-visible]` would limit the box ring to the textarea. Worth a look in the first real run.
3. **The record** (minor). In *Found while building*, departures 3, 8 and 9 don't say "no test" or
   name their test. The register's new "Settled 2026-12-02" line sits between the 09-16 and 10-21
   entries, out of date order. Doc 06 §3's `/components` line doesn't mention `Wordmark`.
4. **The jumped-to message's highlight is still violet** (`bg-accent/15`, `MessageItem.tsx:157`,
   unchanged from before). Req 6 calls "your current place" lime. On a row that is also a mention
   card, it competes with `bg-surface`. This is a question, not a defect: the highlight is a passing fade.
5. **Designs editor at 360px, for acceptance check 5.** The toolbar and swatches wrap, but the
   canvas row is `flex` with `LayersPanel` at `w-56` beside a `flex-1` canvas that has no `min-w-0`
   (`DesignEditor.tsx:248,261`). The page header (`DesignView.tsx:72`) doesn't wrap either. No e2e
   scenario covers Designs on a phone, so whether the page scrolls sideways is **unverified**. Measure
   it on the preview.
- The focus ring is violet on the ink sidebar (about 2.4:1). That is Pop's own rule, not the build's.
  Flagged here for the first real run.
- The assumed decisions (11, 12, 16, 17, 20–22, 24–26, 28, 29) are listed under D55 for a person to confirm.

## Checked and sound

- No test, helper or fixture changed; the only file outside the map is `docs/plans/gh-31/run/*`, which belongs to the runner.
- Every `data-testid` given to `Button`/`IconButton`/`TextField` reaches the `<button>`/`<input>`
  (`...rest` on the root or the input). Each `aria-label` that was replaced by a visible `TextField`
  label keeps the same name.
- Lime appears only in Pop's places: mention chip, `@N`/total pills, Mentions "New", picker
  selection, my reaction, current row and pressed swatch (`shadow-pop-sm`), pressed tool and layer,
  and the wordmark (which the spec makes lime). No `secondary` button is used anywhere.
- No `md:`, no default palette, no 1px border, no soft shadow, no glyph icon, and no stray hex
  (the scan passes, and I read the diff).
- `MessageItem` gets the reader's `userId` in the channel list and in both `ThreadPanel` rows, so
  the mention card and avatar show in threads too.
- Mutants 1, 3 and 4 were caught.
