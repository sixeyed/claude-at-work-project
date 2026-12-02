# Test review — gh-31, round 2: approved

Round 1's major finding (the gutter) is fixed and round 1's finding 3 as well; both new tests fail at red on their own assertion. Nothing else changed, so nothing else was re-reviewed.

## Responses checked
| Earlier finding | Writer's response | Outcome |
|---|---|---|
| 1 (major): gutter only pinned as a CSS variable | New `MessageList.days` test: each message `article` has itself or an ancestor with `px-(--gutter)`, and lacks `px-6` | resolved. A build that defines `--gutter` but keeps `px-6` fails both halves. A wrapper carrying the class passes, which matches the plan's wording. |
| 2 (minor): `textOn` on layer chips and cursors | Left for the code-reviewer | accepted, kept under *Left for later stages* |
| 3 (minor): no second cue for errors | `ProblemBanner` test: `aria-hidden` svg as the alert's first child | resolved. An outline-only banner fails it. |
| 4 (minor): rewritten composer assertion | no change | accepted in round 1 |

## What ran
- `npm --prefix src/frontend test -- src/features/channels/MessageList.days.test.tsx src/components/ProblemBanner.test.tsx`: 5 failed, 1 passed. The new gutter test and the new icon test fail with `expected null not to be null`. The `says nothing when there is no error` test passes by design, as in round 1. This matches the report's figure of 5 failures.
- No sketch run. Neither new test depends on timing or on a library's events. Both are plain DOM checks, and the equivalent `MessageList.days` and `ProblemBanner` tests were already shown to go green against a correct sketch in round 1.

## Findings
None new.

## Left for later stages
- `textOn` on `LayersPanel` and `RemoteCursors` is checked only by the scan that bans `text-white`. The code-reviewer reads those two.
- The 40/44px sizes of `MentionsLink`, `WorkspaceSwitcher` and sign-out rest on the code-reviewer's reading.
- The font test's package paths (`opsz.css`, `swap`) are unverified until Task 4 installs them. If the code-writer finds the variable packages are laid out differently, that one test needs a send-back.
- `designSystem.test.ts` holds `:root` and `:root[data-narrow]` to exactly the plan's variables. This is what the plan wrote.

## Checked and sound
- The round 1 checks still hold, because only these two tests changed.
- No production file, helper or existing assertion changed in this round.
