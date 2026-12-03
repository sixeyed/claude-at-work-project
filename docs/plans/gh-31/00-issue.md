# Pop: a design system for CollabHub, on every screen

[pop-tokens.json](https://github.com/user-attachments/files/35766569/pop-tokens.json)

<img width="2880" height="1800" alt="pop-chat" src="https://github.com/user-attachments/assets/e29b197f-1b65-4826-8b62-f3aac6b7d70b" />

<img width="2400" height="1800" alt="pop-system" src="https://github.com/user-attachments/assets/47256901-4cb3-4260-b7b9-8390f916de80" />

[pop-components.md](https://github.com/user-attachments/files/35766546/pop-components.md)

## Summary

CollabHub gets a design system, **Pop**: ink outlines, hard offset shadows and two loud accents (violet for the primary action, lime for anything about you) on warm paper, with Bricolage Grotesque headings and DM Sans text. Every screen of the SPA is restyled in it — chat, threads, search, settings, Designs and sign-in — through a small set of shared components. It stays light-only. The design system is recorded in the repo so later issues build on it instead of restating it.

## The design, attached

Four files are attached to this issue. The runner downloads them for you and lists where at the end of the issue file:

<!-- Failed to upload "pop-chat.png" -->

- `pop-chat.png` — the chat screen at 1440×900 (2×): sidebar, header, messages, a mention, the composer with the `@` picker open.
- `pop-system.png` — the system sheet: colours, type, buttons, count pills, a field.
- `pop-tokens.json` — every token: colours, fonts, type sizes, radii, the border, shadows, sizes, and the contrast pairs checked.
- `pop-components.md` — the rules that hold everywhere, each component's look and states, and what changes on a phone.

`pop-components.md` and `pop-tokens.json` are the specification. The mockups show layout and feel; their people and messages are placeholders, and where a mockup and the text files disagree, the text files win.

## Services touched

**The SPA only** (`src/frontend`). No service, chart or API changes. Read `docs/design/06-frontend-spa.md` §2 (styling) and the parts on the drawer (D48) and the message menu, and ADR `docs/adr/260815-tailwind-v4-for-spa-styling.md`.

## What exists already

- Tailwind v4 via `@tailwindcss/vite`, with no config file (D26). The theme is the `@theme` block in `src/frontend/src/index.css` (lines 15–26): `surface`, `surface-sunken`, `surface-raised` (unused), `border`, `ink`, `ink-muted`, `accent`, `accent-ink`, `danger`, `danger-surface`.
- Components use those token names only: no default Tailwind colour is used anywhere in the SPA. The one exception is the drawer backdrop, `bg-black/40` in `ChatLayout.tsx`.
- `index.css` says the palette is light-only, with no dark palette and no `prefers-color-scheme` block; `body` sets `color-scheme: light` and a system font stack. No web fonts are loaded, and there is no Content-Security-Policy.
- There is no shared component layer: `src/frontend/src/components/` holds only `ProblemBanner.tsx`. Buttons, fields, menus, badges and dialogs are written by hand in each feature — e.g. `MessageActions.tsx` (a WAI-ARIA menu), `UnreadBadge.tsx`, `CreateChannelDialog.tsx`, the canvas's `Toolbar.tsx` and `FillPalette.tsx`. There is no headless UI library.
- The shell is `features/channels/ChatLayout.tsx`: a top bar, the sidebar that becomes a modal drawer below 768px (D48, gh-9), and a footer with the user, settings and sign-out. Narrow layout is decided in JavaScript by `lib/layout/useNarrow.ts`, never with `md:` variants (doc 06).
- Sign-in is inline in `src/frontend/src/App.tsx`.
- Focus: no `focus-visible:` utilities; `MessageActions.tsx` uses `focus:outline-none`; elsewhere the browser's default outline.
- Tests that touch styling: `ChannelList.test.tsx` and `DirectMessageList.test.tsx` assert `font-semibold` on unread items; `AttachmentList.test.tsx` asserts `max-h-60`/`max-w-80`; the canvas and presence tests assert data colours with `toHaveStyle`. BDD page objects select by `data-testid` only. There are no visual snapshot tests.
- gh-29 (mentions) adds the `@` picker, `@N` pills, the Mentions entry and list, and mention chips. **This issue builds on it and is delivered after it merges.**

## Requirements

1. **Tokens.** Pop's values go behind today's token names, keeping their meaning: `surface-sunken` is paper (`#FFF7E8`), `surface`/`surface-raised` card (`#FFFFFF`), `ink` `#121212`, `ink-muted` `#4A463F`, `border` ink, `accent` violet (`#5B2EE5`) with `accent-ink` white. `danger` stays `#B3261E`. New tokens only for what Pop adds: `you` (lime `#C8F25A`) and its ink text, the on-ink muted and raised colours, `avatar-1..3`, the radii, and the `pop*` shadows — named as the plan chooses, with values from `pop-tokens.json`.
2. **Light only.** There is no dark palette, no theme setting and no `prefers-color-scheme` handling; `color-scheme: light` stays.
3. **Fonts.** Bricolage Grotesque (500, 700, 800) and DM Sans (400, 500, 700) are served by the SPA itself, from its own origin — a package such as `@fontsource-variable/*` or files in the build — never from Google. Text shows in the fallback stack until they load (`font-display: swap`).
4. **Shared components.** A small set of shared components in `src/frontend/src/components/` covers the pieces in `pop-components.md` — at least a button (primary, secondary, plain), an icon button, a count pill, an avatar, a labelled text field and a popover/menu surface — and every screen uses them instead of its own hand-built copy. No headless UI library is added. Existing keyboard and ARIA behaviour (the message menu, the drawer) is kept exactly.
5. **Every screen.** Chat (sidebar and drawer, header, message list, reactions, thread links, day dividers, composer, `@` picker), the thread panel, the Mentions list, search, settings, the Designs list and editor's chrome, sign-in, and every menu, dialog and banner look as `pop-components.md` says, with its hover, pressed, focus, selected and disabled states.
6. **Lime is "about you".** Lime is used only for the reader's mentions (chips, `@N` pills, the Mentions total), their selection and their current place, never as decoration.
7. **Focus.** Everything focusable shows a visible focus ring — a 3px violet outline offset 2px — when focused from the keyboard. No `focus:outline-none` remains without a replacement ring.
8. **Targets and contrast.** Everything you click or tap is at least 44px tall (sidebar rows in a gapless list at least 40px), and all text meets 4.5:1 against its background (3:1 at 24px and over).
9. **Errors.** Errors use `danger` with Pop's 2px outline in that colour and no soft background fill; colour is never the only sign of an error.
10. **The canvas's colours are content.** The drawing's fills and strokes, the fill palette's swatches and each person's presence colour are unchanged; only the chrome around them is restyled.
11. **Avatars.** An avatar's colour is one of `avatar-1..3`, chosen by a stable hash of the user's id, so a person has the same colour everywhere and on every device.
12. **On a phone.** Below the existing narrow breakpoint the message column has 16px gutters, offset shadows shrink to 3px and the channel heading to 24px. Narrow layout is still decided by `useNarrow`, never `md:` variants.

## Where the rules meet

- **Req 1 and Req 10:** the canvas's data colours are literal hex values today and stay literal; they never become tokens, so a theme change can't recolour a drawing.
- **Req 4 and the existing tests:** a test asserting a class (`font-semibold` on unread items) is kept passing by keeping that behaviour, or changed to assert the same rule by role or computed style — never deleted to make room.
- **Req 6 and gh-29:** the mention chip, `@N` pill and Mentions total are lime; the Mentions entry itself is violet (a navigation entry, not "about you"); a message that mentions the reader gets the violet offset shadow.
- **Req 7 and the offset shadows:** the shadow is not a focus indicator; the ring is drawn as well.
- **Req 2 and preferences (D28):** the preferences page gains no theme option.

## Paths each rule holds on

| Path | What must be true |
|---|---|
| First load, fonts not yet loaded | text readable in the fallback stack; nothing invisible |
| Offline k3d and the e2e test stack | fonts load; no request leaves the origin for them |
| Keyboard only | every control reachable shows the focus ring |
| Phone width (360px) | the drawer, the composer and the Designs toolbar fit with no sideways scroll |
| A user with no messages yet, an empty channel, an empty Mentions list | empty states use Pop's type and colours |
| Another device | the same avatar colour for the same person |

## What this assumes — check before building on it

- **Every component styles through the token names,** so changing values in `@theme` restyles most of the app; the search found no default Tailwind colours. Hard-coded `style=` colours outside the canvas and presence palettes, if the plan finds any, change too.
- **The Fontsource variable packages carry Bricolage Grotesque's and DM Sans's optical-size axes** and the weights listed; if not, the plan uses the static files for those weights.
- **No Content-Security-Policy exists,** so self-hosted fonts need no header change.

## Timing

n/a — nothing here has time or order in it.

## Decided already

1. Scope is every screen of the SPA, in one issue; Req 1–12.
2. Pop is light-only. No dark theme and no theme setting in this slice.
3. Fonts are self-hosted, never Google.
4. Token names keep their meaning; values change; new names only for what Pop adds.
5. Shared components without a headless library.
6. `pop-components.md` and `pop-tokens.json` are the specification; the mockups are for feel.
7. Delivered after gh-29 merges. This issue depends on no 🔴 register entry; D26 (Tailwind v4, `@theme`) and D28 (preferences) are the nearest, and D28 gains no theme key.

Left to the plan, on purpose: the exact new token names, the component APIs, how fonts are packaged, and the hash used for avatar colours.

## Tests

- **Vitest:** each shared component's variants and states by role and label; the focus ring present on keyboard focus; the avatar hash stable for a given id; tests that asserted classes updated to the same rule.
- **No new BDD journey:** nothing a user does changes. The existing e2e suite must pass unchanged, which proves no `data-testid` moved.
- **No visual snapshot tests** are added.

## Record in this slice

- A new `docs/design/08-design-system.md`: Pop's principles, the token table (Pop's names → token names → values), the component rules and the phone rules, from the attached files.
- `docs/design/06-frontend-spa.md` §2: the shared components, the fonts and the pointer to doc 08.
- Register: a new entry for the design system (Pop), 🟢 once built; D26's entry noting the new tokens.
- An ADR choosing Pop and self-hosted fonts, with the alternative considered (Ledger, a navy-and-serif professional direction).
- The comment in `index.css` about the palette brought up to date.

## Not in this issue

- A dark theme or a theme setting.
- A new layout, navigation or information architecture.
- Changes to the canvas's drawing or presence colours.
- Marketing pages, email templates or anything outside the SPA.

## Acceptance — on the branch's preview

Each check fails on `main`, which has the system font on white with blue accents. None spends state another needs; check 4 uses its own channel.

1. Signed in as Grace, the page background is `#FFF7E8` and the open channel's name in the header computes to Bricolage Grotesque, weight 800.
2. Loading the app makes no request to `fonts.googleapis.com` or `fonts.gstatic.com`, and both font families are served from the preview's own origin.
3. The composer's Send button has a 2px `#121212` border, a `4px 4px 0` `#121212` shadow and a `#5B2EE5` background, is at least 44px tall, and shows the violet focus ring when reached with Tab.
4. Ada makes a channel and mentions Alan: on Alan's screen the mention renders as a lime (`#C8F25A`) chip and the message carries the violet offset shadow.
5. On the Designs screen at 360px wide, every toolbar button is at least 44px tall and the page does not scroll sideways.
6. Screenshots of chat, a thread, Mentions, search, settings, the Designs list and editor, and sign-in are in the proof, for the person reviewing the PR to compare with the attachments by eye.

## References

- Attached: `pop-chat.png`, `pop-system.png`, `pop-tokens.json`, `pop-components.md`
- `docs/design/06-frontend-spa.md` §2, the drawer and the message menu
- ADR `docs/adr/260815-tailwind-v4-for-spa-styling.md`; register D26, D28, D48
- gh-29 (mentions)

## Attachments — downloaded by the runner

The runner downloaded the issue's attachments for you to read; paths are from the worktree's root.

| Attachment | Read it at |
|---|---|
| https://github.com/user-attachments/files/35766569/pop-tokens.json | `build/issue-attachments/35766569-pop-tokens.json` |
| https://github.com/user-attachments/assets/e29b197f-1b65-4826-8b62-f3aac6b7d70b | `build/issue-attachments/e29b197f-1b65-4826-8b62-f3aac6b7d70b.png` |
| https://github.com/user-attachments/assets/47256901-4cb3-4260-b7b9-8390f916de80 | `build/issue-attachments/47256901-4cb3-4260-b7b9-8390f916de80.png` |
| https://github.com/user-attachments/files/35766546/pop-components.md | `build/issue-attachments/35766546-pop-components.md` |
