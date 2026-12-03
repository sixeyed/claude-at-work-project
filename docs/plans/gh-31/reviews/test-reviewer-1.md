# Test review — gh-31, round 1: changes_requested

The red is real: 38 new tests run and fail for the planned reason, 6 pass by design, 60 more sit in 11 files that fail at load because each needs a module GREEN creates, and every pre-existing test still passes. Against a correct sketch every pure and component test goes green, and the wrong builds I tried fail. One major finding: Req 12's "16px gutters" is pinned only as a CSS variable, never as something the message column uses.

## Expectations (written before the tests were opened)

Read first: the issue, the plan (decisions 9–30, Tasks 1–3), plan-reviewer-2. Not yet opened: the red report and any test.

**Source-scan tests (`designSystem.test.ts`).** Today `index.css` has the old palette (`#f6f7f9` sunken, blue accent), no `@theme inline`, no `:focus-visible`, no `you` tokens; `main.tsx` imports no fontsource.
- Fails today with assertions naming a token/value; `node:fs` reads must not ENOENT at red except where the plan says.
- Vacuous: regexes that never match (e.g. escaped wrongly), a scan over an empty file list, a token check matching a comment or any occurrence rather than the `@theme` declaration, `prefers-color-scheme` guard passing on absence only, a font-file test that is skipped when the package is absent.
- Clauses: Req 12 narrow values on `:root[data-narrow]` (not a media query); ring is 3px, offset 2px, accent; outline scan must forbid other `outline-*` but allow `has-[:focus-visible]:`.
- Wrong build: tokens put in a plain `@theme` (not inline) so shadows don't shrink; `focus:outline-none` kept; `md:` used for narrow.

**Contrast / pure functions.** Fail by load failure (modules missing) — right, every test needs the module. Vacuous: contrast tests passing with `NaN` (`NaN >= 4.5` is false, fine); `textOn` constant answer; hash vectors only one input; `avatarTone` missing `+1`. Literal expected values must be real FNV-1a vectors (I'll verify by computing).

**Components (Task 2).** Load failure per file except ProblemBanner. Wrong builds: classes asserted on the wrong element; `bg-accent` also present on secondary; disabled click test passing because the handler is never wired; Avatar tone derived from name; TextField error without `aria-describedby`; `no error` half; `hover` classes on both primary and secondary.

**Screens (Task 3).** Each runs against today's code and fails on its assertion. Vacuous: mention-shadow test only checking the positive; reader vs other fixture; day dividers with real clock/UTC; TZ test where the worker doesn't reread TZ; `App.narrow` tests asserting `<html>` attribute but menu opened wrong; composer ring pinned by width only; pressed/outline test failing for the wrong first assertion; "offers no theme" passes at red by design; existing assertions not weakened.

**What I'll sketch:** `lib/hash`, `lib/contrast`, `avatarTone`, `dayDivider`, and a minimal `index.css` for the scan tests (pure, cheap), plus Button/Avatar/TextField components and the narrow attribute.

---

## What ran

- `npm --prefix src/frontend test -- <the 21 changed files + every new file, one run>`: 38 failed, 774 passed. Every failure is a new test (listed by name; none is a pre-existing one). Each first line matches the report's *Observed red*. The 29 failed *files* are the 18 files with a failing new test plus the 11 load failures (`Avatar`, `Button`, `CountPill`, `IconButton`, `Popover`, `TextField`, `avatarTone`, `dayDivider`, `contrast`, `hash`, `theme.contrast`). Each load failure is right: every test in the file needs the missing module.
- `npm --prefix src/frontend run typecheck`: 13 errors, the same list as the report's *Types* (11 missing modules, `./icons`, and `Button.test.tsx(122)` TS7006, which goes with the module).
- `designSystem.test.ts` alone: 12 failed, 4 passed, matching the report (`reads the app`, `nothing asks Google`, `no breakpoint variants`, `hex colours only…` are green by design, each with its positive half).
- BDD: none written, none needed (plan decision 8).
- `git status`: only test files, the report and this review changed; no helper, fixture or production file.
- **Sketches** (`build/sketch/frontend`, removed with `sketch.sh clean`):
  - Correct: Pop `index.css`, `lib/hash`, `lib/contrast`, `avatarTone`, `dayDivider` → `designSystem` (the 9 CSS/font tests that can run in the copy), `theme.contrast`, `contrast`, `hash`, `avatarTone`, `dayDivider`: all green. Correct components (`Button`, `IconButton`, `CountPill`, `Avatar`, `TextField`, `Popover`, `icons`, `ProblemBanner`): `src/components` 33/33 green. Correct day separators in `MessageList`: `MessageList.days` + `dayDivider` 6/6 green. Correct `App` effect: `App.narrow` 36/36 green.
  - Wrong, each failed as it should: `dayKey` by UTC → `keys by the local day` red (so the TZ probe works in the worker); `Avatar` tone from the name → `takes its colour from the id` red; `App` sets the attribute but never removes it → `gone on unmount` red.
  - Not sketched, reasoned: the sidebar, reaction, thread, composer, picker, header, Mentions, DesignEditor and PresenceBar class assertions are plain class checks on elements the report shows reachable today; `textOn('#ae3ec9')` is white (4.85 vs 3.9) and `textOn('#f59f00')` is ink, so the PresenceBar pair needs both outcomes.
  - The `fonts … swap` test reads `node_modules/@fontsource-variable/*/opsz.css`, which isn't installed at red: that its files exist and say `swap` is **unverified**.

## Coverage

| Plan test or expectation | Test as written | Outcome |
|---|---|---|
| T1 tokens, adds, shadows/narrow, light only, focus rule, fonts, swap, Google, 7 scans | `designSystem.test.ts` (16) | present; Google, breakpoint and hex guards pass at red with a positive half |
| T1 contrast pairs, `contrast`, `hash`, `avatarTone` | 4 files | present (load failure, right) |
| T2 Button ×9, IconButton ×4, CountPill ×2, Avatar ×3, TextField ×6, Popover ×2, ProblemBanner ×2 | 7 files | present; extras recorded |
| T3 `dayDivider` ×4, `MessageList.days` ×2 | present | present |
| T3 mention card, initials, lime chip, pills, open row, 40px rows, DM, Mentions entry/total/marker, picker, Send/attach, ring, reactions, thread link, header, `App.narrow` ×2, sign-in, presence, DesignEditor ×2, Settings | all named | present |
| Req 12 "16px gutters" in the message column | only `--gutter` in CSS | **missing the use** (finding 1) |
| Decision 21 `textOn` in `LayersPanel` and `RemoteCursors` | only `PresenceBar` | partial (finding 2) |
| Req 9 "colour is never the only sign" | none | partial (finding 3) |

## Findings

### 1. Nothing pins that the message column uses the gutter — major
**Where:** `designSystem.test.ts` `shadows are hard offsets…` (the `--gutter` lines) · **Checked:** grep for `gutter` in `src`: only `designSystem.test.ts`, and today's rows are `px-6` (`MessageItem.tsx:147`) and `px-4` (`MessageList.tsx`).
Req 12: "the message column has 16px gutters" below the breakpoint. The test pins `--gutter: 1.5rem`/`1rem` in the stylesheet, but a build that defines the variable and leaves `px-6` on every message row passes every test, and so does one that applies it to the wrong element. The shadows and the heading are pinned through their utilities (`shadow-pop*`, `text-heading-xl`); the gutter is the one phone rule that isn't. **Fix:** in `MessageList.days.test.tsx` or `MessageItem.mentions.test.tsx`, assert the plan's class, `px-(--gutter)`, on a message `article` (and not `px-6`). The plan's Task 6 names the class for the list; if the code-writer would rather put it on the scroller, assert it on whichever element is the `article`'s ancestor and say so in the report.

### 2. `textOn` on layer chips and remote cursors is untested — minor
**Where:** `PresenceBar.test.tsx` only. Decision 21 names three users; the scan stops `text-white`, but a build that drops it and sets no colour passes. Left for the code pair to cover by reading, or add one `toHaveStyle({ color })` test per component.

### 3. "Colour is never the only sign of an error" is untested — minor
**Where:** `ProblemBanner.test.tsx`. Req 9's second half (the plan's leading warning icon) has no assertion; the test pins the outline and absent fill only.

### 4. An existing assertion was rewritten — minor, accepted
**Where:** `MessageComposer.mentions.test.tsx:66`, `textContent` of the option → one option with accessible name `Grace Hopper`. The plan's *Known ripple* says no existing assertion is weakened; the report records it (Departure 4). It is sound: Task 3 itself puts initials in each row, so the old text-content check could never hold, and the name check still fails a row whose name carries `Tab` or the initials. The code-writer builds the avatar and `kbd` `aria-hidden`.

## Left for later stages

- Findings 2 and 3, and: sidebar targets are asserted only for channel and DM rows; the `MentionsLink`, `WorkspaceSwitcher` and sign-out controls' 40/44px sizes rest on the code-reviewer reading them.
- The font test's package paths (`opsz.css`, `swap`) are unverified until Task 4 installs them; a fallback to the static packages needs a send-back of that one test, as plan-reviewer-2 said. `FONT_PACKAGES` is already one constant.
- `designSystem.test.ts` holds `:root` and `:root[data-narrow]` to *exactly* the plan's variables and forbids any `@media`; a code-writer who adds another custom property there fails it. That is what the plan wrote, so it stands.
- The scan doesn't forbid `divide-*` or `ring-1`; none exists today.

## Checked and sound

- Red for the right reason: 38/38 new running tests fail on the behaviour (class, token, missing element); no selector that can never match; `new URL` departure verified and its reason is real.
- Guards have positives: `nothing asks Google` and `hex` check the scan finds `App.tsx`/`CanvasStage.tsx`; `no breakpoint variants` finds `aria-pressed:`; `light only` also asserts paper under `light`.
- Mention card: one test, `<@me>` positive, `<@other>` and plain negatives — fails a mark-everything or mark-any-mention build.
- `App.narrow`: menu opened through the real portal; both crossing orders and unmount, so an attribute on the shell or `body`, or no cleanup, fails.
- Day dividers: fake `Date` only, two days of two messages, separator counts and document order; TZ test shown to bite.
- Composer ring: the full three-class ring on the box, not width alone.
- Pressed controls: the tool assertion fails first at red (as plan-reviewer-2 predicted), the swatch ones still bind.
- Avatar tone and FNV vectors pick one id per tone and a top-bit-set value, so a missing `+1` or `>>> 0` fails.
- No existing test file lost an assertion other than the one in finding 4; no helper, fixture or production file changed.
