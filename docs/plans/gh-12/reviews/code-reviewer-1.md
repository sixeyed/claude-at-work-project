# Code review — gh-12, round 1: approved

Approved. The build does what the plan says, task by task. Every check I ran is green: Vitest
707, typecheck, lint, build, Canvas unit and chart 22, Canvas integration 20, ruff, conventions. The
committed report shows lint, unit, integration and e2e passed, and the designs journey passed. Two
mutants survived, and the probes behind them found one small wrong cache write. That and a stale
doc line are minor findings, left for the human.

## Expectations

*Written from the issue, the plan, the red report, the approved tests, the three earlier reviews and
`App.tsx` as it was before the writer (`6857d52`), with the green report and the writer's production
files unopened. Disclosure: the plan file I read already held the writer's *Found while building*
(seven bullets: `clock_timestamp()`, `createDesign`'s `data === undefined`, the create/switch guard,
`DesignTitle.tsx`, no first real run). I read it with the plan; nothing below rests on it except
where it says so.*

### Task 6 — Canvas service
- **Not pinned by a test:** the partial index `(workspace_id, updated_at DESC, id DESC) WHERE
  deleted_at IS NULL`; `server_default 'workspace'` (the insert sets it explicitly, so a wrong
  default passes); `deleted_at IS NULL` on every read *and* the `UPDATE` (nothing deletes, so CH009
  is reading only); lifespan disposing engine, Redis, JWKS; the rewritten scaffold docstring;
  `auth_internal_audience`; `alembic` in `pyproject.toml` and `uv.lock`; the openapi placeholders.
- **Takes for granted:** `shared.pagination.page_request_for` decodes a two-part cursor and
  `build_page` encodes `(updated_at.isoformat(), str(id))` so `fromisoformat` round-trips a
  tz-aware value (micro-seconds kept); the ORM inserts `documents` before `document_members` in one
  flush (FK); `principal.user_id` / `workspace_id` are `UUID`s comparable to `owner_id` in
  `role_for`; `install_problem_handlers` turns a body validation error into 400 with `errors.name`.
- **Could go wrong:** the cursor predicate flipped (`>`) or on `updated_at` only (tests catch);
  `now()` vs `clock_timestamp()` in a rename (writer chose the latter — check the create too: two
  creates in one request? no); a read-then-write rename (lost update; concurrent test catches a
  409, maybe not a lost write); `role_for` given a string vs UUID → always "editor" for the owner on
  GET (the create test pins "owner" on POST only — check GET path's types); a malformed id parsed
  by FastAPI as `uuid.UUID` → 422/400, not 404 (test pins).
- **Wrong build a writer might make:** `document_id: uuid.UUID` path type; `clean_name` after
  the `UPDATE`; sort ascending. All caught by integration tests.
- **Record:** doc 03 §3.1 *Built* column, §4 CHECK/default/version; conventions §3 one line on D49.

### Task 7 — Compose, test stack, chart
- **Not pinned:** `docker/canvas/entrypoint.sh` gated on `RUN_MIGRATIONS` and `exec`ing the
  server; the Dockerfile `COPY`+`ENTRYPOINT` as Asset's; dev `docker-compose.yml`
  `CORS_ALLOWED_ORIGINS`; test stack `AUTH_ISSUER`, CORS, port, `VITE_CANVAS_URL`; the compose header
  "eight ports"; `.env.example` `BDD_CANVAS_PORT`; the ingress header comment. Only the journey
  (via `scripts/test.sh e2e`) proves the test-stack wiring.
- **Takes for granted:** the Dockerfile's `CMD` is what the entrypoint `exec "$@"`s; the test
  stack's issuer is `localhost:8011`.
- **Wrong build:** entrypoint without `exec` (signals lost); `RUN_MIGRATIONS` defaulting to false in
  Compose (journey would fail — no tables).

### Task 8 — the SPA contract
- **Not pinned:** `generate:api` includes canvas; `canvas.json` regenerated from the code as it is
  now (stale JSON would still typecheck if shapes match); `CANVAS_URL` doc comment; `lib/api/canvas.ts`
  throws `ProblemError` for each non-2xx with the body's status (the 404 branch depends on it).
- **Takes for granted:** `problemFromBody` keeps `status` so `DesignView` can tell 404.

### Task 9 — the SPA
- **Not pinned / to read:**
  - **Retry on a 404.** TanStack's default `retry: 3` with backoff. If the app's `QueryClient` (or
    `useDesign`) doesn't stop retrying a 404, a real user waits ~7 s of "Loading…" before Req 8's
    message — the test `QueryClient` sets `retry: false`, so no test sees it. Check `main.tsx` and
    the existing `ChannelView` 404 path for the idiom.
  - Escape's cancel guard against the unmount-blur in a real browser (jsdom fires none — the test
    reviewer's note). Needs a ref/flag, not just closing the editor.
  - `useCreateDesign` seeds the detail cache and invalidates the list; the navigation guarded by the
    workspace the press started in (plan-review finding 4).
  - `useRenameDesign`'s writes in `useMutation` options, keyed by the **variables'** workspace and
    id, not by a closure over current props.
  - `data-testid`s exactly the Task 5 list, no others; the Designs link `onClick={closeDrawer}`.
  - Field error tied with `aria-describedby`; the error cleared on Escape and on a new attempt.
  - The banner from "any other failure" cleared on the next save/edit? (the plan is silent).
- **Takes for granted:**
  - `session.changeWorkspace` updates `accessToken` and `activeWorkspaceId` in one store write, so
    `DesignView` never renders a frame with the new token and the old workspace (a query enabled
    then fetches the old id under the new token under the *old* key).
  - A signed-in session always has `activeWorkspaceId` non-null — `DesignView` remembering a `null`
    first value would then navigate away from every design once it became set.
  - `useInfiniteQuery`'s `getNextPageParam` returning `null` means no next page (TanStack treats
    `null` and `undefined` alike — check the installed source).
  - `<DesignView key={documentId}>` remounts per design, so the remembered workspace and the editor
    reset per design.
- **Could go wrong:** too little — a rename response dropped when the view unmounts (pinned); a
  list from the old workspace shown under the new while it loads (pinned: no `placeholderData`);
  too much — a second POST (pinned); a blur after Enter sending twice (pinned); a 404 retried
  (unpinned); Escape-then-unmount saving in a real browser (unpinned); a stale banner surviving.
- **Plausible wrong build** and its test: optimistic title (pinned); client trim (pinned);
  `keepPreviousData` (pinned); per-call `mutate` callbacks (pinned); retry on 404 (no test);
  Escape without a flag (no test); create navigation unguarded across a switch (no test).

### Task 10 — the record
- Register: **D49** 🟢 with the text Task 10 gives and *built against* (`role_for`,
  `rename_document`, `visibility` default); D23's row names Canvas as generated.
- Conventions §3: one line naming the D49 exception to optimistic concurrency.
- Doc 03 §3.1 *Built* column (four built; snapshot, members, delete, export, internal not yet;
  PATCH `{name}` only); §4 CHECK, `'workspace'` default, `version` incremented-not-checked.
- Doc 06 §3: `features/canvas` and `/d`, `/d/:documentId`; the 2026-08-16 paragraph fixed; the D48
  paragraph names the Designs link and the two shell screens.
- `README.md`: Canvas row not "scaffold"; eight ports; 8013 row; the paragraph after.
  `src/frontend/README.md`: canvas not "later"; `VITE_CANVAS_URL`.
- Vocabulary §37: four phrases. Sweep for "scaffold", "no public API", "seven".

### Task 11 — verification
`docs/test-report.md` at this tree's revision `-dirty`: lint, unit, integration and e2e passed, the
journey `test_grace_opens_the_design_ada_created_and_renamed` among the passed in
`build/test-results/e2e.xml`.

## What ran

- `npm --prefix src/frontend test`: 68 files, **707 passed**.
- `npm --prefix src/frontend run typecheck` and `run lint`: clean. `run build`: built (423 kB JS).
- `uv run pytest src/services/canvas/tests/unit src/services/testkit/tests/unit/test_canvas_chart.py`:
  **22 passed**. `uv run pytest src/services/canvas/tests/integration`: **20 passed** (Docker was up).
- `uv run ruff check src/services/canvas`: all checks passed. `conventions.py` over the 12 new or
  changed Canvas Python files printed nothing.
- **Evidence for `scripts/test.sh`:** `docs/test-report.md` is at `6857d520d620-dirty`. That is the
  test-reviewer's commit plus the writer's uncommitted work, which the runner then committed as
  `508125b`. It shows lint ✅, unit 2206, integration 653 and end-to-end 28, all passed, and
  *Designs 1 of 1*. These match *What ran*. `build/test-results/e2e.xml` has `tests="28"
  failures="0" errors="0"` and the testcase `test_design_steps.test_grace_opens_the_design_ada_created_and_renamed`.
- `git diff --stat 6857d52 HEAD` lists 49 files. No test, helper or fixture is among them, and every
  file is in the plan's file map or the report. `git status --short` shows only this review.
- I couldn't regenerate `canvas.json` to diff it (the shell refused the pipe). It holds every
  `DocumentResponse` and `DocumentPage` field, and `tsc` plus the unit openapi test pass against it.
- **Mutants and probes** (SPA sketch, then a Canvas service sketch, each reverted before the next):
  1. `DesignView.tsx`: the query left enabled after a switch (`useDesign(..., true)`). **Caught**:
     `App.designs` *on a design goes to the new workspace's list, never to not-found*.
  2. `DesignsPage.tsx`: the create navigates whatever the workspace (guard removed). **Survived**:
     `DesignsPage` and `App.designs`, 17/17. **Probe** in the copy of `App.designs`: press New
     design with the POST held, `changeWorkspace(AWAY)`, wait for Away's list, release, then assert
     the path is `/d` and the not-found text is absent. It fails on the mutant (`/d/…a1`) and passes
     on the real code. A positive case (no switch → `/d/<id>`) passes.
  3. `DesignTitle.tsx`: Escape closes without clearing `open`. **Survived**: rename tests, 11/11
     (jsdom fires no blur on unmount). See *Unpinned*.
  4. **Probe** of the create's cache write across a switch, with the same setup as 2 and the real
     code. It asserts the 201 is cached under Home's key and not Away's. **Failed**: `{home: false,
     away: true}`. See Finding 1.
  5. `documents.get_document`: no `workspace_id` filter. **Caught**:
     `test_missing_and_other_workspace_are_the_same_404` (`200 == 404`).
  6. `documents.documents_page`: no `deleted_at` filter. **Survived**: integration, 20/20 (nothing
     deletes yet). See *Unpinned*.
- `.claude/delivery/sketch.sh clean` run.

## Conformance

| Plan task or decision | Code | Outcome |
|---|---|---|
| D8 routes, one `DocumentResponse` | `routers/documents.py` 4 routes, `DocumentResponse` 6 fields, camelCase `_Wire` | as planned |
| D9 `version` incremented, not returned or checked | `rename_document` `version + 1`, absent from response | as planned |
| D10 sort and cursor | `ORDER BY updated_at DESC, id DESC`, `tuple_ <`, `page_request_for(fromisoformat, UUID)` | as planned |
| D11 CHECK, default `workspace`, explicit insert | migration `0001`, `models.py`, `create_document(visibility=WORKSPACE)` | as planned |
| D12 `role_for` | `rules.role_for` | as planned |
| D13 malformed id → 404 | `_parse_id` → `None` → `_not_found()` on GET and PATCH | as planned |
| D14 exact compare | `draft === design.name` | as planned |
| D15 `readOnly` in flight, blur ignored | `readOnly={rename.isPending}`, `saving` ref | as planned |
| D16 relative time | `relativeTime.ts`: floor, future → "just now", local year, own month table | as planned |
| D17 empty text; D18 banner | `DesignsPage` | as planned |
| D19 switch guard | `DesignView` `useState(workspaceId)`, query disabled, `<Navigate to="/d" replace>` | as planned |
| D20 drawer closes | `NavLink … onClick={closeDrawer}` after `DirectMessageList` | as planned |
| T6 migration, models, db, migrate, alembic, main lifespan, settings, `alembic` dep | present. The lifespan disposes the JWKS client, engine and Redis | as planned |
| T6 `rename_document` `updated_at=now()` | `clock_timestamp()` | departed, recorded with a sound reason |
| T7 entrypoint, Dockerfile, compose, test stack, `.env.example`, chart Job, values, ingress | all present. The entrypoint `exec "$@"`s and is gated on `RUN_MIGRATIONS:-true` | as planned |
| T8 `canvas.json`, `generate:api`, `CANVAS_URL`, `lib/api/canvas.ts` | present. `createDesign` tests `data === undefined` | departed, recorded |
| T9 keys, queries, mutations in options, `key={documentId}`, testids | present. Rename writes are keyed by its variables. The testids are exactly Task 5's | as planned |
| T10 register D49 and D23, conventions §3, doc 03 §3.1 and §4, doc 06 §3 and its D48 paragraph, READMEs, vocabulary §37 | all present, and each matches the code | as planned, except the sweep (Finding 2) |
| T11 first real run by hand | not done | departed, recorded and left for the human |

## Findings

### 1. A create released after a workspace switch caches its design under the new workspace — minor
**Where:** `src/frontend/src/features/canvas/useDesigns.ts:65-74` · **Checked:** probe 4 above;
`query-core/build/modern/mutationObserver.js:22-36` (`setOptions` re-applies the observer's current
options to a pending mutation).
`useCreateDesign`'s `onSuccess` closes over the hook's `workspaceId`. A switch while the POST is out
re-renders `DesignsPage`, and TanStack hands the new options, with Away's id, to the pending mutation.
The 201 for a Home design is then written to `['design', AWAY, id]`, and Away's list is invalidated
in place of Home's. The navigation guard does stop the user landing there (probe 2 passes), so
nothing shows today. Only someone who reaches `/d/<id>` in Away within `gcTime` would see Home's
design for a moment before the refetch 404s. Still, it breaks D24's rule that a key's workspace says
whose data it holds. `useRenameDesign` already avoids this by carrying `workspaceId` in its
variables. The fix is the same: pass it as the mutation's variable.

### 2. Doc 06 §7 still says "Canvas is scaffold" — minor
**Where:** `docs/design/06-frontend-spa.md:545-546` · **Checked:** Grep for `scaffold` over the
sweep's paths.
The *Offline / reconnect* note ends "Yjs reconciliation is Canvas's, and Canvas is scaffold". Canvas
now has a REST half. Yjs reconciliation is still unbuilt, which is the point the note makes, so
"…and Canvas has no real-time side yet" would be accurate. The plan's sweep covered `docs/design`
and missed this line.

## Unpinned

- **The create's navigation guard** (mutant 2 survived). The probe shows the real code stays on `/d`
  after a switch mid-create, and opens the design when there is no switch. No approved test holds this.
- **Escape against a browser's unmount blur** (mutant 3 survived). `cancel()` clears the `open` ref
  before the input unmounts, so `save()` returns early whatever blur follows. React also delegates
  `focusout` at the root, which a detached input can't reach. A jsdom probe can't tell the two
  builds apart, because React drops the event in both. Only reading and the journey protect it.
- **`deleted_at IS NULL`** (mutant 6 survived). Nothing deletes yet. By reading, all three queries
  filter on it in the real code (`get_document`, `documents_page`, `rename_document`).
- **`clock_timestamp()` vs `now()`**. As the writer says, no test separates the two.
- **404 not retried**. `main.tsx`'s `retry` stops on a 4xx, so Req 8's message shows at once in the
  real app. The test client has `retry: false`, so no test would notice a change there.
- **The partial index, entrypoint and Dockerfile, and the migrate Job**. The first is proven by
  reading the migration, the second and third by the journey, the last by the chart unit test and
  the acceptance deploy.

## Left for the human

- Finding 1: pass `workspaceId` into `useCreateDesign`'s `mutate`, as rename does, and key the
  `onSuccess` writes on it.
- Finding 2: one line in doc 06 §7.
- **Pre-existing, not this slice:** `README.md:24` and `:72-73` still call Asset "scaffold, no
  models, migrations, routes", which hasn't been true for some time.
- **`uv.lock` `revision = 3` → `5`**: the writer's uv wrote a newer lockfile format. *Unverified*
  whether an older uv on a developer machine or in an image build still reads it. Worth a look
  before merging.
- **The first real run** the plan's Task 11 asks for was not done. Do it on Compose: create, a blank
  rename, a made-up UUID v7, a switch on a design, two browsers renaming one design.
- `CLAUDE.md`'s "seven ports" (plan Corrections 2).
- The **assumed** decisions 12–20 in the plan, which the plan-reviewer listed.

## Checked and sound

- Tenancy: `workspace_id` comes only from `principal`, every query filters on it (mutant 5 caught),
  404 never 403, `require_user` on all four routes, no internal route, `/canvas` unrouted.
- Name rule before any SQL. `errors.name` comes from `exc.message` and never from exception text
  (CH007). Problem Details through `install_problem_handlers`.
- Last write wins as one `UPDATE … RETURNING` with no read before it. The concurrent test passes.
- `create_document` flushes the document before the member row and commits once.
- Settings: `cors_allowed_origins` and `auth_internal_audience`. The openapi placeholders. The
  `# noqa: T201` is the same as Asset's and Messaging's and gives its reason.
- SPA: no server state in Zustand. Keys carry the workspace second. No `placeholderData`, so no
  old-workspace list flashes (the test pins this). Rename writes sit in the `useMutation` options,
  keyed by its variables. `getNextPageParam` returns `null` for no next page.
  `<DesignView key={documentId}>`. `changeWorkspace` writes the token and the workspace in one store
  update (`session.ts:118-121`).
- Mutants caught: 1 (switch guard), 5 (workspace filter). The test-reviewer's frontend mutants
  (in-flight guard, trimmed compare, per-call callbacks, no `refetchOnWindowFocus`, not disabled,
  year before age) were run against its own sketch. These code paths match what those tests hold.
- The record: D49 and D23, conventions §3, doc 03 §3.1 and §4, doc 06 §3 and its D48 paragraph,
  both READMEs, vocabulary §37. Each says what the code does.
- Plan-review findings 3–5 and the test-review notes are answered: no second **Designs** link on an
  open design, the owner in its own `<span>`, and the field error tied by `aria-describedby`.
