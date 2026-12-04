# Code review — gh-40, round 2: approved

The critical bug from round 1 is fixed. A same-origin URL whose parsed path starts `//` (or `/\`, which
`URL` normalises to `//`) is now an external link with an absolute `href`, so it stays on this origin.
The four red tests the test pair added are green. Both major findings are answered: the report now
says what ran, and the record gives decision 20's real reason, "this origin", and the public-channel
note. Vitest, typecheck, lint, build and the journey all pass. No critical or major finding is open.

## Responses checked

| Earlier finding | Writer's response | Outcome |
|---|---|---|
| 1. Same-origin `//` path leaves the app in the same tab (critical, sent back) | `linkTarget` returns `{ kind: 'external', href: url }` when `parsed.pathname.startsWith('//')` (`messageSegments.ts:130-135`), with a doc-comment explaining why | **Resolved.** It is the send-back's one-line fix. The test-reviewer showed the 4 new tests red against the old line (`git diff cd91862 HEAD` shows that line as the only code change in this file), and they pass now |
| 2. Report claimed a Vitest run inside `scripts/test.sh` | *What ran* says Vitest came from `npm test`, that the script's unit layer stops at pytest, and the missing frontend row is under *Left for the human* | **Resolved** |
| 3. Record repeated the wrong reason for decision 20 and left out two notes | `share.ts` comment and doc 06 now give "says not connected at once" as the reason; D56 says `<this origin>/d/<id>` (`http://` locally); doc 06 says a person removed from a public channel can still share to it | **Resolved.** The new wording matches `shareSend` and socket.io's timeout behaviour, which I read in round 1 |

## What ran

- `npm --prefix src/frontend test`: 122 files, **1396 passed**, 0 failed. The report says the same;
  round 1 had 1391, and the 5 more are the 4 new red tests plus the `/d/a` positive.
- `npm --prefix src/frontend run typecheck`, `run lint`, `run build`: all clean. The build prints only
  the usual chunk-size warning.
- `python3 .claude/hooks/checks/conventions.py` on `messageSegments.ts` and `share.ts`: no findings.
- `docs/test-report.md` is at revision `0452f0aed151-dirty`, which is the test-reviewer's approved
  commit plus the code-writer's edits:
  - Lint passed.
  - End-to-end passed, 35 of 35.
  - Unit failed, 1733 passed and 4 failed. These are the same 4 date-dependent
    `test_cloudflare_script` failures as round 1, in a file this work doesn't touch.
- `build/test-results/e2e.xml`: `failures="0" errors="0"`, and *Grace opens the design Ada shared to a
  channel* is a closed `testcase` with no failure. The journey passed.
- `git diff cd91862 HEAD`, the changes since my send-back:
  - code: `messageSegments.ts` (the fix) and `share.ts` (a comment only);
  - tests: the 4 cases the test pair added, and the `/d/a` positive;
  - record: doc 06, D56, the plan's *Found while building* and the two reports.
  - `git status --short` is empty.
- No new mutants. The only mutant this change can reach is dropping the new `||` clause, and that is
  the pre-fix code. The test-reviewer ran it in round 3: 4 red tests.
- By reading: the check runs on the *parsed* pathname. So any spelling that `URL` normalises to a
  leading `//` is caught too, including `/./\/x` and backslash mixes. A `%2F%2F` path stays `/%2F…`,
  which react-router's `[\\/]{2}` regex doesn't match, so routing it in place is correct.

## Findings

None open.

## Unpinned

Unchanged from round 1 (M2, M3, M4, M8, the backdrop guard, an external URL in a Mentions row).
Nothing in this pass reaches them.

## Left for the human

- **The plan has no decision row for the `//` rule.** The send-back asked for an **assumed** row. The
  test-writer can't edit the plan, and the code-writer recorded the rule only in *Found while
  building*, the `linkTarget` doc-comment and doc 06 §5.2. D56's list of assumed decisions doesn't
  name it either. The rule: a same-origin URL whose parsed path starts `//` opens as external (new
  tab, `rel="noopener noreferrer"`, `href` as written). The other reading was to collapse the slashes
  and route in place. Confirm the rule when you read D56, and add it to D56's assumed list if you
  want it there.
- **`test_cloudflare_script` (4 tests) fails on today's date.** While it does, `scripts/test.sh unit`
  never reaches Vitest, so the committed report has no frontend row. This is a testkit fix, outside
  this delivery.
- **`.claude/hooks/security.sh`** didn't run gitleaks or semgrep in the writer's environment. Run it
  where `mktemp` works.
- **E10 (kept from earlier reviews).** Every other same-origin URL is routed in place, including
  `/api/…`.
- **First real run, on the preview.** Post `https://<preview>//example.com` and check that it opens a
  new tab at the preview, not at example.com. Also run the plan's Task 8 two-browser checks.

## Checked and sound

- The fix is exactly what the send-back named. Ordinary same-origin URLs are still internal (the `/d/a`
  test, and the "this origin's link is a path" test).
- No approved test was edited after the test-reviewer's round-3 approval. Since `0452f0a`, only
  production files and the record changed.
- No file outside the plan's file map was changed.
- The record's new claims (doc 06 §5.2 and §5.3, D56, the `shareSend` comment) say what the code does.
