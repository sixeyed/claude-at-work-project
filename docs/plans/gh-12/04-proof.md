# gh-12 — acceptance proof: accepted

## Summary
- Any workspace member can press **New design** on a new **Designs** page (sidebar link below the DMs); it creates "Untitled design" and opens it at `/d/:id`.
- Clicking the title renames the design in place; the Designs page lists designs newest-updated first with owner and "just now"-style times.
- A second user sees the new name and new designs after navigating back to Designs (refetch on return).
- A made-up id shows "This design doesn't exist, or you can't see it" with a link back; a blank title is refused with "A design needs a name." and the stored name is untouched.
- Canvas now runs like Asset: migrated on start, routed at `/api/v1/documents`, and working through the public tunnel with its migrate Job deployed.

## Try it
- On GitHub, the PR's own preview: its origin is in the preview comment on the PR, and it stays up until the PR is approved or closed. Sign in as ada@collabhub.dev (grace@collabhub.dev too) with the preview password, which goes to the delivery's Slack thread — `collabhub` where Slack isn't set up
- Locally: `BRANCH=feature/gh-12 scripts/deploy.sh preview up`, then `preview url`; `preview down` when you're done

## Acceptance criteria
| # | Criterion | Proven by | Result | Screenshot |
|---|---|---|---|---|
| 1 | Ada presses New design, lands on "Untitled design", renames it "Accept-<ts>"; her Designs page lists it first | `test_ada_creates_a_design_and_renames_it` | proven | [list](../../../build/acceptance/feature/screenshots/test-ada-creates-a-design-and-renames-it-chromium-designs-list-newest-first.png) |
| 2 | Grace loads Designs before Ada creates "Accept2-<ts>"; after navigating away and back it is first | `test_grace_sees_a_design_made_after_her_page_loaded` | proven | [list](../../../build/acceptance/feature/screenshots/test-grace-sees-a-design-made-after-her-page-loaded-chromium-grace-list-after-return.png) |
| 3 | Grace opens Ada's design and renames it; Ada (design open) leaves and returns and sees Grace's name; row shows "just now" | `test_grace_renames_adas_design_and_ada_sees_it` | proven | [list](../../../build/acceptance/feature/screenshots/test-grace-renames-adas-design-and-ada-sees-it-chromium-ada-list-shows-graces-name-just-now.png) |
| 4 | `/d/<made-up UUID v7>` reads "This design doesn't exist, or you can't see it" with a link to Designs | `test_a_made_up_design_id_is_not_found` | proven | [not found](../../../build/acceptance/feature/screenshots/test-a-made-up-design-id-is-not-found-chromium-not-found.png) |
| 5 | A blank title + Enter shows the error; on reload the old name is there | `test_a_blank_title_is_refused_and_the_name_survives` | proven | [refused](../../../build/acceptance/feature/screenshots/test-a-blank-title-is-refused-and-the-name-survives-chromium-blank-title-refused.png) |
| Req 2 name rule (trim, 1–100 code points) | `canvas/tests/unit/test_rules.py`; `test_documents.py::test_a_refused_name_changes_nothing`, `test_a_name_is_stored_trimmed_with_inner_whitespace_kept` | internal, tested | — |
| Req 3 cursor pagination, tied `updated_at` | `test_documents.py::test_the_cursor_walks_tied_updated_at_without_skipping_or_repeating`; Vitest `DesignsPage.test.tsx` (Load more) | internal, tested | — |
| Req 4 relative-time strings | `features/canvas/relativeTime.test.ts` | internal, tested | — |
| Req 6 last write wins, both 200 | `test_documents.py::test_the_later_rename_stands_and_both_get_200`, `test_concurrent_renames_both_succeed_and_none_is_lost` | internal, tested | — |
| Req 9 workspace switch goes to `/d` | `App.designs.test.tsx` "a workspace switch on a design goes to the new workspace's list, never to not-found" (not exercised in the smoke pack) | internal, tested | — |
| Req 10 plumbing (migrations, Ingress, migrate Job, CORS, openapi, test stack on 8013) | `test_canvas_chart.py`, `test_app.py`, `test_migrations.py`; the preview deploy and the e2e journey show it live | internal, tested | — |

All five acceptance checks name state the change decides: each needs the Designs page or `/api/v1/documents`, which `main` lacks. #2 and #3 additionally depend on the refetch-on-mount (default `staleTime` 0): Grace's list and Ada's open design are loaded with old data before the change they must see.

## Preview
- Branch `feature/gh-12`, commit `4be9350` (no uncommitted changes at start).
- Namespace/preview `preview-feature-gh-12`; deploy succeeded (the log shows one transient 503 while waiting, then "is up").
- Origin: `https://collections-antivirus-denver-pda.trycloudflare.com`; object store origin separate. The app, JWKS and the Dex sign-in all worked through it.

## Standard smoke pack
6 passed, 0 failed, 0 skipped (step 3, and again beside the feature pack). Tests: app loads, signing keys, internal API not routed, Ada signs in, message survives reload, image round-trip.

## Feature smoke pack
`build/acceptance/smoke/test_gh_12.py` — 5 passed. All use `ChatPage` design methods and, for Grace, a second signed-in browser context in the shared workspace.
1. Ada creates, sees "Untitled design", renames to `Accept-<run_id>`, goes to Designs: first row has that name. Result: passed.
2. Grace opens Designs first (row for the new name absent), Ada creates and renames, Grace goes to Settings and back to Designs: new design first. Passed.
3. Ada creates and renames; Grace opens it from her list, renames; Ada goes to Designs and sees Grace's name first with "just now", and opening it shows Grace's name. Passed.
4. A locally-made UUID v7 under `/d/`: the fixed message and a Designs link, no design view; the link returns to the list. Passed.
5. Ada clears the title, presses Enter: "A design needs a name." under an open input; after reload the title is "Untitled design". Passed.

Each of these would fail on `main` (no Designs link, page or route). The pack is thrown away; it ran once against this preview and nothing depended on first-time state.

## Screenshots
**1. Ada's Designs page lists her renamed design first, owner "ada", "just now".**

![Designs list](../../../build/acceptance/feature/screenshots/test-ada-creates-a-design-and-renames-it-chromium-designs-list-newest-first.png)

**2. Grace's list after leaving and returning: Accept2 sits first, above Accept, though it was made after her first load.**

![Grace's list after return](../../../build/acceptance/feature/screenshots/test-grace-sees-a-design-made-after-her-page-loaded-chromium-grace-list-after-return.png)

**3. Ada's list shows Grace's name (G3g-…) first with "just now".**

![Ada sees Grace's name](../../../build/acceptance/feature/screenshots/test-grace-renames-adas-design-and-ada-sees-it-chromium-ada-list-shows-graces-name-just-now.png)

**4. A made-up id: the not-found message and a Designs link inside the shell.**

![Not found](../../../build/acceptance/feature/screenshots/test-a-made-up-design-id-is-not-found-chromium-not-found.png)

**5. A blank title: the input stays open, "A design needs a name." beneath it.**

![Blank title refused](../../../build/acceptance/feature/screenshots/test-a-blank-title-is-refused-and-the-name-survives-chromium-blank-title-refused.png)

## For the human
Assumed decisions (plan): #12 `myRole` is "editor" for non-owners; #13 a malformed id is the same 404; #14 an unchanged name is compared exactly (a padded name is sent); #15 the input is `readOnly` while a save is in flight; #16 relative-time edges (floor, future = "just now", local year, "Sep"); #17 "No designs yet."; #18 failures show `ProblemBanner`; #20 the Designs link closes the phone drawer.

Corrections and departures:
- The issue's "D48" is already taken by gh-9; the new register entry is **D49** (plan Corrections 1).
- `rename_document` stamps `updated_at` with `clock_timestamp()`, not `now()` (green report).
- `createDesign` checks `data === undefined` (generated types make `error` `never`).
- `DesignTitle.tsx` is an extra component the plan allowed.

Open items (code review, green report, plan):
- **Code review finding 1 (minor):** a create still in flight when the workspace switches writes its design into the new workspace's query key; nothing shows today. Fix: carry `workspaceId` in the mutation's variables as rename does.
- **Code review finding 2 (minor):** doc 06 §7 still says "Canvas is scaffold".
- `README.md:24` and `:72-73` still call Asset "scaffold" (pre-existing).
- `uv.lock` `revision` moved 3 → 5; check an older uv or the image build still reads it.
- `CLAUDE.md` says "seven ports", missing Canvas 8013 — not a delivery's to edit.
- The by-hand first run on Compose (plan Task 11) was not done by the writer; this preview run covers create, rename, blank rename and a made-up id, but **not** a workspace switch on an open design or two browsers renaming the same design at once.

Unpinned (code review): the create-navigation guard across a switch; Escape against a real browser's unmount blur; `deleted_at IS NULL` (nothing deletes yet); `clock_timestamp()` vs `now()`; 404 not retried (test client sets `retry: false`; `main.tsx` stops on 4xx); the partial index, entrypoint, Dockerfile.

Seen while running: the **Designs** link in the sidebar renders directly under the "Direct messages" header with no heading of its own, and stays highlighted while on a design view; both are cosmetic and matched to the plan. An empty-looking canvas is intended (Req 5).

## The run
1. plan-writer done [10m 114 turns · opus]
2. plan-reviewer approved [6.5m · opus]
3. test-writer done [7.3m · sonnet]
4. test-reviewer changes_requested [6.4m · sonnet]
5. test-writer done (rework) [0.6m · sonnet]
6. test-reviewer approved [0.4m · sonnet]
7. code-writer done [15.4m · sonnet]
8. code-reviewer approved [5.6m · opus]
