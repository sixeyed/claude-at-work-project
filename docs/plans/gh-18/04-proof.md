# gh-18 — acceptance proof: accepted

## Summary
- Search takes `from`, `in`, `after` and `before` as query parameters, with or without words. The preview answered a words-free `from:@grace` search with Grace's messages, newest first.
- The search box understands `from:@name`, `in:#channel`, `after:` and `before:`, and shows each recognised filter as a removable chip above the results (`from: grace`, `in: #…`, `after: 2026-12-01`).
- The filters live in the URL: reloading `in:#… after:<today>` keeps both chips and the results. A later `after` day empties the same search.
- A name that doesn't resolve (`from:@nobody-…`) stays in the text, is searched as words, and shows the warning "No one called @nobody-…". It is not dropped.
- All four visible criteria are proven on the preview; the six standard smoke tests passed.

## Try it
- On GitHub, the PR's own preview: its origin is in the preview comment on the PR, and it stays up until the PR is approved or closed. Sign in as ada@collabhub.dev (grace@collabhub.dev too) with the preview password, which goes to the delivery's Slack thread — `collabhub` where Slack isn't set up
- Locally: `BRANCH=feature/gh-18 scripts/deploy.sh preview up`, then `preview url`; `preview down` when you're done
- Then type `from:@grace`, `in:#<a channel> after:<today>` or `from:@nobody` in the sidebar's search box.

## Acceptance criteria
Every criterion in the issue's *Acceptance* section is visible. The issue's `#general` is a channel the preview may not have, so the pack creates `<run_id>-general` and uses its name. The `in:` search needs nothing else from `#general`.

| # | Criterion | Proven by | Result | Screenshot |
|---|---|---|---|---|
| 1 | Grace and Ada each post in a channel; `filters-<ts> from:@grace` shows only Grace's message, with a "from: grace" chip | `test_from_grace_with_words_shows_only_graces_message_and_a_chip` | proven | [shot](../../../build/acceptance/feature/screenshots/test-from-grace-with-words-shows-only-graces-message-and-a-chip-chromium-words-plus-from-grace-chip-only-graces-rows.png) |
| 2 | `from:@grace` with no words shows Grace's messages, newest first | `test_from_grace_with_no_words_lists_graces_messages_newest_first` | proven | [shot](../../../build/acceptance/feature/screenshots/test-from-grace-with-no-words-lists-graces-messages-newest-first-chromium-from-grace-without-words-newest-first.png) |
| 3 | `in:#<channel> after:<today>` shows the channel's messages from today; a reload keeps the chips | `test_in_channel_after_today_keeps_chips_on_reload` | proven | [shot](../../../build/acceptance/feature/screenshots/test-in-channel-after-today-keeps-chips-on-reload-chromium-in-channel-after-today-after-reload.png) |
| 4 | `from:@nobody-<ts>` shows the warning, and the text is searched as words | `test_an_unknown_name_warns_and_is_searched_as_words` | proven | [shot](../../../build/acceptance/feature/screenshots/test-an-unknown-name-warns-and-is-searched-as-words-chromium-unknown-name-warning.png) |

Each test fails on `main` — there no chip exists, `from:@grace` is searched as words, and a no-words search is a 400. Test 1 and 2 would also fail on a build that ignored `from`: Ada's "two" must be absent while Grace's rows are present. Test 3 adds a negative half, a later `after:` day, which must empty the results; that part passes only if `after` is applied.

## Preview
- Branch `feature/gh-18`, commit `40b840f` (the runner commits after every stage; the tree was clean at this pass).
- Namespace `preview-feature-gh-18`; both Helm releases deployed (`STATUS: deployed`); one transient 503 from the readiness `curl` before "CollabHub is up".
- Origin `https://tapes-objectives-forms-spouse.trycloudflare.com` (a tunnel, gone by the time this is read). The standard pack's app-load, JWKS and internal-API-not-routed tests checked it.

## Standard smoke pack
Passed, 6 of 6 (`build/acceptance/standard/junit.xml`): app loads without errors, signing keys published, internal API not routed, Ada signs in, a message survives a reload, an image round-trips through object storage. The same six passed again beside the feature pack.

## Feature smoke pack
`build/acceptance/smoke/test_gh_18.py` — 4 of 4 passed. A module fixture has Ada create a public channel `smoke-…-general`, then Grace post "filters-<ts> one", Ada "two", Grace "three". Each test then waits on a positive result before asserting an absence, so index lag is never mistaken for a filter.
1. **Words plus `from:@grace`**: sees "one" and "three" by grace, chip `from: grace`, no row for Ada's "two".
2. **`from:@grace`, no words**: "three" is listed before "one", chip present, "two" absent.
3. **`in:#<channel> after:<today>`**: all three messages, chips `in: #…` and `after: <today>`; after a reload the chips and results return; `after:<tomorrow>` shows `search-empty` and no rows. Today is read from the browser's own zone.
4. **`from:@nobody-<ts>`**: `search-warning` reads "No one called @nobody-…", the URL's `q` is the whole text, and there is no chip.

## Screenshots
**1. Words plus `from:@grace`: the chip `from: grace` and only Grace's two rows.**

![from grace with words](../../../build/acceptance/feature/screenshots/test-from-grace-with-words-shows-only-graces-message-and-a-chip-chromium-words-plus-from-grace-chip-only-graces-rows.png)

**2. `from:@grace` with no words: Grace's "three" above "one", the chip, no Ada message.**

![from grace without words](../../../build/acceptance/feature/screenshots/test-from-grace-with-no-words-lists-graces-messages-newest-first-chromium-from-grace-without-words-newest-first.png)

**3. After a reload: chips `in: #smoke-…-general` and `after: 2026-12-01`, all three channel messages.**

![in channel after today](../../../build/acceptance/feature/screenshots/test-in-channel-after-today-keeps-chips-on-reload-chromium-in-channel-after-today-after-reload.png)

**4. `from:@nobody-…`: "No one called @nobody-…" and the words searched with no match.**

![unknown name warning](../../../build/acceptance/feature/screenshots/test-an-unknown-name-warns-and-is-searched-as-words-chromium-unknown-name-warning.png)

## For the human
**Assumed decisions** (plan decisions 10–13, 17–27, 29; all listed in register D52 as assumed): error texts and fields; `after` ≥ `before` reported on `before`; raw-value counting for the limit of 10; millisecond-truncated bounds; chips on the results page rather than in the box; submitting from `/search` keeps existing filters; case and NFC rules; `in:#name` matched against the channel list's first page; warning texts; `before:D` excludes day D; chip labels; the workspace switch drops all four filters; empty `q` omitted from URLs; no client-side cap; the empty text "No messages match these filters."; one refetch of the directory and channel list on a name miss. The issue's own assumptions (no cursor/filter check, 10-value cap, empty page for an invisible `in`) were built as stated.

**Departures** (green report): `openapi/messaging.json` was edited in place because the shell refused `>` (output copied from `python -m messaging.openapi`); a person chip reads `from: …` while the directory loads; a date warning only for a non-calendar date; `after: <raw>` as the assumed chip text for a link the SPA did not write (code-reviewer-2).

**Open from the reviews:**
- Rerun `scripts/test.sh integration` so `docs/test-report.md`'s Integration row matches this tree. It predates `search.py`'s year-range check; the code-reviewer ran the whole Messaging integration suite (350) itself (code-reviewer-2).
- `localMidnight` on a day whose midnight a DST change skips (for example America/Santiago, 2026-09-06): `after:` would take in an extra hour of the previous day. Reading only, unverified, no test (code-reviewer-2, finding 4).
- Doc 06 §5.4 doesn't mention the `from: …` chip text shown while the directory loads (code-reviewer-2).
- `openapi/messaging.json:498` dash drift predates gh-18; the next regeneration fixes it (code-reviewer-2).
- The plan's "first real run" by hand, including a pasted link with a raw `+` in `after=`. This proof covers four of those paths on the preview, but not the raw-`+` link, the × on a chip, the workspace switch on `/search`, or `before:` — those are held by unit and Vitest tests only.

**Unpinned** (code-reviewer-1/2; only reading holds them): a bad date triggering a refetch (M2); `filters.in` passed to `useChannelNames` (M3); the `from: …` loading label (M4); the chip text for an unparseable date.

**Also found:**
- Criterion 3's "today" is the browser's zone (as decision 22 says). In a zone far from UTC, a message sent just after UTC midnight may show a different date on the chip than in a UTC log.
- The Grace chip reads `from: grace` because the preview's Grace has the display name "grace", so `from:@grace` matches exactly. A seeded "Grace Hopper" would need `from:@"Grace Hopper"` (plan correction 2).
- `in:`-search tests use a created channel, so they are repeatable on one preview; the pack is not "first-time state" dependent.

## The run
```
01 plan-writer done [10.3m 103 turns $3.92 · opus]
02 plan-reviewer changes_requested [5.5m 66 turns $2.43 · opus]
03 plan-writer done [2.5m 43 turns $1.32 · opus]
04 plan-reviewer approved [1.3m 17 turns $0.9 · opus]
05 test-writer done [10.1m 85 turns $2.02 · sonnet]
06 test-reviewer changes_requested [5.5m 72 turns $1.43 · sonnet]
07 test-writer done [0.3m 13 turns $0.21 · sonnet]
08 test-reviewer approved [0.4m 13 turns $0.2 · sonnet]
09 code-writer done [14.6m 94 turns $1.67 · sonnet]
10 code-reviewer send_back [7.6m 92 turns $3.43 · opus]
11 test-writer done [0.8m 22 turns $0.33 · sonnet]
12 test-reviewer approved [0.7m 18 turns $0.24 · sonnet]
13 code-writer done [8.7m 29 turns $0.33 · sonnet]
14 code-reviewer approved [3.5m 21 turns $0.62 · opus]
```
