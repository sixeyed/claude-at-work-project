# Code review — gh-18, round 2: approved

**Verdict: approved.** The send-back's two major findings are fixed exactly as proposed. The
optional finding 3, years outside 1000–9999, is fixed too, with a message on the field and a
doc line. Each fix is held by a test that test-reviewer-3 saw fail before the fix. Every suite
is green again, including the Messaging integration suite, which I ran myself because the
committed report's Integration layer predates `search.py`'s change. No critical or major
finding is open.

## Responses checked

| Earlier finding | Writer's response | Outcome |
|---|---|---|
| 1. A date in the URL that the SPA did not write blanks the app (major) | `formatFilterDate` returns an unparseable input unchanged (`searchSyntax.ts:84-86`), so the chip reads `after: soon` (assumed) | **resolved.** The new `SearchPage.test.tsx` cases for `soon` and the raw-`+` value pass. They assert the server's 400 on the page and that `after` still goes out. Test-reviewer-3 saw them fail with `RangeError` before the fix. |
| 2. A second Enter during decision 29's wait adds a second history entry (major) | `finish` sets `latest.current` to the destination right after `navigate` (`SearchBox.tsx:96-105`) | **resolved.** Reading: `searchPath` returns `/search?…`, so `target.slice('/search'.length)` has the same form as `location.search`. A second resume therefore computes `onScreen === target` and does not navigate, and it still calls `onNavigate`. Input typed differently between the two Enters gives a different target, so it navigates as a new search, which is correct. The effect then replaces the ref with the real location on the next commit. The Back test passes, and test-reviewer-3 saw it red before. |
| 3. `after`/`before` outside years 1000–9999 is a 500 or a malformed bound (minor, optional) | `_instant` converts to UTC and checks the year, catching `OverflowError`, and refuses with "Use a date between the years 1000 and 9999." Doc 02 §3.1.6 says so | **resolved.** The check runs before the `before` > `after` comparison and before `_bound`, so `_bound` can no longer overflow. Six refusals and four accepted edge cases pass. The doc text matches the code. |
| 4. `localMidnight` on a day whose midnight is skipped by daylight saving (minor) | left for a later stage | **let go.** Under *Left for the human* below. |
| Minor: doc 06 §5.4 lacks `from: …`; `messaging.json:498` drift | left; the drift predates this work | **let go.** Under *Left for the human* below. |

## What ran

- `npm --prefix src/frontend test`: 82 files, **1003 passed**. That is the round-1 1000 plus the 3 new tests.
- `npm --prefix src/frontend run typecheck` and `run lint`: clean. `run build`: built, with only
  the existing chunk-size warning.
- `uv run pytest src/services/messaging/tests/unit`: **195 passed**. `uv run ruff check
  src/services/messaging`: all checks passed.
- `uv run pytest src/services/messaging/tests/integration`: **350 passed** (Docker up). It covers
  `test_search.py` against the changed `search.py`.
- `python3 .claude/hooks/checks/conventions.py` over `search.py`, `searchSyntax.ts` and
  `SearchBox.tsx`: no findings.
- **Evidence for the layers only `scripts/test.sh` runs.** `docs/test-report.md` shows Lint, Unit
  (2631) and E2E (32) passed at `98c6de95a1bf-dirty`. That is the tree the code-writer worked on,
  and the runner committed it as `a0b23bd`. Integration (728) is still at `3681ad70a561-dirty`.
  `git diff --name-only 3681ad7 HEAD` shows `messaging/search.py` changed since then, and that file
  is an input to that layer. The writer gave its reason for not rerunning: the change only adds a
  refusal before Elasticsearch. I covered the gap by running the whole Messaging integration suite
  above. Nothing else that changed since `3681ad7` is an integration input: the other changes are
  SPA files, docs, and a unit test. The report row itself is left for the human.
- **Mutants:** none run this round. Each fix is pinned by a test that was red against the
  unfixed code (test-reviewer-3: 3 Vitest failures and 6 pytest failures, for the reasons the
  send-back gave). Reverting a fix is that red state again. Nothing else in the code changed, so
  no round-1 mutant reaches anything new.

## Findings

None.

## Unpinned

- The chip text for an unparseable date (`after: soon`) is the writer's assumed label, and no
  test pins it. The test pins only that the page renders, the 400 shows, and the value is sent.
- Round 1's survivors stand unchanged: M2 (a bad date refetching), M3 (`filters.in` passed to
  `useChannelNames`) and M4 (the `from: …` loading label). Only reading protects them, as
  recorded in code-reviewer-1.

## Left for the human

- **Rerun `scripts/test.sh integration`** so that `docs/test-report.md`'s Integration row is at this
  tree's revision. The Messaging integration suite passed here (350), but the committed row is
  older than `search.py`'s range check.
- **Finding 4 (minor, unverified):** in a zone whose clocks spring forward at midnight (for
  example America/Santiago on 2026-09-06), `localMidnight` returns the instant one hour before that
  day's first instant. So `after:` takes in an extra hour of the day before. Suggested fix: when
  the second result's local date is still the previous day, use `first`.
- Doc 06 §5.4 doesn't mention the `from: …` chip text shown while the directory loads. It needs
  three words.
- `openapi/messaging.json:498` (`—` vs `—`) predates gh-18. The next regeneration fixes it.
- The assumed decisions in D52, plus the new assumed chip label `after: <raw value>` for a link
  the SPA did not write.
- First real run on Compose, as code-reviewer-1 listed. Include a pasted link with a raw `+` in
  `after=`: it should now show the 400 on the page, not a blank app.

## Checked and sound

- The 400 for an out-of-range year is Problem Details on `errors.after`/`errors.before`. Its
  `detail` is a fixed message with no exception text (CH007 clean).
- No other production file changed since the send-back. Only the three planned test files
  changed, plus the red report and the green report.
- `latest` is still refreshed by the effect after every commit, so a workspace switch during a wait
  is still caught (round 1's M1 test still passes).
