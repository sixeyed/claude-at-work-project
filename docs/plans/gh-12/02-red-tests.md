# Red tests — gh-12, round 1

BDD outside-in as the plan recommends: one journey (`designs.feature`), with everything under it written down the pyramid — Canvas unit (rules, wiring), Canvas integration (routes, SQL), a chart test, and Vitest for the SPA. Every new test fails: 9 unit/chart (pytest) tests and 19 integration tests run and are red as the plan says, 12 Vitest tests fail in their own right and 4 Vitest files fail to load because the components they test don't exist yet; the one journey cannot run before the code-writer. No test is green by design. (`superpowers:test-driven-development` was not available as a skill here; I followed its RED rules directly.)

## Baseline
Existing files changed, run before and after the change:

| File | Before (passed) | After |
|---|---|---|
| `src/frontend/src/lib/config.test.ts` | 4 | 4 pass, 1 new fails |
| `src/frontend/src/App.narrow.test.tsx` | all passed | same tests pass, 1 new fails |
| `canvas/tests/unit/test_health.py` | 2 | 2 pass (unchanged) |

Vitest across `App.designs`, `App.narrow` and `config`: **37 passed, 12 failed** (the 12 are new). `test/api.ts`, `test/factories.ts`, `tests/bdd/conftest.py`, `tests/bdd/pages/chat_page.py` have no tests of their own; their existing users still collect (`uv run pytest tests/bdd --collect-only` → 28 items). I did not run the full baseline of every other Vitest file; none imports the new helpers.

## Tests
Observed red is the first failure line of the run.

| File · test | Layer | Plan task | Proves | Expected red (plan) | Observed red (verbatim) | Match |
|---|---|---|---|---|---|---|
| `canvas/tests/unit/test_rules.py` (9 tests: constants, trim, inner whitespace, blank ×3, 1 char, 100/101, emoji 100/101, trim-then-count, `role_for`) | unit | 1 | the name rule and role | `ModuleNotFoundError: canvas.rules` (whole file) | `ModuleNotFoundError: No module named 'canvas.rules'` (collection) | yes |
| `test_app.py::test_the_openapi_document_describes_the_four_routes` | unit | 1 | four routes, `DocumentResponse` fields | `ModuleNotFoundError: canvas.openapi` | `ModuleNotFoundError: No module named 'canvas.openapi'` | yes |
| `test_app.py::test_cors_is_installed_from_settings` | unit | 1 | allowed origin echoed, other origin not | no header | `AssertionError: assert None == 'http://localhost:5173'` | yes |
| `test_app.py::test_every_route_needs_a_user_token` ×4 | unit | 1 | 401 problem+json per route | 404 `application/json` | `assert 404 == 401` (×4) | yes |
| `canvas/tests/integration/test_documents.py` — 18 tests incl. parametrised refusals (create, two creates, list order/workspace, empty, tied cursor, wrong-shape cursor, any member opens, one 404, other-workspace rename, rename to top, later rename stands, concurrent, refused ×5, trimmed) | integration | 2 | routes and SQL | setup error `ModuleNotFoundError: canvas.migrations` | `ModuleNotFoundError: No module named 'canvas.migrations'` (setup error, all) | yes |
| `test_migrations.py::test_visibility_is_private_or_workspace` | integration | 2 | CHECK on `visibility` | same | same | yes |
| `testkit/tests/unit/test_canvas_chart.py::test_the_ingress_routes_documents_to_canvas` | unit (helm) | 3 | Prefix `/api/v1/documents` → `collabhub-canvas`; no internal or `/canvas` path | no such path | `assert 0 == 1` | yes |
| `…::test_canvas_migrates_in_a_pre_install_hook` | unit (helm) | 3 | hook Job, args, Secret | helm: no such template | `Error: could not find template templates/canvas/migrate-job.yaml in chart` | yes |
| `…::test_canvas_pods_do_not_migrate_themselves` | unit (helm) | 3 | `RUN_MIGRATIONS: "false"` | key absent | `KeyError: 'RUN_MIGRATIONS'` | yes |
| `features/canvas/relativeTime.test.ts` (9 tests) | Vitest | 4 | every boundary | `Failed to resolve import "./relativeTime"` | `Failed to resolve import "./relativeTime"` | yes |
| `DesignsPage.test.tsx` (7 tests) | Vitest | 4 | list, Load more, one press, failed create | `Failed to resolve import "./DesignsPage"` | same | yes |
| `DesignView.test.tsx` (6 tests) | Vitest | 4 | title, owner, time, canvas, late owner, 404, other failure | `Failed to resolve import "./DesignView"` | same | yes |
| `DesignView.rename.test.tsx` (11 tests) | Vitest | 4 | inline rename | same unresolved import | same | yes |
| `App.designs.test.tsx` (11 tests) | Vitest, real `App` | 4 | routes, link, refetch, switch, deep link, in flight | falls at first query | `Unable to find an accessible element with the role "link" and name "Designs"` (first test); `Unable to find role="link" and name /Homepage/` (list tests); `Unable to find role="button" and name "Sign in"` (deep link: `/d/…` is `NotFound`, not `Protected`); `Unable to find role="button" and name "Alpha"` (in flight) | yes |
| `App.narrow.test.tsx::picking Designs closes the drawer and opens the list` | Vitest | 4 | drawer | no **Designs** link | `Unable to find role="link" and name "Designs"` | yes |
| `lib/config.test.ts::CANVAS_URL falls back to the dev address` | Vitest | 4 | fallback | `undefined` | `AssertionError: expected undefined to be 'http://localhost:8003'` | yes |
| `tests/bdd/features/designs.feature` — 1 scenario | BDD | 5 | the journey | see BDD | cannot run | n/a |

Wrong build each guard fails: *Escape* → one whose Escape calls `blur()` with a saving `onBlur` (it clicks away and waits, asserting no PATCH after a positive heading; jsdom fires no blur on unmount, so a real browser's unmount-blur is covered by reasoning and the journey, not by this test); *unchanged* → one that sends the same name (its positive is `blur saves`); *padded name* → one that trims before comparing; *Enter then blur* → a build that sends twice (the first is held, so the blur lands during flight); *not optimistic* → heading checked while PATCH is held; *one press* → a button not disabled (second click recorded as a second POST, checked after a 25 ms anchor); *list not re-sorted* → server order is neither alphabetical nor by `updatedAt`; *tied cursor* → a `<`/`<=` on `updated_at` alone; *switch* → a build that fetches the old id under the new token (AWAY's stub 404s and the detail-GET count is pinned); *in flight* → per-call `mutate` callbacks and an unkeyed cache write; *year* → "earlier year" checked before age (30 Dec → 2 Jan "3 days ago"); *September* → `Intl` `en-GB` ("Sept").

## Types
`npm --prefix src/frontend run typecheck` — 17 distinct errors, all from what the plan creates:
- `Cannot find module '../types/canvas'` (`test/api.ts`, `test/factories.ts`) and its knock-on `'…' is not assignable to parameter of type 'never'` / symbol-index errors in `test/api.ts` and in every `canvas.get/post/patch` call — Task 8 generates `types/canvas.ts`.
- `has no exported member 'CANVAS_URL'` (`config.test.ts`, `test/api.ts`) — Task 8.
- `Cannot find module './relativeTime' | './DesignsPage' | './DesignView'` — Task 9.
Nothing else. The code-writer should re-check once types exist: `'body' is possibly 'undefined'` was reported on a `canvas.patch` reply that read `body`; I changed that stub to read `request.json()`, so it should be gone.

## BDD
- `uv run pytest tests/bdd --collect-only -q` → 28 items collected, including `test_design_steps.py::test_grace_opens_the_design_ada_created_and_renamed`.
- `uv run pytest tests/bdd --generate-missing --feature tests/bdd/features` → prints nothing: every step binds.
- Expected red, at the first stack run: `stack_ready` fails at `http://localhost:8013/health/ready` (Canvas unpublished on the test stack) — **every** BDD scenario goes red until Task 7. After that, `When Ada creates a new design` stops at `ChatPage._go_to_designs` waiting for `data-testid="designs-link"`; once the SPA exists, the last `Then` is Grace's own fetch.
- `data-testid`s the page object uses (plan Task 5): `designs-link`, `designs-page`, `new-design`, `design-row` (+ `data-design-name`), `design-view`, `design-title`, `design-title-input`. `design-title` must be the element whose text is the design's name (`to_have_text`) and which a click opens the editor from; `design-title-input` must detach once saved.

## Departures from the plan
- **Added tests:** `test_the_constants_are_the_ones_the_issue_names` (`UNTITLED`, `NAME_MAX`); `shows no Load more when the first page is the last` (the guard's positive); `the typed text goes to the server as typed` is parametrised and gains a padded-name case (Decision 14) and, in the refused list, `101 emoji`; `relativeTime` gains the September, cross-year-3-days and local-year cases from the plan review's findings 1 and 2.
- **`CANVAS_URL` test** sits in its own `describe`, not beside `baseUrlFrom`'s.
- **Canvas stubs are a parallel copy** of the messaging stub (typed over `CanvasPaths`), not a refactor of it, so no existing test's types move.
- **Shell test (`App.designs`)** uses a raw MSW handler for the design detail (to answer 404 per workspace token, hold, and count) beside the typed `canvas.get` for the list.
- **BDD blur/Escape** unchanged from the plan. Vitest `DesignView.test` splits the 404 case into a two-row `it.each` (detail "No such design." and "anything").
- Skill `superpowers:test-driven-development` was unavailable.

## Picked up from earlier reviews
- Plan review findings 1 and 2 (cross-year under-7-days case; September): added to `relativeTime.test.ts` (`under seven days across New Year…`, `names every month…`).
- Findings 3–5 are the code-writer's; finding 4 (create in flight across a switch) has no test here.

## For the code-writer
- `design-title` carries the visible name; `design-row` carries `data-design-name`.
- The refused-name test expects the same `<input>` element to stay mounted and `readonly` to be absent after a 400; the in-flight state is the `readonly` attribute (not `disabled`).
- The Vitest tests query rows as **links** (`/d/<id>` href) and assume no other link on `DesignsPage` / `DesignView` rendered alone, except the not-found **Designs** link. `DesignsPage` rendered alone has no other links.
- The Enter-then-blur test releases the held PATCH only after the blur, then asserts one PATCH: the blur must be ignored while a save is in flight.
- `relativeTime(iso, now)` must treat a future time as "just now" and use the **local** calendar year; months `Jan…Dec` with `Sep`.
- The list-return test asserts the list `GET` count rises by exactly one on return (one page loaded).
- Integration: `GET /documents/not-a-uuid` is the same 404 body as a missing id; `errors.name` is `[message]` exactly for blank and too-long; a body without `name` gets some `errors.name`.
- `test_the_cursor_…` seeds `updated_at` through the test's own engine; the service must order `(updated_at DESC, id DESC)`.
- Every existing BDD scenario now waits on Canvas (`stack_ready`) and truncates its tables: Task 7 must publish 8013.
- The owner's display name should be its own element (the tests now match it as a substring, so "Owner: Grace Hopper" would also pass).
- The rename editor may sit inside the `<h1>` or beside it; the tests no longer care.
- The conftest import of `canvas.migrations.upgrade_to_head` and `canvas.settings.Settings` (`redis_realtime_url` from R2) is the plan's.

## Review responses (round 2)
1. Fixed: `Enter saves…` now asserts no button named "Homepage" and the input still present while the PATCH is held (an optimistic build closes the editor and shows that button); heading assertions after release unchanged. Rerun: the file still fails to load (missing `./DesignView`), as planned; not runnable green until built.
2. Fixed: wrong-build wording corrected above; the unmount-blur is not covered by this test.
3. Fixed: owner assertions use `{ exact: false }`; also listed under For the code-writer.
4. Fixed: added `test_renaming_a_missing_or_malformed_id_is_the_same_404` (fresh uuid7 and `not-a-uuid`, valid name; asserts problem+json and detail). Wrong build it fails: a 500 or different body on a missing row. Rerun: the file errors in setup with `No module named 'canvas.migrations'` (19 errors now, was 18+1).
