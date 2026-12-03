# gh-34 — acceptance proof: needs a human

## Summary
- The branch rebuilds the SPA sidebar as Pop draws it: wordmark with a workspace menu, Mentions/Search/Designs rows, CHANNELS with a **+** dialog, DMs with avatars, and a bottom user panel. Search moves onto `/search`; the ⋯ is quiet; lime rings on ink; one composer ring; lime jump-to.
- **None of it was seen running.** The preview never came up: Cloudflare refused quick tunnels (HTTP 429) three times. Nothing was smoke-tested and there are no screenshots.
- The code and tests are approved by the earlier stages (Vitest 1299/1299, typecheck, lint, build, e2e 34/34 on the same code), but those are not acceptance on a preview.

## Try it
- On GitHub, the PR's own preview: its origin is in the preview comment on the PR. Sign in as ada@collabhub.example (grace@collabhub.example too) with the preview password, which goes to the delivery's Slack thread — `collabhub` where Slack isn't set up
- Locally: `BRANCH=feature/gh-34 scripts/deploy.sh preview up`, then `preview url`; `preview down` when you're done

## Acceptance criteria
All seven are visible criteria; none could be run.

| # | Criterion | Proven by | Result | Screenshot |
|---|---|---|---|---|
| 1 | Grace, 1280×800: wordmark row, Mentions, Search, Designs, CHANNELS; no text field in the sidebar | not run (no preview); branch Vitest `ChatLayout.sidebar` order tests | not proven | — |
| 2 | `/search?q=launch`: "Search messages" field holds `launch`, focused; Search row has lime shadow | not run; branch `SearchPage.test` | not proven | — |
| 3 | Ada **+** → dialog → new channel, lands in it; no `create-channel-name` before click | not run; branch `CreateChannelDialog.test` | not proven | — |
| 4 | Alan: no `workspace-option` until wordmark click; both listed; choosing his own switches | not run; branch `WorkspaceSwitcher.test` | not proven | — |
| 5 | Alan's user panel within 24px of viewport bottom; email, `sign-out`, "Settings" | not run; layout is not testable in jsdom | not proven | — |
| 6 | ⋯ 0px border at rest, 2px + violet ring on Tab; lime `#C8F25A` ring on sidebar row | not run; branch `MessageActions`/`designSystem` tests | not proven | — |
| 7 | Screenshots: sidebar wide, drawer at 360px, `/search`, dialog, workspace menu | not run | not proven | — |

## Preview
- Branch `feature/gh-34`, commit `b376957` (uncommitted changes: proof only).
- Deploy outcome: **failed twice**. All six images built and pushed to `localhost:5500` at tag `b3769574f3a2`. Then `==> starting two quick tunnels`, and: `error: no quick-tunnel URL from the app tunnel in 30s, after 3 attempts`.
- The tunnel log (`.git/collabhub-previews/preview-feature-gh-34/app.log`) shows, for each attempt: `quick tunnel provisioning failed with status 429: [10000] Tunnelstore request failed` — Cloudflare rate-limiting the runner's quick-tunnel requests.
- Whose failure: the environment's (Cloudflare/cloudflared), not the branch's — the build and push passed, and the branch changes no chart, Dockerfile or service. So this is a stop for a human, not a send-back.
- Origin checks: none possible.

## Standard smoke pack
Not run: no preview origin.

## Feature smoke pack
Not written or run: no preview origin.

## Screenshots
None.

## For the human
**First: rerun the delivery** once the 429 clears (it is a rate limit; retrying later, or from another runner, should work). The acceptance pass resumes at this stage.

Open items carried from the record:
- **Assumed decisions** in the plan (confirm): 13, 15, 16, 18, 20, 21, 24–27, 31, 32 (code-reviewer lists 31–33; plan-reviewer-2 lists 12 assumed ones; the green report lists 16, 18, 20, 23, 24–27, 31–33 — the three lists disagree slightly, so check the plan's table).
- **Departures** (plan *Found while building*, green report): the DM avatar is the link's first child; Dialog's backdrop is a sibling; Tab in the workspace menu closes it (no test); the `SearchBox.test.tsx` fault, fixed by the test pair (the plan's "passes untouched" sentence is stale).
- **Code review, minor, still open:** (1) `SearchBox`'s `onNavigate` prop is dead and its comment still names the drawer; (2) the user panel's name link dropped from a 40px to a ~20px tap target (the 44px Settings button goes to the same place).
- **Unpinned (no test holds):** decision 19's ☰-focus guard; Settings closing the drawer (a probe passed); lime rings in the drawer's narrow branch; Tab closing the workspace menu; the `/search` field surviving results arriving (only indirectly); panel `bg-ink-raised`, email classes, dot colours/position, `hover:text-ink` on the quiet ⋯.
- **To check by eye on the preview** (code-reviewer and green report): the user panel at the viewport's foot with a *long* channel list (the wide grid has no explicit rows, so the list might grow the row instead of scrolling); lime rings in the drawer at 360px; the workspace menu overlapping the nav; the quiet ⋯ on touch; the status dot's look; match with `pop-chat.png`.
- **Record:** the code-reviewer read four writer files before writing its Expectations (it says so). Nothing under `.github/` or `.claude/` needed to change.

## The run
- 01 plan-writer done · 02 plan-reviewer changes_requested · 03 plan-writer done · 04 plan-reviewer approved
- 05 test-writer done · 06 test-reviewer approved
- 07 code-writer send_back (SearchBox tests) · 08 test-writer done · 09 test-reviewer approved
- 10 code-writer done · 11 code-reviewer approved (0 critical, 0 major, 2 minor)
- 12 acceptance-reviewer: needs a human — preview failed twice (Cloudflare 429)
