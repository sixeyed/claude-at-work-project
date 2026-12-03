# Green — gh-31, round 1

Every screen of the SPA now wears Pop, built from six shared components, one token set in `index.css`
and self-hosted fonts. Every Vitest test (1248, was 1187 with 40 red), the typecheck, lint, the build and
all 34 end-to-end scenarios pass; the record (doc 08, doc 06, register D55, an ADR) is written. The first
e2e run found two real faults the unit layer cannot see; both are fixed (Departures 6 and 7).

## Baseline
Before any change, the full Vitest suite: **40 failed, 1147 passed** (113 files, 29 failing) — the red
report's figures (40 running tests red, 6 by design; the 11 load-failure files report as failing files). The
failures were the ones *Observed red* lists; no existing test failed. Typecheck: 13 errors, each a module a
test imports that GREEN creates, as the report says.

## Built
| Task | Files | Tests now | Notes |
|---|---|---|---|
| 4 tokens, fonts, pure functions | `index.css`, `main.tsx`, `lib/hash.ts`, `lib/contrast.ts`, `presence.ts` (calls `fnv1a32`), `package.json` + lock | `designSystem`, `theme.contrast`, `contrast`, `hash`, `presence` green | `@fontsource-variable/{bricolage-grotesque,dm-sans}`; both have `opsz.css` with `swap` |
| 5 shared components | `components/{Button,IconButton,CountPill,Avatar,TextField,Popover,Wordmark,icons}.tsx`, `avatarTone.ts`, `ProblemBanner.tsx` | 50 in `src/components` + contrast | `Wordmark` is an addition |
| 6 chat, mentions, threads, files | `ChatLayout`, `ChannelList`, `DirectMessageList`, `WorkspaceSwitcher`, `Unread/MentionBadge`, `ChannelHeader`, `MemberPanel`, `CreateChannelDialog`, `MessageList`, `dayDivider.ts`, `MessageItem`, `MessageActions`, `MessageEditor`, `MessageComposer`, `ReactionBar`, `TypingIndicator`, `sidebarRow.ts`, `MessageText`, `MentionsLink`, `MentionPicker`, `MentionsPage`, `ThreadPanel`, `ThreadComposer`, `ThreadSummary`, `AttachmentChips`, `AttachmentList` | all Task 3 chat tests | existing menu/drawer tests unchanged and green |
| 7 the rest | `SearchBox/Page/Result/FilterChips`, `SettingsPage`, `DesignsPage/View/Title/Editor`, `Toolbar`, `FillPalette`, `LayersPanel`, `TextEditor`, `PresenceBar`, `RemoteCursors`, `App.tsx` (sign-in; `data-narrow` effect) | all Task 3 tests | |
| 8 record | `docs/design/08-design-system.md`, `06-frontend-spa.md`, `07-open-decisions-register.md` (D55, D26, D28), ADR `261202-pop-design-system-and-self-hosted-fonts.md`, plan *Found while building* | — | sweep: no stale "light palette" / `danger-surface` / system-font text left |
| 9 verification | see below | | |

## What ran
- `npm --prefix src/frontend test`: **113 files, 1248 passed, 0 failed** (baseline 1147 passing; plan expected ≥ 1141).
- `npm --prefix src/frontend run typecheck`: clean. `… run lint`: clean. `… run build`: built; `dist/assets/` has 5 `.woff2`; `grep` finds no `googleapis`/`gstatic` in `dist`.
- `scripts/test.sh lint unit` (last run after the final code change): **passed** — unit 2941 passed, Vitest 1248, coverage lines 95.2%.
- `scripts/test.sh e2e`, the whole layer: **34 passed** (plan: 34 or more). The *first* whole run failed 9 (all the ⋯ menu's corner probe) and a second failed 1 (360px sideways scroll); fixed, a filtered rerun of each passed, then the whole layer passed. `docs/test-report.md` is that last run's (`74a763c9cdd9-dirty`: Lint ✅, Unit ✅ 2941, End-to-end ✅ 34).
- `python3 .claude/hooks/checks/conventions.py` over the changed `.tsx`/`.css`/`.md` files I named: nothing. `.claude/hooks/security.sh`: "Security pass clean" (it prints two `mktemp: too few X's` lines for gitleaks and semgrep in this environment; not a finding).
- No `integration` run: no service, SQL or stream changed (plan).

## Beyond the tests
- Every new `font-semibold`→700 and font stacks, the one `:focus-visible` rule, light-only: `index.css`.
- `useNarrow` stays the only judge of narrow: `App.tsx` toggles `data-narrow` on `<html>` in an effect and removes it in cleanup.
- Comments that say *why*: `Button.tsx` (no outline; danger variant), `MessageText.tsx` (every chip lime), `MessageList.tsx` (Jump to latest is `plain`; "Today" computed at render), `ReactionBar`/`ThreadSummary` (32px pill in a 44px target), `MessageActions.tsx` (square menu), `ChannelHeader.tsx` (wrap), `Toolbar`/`FillPalette` (pressed is lime/shadow, never an outline), `PresenceBar`/`LayersPanel`/`RemoteCursors` (`textOn`, decision 21), `ThreadComposer.tsx` (no heading, decision 25).
- Decision 25: `MentionPicker` takes `heading?`; the channel composer passes `Can see ${channelTitle}`; the thread composer passes none.
- The ink sidebar: search/new-channel labels `text-muted-on-ink`, workspace and user block, sign-out and status on ink.
- Closed-menu focus return, drawer `inert`/Escape/Tab wrap: untouched code.

## Departures from the plan
Also in the plan's *Found while building*:
1. `Wordmark.tsx`, `sidebarRow.ts` are new files not in the file map; `TextField` has `labelClassName`; `icons.tsx` has `WarningIcon`.
2. **The ⋯ menu is a square `<div role="menu">` around a `Popover` card** (not a `Popover` with `role="menu"`). The browser suite's page object hit-tests the menu's corners inset 2px; a 16px-radius element cannot pass that. Found only by the first e2e run. I judged this a build that satisfies both the plan and the harness (visually identical), so not a send-back — but the page object's probe is geometrically wrong for any rounded menu, and a later pair may want to inset it by the radius.
3. **The channel header's button group wraps** (no `shrink-0`): at 360px an admin's three 44px buttons overflowed `<main>` by 7px.
4. `MessageList`'s `px-(--gutter)` is on the scroller.
5. Create channel's Create button is `plain`; attachment/search-chip removals are `IconButton`s; the DM picker rows are 40px.

## Picked up from earlier reviews
- Test-reviewer 2: `textOn` on `LayersPanel` and `RemoteCursors` — done by reading and building (`style={{ backgroundColor, color: textOn(...) }}` in both, and `PresenceBar`); no `text-white` remains.
- Test-reviewer 2: 40/44px sizes of `MentionsLink` (`min-h-11`), `WorkspaceSwitcher` (user link `min-h-10`, workspace options `min-h-10`) and sign-out (`min-h-11`) — built; the sidebar rows are `min-h-10` in lists with no gap.
- Test-reviewer 2 / plan-reviewer 2: font package paths — verified present (`opsz.css`, `swap`); no send-back needed.
- Plan-reviewer 2 finding 1 (App.narrow wording): nothing for code.

## Left for the human
- **First real run in a browser** (plan Task 9, not runnable here): Tab through the sidebar, a message's ⋯ menu and the composer — the violet ring on each, the composer's on its box; at 360px the drawer, composer and a design's toolbar — shadows 3px, heading 24px, no sideways scroll on any screen *not* in the e2e tour (e.g. the Mentions page, Designs); cold-load network panel — both families from our origin as `font/woff2`, fallback text first when throttled; a mention of you, of someone else, your reaction, the Designs presence chips (the `#0c8599` colour is still 4.3:1).
- **The assumed decisions**: 11, 12, 16, 17, 20, 21, 22, 24, 25, 26, 28, 29 (listed in the register under D55).
- If `main` moved: merge it and rerun (I did not merge or rebase).
- Page object (`tests/bdd/pages/chat_page.py` `_CORNERS_HIT_THE_MENU`) hit-tests inset 2px — see Departure 2.
