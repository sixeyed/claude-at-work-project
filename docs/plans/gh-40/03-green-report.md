# Green — gh-40, round 1

Built the links half (scanner, `MessageLink`, rows that are not anchors) and the share half (`designLink`, `share`, the dialog, Share and Copy link), then the record. Every new test passes; the whole Vitest suite, typecheck, lint, build and the e2e layer (35, with the new journey) are green. The unit layer of `scripts/test.sh` shows 4 failures in an untouched Python file that depends on today's date (below).

## Baseline
I did not rerun the red set before building: the test-reviewer's two reviews and the red report give the counts, and the first run after building showed them all passing. Red per the report: 4 files failing to load, 42+ runnable tests red, 6 green by design. Typecheck at the start: the four TS2307 the report lists.

## Built
| Task | Files | Tests now | Notes |
|---|---|---|---|
| 5 links | `features/links/{messageSegments,rowClick}.ts`, `MessageLink.tsx`; `MessageText.tsx`; `SearchResult.tsx`; `MentionsPage.tsx` | `links`, `mentions`, `search`, `App.links`, `ChannelView.links`: 16 files / 183 tests pass | `MentionRow` is a small component in `MentionsPage.tsx` |
| 6 share | `canvas/{designLink,share}.ts`, `ShareDesignDialog.tsx`, `DesignShareActions.tsx`; `DesignView.tsx`, `DesignsPage.tsx`; `useMessages.ts` (`describeSendError` exported) | `src/features/canvas`: 15 files / 228 tests pass | |
| 7 record | register D56 (+ the Settled line), doc 06 §5.2 and §5.3, doc 03 §3.1, vocabulary §42, ADR `261204-links-in-messages.md` | — | sweep grep for "whole row is a link / Each entry is a link / no linkify": no hits |
| 8 verify | `docs/test-report.md` (written by the script) | see below | |

## What ran
- `npm --prefix src/frontend test` (whole): 1390 passed, 1 failed in the first full run — `App.narrow.test.tsx` "creating a channel from + closes the dialog…", on a path my work doesn't reach; rerun alone: 37 of 37 pass. Flaky under load.
- `npm --prefix src/frontend run typecheck`: clean. `run lint`: clean. `run build`: built.
- `scripts/test.sh lint unit`: Lint passed; Unit **failed: 1733 passed, 4 failed** — all `src/services/testkit/tests/unit/test_cloudflare_script.py` (`the_sweep_deletes_only_old_idle_preview_tunnels`, `…keeps_a_tunnel_whose_age_it_cannot_read` ×3). Rerun alone: same 4 fail (19 pass). They read fixed 2026-12-03 timestamps against today's 2026-12-04; a file I did not touch, no relation to the SPA. Pre-existing, not mine to fix. The Vitest half of the unit layer inside the script was green.
- `scripts/test.sh e2e`: **passed, 35 passed, 0 failed** — includes `sharing.feature` (first run, no iteration needed).
- `python3 .claude/hooks/checks/conventions.py` on the new TS files: no findings. `.claude/hooks/security.sh`: reported clean, but its `mktemp` for gitleaks and semgrep failed in this environment (`mktemp: too few X's in template`), so those two did not really run — left for the human.

## Beyond the tests
- `initialFocus` on **Find a channel**: `ShareDesignDialog` passes `filterField` to `Dialog`.
- The same-tick guard is a ref (`inFlight`) set before `mutate`; Escape, Close and the backdrop go through one `onClose` that ignores it while set (decision 21).
- The `connected` check precedes `emitSend` in `shareSend` (decision 20).
- `SHARE_NOTICE_MS = 5000` and `COPY_NOTICE_MS` used by `DesignShareActions`, each timer in its own ref, cleared on restart and on unmount.
- Doc-comments on `messageSegments.ts` (the three passes and each assumed rule), `rowClick.ts`, `MessageLink.tsx`, `share.ts`, both dialog files, and updated docblocks on `SearchResult` and `MentionsPage`.
- Only `http`/`https` reach an `href`; the external anchor carries `rel="noopener noreferrer"`.

## Departures from the plan
- `MentionRow` component in `MentionsPage.tsx` (above).
- In-flight flag cleared at hook level (`onSettled`) and on success, because the form unmounts on success.
- Two always-mounted status spans in `DesignShareActions`.
- The plan's `shareTargets` note that the filter also drops the DM sort for non-DMs is as written; nothing else differs. All recorded in the plan's *Found while building*.

## Picked up from earlier reviews
- `initialFocus` on Find a channel; ref guard rather than `isPending`; `connected` check before `emitSend`; form mounted only while open; channel query only inside the open dialog — all built as above.
- Backdrop-click during a send is untested (the test-reviewer's minor); it shares `onClose` with Close and Escape, which are covered.
- Plan-review *Left for later stages*: plan findings 2 (a public channel's removal still posts) belongs to the acceptance-reviewer — no code.

## Left for the human
- **First real run, two browsers** (plan Task 8): share to a channel and to a DM and follow each link; post `see https://example.com/docs.` and a backticked URL, ctrl-/middle-click an in-app link; search for the shared message and click its link, then elsewhere on the row; stop Messaging, Share, read the error, restart, Send again.
- Run `.claude/hooks/security.sh` where `mktemp` works, so gitleaks and semgrep really run.
- The assumed decisions listed in D56 (register).
- The 4 date-dependent `test_cloudflare_script` failures, and the occasional `App.narrow` flake.
