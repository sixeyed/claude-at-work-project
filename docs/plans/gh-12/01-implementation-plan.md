# Designs: create, list, open and rename — implementation plan

> **For agentic workers:** this plan is executed by `scripts/deliver.sh`: the test-writer does every
> RED task, the code-writer every GREEN one. Three project rules override the superpowers skills.
> **Never commit** — every task ends with the worktree dirty. **Red first** — no production code
> until the test-reviewer has approved the failing tests. **Plans live in `docs/plans/`.**

**Goal:** Any workspace member creates a design from a Designs page, lands on it at `/d/:documentId`,
and renames it by clicking its title; the Designs page lists the workspace's designs, most recently
updated first. Canvas is brought up from a health-only scaffold to Asset's footing to serve it.

**Architecture:** Canvas gains Alembic (`documents`, `document_members`), the three `install_*`
calls, an `openapi` module and four routes under `/api/v1/documents`. The list is keyset-paginated
on `(updated_at, id)` descending through `shared.pagination`. A rename is last-write-wins: one
`UPDATE … RETURNING`, no version check (D49). The SPA adds `features/canvas` (a Designs page, a
design view with an inline title editor) over TanStack Query keyed by workspace, typed from Canvas's
generated OpenAPI types. Compose, the test stack, the chart's Ingress and a migrate Job route and
migrate Canvas as they do Asset.

**Tech Stack:** Python 3.12, FastAPI, SQLAlchemy 2 async, Alembic, pytest + testcontainers, Helm ·
React 19, TanStack Query 5, React Router 7, Vitest + MSW · pytest-bdd + Playwright.

**Issue:** `docs/plans/gh-12/00-issue.md` — read it first. This plan argues from it and does not
repeat it.

**Worktree:** `../caw-gh-12`, branch `feature/gh-12`, from `main` at `a707fca`.

## Decisions

Decided by the issue:

| # | Question | Answer |
|---|---|---|
| 1 | Scope | Req 1–10; *Not in this issue* stays out (no Yjs, socket, sharing, delete, search, mobile Designs layout) |
| 2 | Tables | `documents` and `document_members` only, as doc 03 §4; `visibility` constrained to `private`/`workspace`; every design here is `workspace` |
| 3 | Who may rename | Any workspace member, any design (the new register entry — see Corrections 1) |
| 4 | Concurrency | Names not unique; last write wins, both 200; no optimistic title |
| 5 | Socket | None; `/canvas/socket.io` is not routed |
| 6 | Name rule | Trimmed, then 1–100 code points; internal whitespace kept |
| 7 | Not found | One 404 and one inline message for missing and other-workspace designs |

Taken in this plan — each needs the plan-reviewer's yes or no:

| # | Question | Answer | Why, and the alternative |
|---|---|---|---|
| 8 | Routes and wire shape | `POST /api/v1/documents` (no body) → 201; `GET /api/v1/documents` → `{items, nextCursor}`; `GET`/`PATCH /api/v1/documents/{document_id}` → 200. One `DocumentResponse` for list and detail: `id, name, ownerId, createdAt, updatedAt, myRole` | Doc 03 §3.1's paths. One shape means one generated type and one factory. A lighter list item was the alternative; nothing in the list needs less |
| 9 | `version` | Column kept and incremented on every rename (Conventions §3), **not returned** and **not checked** | The issue decides last write wins (Decided 4), which is a deliberate exception to Conventions §3's optimistic concurrency. It is recorded in the register entry, Conventions §3 and doc 03 (Task 10), the way CLAUDE.md says an exception is made. Returning it later is additive |
| 10 | Sort and cursor | `ORDER BY updated_at DESC, id DESC`; cursor `(updated_at.isoformat(), str(id))` parsed by `page_request_for(datetime.fromisoformat, uuid.UUID)`; predicate `tuple_(updated_at, id) < tuple_(…)` | Auth's `members_page` (`auth/identities.py:286-304`) with the comparison flipped for descending. `id` breaks ties (pagination docstring: the key must be unique) |
| 11 | `visibility` default | `CHECK (visibility IN ('private','workspace'))`, `server_default 'workspace'`, and the insert sets it explicitly | Doc 03's `'private'` default "returns with sharing" (issue Decided 3); until then a row inserted without it must not become a design no one can see |
| 12 | `myRole` for a non-owner — **assumed** | `"editor"`, computed by `canvas.rules.role_for(owner_id, user_id)`; only the owner has a `document_members` row | The issue names `myRole` but not its value for others. Under the new entry every member may rename, which is doc 03's `editor`. Changing it later is one function and its test |
| 13 | A malformed id — **assumed** | `/documents/not-a-uuid` is the same 404 `"No such design."`, not a 400 | Req 8: "a design that doesn't exist" gets the 404 and the SPA's message. A 400 would show a banner for a pasted bad link. The path parameter is `str`, parsed in the route. One branch to change |
| 14 | Unchanged name — **assumed** | The SPA compares the typed value to the saved name **exactly**; `" Homepage"` against `"Homepage"` is sent, stored trimmed, and bumps `updatedAt` | Req 7: the SPA does not judge names, so it does not trim either. The alternative (compare trimmed) is a one-line change |
| 15 | While a rename is in flight — **assumed** | The input stays open, `readOnly`, with the typed text; a blur then sends nothing; on 200 it closes on the new name | Req 6 forbids an optimistic title. `readOnly` rather than `disabled`, because disabling a focused input can blur it and a blur saves |
| 16 | Relative time details — **assumed** | Elapsed whole minutes/hours/24-hour days, floored; a future time is "just now"; "7 days or more" compares the **local** calendar year; day not zero-padded (`"3 Jan"`); months `Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec`; computed at render, no ticking timer | Req 4 gives the strings, not these edges. Each is one branch in `relativeTime` |
| 17 | Empty Designs page — **assumed** | "No designs yet." above **New design** | The issue says "an empty list with New design" without text |
| 18 | A failed create, a non-404 load failure — **assumed** | `ProblemBanner`; the create button is enabled again | The same as every other failure in the shell (`components/ProblemBanner.tsx`) |
| 19 | Workspace switch on `/d/:id` | `DesignView` remembers the workspace it opened in; when the session names another, its query is disabled and it renders `<Navigate to="/d" replace />` — **no fetch of the old id under the new token at all** | Stricter than Req 9's "can render", and testable without timing. A `ChatLayout` effect was the alternative: it fires one wasted 404 fetch first |
| 20 | Designs link on a phone — **assumed** | It closes the drawer like every other sidebar navigation (D48's `onNavigate` rule) | Mobile layout of the Designs *pages* is out of scope; the link lives in the shell that D48 already governs |
| 21 | Register number | **D49**, 🟢 for the interim rule | See Corrections 1 |
| 22 | No ADR | The register entry carries it | An interim rule that sharing replaces; the conventions exception is recorded in Conventions §3 itself |

Nothing here builds on a 🔴 entry. **D10** (🟡, storage strategy) and **D11** (🔴, server-side Yjs)
are the nearest: no Yjs state is stored, `document_state`/`document_updates` are not created.
**D12** and **D19** (🔴, canvas search and export): nothing is indexed or rendered. **D44** does not
arise — the only member row is the caller's own.

## Corrections to the issue

1. **D48 is taken.** The register's D48 is gh-9's phone layout (`07-open-decisions-register.md:175`,
   doc 06 §3 "Layout below 768px — added 2026-11-23 (register D48)"). The new entry is **D49**;
   everywhere the issue says D48 for the interim workspace-visibility rule, read D49.
2. **The test stack's port count lives in three places, one of them `CLAUDE.md`** ("seven ports …
   SPA 5183, Auth 8011, Messaging 8012, Asset 8014, …"). No delivery writes `CLAUDE.md`, so this
   plan updates `README.md` and the compose header, and leaves `CLAUDE.md` under *Left for the human*.

## Test approach — recommendation to the test pair

**BDD outside-in, with one journey.** A new capability a user sees and uses through the SPA, and
only a real browser on the real stack proves the name one person gives is the one another sees —
and that Canvas is migrated, routed and reachable in Compose at all. Write the journey first;
everything under it goes down the pyramid.

| Behaviour | Layer | File |
|---|---|---|
| Ada creates a design and renames it; Grace opens it from her Designs page and sees the new name | **BDD** | `tests/bdd/features/designs.feature` |
| The name rule (trim, 0/1/100/101 code points, emoji), `role_for` | unit | `canvas/tests/unit/test_rules.py` |
| The app is wired: OpenAPI document, CORS from settings, every route needs a user token (Problem Details) | unit | `canvas/tests/unit/test_app.py` |
| Each route against Postgres; owner row; tie-safe cursor; rename to top; last write wins; refusals change nothing; one 404 | integration | `canvas/tests/integration/test_documents.py` |
| `visibility`'s CHECK | integration | `canvas/tests/integration/test_migrations.py` |
| Ingress routes `/api/v1/documents`; migrate Job hook; pods don't migrate themselves | unit (`helm template`) | `testkit/tests/unit/test_canvas_chart.py` |
| Relative time at every boundary | Vitest | `features/canvas/relativeTime.test.ts` |
| List, Load more, one design per press, rows | Vitest | `features/canvas/DesignsPage.test.tsx` |
| Title/owner/time, empty canvas, late owner, not-found, other failures | Vitest | `features/canvas/DesignView.test.tsx` |
| Inline rename: Enter, blur, Escape, unchanged, refused, failed, in flight | Vitest | `features/canvas/DesignView.rename.test.tsx` |
| Routes, sidebar link, refetch on return and on visibility, workspace switch, deep link, rename in flight across navigation | Vitest through the real `App` | `src/App.designs.test.tsx` |
| The drawer closes on Designs | Vitest | `src/App.narrow.test.tsx` |
| `CANVAS_URL`'s dev fallback | Vitest | `lib/config.test.ts` |

**What no test covers:** the partial index on `(workspace_id, updated_at DESC, id DESC)` — proven by
reading the migration. The Compose `entrypoint.sh` migration is proven only by the journey (Canvas
answers with tables or the journey fails); the chart's migrate Job only by the acceptance deploy.

**Baseline**, from `docs/test-report.md` at `cc60f55a2ccc-dirty` (the last recorded run; the base is
`a707fca`): unit 2141 passed (pytest and Vitest together), end-to-end 27 passed, integration not
recorded. Expected counts are "N or more".

## Global constraints

- The workspace is the token's `wsp` only (CH001): `documents.workspace_id` is set from
  `principal.workspace_id`, and every read and update filters on it. Another workspace's design is a
  **404 `"No such design."`**, never 403 (CH004).
- Every `select()`/`update()` on `documents` filters `deleted_at IS NULL` (CH009), though nothing
  deletes yet.
- `require_user` on all four routes; none is in Conventions §5.2's fail-closed set. No internal route.
- `owner_id` and `document_members.user_id` carry no FK (Auth's users); `document_members.document_id`
  references `documents(id)`. IDs are `uuid7()` from `shared`.
- Problem Details from `install_problem_handlers`; `errors.name` from `ProblemException.validation_error`
  with the rule's message, never exception text in `detail` (CH007).
- One new env var: `BDD_CANVAS_PORT` (test stack only) → `.env.example`. Canvas's `CORS_ALLOWED_ORIGINS`
  and `RUN_MIGRATIONS` are existing names. In the chart Canvas shares the origin, so no CORS value.
- D24: no design list in Zustand. D23: Canvas's SPA types are generated, never hand-written.
- Everything else is as CLAUDE.md says.

## File map

Paths shortened: `canvas/` = `src/services/canvas/`, SPA paths under `src/frontend/src/`.

| File | Change | Responsibility | Task |
|---|---|---|---|
| `canvas/tests/unit/test_rules.py` · `test_app.py` | create | rules; app wiring | 1 |
| `canvas/tests/integration/conftest.py` · `test_documents.py` · `test_migrations.py` | create | routes, SQL | 2 |
| `src/services/testkit/tests/unit/test_canvas_chart.py` | create | chart | 3 |
| `test/api.ts` · `test/factories.ts` | modify | `canvas` stubs; `aDesign`, `aDesignPage` | 4 |
| `lib/config.test.ts` · `App.narrow.test.tsx` | modify | `CANVAS_URL`; drawer | 4 |
| `features/canvas/{relativeTime.test.ts, DesignsPage.test.tsx, DesignView.test.tsx, DesignView.rename.test.tsx}` · `App.designs.test.tsx` | create | SPA red | 4 |
| `tests/bdd/features/designs.feature` · `steps/test_design_steps.py` | create | the journey | 5 |
| `tests/bdd/pages/chat_page.py` · `tests/bdd/conftest.py` | modify | design methods; Canvas readiness and truncation | 5 |
| `canvas/canvas/{rules,models,db,migrations,migrate,documents,openapi}.py` · `routers/{__init__,documents}.py` | create | the service | 6 |
| `canvas/canvas/alembic/env.py` · `alembic/versions/0001_documents.py` · `canvas/alembic.ini` | create | migrations, copied from Asset's (which has no `script.py.mako` either) | 6 |
| `canvas/canvas/main.py` · `settings.py` · `canvas/pyproject.toml` · `uv.lock` | modify | wiring; `cors_allowed_origins`, `auth_internal_audience`; `alembic` dep | 6 |
| `docker/canvas/entrypoint.sh` · `docker/canvas/Dockerfile` | create · modify | migrate then run | 7 |
| `docker-compose.yml` · `docker-compose.test.yml` · `.env.example` | modify | CORS; port 8013, issuer, CORS, `VITE_CANVAS_URL`; `BDD_CANVAS_PORT` | 7 |
| `charts/collabhub/templates/canvas/migrate-job.yaml` · `values.yaml` · `templates/ingress.yaml` | create · modify · modify | hook Job; `RUN_MIGRATIONS: "false"`; `/api/v1/documents` | 7 |
| `src/frontend/openapi/canvas.json` · `src/frontend/package.json` · `types/canvas.ts` | create · modify · generate | the contract | 8 |
| `lib/config.ts` · `lib/api/canvas.ts` | modify · create | `CANVAS_URL`; client | 8 |
| `features/canvas/{relativeTime.ts, useDesigns.ts, DesignsPage.tsx, DesignView.tsx}` (+ any title component) | create | the SPA | 9 |
| `App.tsx` · `features/channels/ChatLayout.tsx` | modify | `/d`, `/d/:documentId`; Designs link | 9 |
| `docs/design/{00,03,06,07}-*.md` · `README.md` · `src/frontend/README.md` · `docs/plans/ch06/gherkin/00-scenario-vocabulary.md` | modify | the record | 10 |

Deliberately unchanged: `charts/collabhub/templates/canvas/networkpolicy.yaml` (already admits the
ingress controller, `:22`); `charts/collabhub-deps` (the `collabhub-canvas` Secret has
`POSTGRES_DSN`, `app-secrets.yaml:90-95`); `docker/postgres/init.sql` (creates `collabhub_canvas`);
`scripts/build.sh` and `docker/frontend/Dockerfile` (already pass `VITE_CANVAS_URL`);
`scripts/deploy.sh` (already sets Canvas's `AUTH_ISSUER`, `:178`); `canvas/tests/unit/test_health.py`
(still passes: `create_app(settings)` keeps its signature and readiness checks);
`testkit/tests/unit/test_dockerfiles.py` (the subset check holds with an extra `COPY`).
Sweep: no sibling branch in flight (`git branch --no-merged main` is empty).

## How this plan runs

| Phase | Tasks | Who | Ends with |
|---|---|---|---|
| **RED** | 1–5 | test-writer | failing unit, integration, chart, Vitest and BDD tests, each for the reason given — **test-reviewer gate** |
| GREEN — Canvas | 6–7 | code-writer | Tasks 1–3 pass |
| GREEN — SPA | 8–9 | code-writer | Task 4 passes, `tsc` clean |
| Finish | 10–11 | code-writer | the record, then verification (the journey's first run) |

One red phase: Task 4's stubs are typed from `types/canvas.ts`, which only Task 8 generates. Vitest
erases type-only imports, so the tests run and fail for their own reasons; `tsc` is red until
Task 8 for that reason alone.

---

## Task 1: Canvas rules and wiring (RED)

**Files:** `canvas/tests/unit/test_rules.py`, `canvas/tests/unit/test_app.py` (create)

**Interfaces** — `canvas.rules` (Task 6 implements):
- `UNTITLED = "Untitled design"`, `NAME_MAX = 100`
- `class DesignNameError(ValueError)` with `.message: str` — `"A design needs a name."` (blank) or
  `"A design name can be at most 100 characters."` (too long)
- `clean_name(raw: str) -> str` — `raw.strip()`, then `1 <= len(...) <= NAME_MAX` (Python `len`:
  code points) or raise
- `role_for(owner_id: uuid.UUID, user_id: uuid.UUID) -> Literal["owner", "editor"]`

`test_rules.py` imports `canvas.rules` at the top: every test needs it.

| Test | Proves | Expected red |
|---|---|---|
| `test_a_name_is_trimmed` | `" \t Homepage \n"` → `"Homepage"` | `ModuleNotFoundError: canvas.rules` (whole file) |
| `test_internal_whitespace_is_kept` | `"Home   page"` unchanged | same |
| `test_an_empty_or_blank_name_is_refused` | `""` and `"   "` raise, message "A design needs a name." | same |
| `test_one_character_is_allowed` | `"a"` | same |
| `test_100_code_points_are_allowed_and_101_are_not` | `"a"*100` ok; `"a"*101` raises with the too-long message | same |
| `test_length_counts_code_points_not_utf16_or_bytes` | `"😀"*100` (200 UTF-16 units, 400 bytes) ok; `"😀"*101` refused — fails a UTF-16 or byte count | same |
| `test_the_length_is_counted_after_trimming` | `"  " + "a"*100 + "  "` ok — fails a build that counts before trimming | same |
| `test_the_owner_is_owner_and_anyone_else_is_editor` | both sides, two distinct ids | same |

`test_app.py` builds the app from settings like `test_health.py`'s `_settings()` (no DB is touched):

| Test | Proves | Expected red |
|---|---|---|
| `test_the_openapi_document_describes_the_four_routes` | `canvas.openapi.document()` (imported **inside** the test) has `get`+`post` on `/api/v1/documents`, `get`+`patch` on `/api/v1/documents/{document_id}`; `DocumentResponse` has exactly `id, name, ownerId, createdAt, updatedAt, myRole` | `ModuleNotFoundError: canvas.openapi` |
| `test_cors_is_installed_from_settings` | preflight `OPTIONS /api/v1/documents` (with `Access-Control-Request-Method: GET`) from `Origin: http://localhost:5173` and `cors_allowed_origins=["http://localhost:5173"]` answers that origin in `access-control-allow-origin`; the same preflight from `http://elsewhere.test` gets no such header | no header: `Settings` ignores the unknown key (`extra="ignore"`) |
| `test_every_route_needs_a_user_token` | the four routes without a token (the `PATCH` with a valid `{"name": "x"}`, so only the token is missing): 401, `application/problem+json` | 404 with `application/json` — no routes, no handlers |

## Task 2: The routes and the SQL (RED)

**Files:** `canvas/tests/integration/conftest.py`, `test_documents.py`, `test_migrations.py` (create)

**Interfaces** — the wire contract Tasks 4, 6, 8 depend on:

```
POST  /api/v1/documents                    (no body)        → 201 DocumentResponse
GET   /api/v1/documents?limit=&cursor=                      → 200 DocumentPage
GET   /api/v1/documents/{document_id}                       → 200 DocumentResponse
PATCH /api/v1/documents/{document_id}      { "name": str }  → 200 DocumentResponse
DocumentResponse = { id, name, ownerId, createdAt, updatedAt, myRole: "owner" | "editor" }
DocumentPage     = { items: DocumentResponse[], nextCursor: string | null }
404 → Problem, detail "No such design."      400 → Problem, errors.name = [rule message]
```

**Conftest**, modelled on `asset/tests/integration/conftest.py` with every `canvas.*` import inside a
fixture: `postgres_dsn` (`service_database(postgres_server, "canvas", upgrade_to_head)`), `engine`
(truncates `("document_members", "documents")`), `client` (`create_app(settings,
key_source=tokens.key_source())`, R1 and R2 from `redis_server`), `ada`, `grace`, `other_workspace`
headers as Asset's, and `set_updated_at(document_id, when)` — a direct SQL `UPDATE` through `engine`
for arranging ties, never a session the service uses.

| Test | Proves | Expected red (all files) |
|---|---|---|
| `test_create_makes_an_untitled_design_owned_by_the_caller` | 201; `name` "Untitled design", `ownerId` Ada, `myRole` "owner"; one `document_members` row `(id, Ada, 'owner')`; the row's `visibility` is `workspace` and `workspace_id` the token's | setup error: `ModuleNotFoundError: canvas.migrations` in `postgres_dsn` |
| `test_two_creates_make_two_designs` | two ids, both "Untitled design" (Req 2: not unique) | same |
| `test_the_list_is_newest_first_and_only_this_workspace` | Ada and Grace each create, `other_workspace` creates one: Ada's list is both, newest `updatedAt` first; `other_workspace`'s is its one — both sides | same |
| `test_an_empty_workspace_lists_nothing` | `{"items": [], "nextCursor": null}` | same |
| `test_the_cursor_walks_tied_updated_at_without_skipping_or_repeating` | five designs, positions 2–4 given one identical `updated_at` by `set_updated_at`; `limit=2` pages concatenate to all five exactly once in `(updatedAt desc, id desc)` order; last `nextCursor` null. The tie straddles both page boundaries | same |
| `test_a_cursor_of_the_wrong_shape_is_400` | `encode_cursor(str(uuid7()))` (one part) → 400 with `errors.cursor` — the route declared two parts | same |
| `test_any_member_opens_any_design` | Grace `GET`s Ada's: 200, `ownerId` Ada, `myRole` "editor" | same |
| `test_missing_and_other_workspace_are_the_same_404` | Ada's own `GET` is 200 (positive); `other_workspace` on it, Ada on a fresh `uuid7()`, and Ada on `not-a-uuid` are all 404 with detail "No such design." and identical bodies apart from `instance`/`traceId` | same |
| `test_a_rename_in_another_workspace_is_404_and_changes_nothing` | `other_workspace` `PATCH` → the same 404; the row's name, `updated_at` and `version` unchanged; Ada's same `PATCH` then 200 | same |
| `test_any_member_renames_and_it_moves_to_the_top` | A, B, C created in order; Grace renames A: 200, the new name, `updatedAt` later than before, `ownerId` still Ada; the list now starts with A | same |
| `test_the_later_rename_stands_and_both_get_200` | Ada then Grace, sequentially: each response carries its own name, stored is Grace's, `version` 2; then Grace then Ada on another design: stored is Ada's — both orders | same |
| `test_concurrent_renames_both_succeed_and_none_is_lost` | `asyncio.gather` of two renames: both 200, stored name is one of the two, `version` rose by exactly 2 | same |
| `test_a_refused_name_changes_nothing` | `""`, `"   "`, 101 code points and a body without `name`: each 400 with `errors.name`; name, `updated_at`, `version` unchanged. Positive: 100 code points → 200 | same |
| `test_a_name_is_stored_trimmed_with_inner_whitespace_kept` | `"  Home   page \t"` → `"Home   page"` in the response and the row | same |
| `test_visibility_is_private_or_workspace` (`test_migrations.py`) | inserting `'link'` raises a check violation; `'private'` inserts | same |

## Task 3: The chart (RED)

**Files:** `src/services/testkit/tests/unit/test_canvas_chart.py` (create)

`helm template` as `test_preview_charts.py` does it, with a small `_render` helper of its own (no
import from another `tests` module — TID251), always passing `ingress.host=a.localhost` and
`origin=http://a.localhost` (Messaging's ConfigMap requires `origin` for any render), over
`values-k3d.yaml`, which already enables the Ingress.

| Test | Proves | Expected red |
|---|---|---|
| `test_the_ingress_routes_documents_to_canvas` | a `Prefix` path `/api/v1/documents` → service `collabhub-canvas`, port `http`; and no path anywhere starts `/api/v1/internal` or `/canvas` | assertion: no such path |
| `test_canvas_migrates_in_a_pre_install_hook` | `templates/canvas/migrate-job.yaml` renders a Job annotated `helm.sh/hook: pre-install,pre-upgrade`, args `["python", "-m", "canvas.migrate"]`, `envFrom` the `collabhub-canvas` Secret | helm exits non-zero: no such template |
| `test_canvas_pods_do_not_migrate_themselves` | the Canvas ConfigMap has `RUN_MIGRATIONS: "false"` | assertion: key absent |

## Task 4: The SPA's red (RED)

**Files:** listed in the file map's Task 4 rows.

**Helpers.** `test/api.ts` gains `canvas` — `get`, `post` (201), `patch`, and `problem(method, path,
status, body)` — exactly the `messaging` stub's shape over `CANVAS_URL` and `paths` from
`types/canvas.ts`, keyed by OpenAPI path (`'/api/v1/documents/{document_id}'`). A reply function
may return a promise to hold a request. `test/factories.ts` gains `aDesign(overrides)`
(`components['schemas']['DocumentResponse']`: id `0199a000-0000-7000-8000-0000000000d1`, name
"Untitled design", ownerId `user-ada`, myRole "owner") and `aDesignPage(items, nextCursor = null)`.
At red `CANVAS_URL` is `undefined` (Vitest returns a missing named export as `undefined`), so canvas
stubs register under `undefined/…`; no test reaches one before Task 9, so nothing fails for that.

**SPA interfaces** Tasks 8–9 implement:

```ts
// lib/config.ts
export const CANVAS_URL = baseUrlFrom(import.meta.env.VITE_CANVAS_URL, 'http://localhost:8003')
// lib/api/canvas.ts — throws ProblemError (problemFromBody), like lib/api/asset.ts
export type Design = components['schemas']['DocumentResponse']
listDesigns(accessToken: string, cursor?: string | null): Promise<components['schemas']['DocumentPage']>
createDesign(accessToken: string): Promise<Design>
getDesign(accessToken: string, documentId: string): Promise<Design>
renameDesign(accessToken: string, documentId: string, name: string): Promise<Design>
// features/canvas/relativeTime.ts
relativeTime(iso: string, now: Date): string
// features/canvas/DesignsPage.tsx, DesignView.tsx
DesignsPage(props: { accessToken: string; workspaceId: string | null })
DesignView(props: { accessToken: string; workspaceId: string | null })   // reads :documentId
```

**What the tests query** (role, label, text — never a `data-testid`): heading **Designs**; button
**New design**; each row a link named by the design's name, with the owner's display name and the
relative time in it; button **Load more**; empty text **No designs yet.**; on a design, a heading
whose name is the design's name containing a button with the same name (click to edit); a textbox
labelled **Design name**; the field error as text; a region labelled **Canvas** with no text; the
not-found text **This design doesn't exist, or you can't see it** and a link **Designs** to `/d`; the
relative time's `title` attribute equal to `formatDateTime(updatedAt, clock)`; in the sidebar a
link **Designs**.

`relativeTime.test.ts` — expected red: `Failed to resolve import "./relativeTime"` (whole file). Dates
built with the local constructor (`new Date(2026, 10, 30, 12, 0)`), so the file is time-zone free:

| Test | Proves |
|---|---|
| `under a minute is just now` | 0 ms and 59 999 ms; and a time 5 s in the future |
| `minutes` | 60 000 → "1 min ago"; 3 599 999 → "59 min ago" |
| `hours` | 3 600 000 → "1 h ago"; 86 399 999 → "23 h ago" |
| `days` | 86 400 000 → "1 day ago"; 2 days → "2 days ago"; 604 799 999 → "6 days ago" |
| `seven days or more this year is the date` | 604 800 000 → day and month; now 30 Nov 2026, then 12 Nov 2026 → "12 Nov"; 3 Jan 2026 → "3 Jan" |
| `an earlier year carries the year` | now 3 Jan 2026, then 20 Dec 2025 (14 days) → "20 Dec 2025" — fails a build comparing elapsed time to a year |

`DesignsPage.test.tsx` (`renderWithProviders(<DesignsPage …/>, { route: '/d', path: '/d' })`, the
directory from `auth.members`) — expected red: `Failed to resolve import "./DesignsPage"`:

| Test | Proves |
|---|---|
| `a first visit with no designs shows No designs yet and New design` | Paths row 1 |
| `lists each design in the server's order with its owner and last update` | two rows in the order served (not re-sorted); owner names; "5 min ago" under fake `Date` (`vi.useFakeTimers({ toFake: ['Date'] })`); `title` from `formatDateTime` |
| `each row links to its design` | `href="/d/<id>"` |
| `Load more appears while nextCursor is set and appends the next page` | second `GET` carries `cursor=c1`; three rows; button gone after a null cursor |
| `one press makes one design and opens it` | `POST` held: button disabled; a second click sends nothing (one `POST` recorded); release → `location().pathname` is `/d/<new id>` |
| `a failed create shows the problem and enables New design again` | 500 → banner with the detail, button enabled |

`DesignView.test.tsx` (`route: '/d/<id>', path: '/d/:documentId'`, wrapped in
`ClockContext.Provider value="24h"`) — expected red: `Failed to resolve import "./DesignView"`:

| Test | Proves |
|---|---|
| `shows the name as the title, the owner and the last update` | heading, "Grace Hopper", "3 h ago" with its `title` in 24-hour form |
| `shows an empty canvas area with no placeholder text` | region **Canvas**, `textContent` empty |
| `names an owner who joined after the directory loaded` | `auth.membersBy`: call 1 lacks the owner, call 2 has her → her name appears (issue 7's refresh) |
| `any 404 shows the one not-found message with a link to Designs` | a 404 whose detail is "No such design." and another whose detail is "anything": both render the fixed text, neither the detail; link to `/d` |
| `any other failure shows the problem, not the not-found message` | 500 → banner with its detail |

`DesignView.rename.test.tsx` (same render) — expected red: the same unresolved import:

| Test | Proves |
|---|---|
| `clicking the title opens the input with the name` | textbox **Design name** with the saved name |
| `Enter saves, and the title changes only when the response arrives` | `PATCH` held: no heading "Homepage", textbox `readOnly` with "Homepage"; release → heading "Homepage" |
| `blur saves` | one `PATCH` with the typed name |
| `Enter then blur sends one request` | exactly one `PATCH` recorded after the blur that follows |
| `Escape cancels and sends nothing` | heading back to the saved name; no `PATCH` after the input goes |
| `an unchanged name sends nothing` | Enter on the untouched text: no `PATCH`, input closes |
| `the typed text goes to the server as typed` | `"   "` and 101 × "a" are sent verbatim — fails any client-side check or trim |
| `a refused name keeps the input open with the error beneath and the saved name unchanged` | 400 `errors.name: ["A design needs a name."]`: textbox still holds `"   "` and is editable, the message shown; Escape → heading shows the saved name |
| `any other failure puts the old name back and shows the problem` | 500: heading shows the saved name; banner with the detail |

`App.designs.test.tsx` — through the real `App`, as `App.settings.test.tsx` does it (fresh modules
per test, `aReturningUser`-style Auth stubs, `renderWithProviders(<App />, { route })`). At red, `/d`
falls to `NotFound` and the sidebar has no **Designs**, so each fails at its first query:

| Test | Proves |
|---|---|
| `Designs sits in the sidebar below the direct messages and opens the list` | the link follows the DM section in document order; click → `/d`, heading **Designs**, still inside the shell (Sign out present) |
| `opens a design from the list inside the shell` | row click → `/d/<id>`, the title |
| `the list is refetched on return and shows a design made meanwhile` | `/d` (one row) → open it → back via **Designs**: list `GET` count +1 and the new row first |
| `the list and the open design refetch when the tab becomes visible` | `setPageAttention` hidden then visible on `/d` and on `/d/<id>`: a `GET` each, and a rename made meanwhile shows |
| `a workspace switch on a design goes to the new workspace's list, never to not-found` | on `/d/<id>`; `auth.switchWorkspace(pair(AWAY))`, AWAY's list stubbed, AWAY's `GET` of that id stubbed **404** (a wrong build would show not-found); `changeWorkspace(AWAY)` → `/d`, AWAY's row shown (the anchor), then: the not-found text absent and the detail `GET`s still exactly 1 |
| `a workspace switch on the list shows nothing from the old workspace` | AWAY's list held: Home's row gone while it loads; release → AWAY's row |
| `a signed-out deep link to a design is remembered` and `… returns to it from the callback` | mirror `App.settings.test.tsx:253-282` with `/d/<id>` |
| `a rename in flight lands on its own design and nowhere else` | on A, `PATCH` held; **Designs** → open B; release → B's heading unchanged, no banner; open A with its `GET` held → A shows the new name from cache |

`App.narrow.test.tsx` gains `picking Designs closes the drawer and opens the list`, beside
`picking a channel closes it…` (`:328`), with its helpers. Red: no **Designs** link.
`lib/config.test.ts` gains `CANVAS_URL falls back to the dev address` (`'http://localhost:8003'`).
Red: `undefined`.

## Task 5: The journey (RED)

**Files:** `tests/bdd/features/designs.feature`, `steps/test_design_steps.py` (create);
`pages/chat_page.py`, `tests/bdd/conftest.py` (modify)

```gherkin
@bdd
Feature: Designs

  A design is the canvas half of CollabHub. Anyone in a workspace can make one
  from the Designs page and anyone in it can open and rename it, so the name a
  design is given is the name everyone in the workspace sees.

  Background:
    Given Ada is signed in

  Scenario: Grace opens the design Ada created and renamed
    When Ada creates a new design
    Then Ada is looking at the design "Untitled design"
    When Ada renames the design to "Homepage"
    Then Ada is looking at the design "Homepage"
    When Grace opens "Homepage" from her Designs page
    Then Grace is looking at the design "Homepage"
```

- The last `Then` is Grace's own fetch from the server — a design only Ada's cache held fails it.
- New phrases (vocabulary §37, Task 10): `When Ada creates a new design`, `Then {Ada|Grace} is
  looking at the design "{name}"`, `When Ada renames the design to "{name}"`, `When Grace opens
  "{name}" from her Designs page`. Definitions in `test_design_steps.py`; `Given Ada is signed in`
  comes from `steps/conftest.py`.
- `ChatPage` gains `create_design()`, `rename_design(name)` (waits for the input to close),
  `open_design_from_list(name)` (`grace.open()` first is the step's job) and `has_design_title(name)`
  (retrying `expect(...).to_have_text`). Each opens the drawer first via `_ensure_drawer_open`.
  `data-testid`s, in `ChatPage` only: `designs-link`, `designs-page`, `new-design`, `design-row` (with
  `data-design-name`), `design-view`, `design-title`, `design-title-input`.
- `tests/bdd/conftest.py`: `stack_ready` adds `http://localhost:{BDD_CANVAS_PORT|8013}/health/ready`;
  a `canvas_dsn` fixture like `asset_dsn`; `CANVAS_TABLES = "document_members, documents"`;
  `reset_messaging` truncates it too, and its docstring says so.
- Red: cannot run before the code-writer. `uv run pytest tests/bdd --collect-only -q` collects it;
  `--generate-missing` prints nothing.

## Task 6: The Canvas service (GREEN)

**Files:** the file map's Task 6 rows. Copy Asset's `db.py`, `migrations.py`, `migrate.py`,
`alembic/env.py`, `alembic.ini` with names changed; `openapi.py` with placeholders for
`postgres_dsn`, `redis_cache_url`, `redis_realtime_url`, `auth_issuer`, `auth_jwks_url`.

```python
# 0001_documents.py — doc 03 §4, with D49's default and the CHECK.
op.create_table(
    "documents",
    sa.Column("id", UUID(as_uuid=True), primary_key=True),
    sa.Column("workspace_id", UUID(as_uuid=True), nullable=False),   # Auth's: no FK
    sa.Column("name", sa.Text(), nullable=False),
    sa.Column("owner_id", UUID(as_uuid=True), nullable=False),       # Auth's: no FK
    sa.Column("visibility", sa.Text(), nullable=False, server_default="workspace"),
    sa.Column("created_at", TIMESTAMPTZ, nullable=False, server_default=sa.func.now()),
    sa.Column("updated_at", TIMESTAMPTZ, nullable=False, server_default=sa.func.now()),
    sa.Column("deleted_at", TIMESTAMPTZ, nullable=True),
    sa.Column("version", sa.Integer(), nullable=False, server_default="0"),
    sa.CheckConstraint("visibility IN ('private', 'workspace')", name="ck_documents_visibility"),
)
op.create_index("ix_documents_workspace_updated", "documents",
    ["workspace_id", sa.text("updated_at DESC"), sa.text("id DESC")],
    postgresql_where=sa.text("deleted_at IS NULL"))
op.create_table(
    "document_members",
    sa.Column("document_id", UUID(as_uuid=True), sa.ForeignKey("documents.id"), nullable=False),
    sa.Column("user_id", UUID(as_uuid=True), nullable=False),        # Auth's: no FK
    sa.Column("role", sa.Text(), nullable=False, server_default="editor"),
    sa.PrimaryKeyConstraint("document_id", "user_id"),
)
```

- [ ] `rules.py` to Task 1's interface; `models.py` (`Document`, `DocumentMember`) matching the migration.
- [ ] `documents.py`: `create_document(session, principal) -> Document` (inserts the document with
  `visibility="workspace"` and the owner row in one transaction); `get_document(session,
  workspace_id, document_id) -> Document | None`; `documents_page(session, workspace_id, page) ->
  Page[Document]` (Decision 10); `rename_document(session, workspace_id, document_id, name) ->
  Document | None` — one `UPDATE documents SET name=:name, updated_at=now(), version=version+1
  WHERE id=… AND workspace_id=… AND deleted_at IS NULL RETURNING *`. The row lock is what serializes
  two renames; no read-then-write.
- [ ] `routers/documents.py`: prefix `/api/v1/documents`; `document_id: str` parsed by a helper that
  returns `None` on a malformed id (→ the same 404); `clean_name` runs before any SQL, so a refusal
  touches nothing; `PATCH` body model `RenameDocumentRequest {name: str}`; response
  `DocumentResponse` (camelCase `_Wire` as Asset's) with `my_role=rules.role_for(...)`; list
  dependency `Annotated[PageRequest, Depends(page_request_for(datetime.fromisoformat, uuid.UUID))]`.
- [ ] `main.py` to Asset's shape: `create_app(settings, *, key_source=None)`, lifespan disposing
  engine, Redis and the JWKS client, `install_cors/problem_handlers/security`, health unchanged,
  the router. Rewrite the scaffold docstring. `settings.py`: `cors_allowed_origins: list[str] = []`,
  `auth_internal_audience = "collabhub-internal"`. `pyproject.toml`: `alembic>=1.14`; `uv run`
  updates `uv.lock`.
- [ ] Tasks 1–2 pass: `uv run pytest src/services/canvas`. Leave uncommitted.

## Task 7: Compose, the test stack and the chart (GREEN)

- [ ] `docker/canvas/entrypoint.sh` — Asset's, running `python -m canvas.migrate`; the Dockerfile
  copies it and sets `ENTRYPOINT` as `docker/asset/Dockerfile:35-42` does.
- [ ] `docker-compose.yml` canvas: `CORS_ALLOWED_ORIGINS: ${CORS_ALLOWED_ORIGINS}` (the dev SPA is
  another origin).
- [ ] `docker-compose.test.yml`: move `canvas` into the published section —
  `AUTH_ISSUER: http://localhost:${BDD_AUTH_PORT:-8011}`, `CORS_ALLOWED_ORIGINS:
  '["http://localhost:${BDD_FRONTEND_PORT:-5183}"]'`, `ports: !override ["${BDD_CANVAS_PORT:-8013}:8000"]`;
  frontend `VITE_CANVAS_URL: http://localhost:${BDD_CANVAS_PORT:-8013}`; header: eight ports, and why
  Canvas is one (the browser calls it). `.env.example`: `BDD_CANVAS_PORT=8013` after `BDD_ASSET_PORT`.
- [ ] Chart: `templates/canvas/migrate-job.yaml` from Asset's, `args: ["python", "-m",
  "canvas.migrate"]`; `values.yaml` canvas env `RUN_MIGRATIONS: "false"` with Asset's comment;
  `ingress.yaml` a Canvas block with `range list "/api/v1/documents"`, and the header comment's
  "Canvas has no public API yet" replaced (REST only; `/canvas/socket.io` comes with real-time).
- [ ] Task 3 passes. Leave uncommitted.

## Task 8: The SPA's contract (GREEN)

- [ ] `uv run python -m canvas.openapi > src/frontend/openapi/canvas.json`; `generate:api` gains
  `&& openapi-typescript openapi/canvas.json -o src/types/canvas.ts`; run it.
- [ ] `lib/config.ts` `CANVAS_URL` with a doc comment like `ASSET_URL`'s; `lib/api/canvas.ts` to
  Task 4's interface with `openapi-fetch`, as `lib/api/asset.ts`.
- [ ] `npm --prefix src/frontend run typecheck` clean. Leave uncommitted.

## Task 9: The SPA (GREEN)

- [ ] `relativeTime.ts` (Decision 16).
- [ ] `useDesigns.ts`: `designKeys.list(workspaceId)` → `['designs', workspaceId]`,
  `designKeys.detail(workspaceId, id)` → `['design', workspaceId, id]` (workspace second, as
  `channelKeys`). `useDesignList` is a `useInfiniteQuery` over `listDesigns`, default `staleTime` 0
  and default `refetchOnWindowFocus`: TanStack listens for `visibilitychange` on `window`
  (`query-core/build/modern/focusManager.js:9-15`) and refetches a stale query on it and on mount
  (`queryObserver.js:447-453`); `main.tsx` sets no override (checked). `useDesign` the same for one.
  `useCreateDesign` seeds the detail cache from the 201 and invalidates the list.
  `useRenameDesign`'s variables carry `{workspaceId, documentId, name}`, and its cache writes
  (`setQueryData` on that detail key, invalidate that workspace's list) go in the **`useMutation`
  options**, not `mutate(…, {onSuccess})`: per-call callbacks are dropped once the observer has no
  listeners (`query-core/build/modern/mutationObserver.js:77`), and Paths' "rename in flight, then
  navigate away" needs the write to land.
- [ ] `DesignsPage.tsx`, `DesignView.tsx` (and a title component if wanted) to Task 4's queries; the
  owner through `useWorkspaceMembers(...).nameFor`; the time through `relativeTime(iso, new Date())`
  with `title={formatDateTime(iso, useClock())}`; any 404 → the fixed message (Req 8), anything else
  → `ProblemBanner`; the field error from `ProblemError.fieldError('name')` beneath the input
  (`aria-describedby`); Decision 19's workspace guard.
- [ ] `App.tsx`: `/d` and `/d/:documentId` inside `Protected`, as `SettingsRoute`; render
  `<DesignView key={documentId} …/>` so an open editor never carries from one design to another.
- [ ] `ChatLayout.tsx`: a `Link` **Designs** to `/d` inside the `<nav>`, after `DirectMessageList`,
  `onClick={closeDrawer}`.
- [ ] `data-testid`s exactly as Task 5 lists them, and no others.
- [ ] Task 4 passes; typecheck clean. Leave uncommitted.

## Task 10: The record

- [ ] Register: **D49**, 🟢, Canvas table — "Until sharing is built, every design is
  `workspace`-visible and any member may open and rename it; a rename is last-write-wins (no
  `version` check, an exception to Conventions §3)". Built against it: `canvas.rules.role_for`,
  `rename_document`, the `visibility` default. D23's row: Canvas generated too.
- [ ] Conventions §3, *Optimistic concurrency*: one line naming the D49 exception.
- [ ] Doc 03 §3.1: a *Built* column — the four routes built; snapshot, members, delete, export and
  the internal routes not yet; the `PATCH` body is `{name}` only. §4: the CHECK, the `'workspace'`
  default under D49, `version` incremented and not checked.
- [ ] Doc 06 §3: `/features/canvas` exists with `/d` and `/d/:documentId`; fix the 2026-08-16
  paragraph saying it does not.
- [ ] `README.md`: Canvas's status row (`:70`); "eight ports"; Canvas **8013** in the table; the
  paragraph after it. `src/frontend/README.md`: canvas is no longer "later" (`:22`); `VITE_CANVAS_URL`
  under Configuration.
- [ ] Vocabulary §37: the four phrases of Task 5, one journey (issue gh-12).
- [ ] Sweep: `grep -rn "scaffold\|no public API\|seven" src/services/canvas charts/collabhub
  docker-compose*.yml README.md docs/design` and fix what describes the old state.

## Task 11: Verification

- [ ] `scripts/test.sh lint unit integration`, then `scripts/test.sh e2e` — Canvas's Python and SQL
  changed, and the journey is new and every scenario now waits on Canvas. Each layer once; `-- -k
  designs` only to iterate if the journey fails. Counts at or above the baseline.
- [ ] `python3 .claude/hooks/checks/conventions.py $(git diff --name-only HEAD)` and
  `.claude/hooks/security.sh`.
- [ ] **First real run** on the Compose stack (`docker compose up -d --build`): create, rename, a
  blank rename, a made-up UUID v7 under `/d/`, a workspace switch on a design, two browsers renaming
  one design. Fix what it finds with a test, and record it below.
- [ ] Fill in *Found while building*. Leave the worktree dirty and report.

## Found while building

- **`rename_document` stamps `updated_at` with `clock_timestamp()`, not `now()`** (plan Task 6 said
  `now()`). `now()` is the transaction's start, so a rename that waited on the row lock could be stamped
  earlier than the one it followed. Pinned by `test_any_member_renames_and_it_moves_to_the_top` (later
  than before) and `test_concurrent_renames…`; no test separates the two clocks.
- **`createDesign` in `lib/api/canvas.ts` fails on `data === undefined`, not `error !== undefined`**:
  `POST /documents` declares no error response (no input to refuse), so `openapi-typescript` types
  `error` as `never`. No test; `tsc` is the check.
- **Plan review finding 4 (a create in flight across a workspace switch) is guarded**:
  `DesignsPage` navigates only if the workspace is still the one the press started in (the rule
  `DirectMessageList` uses). No test pins it.
- **Plan review finding 3** read as the plan said: `tsc` was red until Task 9, and clean after.
- **Doc 06's D48 paragraph** names the Designs link and the two new shell screens (finding 5).
- **No bug found by a first real run** — the by-hand run on Compose was not done (left for the human);
  the journey ran green first time through `scripts/test.sh e2e`.
- **`DesignTitle.tsx`** is the title component the file map allowed ("any title component").

## Not in this plan

- Live updates of names or the list; Yjs; any socket (issue *Not in this issue*).
- The Designs pages at phone width beyond the drawer closing (`phone_layout.feature`'s "every
  screen" list is unchanged).
- Sorting, filtering, search, thumbnails, delete, sharing.

## Left for the human

- `CLAUDE.md`'s Testing section says "seven ports" and lists them without Canvas 8013 (Corrections 2).

## Self-review

- **Requirements:** Req 1 → Tasks 2, 4 (one per press), 5, 6, 9 · Req 2 → 1, 2 · Req 3 → 2, 4, 9 ·
  Req 4 → 4 · Req 5 → 4 · Req 6 → 2, 4, 5 · Req 7 → 2, 4 · Req 8 → 2, 4 · Req 9 → 4 · Req 10 → 1, 3,
  5, 7, 8.
- **Where the rules meet:** rename/list → `test_any_member_renames_and_it_moves_to_the_top`; two
  renames → `test_the_later_rename_stands…`, `test_concurrent_renames…`; refused/saved →
  `test_a_refused_name_changes_nothing`, `a refused name keeps the input open…`; create/list →
  `one press makes one design and opens it`, `the list is refetched on return…`; not-found/switch →
  `a workspace switch on a design goes to the new workspace's list…`.
- **Paths:** each row of the issue's table is one `App.designs.test.tsx` or `DesignsPage`/`DesignView`
  test above, driven through the real `App` where a route, a mount or the session changes.
- **Names:** `DocumentResponse`/`DocumentPage` on the wire, `Design` in the SPA; `{document_id}` in
  every path; `designKeys` workspace second.
- **Known ripple:** `config.test.ts` and `App.narrow.test.tsx` change in Task 4 (RED); `tests/bdd/conftest.py`
  in Task 5 — no GREEN task writes a test.
