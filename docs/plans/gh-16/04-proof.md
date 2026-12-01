# gh-16 — acceptance proof: accepted

## Summary
- Two people with the same design open draw on it together: Ada drags a rectangle and it appears in Grace's layers panel, and the canvas, with no reload.
- Grace's fill change from the 8-colour palette reaches Ada's layers row (swatch) live, and survives Ada's reload: the change is stored in Canvas's Postgres log and read back.
- With Grace's network cut, the canvas shows "Offline — changes will sync". The ellipse she draws then reaches Ada after she is back online.
- A design that has been drawn on and reloaded (the log folded) moves to the top of Designs, above a newer one.
- All of this ran against the branch's preview, whose k3d values run Canvas on 2 pods, through the `/canvas/socket.io` Ingress route. The standard smoke pack passes too (6 of 6).

## Try it
- On GitHub, the PR's own preview: its origin is in the preview comment on the PR, and it stays up until the PR is approved or closed. Sign in as ada@collabhub.dev (grace@collabhub.dev too) with the preview password, which goes to the delivery's Slack thread — `collabhub` where Slack isn't set up
- Locally: `BRANCH=feature/gh-16 scripts/deploy.sh preview up`, then `preview url`; `preview down` when you're done

## Acceptance criteria
| # | Criterion | Proven by | Result | Screenshot |
|---|---|---|---|---|
| 1 | Ada and Grace open the same new design; Ada draws a rectangle; within 2 s Grace's layers panel lists "Rectangle" | `test_ada_draws_a_rectangle_and_grace_sees_it_in_her_layers` | proven | [shot](../../../build/acceptance/feature/screenshots/test-ada-draws-a-rectangle-and-grace-sees-it-in-her-layers-chromium-grace-layers-list-rectangle.png) |
| 2 | Grace changes the rectangle's fill; Ada's layers row shows the new swatch | `test_grace_recolours_and_adas_row_shows_the_swatch` | proven | [shot](../../../build/acceptance/feature/screenshots/test-grace-recolours-and-adas-row-shows-the-swatch-chromium-ada-swatch-is-red.png) |
| 3 | Ada reloads; the rectangle is there with Grace's fill | `test_adas_reload_keeps_graces_fill` | proven | [shot](../../../build/acceptance/feature/screenshots/test-adas-reload-keeps-graces-fill-chromium-after-reload-red-rectangle.png) |
| 4 | Grace offline: banner "Offline — changes will sync"; back online, Ada's panel lists "Ellipse" within 60 s | `test_an_ellipse_drawn_offline_reaches_ada_when_grace_is_back` | proven | [offline](../../../build/acceptance/feature/screenshots/test-an-ellipse-drawn-offline-reaches-ada-when-grace-is-back-chromium-grace-offline-banner.png), [Ada](../../../build/acceptance/feature/screenshots/test-an-ellipse-drawn-offline-reaches-ada-when-grace-is-back-chromium-ada-sees-ellipse.png) |
| 5 | Design A then B (B on top); draw in A and reload it (fold); A is on top of Designs | `test_a_drawn_on_design_moves_to_the_top_after_its_log_is_folded` | proven | [before](../../../build/acceptance/feature/screenshots/test-a-drawn-on-design-moves-to-the-top-after-its-log-is-folded-chromium-b-on-top-before.png), [after](../../../build/acceptance/feature/screenshots/test-a-drawn-on-design-moves-to-the-top-after-its-log-is-folded-chromium-a-on-top-after-fold.png) |
| R9 | An update is acknowledged only after the append; survives a restart | `test_sync.py::test_the_ack_waits_for_the_append`, `::test_every_change_survives_a_restart` | internal | — |
| R10 | Fold at 200 rows and on a join that finds a log; deleted rows; `updated_at` set; concurrent fold/append safe | `test_snapshots.py::test_the_log_folds_at_the_threshold`, `::test_a_join_folds_a_log`, `::test_an_update_appended_during_a_fold_is_kept_for_the_next`, `::test_a_state_read_across_a_concurrent_fold_keeps_every_update`, `::test_two_folds_at_once_fold_once` | internal | — |
| R12 | An update over 1 MB is refused and not stored | `test_sync.py::test_an_update_over_the_limit_is_refused` (the SPA notice is Vitest: `canvasSync.test.ts`, `useCanvasDoc.test.tsx`) | internal | — |
| R13 | A missing and a foreign design give the same 404 ack | `test_sync.py::test_a_missing_a_foreign_and_a_malformed_design_ack_the_same_404` | internal | — |
| R15 | Served at `/canvas/socket.io`; relay across pods over R2 | `test_sync.py::test_the_socket_is_served_at_canvas_socket_io`, `::test_peers_on_two_pods_see_each_other`; the chart in `test_canvas_chart.py`. On the preview, criteria 1 and 4 prove the Ingress route | internal | — |

Each browser test fails on `main`, which has no canvas, toolbar or layers panel. Each test starts from a design made for it, so no earlier state decides it. Test 5 needs the fold to have changed `updated_at`: an append alone does not (`test_an_append_does_not_touch_updated_at`), so A moving above B shows the fold.

## Preview
- Branch `feature/gh-16`, commit `abab96f` (clean tree at the start of this pass).
- Namespace `preview-feature-gh-16`; the deploy came up on the first attempt (`build/acceptance/preview-up.log`).
- Origin during this pass: `https://operator-wives-bryant-neil.trycloudflare.com` (a tunnel, gone by the time you read this). The app, JWKS and object-storage origins answered through the standard pack.

## Standard smoke pack
6 passed, 0 failed, 0 skipped (run on its own, and again beside the feature pack: 11 passed in total).

## Feature smoke pack
`build/acceptance/smoke/test_gh_16.py`, 5 tests, all passed. Each opens Ada's and Grace's browsers (1280x800) on the shared workspace, and each creates its own design named with `run_id`:
1. **Draw → Grace's layers**: Ada creates the design, Grace opens it, both have joined; Ada drags a rectangle; Grace's panel lists "Rectangle" without a reload. Passed.
2. **Recolour**: as 1, then Grace selects the row and picks red (`#e03131`); Ada's `layer-swatch` has `data-fill=#e03131`. Passed.
3. **Reload**: as 2, then Ada reloads and reopens the design from Designs; her swatch is red. Passed.
4. **Offline**: Grace's context goes offline; her status turns `disconnected` and the banner shows; she draws an ellipse; she comes back, and Ada's panel lists "Ellipse" (60 s allowance). Passed.
5. **Fold moves it up**: A then B; draw in A, wait 2 s, reload A, return to Designs; A is first. Passed.

## Screenshots
**1. Grace's view: a Rectangle row in her layers panel and the rectangle on her canvas, status "Connected".**
![Grace sees the rectangle](../../../build/acceptance/feature/screenshots/test-ada-draws-a-rectangle-and-grace-sees-it-in-her-layers-chromium-grace-layers-list-rectangle.png)

**2. Ada's view: the layers row's swatch and the canvas shape are red after Grace's change.**
![Ada's swatch is red](../../../build/acceptance/feature/screenshots/test-grace-recolours-and-adas-row-shows-the-swatch-chromium-ada-swatch-is-red.png)

**3. After Ada's reload: the rectangle is still there and red.**
![Red rectangle after reload](../../../build/acceptance/feature/screenshots/test-adas-reload-keeps-graces-fill-chromium-after-reload-red-rectangle.png)

**4a. Grace offline: the banner "Offline — changes will sync", status "Offline", the ellipse she drew.**
![Grace offline](../../../build/acceptance/feature/screenshots/test-an-ellipse-drawn-offline-reaches-ada-when-grace-is-back-chromium-grace-offline-banner.png)

**4b. Ada's view once Grace is back: the Ellipse row and shape.**
![Ada sees the ellipse](../../../build/acceptance/feature/screenshots/test-an-ellipse-drawn-offline-reaches-ada-when-grace-is-back-chromium-ada-sees-ellipse.png)

**5a. Designs before: B above A.**
![B on top](../../../build/acceptance/feature/screenshots/test-a-drawn-on-design-moves-to-the-top-after-its-log-is-folded-chromium-b-on-top-before.png)

**5b. Designs after the draw and reload: A above B.**
![A on top](../../../build/acceptance/feature/screenshots/test-a-drawn-on-design-moves-to-the-top-after-its-log-is-folded-chromium-a-on-top-after-fold.png)

## For the human
**Assumed decisions (plan):** 7 (1 MB = 1,048,576 bytes), 20 (a drawn shape is written on pointer-up; under 2 units creates nothing), 21 (text is created by its commit; Escape cancels), 22 (Enter commits, so text is one line), 23 (layers list the frontmost shape first), 24 (a new `z` counts unknown shapes), 25 (the 30-character label counts code points), 27 (the banner shows only when disconnected, not while first connecting; the too-large notice stays until Dismiss), 31 (editing keys are heard on `document`). The code review lists 7, 20–25, 27 and 31 for you to read.

**Departures and corrections:**
- Green report (round 1): no departures in the code. Round 2, recorded only in Review responses: the helpers moved to `shared/realtime.py` are not re-exported from `shared/__init__.py` (code-reviewer-2 minor 3, left for the human; a one-line change).
- Plan corrections to the issue: the new register entry is D50, not D47 (D47 was taken); `sync_step1` reaches the client before the join ack; only the k3d values change replicas.
- Red report: the test pair could not run `yjs` and `pycrdt` calls at red. Both libraries' use was proven later by green: 685 integration, including the browser → `pycrdt` → reload round trip.

**Open Left for the human (code-reviewer-2) — the plan's first real run (Task 13).** This pack covers only some of it. Still to do by hand: move and resize a rect, an ellipse and a text; press Enter and then Escape in a text box and check each makes exactly one write; zoom to both limits; paste 3 MB into a text box and look for the notice with the socket still connected; open the same design in two tabs at once and check both show the full canvas (the join/fold race). The issue's Req 1, 2, 6 and 12 are visible but not in the issue's acceptance list, and I did not run them on the preview. The Vitest suite covers them.

**Unpinned (code-reviewer-1 and 2):** the `TextEditor` one-shot `done` guard (a mutant survived); `presence:{id}` being entered and left (a mutant survived); Konva's ellipse-centre conversion, scale reset, wheel `preventDefault` and pointer conversion; `useCanvasDoc` under StrictMode; `connectCanvas`'s URL, path and transports, which only the journey covers (now shown to work by this pack).

**Found:**
- Test 4 draws while offline and so shows the ellipse locally. I assert that Ada's panel is still empty at that moment, but only once, immediately. It would pass if the relay were slow. The branch's BDD "offline" scenario and the Vitest provider tests cover the rest.
- `shared/__init__.py` re-exports: see above.
- The preview password appears in `build/acceptance/preview-up.log`. It is ignored by git and was not copied into any tracked file.

## The run
```
01 plan-writer done — 115 turns, opus
02 plan-reviewer changes_requested — 1 critical, 4 major, 6 minor
03 plan-writer done — answered all five round-1 findings
04 plan-reviewer approved — 0 critical, 0 major, 2 minor
05 test-writer done — RED written; every new test fails at the planned red
06 test-reviewer changes_requested — 2 major, 2 minor
07 test-writer done — both majors fixed
08 test-reviewer approved
09 code-writer send_back — five Vitest tests no correct build could pass
10 test-writer done — both test faults fixed
11 test-reviewer approved
12 code-writer done — green; Vitest 857
13 code-reviewer send_back — `load_state` read the snapshot, then the log (major)
14 test-writer done — added the failing concurrent-fold test
15 test-reviewer approved
16 code-writer done — `load_state` reads the log first; integration 685, e2e 30
17 code-reviewer approved — round 2, no new findings
```
