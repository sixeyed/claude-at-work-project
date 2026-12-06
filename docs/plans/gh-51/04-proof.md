# gh-51 — acceptance proof: accepted

## Summary
- A demo preview is now seeded by `seed reset`: every store is emptied, then the team, channels and the viewer are loaded again with the first two weeks of the corpus, shifted so the newest message is a minute before the reset began.
- On the running preview `GET /api/v1/auth/config` returns a UUID v7 `cycleId` (always null on `main`).
- `#general` reads as this week's conversation: its newest message is dated within the hour before the deploy and the history spans about two weeks (it was June 2026 on `main`).
- The opening is searchable (the Worker indexed it), Designs is empty, and the viewer opens `#architecture` with no unread divider and no badge.
- Not seen running: the cycle notice itself. It needs a second reset of the preview, which an acceptance pass does not do; it is held by Vitest (`App.cycle.test.tsx`). See *For the human*.

## Try it
- On GitHub, the PR's own preview: its origin is in the preview comment on the PR, and it stays up until the PR is approved or closed. The preview is a demo: it opens as the viewer with no sign-in. Elsewhere, sign in as ada@collabhub.example (grace@collabhub.example too) with the preview password, which goes to the delivery's Slack thread — `collabhub` where Slack isn't set up
- To see the notice: `DEMO_MODE=1 scripts/seed.sh --target k3d --reset` against the preview while the app is open; within 60 s it lands on `#general` and shows "The demo started again from the beginning."
- Locally: `BRANCH=feature/gh-51 DEMO_MODE=1 scripts/deploy.sh preview up`, then `preview url`; `preview down` when you're done

## Acceptance criteria
| # | Criterion | Proven by | Result | Screenshot |
|---|---|---|---|---|
| 1 | `GET /api/v1/auth/config` returns a non-null `cycleId` | `test_1_the_config_carries_a_new_cycle_id` (UUID v7); standard `test_a_demo_deploy_has_a_cycle` | proven | — (API) |
| 2 | `#general`'s newest message is within the hour before the deploy, its oldest about 14 days before that | `test_2_general_is_dated_just_before_the_deploy` — newest in [deploy−1 h, deploy], span 10–14 days | proven | [general](../../../build/acceptance/feature/screenshots/test-2-general-is-dated-just-before-the-deploy-chromium-general-newest.png) |
| 3a | A search for a word from `#general`'s opening returns it | `test_3_search_finds_the_opening_and_designs_are_empty` (word taken from the live API's newest messages, searched in the UI) | proven | [search](../../../build/acceptance/feature/screenshots/test-3-search-finds-the-opening-and-designs-are-empty-chromium-search-result.png) |
| 3b | The Designs list is empty | same test: no `design-row`, "No designs yet." | proven | [designs](../../../build/acceptance/feature/screenshots/test-3-search-finds-the-opening-and-designs-are-empty-chromium-designs-empty.png) |
| 4 | The viewer opens `#architecture` with no unread divider and no badge | `test_4_architecture_has_no_unread_divider_or_badge` | proven (main has no viewer). Which message the marker sits on is held by `test_reset.py::test_the_viewers_markers_are_each_public_channels_newest_opening_top_level_message` | [architecture](../../../build/acceptance/feature/screenshots/test-4-architecture-has-no-unread-divider-or-badge-chromium-architecture.png) |
| 5 | `scripts/smoke.sh` passes | standard pack | proven: 5 passed, 4 skipped | — |
| Req 1–12 (internal) | Refusal without `DEMO_MODE`, emptying every store, lock, cycle written last, `--force` clears search, scripts, SPA poll/notice | `tools/seed/tests/integration/test_reset.py` and `test_load.py`; `tools/seed/tests/unit/test_demo.py`; `auth/tests/integration/test_demo_mode.py`; `testkit/tests/unit/test_seed_script.py`, `test_demo_scripts.py`; `App.cycle.test.tsx`, `cycle.test.ts`, `session.test.ts` | per the green report: unit 3575, integration 883, e2e 36, Vitest 1570 passed | — |

## Preview
- Branch `feature/gh-51`, commit `628b6da` (no uncommitted changes at the start of this pass), namespace `preview-feature-gh-51`.
- Deploy: up. The log shows the seed step ran as `Resetting, with links to https://feature-gh-51-collabhub.claude-at-work.com`, after port-forwarding the stores, and ended `14 people, 20 channels, 722 messages, 603 reactions, 97 read markers, 27 mentions` then `Done`. It is the first real run of `seed.sh --target k3d --reset`; the forwards and the `collabhub-asset` credentials the code-reviewer asked to watch worked.
- Origin: https://feature-gh-51-collabhub.claude-at-work.com (app, demo mode on, checks below); object store origin `…-s3.…`.
- Note: the log's report counts (722 messages) are the whole corpus's totals, not the opening's; the opening is what the app shows, per criterion 2.

## Standard smoke pack
5 passed, 4 skipped, 0 failed. The skips are the sign-in checks (`the app loads`, `ada signs in`, `a message survives a reload`, `image round-trips`), which a demo deploy skips by design. Passed: the signing keys, the internal API is not routed, the demo opens as the viewer, a viewer cannot post, a demo deploy has a cycle.

## Feature smoke pack
Run beside the standard pack: 9 passed, 4 skipped. `build/acceptance/smoke/test_gh_51.py`, read-only, no writes:
1. `test_1…` — reads `/auth/config`; `cycleId` is a UUID v7. Passed.
2. `test_2…` — pages all of `#general` through the viewer's token and compares dates with the deploy log's time; opens `#general`. Passed.
3. `test_3…` — picks a word from the newest `#general` message that has one, searches it as the viewer, then opens Designs. Passed. (A first version of this test picked a 7-letter word from a message with none: my test was wrong, fixed and rerun.)
4. `test_4…` — no badge on `architecture`, opens it, no `new-messages-divider`. Passed.

All four fail on `main`: no viewer, `cycleId` null, June dates, designs seeded. Criterion 4's divider/badge absence would also hold on a build that loaded everything as read; the branch's marker test above is what separates that.

## Screenshots
**2 — `#general` at the deploy, the newest messages (the viewer's read-only banner on top).**

![general](../../../build/acceptance/feature/screenshots/test-2-general-is-dated-just-before-the-deploy-chromium-general-newest.png)

**3a — search for "removal" finds `#general`'s "small PRs please. the last flag removal was 1800 lines", dated Dec 5, 2026.**

![search](../../../build/acceptance/feature/screenshots/test-3-search-finds-the-opening-and-designs-are-empty-chromium-search-result.png)

**3b — Designs shows "No designs yet."**

![designs](../../../build/acceptance/feature/screenshots/test-3-search-finds-the-opening-and-designs-are-empty-chromium-designs-empty.png)

**4 — `#architecture` open: no unread divider, and no badge beside any channel in the sidebar.**

![architecture](../../../build/acceptance/feature/screenshots/test-4-architecture-has-no-unread-divider-or-badge-chromium-architecture.png)

## For the human
Assumed decisions (plan): 13 `FLUSHDB` not `FLUSHALL`; 15 boto3 bucket emptying; 19 strict cutoff, `now` at entry; 20 only messages' timestamps move; 21 design links in the opening stay; 22 exit codes 2/3 and lock key; 23 env parsing; 25 `cycleId` null outside demo mode; 26 `--force` empties search in every mode and `load` refuses `--force` without `ELASTICSEARCH_URL`; 27 poll tied to the viewer session; 28 `resetQueries`; 29 bare viewer token on a new cycle (Northwind also has a `general`); 30 notice markup; 31 `seed.sh --reset` refuses `--force`/`--demo`; 34 `seed load` takes the same lock as reset. All recorded in D59.

Departures: green report 1–3 (`empty_databases` takes DSNs; forwards built in a loop; reset prints no designs count — the third is missing from the plan's *Found while building*). Red report: the sidebar's own 30 s poll meant the cache tests hold the channel list, so a build that *invalidates* on every poll passes `an_unchanged_cycle_keeps_the_cache`.

Open items:
- Delete `tools/seed/tests/integration/test_zz_probe.py` (inert stray; no stage may remove it).
- `scripts/test.sh lint` is red only on `tools/delivery/delivery/labels.py`, predating the branch.
- Code-review minors: `DEMO_OPENING_DAYS` in `.env.example` is read from the shell, never `.env`; plan's *Found while building* items 3–4 read as open though resolved.
- Unpinned by tests (code review): `resetQueries` vs `clear()`; polling in a hidden tab; held cycle updated before the await; bucket pagination and `delete_objects` `Errors`; the search auto-create race; `seed_lock`'s commit after the try-lock. Probes showed the first, third-from-last and last-but-one working.
- Auth's R1 client has no socket timeout; in demo mode `/auth/config` now reads R1, so a black-holed R1 would stall the SPA's start.
- Never run: `seed.sh --target compose --reset`; the notice on a phone width (its `fixed top-0 z-50` placement against gh-50's banner and the Dismiss button); the cycle notice on the live preview; two tabs. I did not reset the preview a second time because the pass must not mutate it.
- Found: the viewer sees `#general` open on the newest messages, and the earliest message is only reached by scrolling; criterion 2's oldest date is shown by the API check, not the screenshot.

## The run
```
01 plan-writer done · 02 plan-reviewer changes_requested · 03 plan-writer done · 04 plan-reviewer approved
05 test-writer done · 06 test-reviewer changes_requested · 07 test-writer done · 08 test-reviewer approved
09 code-writer send_back · 10 test-writer done · 11 test-reviewer approved · 12 code-writer done
13 code-reviewer approved · 14 acceptance-reviewer (this pass): approved
```
