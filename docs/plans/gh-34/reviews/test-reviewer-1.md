# Test review — gh-34, round 1: approved

74 of 74 new or rewritten Vitest tests that can load fail for the reasons the plan and report give. The
7 `Dialog` tests fail at import, as planned. Sketched against a correct `Dialog` and the CSS and
composer changes, every test I sketched goes green, and each wrong build I tried turns one red. No
critical or major finding; five minor notes are left for later stages.

## Expectations (written from the issue, plan and current code, before opening the red report or any test file)

Note: the runner had already committed the writer's tests (`ff57738`), so `git status` was clean;
I did not open any test file or the red report before writing this section.

| Behaviour | What fails today | Vacuous version | Clauses to pin | Plausible wrong build |
|---|---|---|---|---|
| `Dialog` (new) | `Failed to resolve import "./Dialog"`, whole file | Escape test that only checks `onClose` called (not that a parent never sees it); focus-return test that never moves focus first; backdrop test that clicks inside card too | Escape stops propagation *with* a positive for another key; focus returns to the opener; Tab wraps both directions | Dialog not portalled; Escape not stopped (drawer closes too); no focus return |
| `IconButton` quiet | `TONES['quiet']` undefined → class `undefined` | Checking `hover:border-2` text only; allowing unprefixed `border-2` | borderless at rest; 2px on hover, focus-visible, aria-expanded | Quiet button keeping `border-2` or `shadow` |
| `TextField` alert | no `role="alert"` | "nothing invalid" green by default, needs its positive | alert is the `aria-describedby` target | alert without describedby link |
| `designSystem.test` ring | rule holds `var(--color-accent)` | regex matching either | `--focus-ring` in the one rule, lime on ink, violet on paper; composer `has-[textarea:focus-visible]` | per-surface descendant selectors |
| Sidebar order / nothing else (Req 1) | no Search link; one searchbox in aside | compareDocumentPosition on a subset only; "no textbox" before + pressed (the form hidden anyway) | order across all 10 items; panel last child | Panel not last / search box kept |
| Current row per route (Req 3) | no Search link | only one route; not checking the two *other* rows are not current | all five routes, `/search?q=` any query, `/d/doc-1` | `end`-matching so `/d/x` fails; Mentions style left violet |
| Status dot (Req 8) | no region "Your account" | reading text in the dot while hidden by `aria-hidden`; one status only | each of three statuses; words sr-only, not under aria-hidden; not focusable; data-status | dot inside `Avatar` (aria-hidden); words visible |
| WorkspaceSwitcher (Req 2) | Home is disabled option, no haspopup | menu always rendered but hidden; single-workspace still button | one vs two; closed until pressed; current marked; choose-current sends nothing + choose Away sends exactly one with id | switch on every press; menu Escape closes the drawer too |
| CreateChannelDialog (Req 5) | no "New channel" button | server-reason tests that never open the dialog; "closes" test checking only mocks | form hidden until +; errors under field via `error` state (aria-invalid); dialog stays open on error; closes on success; focus returns to + | banner for 409; form state kept across opens |
| DM avatars (Req 6) | no `size-6` span | tone hashed from channel id when ids coincide | partner id not channel id, ids with differing tones | tone from channel id |
| `/search` field (Req 4) | no searchbox | focus asserted without waiting; field absent in pending/error | filled from q, focused, kept in pending/error, D52 filters kept | field only in results branch |
| Drawer paths | no Search link / "New channel" | Escape-order test with one press | two Escapes in order, with focus targets | Escape closes drawer first |
| ⋯ quiet (Req 9) | classes `border-2` | asserting only `border-0` | never opacity-0/invisible; size-11 | opacity-0 until hover |
| Composer ring (Req 10), jump-to (Req 11) | `has-[:focus-visible]`, `bg-accent/15` | only checking presence of new class, not absence of old | new classes AND old ones absent; message not highlighted gets neither | `bg-accent` kept |
| Page objects | not runnable | — | `create-channel-open`, `workspace-menu`, `search-link` | changes to steps/features |

## What ran

- `npm --prefix src/frontend test -- <the 21 files>` in two runs: 47 failed in the first (components,
  designSystem, sidebar, WorkspaceSwitcher, CreateChannelDialog; `Dialog.test.tsx` a load failure,
  `Failed to resolve import "./Dialog"`) and 27 in the second (App.*, SearchPage, composers,
  MessageActions/Item, DM list, Mentions, ChatLayout shell tests). 47 + 27 = 74, the report's count.
  Each first line matches the report's *Observed red* (`Unable to find … "Search"`, `"region" … "Your account"`,
  `menuitemradio`, `"New channel"`, `border-0 …` class, `focus-on-paper`, `has-[textarea:focus-visible]`, `bg-you`).
- `npm --prefix src/frontend run typecheck`: exactly the report's two errors (`./Dialog` missing, `"quiet"` tone).
- `uv run pytest tests/bdd --collect-only -q`: 34 collected. `--generate-missing`: no stub, every step binds.
- Sketch, correct: `Dialog.tsx` (portal, focus in/back, Tab wrap, Escape stops) → `Dialog.test.tsx` 7/7 green.
  `index.css` (`--focus-ring` in `:root`, two utilities, rule reads the property) and the two composers'
  `has-[textarea:focus-visible]` → `designSystem.test.ts`, `MessageComposer.test.tsx`, `ThreadComposer.test.tsx`
  green, except `nothing asks Google for fonts`, which fails only because the sketch copy has no `index.html`
  (ENOENT; it is green in the worktree).
- Sketch, wrong builds on `Dialog`: no `stopPropagation` → the Escape test red; Tab trap disabled → the Tab test
  red; no focus return → the focus-return test red (and the trap test, still disabled). All caught.
- `sketch.sh clean` run; `git status --short` shows only this review.

## Coverage

| Plan test or expectation | Test as written | Outcome |
|---|---|---|
| Dialog: portal, name, focus, trap, Escape + positive, backdrop, focus back, paper | `Dialog.test.tsx` ×7 | present |
| IconButton quiet; Popover paper ring | present, with positive half (paper tone keeps `border-2`) | present |
| TextField alert + guard | present both halves | present |
| `--focus-ring` rule, utilities, composer exemption | `designSystem.test.ts` ×3 | present (+ departure 1, sound) |
| contrast pairs | green by design | present |
| Sidebar order, nothing else, last child, icons, five routes, channel neighbour, headings, panel, Settings, 3 statuses, ink ring | `ChatLayout.sidebar.test.tsx` ×17 | present |
| Wordmark menu ×7 | `WorkspaceSwitcher.test.tsx` | present |
| Create dialog ×17 (8 reasons, 409, 500, create, private, Escape+reopen, shell ×3) | `CreateChannelDialog.test.tsx` | present |
| DM avatar (tone differs from channel id), picker paper, Mentions row | present | present |
| Shell switch via menu ×3; Designs' place | present | present |
| `App.narrow` ×(3 deleted, 7 changed/added) | present | present |
| `/search` field ×5 + `App.test` | present | present |
| ⋯ quiet, composer ring ×2, jump-to | present, absence halves included | present |
| Page objects, three changes | `chat_page.py`, `sign_in_page.py`, `conftest.py` docstring | present |

## Findings

None critical or major.

## Left for later stages

1. **minor — unpinned styling** (code-writer, acceptance): Req 7's `ink-raised` panel and `text-xs text-muted-on-ink`
   email, and Req 8's dot colours/position, have no test (the plan's *What no test covers* lists geometry and look).
   Acceptance check 5/7 on the preview should look at them.
2. **minor — duplicate `record("drawer")`** in `sideways_tour_at_360`: the new dialog-open record and the later
   one share a key; a later empty result does not overwrite an earlier non-empty one, so it is harmless, but
   the dialog's own overflow is now recorded under "drawer". Only runs in e2e.
3. **minor — `ChatPage.search` on `/search`:** it always presses `search-link`; when already on `/search?q=…`
   that navigates to `/search` and remounts the field (focus on arrival, then a fill) — fine, but only e2e shows it.
4. **minor — dialog on a phone:** nothing tests Tab inside the portalled dialog under the drawer's `onDrawerKeyDown`.
   Reading says it is safe (that handler acts only when focus is on the aside's own first or last control), but
   the code-writer should look at it in e2e.
5. **minor — backdrop found by the class `inset-0`:** a plan-mandated class (`fixed inset-0 z-40 bg-ink/40`);
   the code-writer must keep it, as the report says.

## Checked and sound

- Red for the right reason: every failure is a missing module, role, class or assertion on the new behaviour; none is a typo or setup error.
- No test passes without its behaviour: each guard has a positive half (alert count, other keys, other statuses' words, paper tone, un-highlighted row).
- Boundaries: Tab wraps both ways; `/search`, `/search?q=`, `/d`, `/d/doc-1` each current with the other two rows not; DM tone uses channel ids whose tone differs.
- Escape order and focus returns are tested in both layers (`Dialog`, `WorkspaceSwitcher`, `App.narrow`) with the second press.
- Could pass: the `Dialog`, CSS and composer sketches go green; the remaining tests drive existing components through MSW stubs that exist (`switch-workspace`, `members`, `preferences`).
- Existing tests: only the plan's rewrites and three deletions; departures 1 and 2 are justified and not weaker.
- Report matches the tree: files listed, counts 74/74 re-observed, types and BDD claims re-run; no production code, config or docs written.
- Earlier reviews' left-for-test-writer items (TextField guard pair, 409 alert count, literal heading classes) are done.
