# Green — gh-40, round 2

Round 1 built the links half (scanner, `MessageLink`, rows that are not anchors), the share half (`designLink`, `share`, the dialog, Share and Copy link) and the record. Round 2 fixes the code-reviewer's critical finding: a same-origin URL whose path starts `//` now stays an external link. It also corrects the record's wrong reason for decision 20. Vitest, typecheck, lint, build and e2e (35) are green. The script's unit layer stops on 4 date-dependent Python failures in an untouched file, so it never reaches Vitest.

## Baseline
Round 1: I did not rerun the red set before building; the red report gave the counts, and the first run after building showed them all passing. Round 2: the tests the test pair added for the `//` case were red against the old `linkTarget`, as the send-back said, and pass now.

## Built
| Task | Files | Tests now | Notes |
|---|---|---|---|
| 5 links | `features/links/{messageSegments,rowClick}.ts`, `MessageLink.tsx`; `MessageText.tsx`; `SearchResult.tsx`; `MentionsPage.tsx` | `links`, `mentions`, `canvas`, `search`: 29 files / 409 tests pass | `MentionRow` is a small component in `MentionsPage.tsx`. Round 2: `linkTarget` returns `external` when the parsed path starts `//` |
| 6 share | `canvas/{designLink,share}.ts`, `ShareDesignDialog.tsx`, `DesignShareActions.tsx`; `DesignView.tsx`, `DesignsPage.tsx`; `useMessages.ts` | as above | Round 2: `shareSend` comment corrected |
| 7 record | register D56, doc 06 §5.2/§5.3, doc 03 §3.1, vocabulary §42, ADR `261204-links-in-messages.md` | — | Round 2: D56 says "this origin"; doc 06 gives the real reason for decision 20, the public-channel removal note and the `//` rule |

## What ran
After the last change:
- `npm --prefix src/frontend test` (whole): 122 files, **1396 passed**, 0 failed. Round 1 had 1391.
- `npm --prefix src/frontend run typecheck`, `run lint`, `run build`: all clean.
- `scripts/test.sh lint unit`: lint passed. Unit **failed: 1733 passed, 4 failed**, all in `src/services/testkit/tests/unit/test_cloudflare_script.py`. Their fixtures hold fixed 2026-12-03 timestamps and the tree's date is 2026-12-04. The file is untouched and unrelated to the SPA. **pytest fails first, so the script never runs Vitest.** `docs/test-report.md` therefore has no frontend row. The Vitest result above comes from `npm test`, not from the script.
- `scripts/test.sh e2e` (whole layer): **passed, 35 passed, 0 failed**, including `sharing.feature`.
- Convention check: the changed files are TS and Markdown only, and round 2 touched no Python; the round-1 run found nothing. `.claude/hooks/security.sh` was not rerun. In round 1 its `mktemp` failed, so gitleaks and semgrep did not run.

## Beyond the tests
- `initialFocus` on **Find a channel** (`ShareDesignDialog`).
- The same-tick guard is a ref (`inFlight`) set before `mutate`; Escape, Close and the backdrop share one `onClose` that ignores it in flight (decision 21).
- The `connected` check precedes `emitSend` in `shareSend` (decision 20).
- `SHARE_NOTICE_MS = 5000` and `COPY_NOTICE_MS`; each timer has its own ref, cleared on restart and on unmount.
- Doc-comments on `messageSegments.ts`, `rowClick.ts`, `MessageLink.tsx`, `share.ts`, both dialog files, and the docblocks of `SearchResult` and `MentionsPage`.
- Only `http`/`https` reach an `href`; an external anchor carries `rel="noopener noreferrer"`.

## Departures from the plan
- `MentionRow` component in `MentionsPage.tsx`.
- The in-flight flag is cleared by a hook-level `onSettled`, as well as on success.
- Two always-mounted status spans in `DesignShareActions`.
- Round 2: the `//` rule has no plan decision row. The send-back asked the plan to gain one, and the plan file did not change in this pass. The rule is recorded in the plan's *Found while building*, in the doc-comment on `linkTarget`, and in doc 06.

All are in the plan's *Found while building*.

## Picked up from earlier reviews
- Test-review and plan-review items: built as in round 1.
- Plan-review finding 1 (wrong reason for decision 20): the `shareSend` comment and doc 06 now give the real reason — Share says "not connected" at once; socket.io drops a timed-out buffered emit, so there was never a double post.
- Plan-review finding 2: doc 06 now says a person removed from a *public* channel can still share to it.
- Plan-review finding 3: D56 says "this origin", `http://` on the local stack, not `https`.

## Left for the human
- **First real run, two browsers** (plan Task 8): share to a channel and to a DM and follow each link. Post `see https://example.com/docs.` and a backticked URL, and ctrl-/middle-click an in-app link. Search for the shared message and click its link, then elsewhere on the row. Stop Messaging, Share, read the error, restart, Send again. Post `https://<preview>//example.com` and check it opens a new tab at the preview.
- **`docs/test-report.md` has no frontend row**: the 4 `test_cloudflare_script` failures stop `scripts/test.sh unit` before Vitest runs. Fix the fixtures' dates (a testkit change, not this delivery's), then rerun the unit layer.
- Run `.claude/hooks/security.sh` where `mktemp` works, so gitleaks and semgrep really run.
- The assumed decisions listed in D56.
- Every same-origin URL is routed in place, including `/api/…` (the reviewer's E10; Req 9's wording).

## Review responses
1. **Critical, `//` path leaves the app in the same tab**: fixed. `linkTarget` returns `{ kind: 'external', href: url }` when the parsed path starts `//`. The new `messageSegments.test.ts` and `MessageText.test.tsx` cases pass, along with the whole suite and e2e.
2. **Major, claimed Vitest run inside the script**: corrected under *What ran*. Vitest ran through `npm test`, and the script's unit layer stopped at pytest. The missing frontend row is under *Left for the human*.
3. **Major, record repeats the wrong reason and omits two notes**: fixed. The `share.ts` comment and doc 06 give the real reason, D56 says "this origin", and doc 06 notes the public-channel case.
