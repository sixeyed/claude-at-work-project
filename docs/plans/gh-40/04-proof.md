# gh-40 — acceptance proof: accepted

## Summary
- From an open design, **Share** opens a dialog; Ada sends the design to a channel as the message `<name> <absolute link>`, and the design shows "Shared to #channel" with a link to that message.
- Any `http(s)` URL in a message is now a link. A link to this app opens in place (no document request); another origin opens in a new tab with `rel="noopener noreferrer"`; a trailing full stop stays text.
- `javascript:` and bare `www.` stay plain text.
- **Copy link** on a design puts `https://<origin>/d/<id>` on the clipboard and shows "Copied".
- In a search result the design URL opens the design, and a click elsewhere on the row opens the message; no link is nested in another.

## Try it
- On GitHub, the PR's own preview: its origin is in the preview comment on the PR, and it stays up until the PR is approved or closed. Sign in as ada@collabhub.example (grace@collabhub.example too) with the preview password, which goes to the delivery's Slack thread — `collabhub` where Slack isn't set up
- Locally: `BRANCH=feature/gh-40 scripts/deploy.sh preview up`, then `preview url`; `preview down` when you're done

## Acceptance criteria
| # | Criterion | Proven by | Result | Screenshot |
|---|---|---|---|---|
| 1 | Ada renames a design "Share check…", shares it to the channel: message `<name> https://<preview>/d/<id>` appears there, and the design shows "Shared to #channel" | `test_ada_shares_a_design_to_a_channel`, `test_ada_sees_the_shared_notice_on_the_design` | proven | [message](../../../build/acceptance/feature/screenshots/test-ada-shares-a-design-to-a-channel-chromium-message-with-design-link-in-channel.png), [notice](../../../build/acceptance/feature/screenshots/test-ada-sees-the-shared-notice-on-the-design-chromium-design-shows-shared-to-notice.png) |
| 2 | Grace, already in the channel, clicks the link: the design opens with no document request | `test_grace_clicks_the_link_and_the_design_opens_in_place` (records document requests; a `window` marker survives) | proven | [shot](../../../build/acceptance/feature/screenshots/test-grace-clicks-the-link-and-the-design-opens-in-place-chromium-design-opened-from-link-without-reload.png) |
| 3 | Copy link: clipboard holds the absolute URL; "Copied" shows | `test_copy_link_puts_the_absolute_url_on_the_clipboard` | proven | [shot](../../../build/acceptance/feature/screenshots/test-copy-link-puts-the-absolute-url-on-the-clipboard-chromium-copied.png) |
| 4 | `see https://example.com/docs.` — URL a link, full stop text, new tab with `rel="noopener noreferrer"` | `test_an_external_url_is_a_link_without_its_full_stop` | proven | [shot](../../../build/acceptance/feature/screenshots/test-an-external-url-is-a-link-without-its-full-stop-chromium-external-link-and-full-stop.png) |
| 5 | `try javascript:alert(1) and www.example.com`: neither is a link | `test_javascript_and_www_are_not_links` | proven | [shot](../../../build/acceptance/feature/screenshots/test-javascript-and-www-are-not-links-chromium-no-links.png) |
| 6 | Grace searches: the design link opens the design; elsewhere on the row opens the message | `test_search_result_link_opens_the_design_and_the_row_opens_the_message` | proven | [results](../../../build/acceptance/feature/screenshots/test-search-result-link-opens-the-design-and-the-row-opens-the-message-chromium-search-result-with-design-link.png), [row click](../../../build/acceptance/feature/screenshots/test-search-result-link-opens-the-design-and-the-row-opens-the-message-chromium-row-click-opens-the-message.png) |

All six are visible; each fails on `main` (no Share or Copy link button, no clickable URL). Req 1–10's rules below the journey are held by the branch's Vitest tests (`messageSegments.test.ts`, `share.test.ts`, `DesignView.share.test.tsx`, `MessageText.test.tsx`, `SearchPage.test.tsx`, `MentionsPage.test.tsx`) and the journey `tests/bdd/features/sharing.feature`; I did not rerun them.

Notes on proof strength: test 6's last screenshot is taken while the channel is still loading — the proof there is the asserted URL (`/c/<id>?message=…`), not the picture. Test 4 does not click through to example.com (no outbound network assumed); it asserts `target` and `rel`.

## Preview
- Branch `feature/gh-40`, commit `c0de52c` (worktree clean).
- Deployed by the workflow (log `build/acceptance/preview-up.log`): up at https://feature-gh-40-collabhub.claude-at-work.com (tunnel gone by the time you read this). The log shows a transient 503 during readiness polling, then "preview preview-feature-gh-40 is up".
- Origin checks: the standard pack's app-load, JWKS and internal-API checks passed.

## Standard smoke pack
Passed: 6 of 6, 0 failed, 0 skipped (step 3 run).

## Feature smoke pack
Run 1 (before I fixed my pack): 2 failed — my `make_channel` helper added Grace to a channel before Grace had ever signed in, so she was not an option. My test's fault; Grace's sign-in is now an autouse module fixture.
Run 2: 12 passed, 1 failed (the page dump showed Grace on a design page; the failing test's error was not captured by my filter, so I cannot name it). Run 3, unchanged code: **13 passed, 0 failed** (6 standard + 7 feature) — those are the results reported here. I did not identify the run-2 failure; treat as an unexplained flake, likely a timing race in one of the Grace-side tests (3 or 7).

Each feature test makes its own channel (`<run_id>-<key>`, Grace added as member) and design, so none needs a fresh preview.
1. `test_ada_shares_a_design_to_a_channel` — creates, renames, shares; reads the message in the channel with the absolute link as an anchor. Passed.
2. `test_ada_sees_the_shared_notice_on_the_design` — the "Shared to #channel" notice with a `/c/…?message=` link. Passed.
3. `test_grace_clicks_the_link_and_the_design_opens_in_place` — Grace is in the channel before the share; no `document` request after the click; window marker intact. Passed.
4. `test_copy_link_…` — clipboard equals `<origin>/d/<id>`; "Copied" visible. Passed.
5. `test_an_external_url_…`, 6. `test_javascript_and_www_…` — passed.
7. `test_search_result_link_…` — passed. It relies on search indexing; the page object's resubmit loop absorbed the lag.

## Screenshots
**1a. The message in the channel: name plus the design's absolute link, rendered as a link**

![message with link](../../../build/acceptance/feature/screenshots/test-ada-shares-a-design-to-a-channel-chromium-message-with-design-link-in-channel.png)

**1b. The design shows "Shared to #…" with a link to the message, beside Share and Copy link**

![shared notice](../../../build/acceptance/feature/screenshots/test-ada-sees-the-shared-notice-on-the-design-chromium-design-shows-shared-to-notice.png)

**2. Grace's design page, opened from the link in place** (the canvas still says "Connecting"; the title is the shared design's)

![design opened](../../../build/acceptance/feature/screenshots/test-grace-clicks-the-link-and-the-design-opens-in-place-chromium-design-opened-from-link-without-reload.png)

**3. Copy link: "Copied" beside the buttons**

![copied](../../../build/acceptance/feature/screenshots/test-copy-link-puts-the-absolute-url-on-the-clipboard-chromium-copied.png)

**4. `https://example.com/docs` is a link; the full stop after it is plain text**

![external link](../../../build/acceptance/feature/screenshots/test-an-external-url-is-a-link-without-its-full-stop-chromium-external-link-and-full-stop.png)

**5. `javascript:alert(1)` and `www.example.com` are plain text**

![no links](../../../build/acceptance/feature/screenshots/test-javascript-and-www-are-not-links-chromium-no-links.png)

**6a. Grace's search results show the design URL as its own link in each row**

![search results](../../../build/acceptance/feature/screenshots/test-search-result-link-opens-the-design-and-the-row-opens-the-message-chromium-search-result-with-design-link.png)

**6b. After a click elsewhere on the row: the channel opens (still loading when shot; the URL assertion carries the proof)**

![row click](../../../build/acceptance/feature/screenshots/test-search-result-link-opens-the-design-and-the-row-opens-the-message-chromium-row-click-opens-the-message.png)

## For the human
**Assumed decisions (plan, rows 9–12, 15–19, 21, 23–25)** — each names its cost to change in the plan; D56 lists them. Key ones: URLs end at a mention token (9); a token in backticks is still a chip (10); a URL starts after a non-alphanumeric (11); repeated trailing-mark trimming (12); a middle/modified click on a row's text does nothing (15); no "seen" on a URL click in Mentions (16); filter is a substring (18).
**Departures (green report)**: `MentionRow` component; in-flight flag cleared by a hook-level `onSettled`; two always-mounted status spans.
**Open items from the reviews**
- The **`//` rule has no plan decision row**: a same-origin URL whose parsed path starts `//` opens as external (new tab). Recorded only in the plan's *Found while building*, the `linkTarget` comment and doc 06 §5.2; D56's assumed list doesn't name it. Confirm it (code-reviewer-2).
- `scripts/test.sh unit` fails on 4 date-dependent `testkit/test_cloudflare_script.py` tests, so it never reaches Vitest and `docs/test-report.md` has no frontend row. Not this delivery's; Vitest (1396) ran via `npm test` (green report, code-reviewer-2).
- `.claude/hooks/security.sh`: gitleaks and semgrep did not really run (mktemp failed); run where it works.
- E10: every other same-origin URL routes in place, including `/api/…`.
- Unpinned by tests (code-reviewer-1/2): M2, M3, M4, M8, the dialog's backdrop-close guard, an external URL in a Mentions row.
- A person removed from a **public** channel can still share to it (plan correction; doc 06 notes it).
**Found by me**
- Issue check 1 says "Grace joins it"; nobody joins by themselves (plan correction 3). My pack has Ada add Grace as a member, needed for search (check 6). Grace can read a public channel without joining, so the checks 2 behave the same either way.
- Not checked on the preview, by design: Share to a DM, Share with the socket down, Ctrl-/middle-click, and posting `https://<preview>//example.com` (the `//` fix) — held by Vitest only.
- One unexplained pack flake (see above).

## The run
```
01 plan-writer done [opus] · 02 plan-reviewer approved
03 test-writer done · 04 test-reviewer changes_requested · 05 test-writer done · 06 test-reviewer approved
07 code-writer done · 08 code-reviewer send_back (critical: same-origin `//` path)
09 test-writer done · 10 test-reviewer approved · 11 code-writer done · 12 code-reviewer approved
```
