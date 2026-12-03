# gh-31 — acceptance proof: accepted

## Summary
- Every screen of the SPA now wears Pop on the running preview: warm paper background (`#FFF7E8`), ink outlines, hard offset shadows, violet primary actions, lime "about you" marks, Bricolage Grotesque headings and DM Sans text.
- Both font families are served from the preview's own origin as `.woff2`; no request goes to Google.
- The composer's Send button is violet with a 2px ink border and a 4px offset shadow, is at least 44px tall and shows a 3px violet ring (offset 2px) when reached with Tab.
- A mention is a lime chip; a message that mentions the reader carries the violet offset shadow, and one that doesn't has none (checked on Alan's screen).
- At 360px the Designs editor's tools and swatches are all at least 44px and the page doesn't scroll sideways. The canvas itself is squeezed to about 92px wide there (see *For the human*).

## Try it
- On GitHub, the PR's own preview: its origin is in the preview comment on the PR, and it stays up until the PR is approved or closed. Sign in as ada@collabhub.example (grace@collabhub.example too) with the preview password, which goes to the delivery's Slack thread — `collabhub` where Slack isn't set up
- Locally: `BRANCH=feature/gh-31 scripts/deploy.sh preview up`, then `preview url`; `preview down` when you're done

## Acceptance criteria
| # | Criterion | Proven by | Result | Screenshot |
|---|---|---|---|---|
| 1 | Grace: page background `#FFF7E8`; channel name in the header computes to Bricolage Grotesque, weight 800 | `test_1_paper_background_and_display_heading` (computed styles; `document.fonts.check`). Main has a white page and the system font | proven | [shot](../../../build/acceptance/feature/screenshots/test-1-paper-background-and-display-heading-chromium-paper-and-heading.png) |
| 2 | No request to `fonts.googleapis.com` / `fonts.gstatic.com`; both families served from the preview origin | `test_2_fonts_from_own_origin` (records every request on a cold load; needs `.woff2` files for bricolage and dm-sans, all on the origin). Main loads no font files, so it fails there | proven | [shot](../../../build/acceptance/feature/screenshots/test-2-fonts-from-own-origin-chromium-sign-in-loaded.png) |
| 3 | Send: 2px `#121212` border, `4px 4px 0` `#121212` shadow, `#5B2EE5` background, ≥ 44px, violet focus ring on Tab | `test_3_send_button_is_primary_and_ringed` (computed styles; Tab from the textarea until Send is active; outline 3px solid violet, offset 2px) | proven | [shot](../../../build/acceptance/feature/screenshots/test-3-send-button-is-primary-and-ringed-chromium-send-focused.png) |
| 4 | Ada mentions Alan: on Alan's screen the chip is lime `#C8F25A` and the message has the violet offset shadow | `test_4_mention_chip_and_card_on_alans_screen` — two users. Also checks a plain message from Ada has no violet shadow | proven | [shot](../../../build/acceptance/feature/screenshots/test-4-mention-chip-and-card-on-alans-screen-chromium-mention-on-alans-screen.png) |
| 5 | Designs at 360px: every toolbar button ≥ 44px, no sideways scroll | `test_5_designs_at_360` — all `tool-*` buttons, plus the fill swatches once a shape is selected, ≥ 44px; `sideways_scrollers() == []`. The ≥ 44px half fails on main (the red report records the tools lacking `min-h-11`). The no-sideways-scroll half is a regression check; the branch's e2e 360px tour holds it for other screens | proven | [shot](../../../build/acceptance/feature/screenshots/test-5-designs-at-360-chromium-editor-at-360.png) |
| 6 | Screenshots of chat, a thread, Mentions, search, settings, Designs list and editor, sign-in | `test_6_screens_tour` | proven | see Screenshots |

No criterion is internal.

## Preview
- Branch `feature/gh-31`, commit `9c5955d` (the tree was clean at this pass; the runner commits each stage), namespace `preview-feature-gh-31`.
- Deploy succeeded: log ends "preview preview-feature-gh-31 is up". It had one early 503 from the tunnel while it came up. Origin checks: the standard pack's app-load, JWKS and internal-API tests pass through the tunnel.

## Standard smoke pack
Passed: 6 of 6 (app loads without errors, signing keys published, internal API not routed, Ada signs in, message survives reload, image round-trips through object storage). No failures, nothing skipped. They ran again beside the feature pack (12 passed in total).

## Feature smoke pack
`build/acceptance/smoke/test_gh_31.py`: 6 tests, 6 passed (final run).
- **test_1** — Grace opens a fresh channel; computed page background `rgb(255,247,232)`, header font family contains Bricolage Grotesque, weight 800.
- **test_2** — cold load of `/sign-in` in a clean context; no Google request, only same-origin `.woff2` for both families.
- **test_3** — computed styles on Send; Tab reaches it; outline 3px solid violet at 2px offset.
- **test_4** — Ada's `@Al` pick plus text; on Alan's open channel the chip's background is lime and the row's shadow contains the violet; a message that doesn't mention Alan has none.
- **test_5** — 360×740 phone context, Ada creates a design, draws a rectangle, measures tools and swatches, checks sideways scrollers.
- **test_6** — Ada and Grace tour: chat, a thread reply, Mentions, search, Settings, Designs list and editor, sign-in.
- I rewrote tests 3 and 5 while building the pack: Send's computed shadow is a list whose last layer is Pop's, and at 360px the canvas is too narrow for the helper's drag offsets. No test needs first-time state; they can be rerun on the same preview (each creates `run_id`-named channels and designs).

## Screenshots
**1 — Grace's channel: paper page, Bricolage 800 heading, ink-outlined composer with a violet Send.**

![paper and heading](../../../build/acceptance/feature/screenshots/test-1-paper-background-and-display-heading-chromium-paper-and-heading.png)

**2 — The signed-out page, loaded with fonts from the origin: a card with a lime wordmark tile and a violet Sign in.**

![sign-in loaded](../../../build/acceptance/feature/screenshots/test-2-fonts-from-own-origin-chromium-sign-in-loaded.png)

**3 — Send focused by keyboard: violet ring around the button, and a ring on the composer's box.**

![send focused](../../../build/acceptance/feature/screenshots/test-3-send-button-is-primary-and-ringed-chromium-send-focused.png)

**4 — Alan's screen: the `@alan` lime chip in a white card with a violet offset shadow; the next message has none.**

![mention on alan's screen](../../../build/acceptance/feature/screenshots/test-4-mention-chip-and-card-on-alans-screen-chromium-mention-on-alans-screen.png)

**5 — Designs editor at 360px: four 44px tools (Select pressed, lime), eight swatches wrapped on two rows, the drawn rectangle selected, no sideways scroll.**

![editor at 360](../../../build/acceptance/feature/screenshots/test-5-designs-at-360-chromium-editor-at-360.png)

**6a — Chat (Grace): day divider "Today", avatars, a mention card with the violet shadow, a lime Mentions total, ink sidebar.**

![chat](../../../build/acceptance/feature/screenshots/test-6-screens-tour-chromium-chat.png)

**6b — Thread panel: violet "1 reply" pill, thread with avatars, "Send reply" in violet.**

![thread](../../../build/acceptance/feature/screenshots/test-6-screens-tour-chromium-thread.png)

**6c — Mentions list: lime chips, violet Mentions entry.**

![mentions](../../../build/acceptance/feature/screenshots/test-6-screens-tour-chromium-mentions.png)

**6d — Search results.**

![search](../../../build/acceptance/feature/screenshots/test-6-screens-tour-chromium-search.png)

**6e — Settings: display name field, disabled Save, Clock preference; no theme control.**

![settings](../../../build/acceptance/feature/screenshots/test-6-screens-tour-chromium-settings.png)

**6f — Designs list: outlined rows and a violet New design button.**

![designs list](../../../build/acceptance/feature/screenshots/test-6-screens-tour-chromium-designs-list.png)

**6g — Design editor at desktop width: tool buttons, empty canvas and layers panel (the canvas is white; the Konva stage was empty).**

![design editor](../../../build/acceptance/feature/screenshots/test-6-screens-tour-chromium-design-editor.png)

**6h — Sign-in.**

![sign-in](../../../build/acceptance/feature/screenshots/test-6-screens-tour-chromium-sign-in.png)

## For the human
Found on the preview:
- **The canvas is about 92px wide at 360px.** The Designs editor puts the 224px layers panel beside a `flex-1` canvas, so a person can barely draw on a phone (screenshot 5). That layout was already there; Pop's thicker borders make it no better. The code review's finding 5 asked for exactly this check. Req 8 and "no sideways scroll" hold; usability on a phone doesn't. Consider stacking the layers panel under the canvas below the narrow breakpoint, in a later issue.
- **Disabled controls look faint** (Send, Save, Add in lavender at 40% opacity) — `disabled:opacity-40` as specified. Disabled text isn't held to 4.5:1 by Req 8, but check by eye.
- **Pages with a long channel list make full-page screenshots very tall**: this preview holds every run's `smoke-…` channels. It isn't a defect.
- The preview was not tested at a phone width for any screen other than Designs, nor with Tab through the sidebar or the ⋯ menu; both are in the code-writer's *Left for the human* (first real browser run).

From the record:
- **Assumed decisions** (plan; each is listed under register D55 for confirmation): 11 weight 600 → 700; 12 the Fontsource packages and family names; 16 where avatars go; 17 every mention chip is lime; 20 day dividers added; 21 `textOn` on presence colours; 22 a danger button variant; 24 sidebar order and copy unchanged; 25 picker heading only in the channel composer; 26 the canvas's draft stroke unchanged; 28 Jump to latest is a plain button; 29 pressed tools lime, pressed swatches get a lime shadow.
- **Departures** (green report): `Wordmark.tsx`, `sidebarRow.ts` added; `TextField` has `labelClassName`; the ⋯ menu's role element is a square `div` around the rounded `Popover` because the e2e page object's corner probe (`_CORNERS_HIT_THE_MENU`, `tests/bdd/pages/chat_page.py`) can't pass a rounded element — a later pair may want to inset the probe by the radius; the channel header's buttons wrap at 360px; `MessageList`'s gutter is on the scroller; Create channel's button is `plain`, and DM picker rows are 40px.
- **Open from the code review** (minor): (1) field-level errors don't use `TextField`'s danger-outline `error` state, though they keep a `role="alert"` line; (2) `has-[:focus-visible]` on the composer box also rings when the attach or Send button is focused, which screenshot 3 shows (two rings); `has-[textarea:focus-visible]` would limit it; (3) record nits: *Found while building* departures 3, 8 and 9 don't name a test or say "no test", the register's "Settled 2026-12-02" line is out of date order, doc 06 §3 omits `Wordmark`; (4) the jump-to highlight is still violet (`bg-accent/15`) where Req 6 calls "your current place" lime; (5) the Designs 360px question above, now answered.
- **Unpinned** (code review; no test holds them): `textOn` on layer chips and remote cursors (surviving mutant); the 44px/40px heights of Mentions, Designs, sign-out and workspace rows (surviving mutant); `ThreadComposer`'s ring; the ⋯ menu's square wrapper (pinned only by e2e); scroll anchoring with day dividers.
- The violet focus ring is about 2.4:1 against the ink sidebar. Pop's own rule, flagged by the code reviewer.
- If `main` has moved since `1d409ff`, merge it and rerun (the green report did not).
- `#0c8599` (a presence colour) stays at 4.3:1 against both inks (Req 8 vs Req 10, decision 21).

## The run
```
01 plan-writer done [12.2m 90 turns $4.2 · opus]
02 plan-reviewer changes_requested [4.6m 50 turns $2.02 · opus]
03 plan-writer done [2.8m 49 turns $1.56 · opus]
04 plan-reviewer approved [1.3m 19 turns $0.91 · opus]
05 test-writer done [9.9m 121 turns $2.66 · sonnet]
06 test-reviewer changes_requested [5m 76 turns $1.42 · sonnet]
07 test-writer done [0.6m 21 turns $0.28 · sonnet]
08 test-reviewer approved [0.3m 9 turns $0.18 · sonnet]
09 code-writer done [35.2m 288 turns $3.93 · sonnet]
10 code-reviewer approved [6.4m 64 turns $3.37 · opus]
```
