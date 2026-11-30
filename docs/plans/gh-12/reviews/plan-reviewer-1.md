# Plan review — gh-12, round 1: approved

Approved. Every requirement, *Decided already* item, Path row and Record item has a task and
a named test with a credible expected red. Both conflicts in the issue (D48 already taken;
last write wins against conventions §3) are settled in decision rows or corrections and
recorded in Task 10. The library behaviour the plan relies on matches the installed TanStack
Query 5.101.4. The five findings are all minor, and they go to the test and code pairs below.

## Expectations

Written from the issue, doc 03 §3.1/§4, doc 06 §3 and *Workspace switching*, conventions
§3–§5, the register and the code, before reading the plan. *Disclosure:* one repo-wide Grep
for `D49|D50` (checking the next free register number) printed nine lines of the plan. They
showed that it renumbers D48 → D49 and runs rename "no version check". Both items below
were already on my list from the register and conventions §3 before that Grep ran.

### Decisions any plan must make
1. **Register number.** The issue says "D48 (new)", but D48 is already taken: the
   responsive layout, gh-9, 🟢. What number does the interim workspace-visibility rule get,
   and is that a *Correction to the issue*?
2. **`version` and "last write wins".** Conventions §3 says updatable rows carry `version`,
   and that an update checks it and returns 409. Messaging's edit does exactly that
   (`expected_version`). The issue says last write wins and both renames get 200 (Decided 4).
   Is `version` created (doc 03 §4 has it), incremented, returned? And where is the exception
   to §3 recorded: conventions, doc 03, register?
3. **`myRole`** for a caller with no `document_members` row (everyone but the owner): null,
   absent, or a derived role ("editor" under the interim rule)?
4. **Create's body.** Does `POST /documents` accept a name, or only make "Untitled design"?
   If it accepts one, is the name rule applied on create too?
5. **"Unchanged name sends nothing".** Is it compared before or after trimming
   ("Homepage␠" vs "Homepage")? The SPA "does not check the name itself" (Req 7). Is the trim
   a check?
6. **Trimming.** Which whitespace does the server trim (Python `str.strip()` strips more than
   JS `trim()`)? Is the stored name the trimmed one?
7. **Relative time.** Are days counted in 24 h periods or calendar days? Is "the current
   year" the viewer's local year? What does a future `updatedAt` (clock skew) show? Is the
   day zero-padded ("5 Nov" or "05 Nov")? Is the month spelling pinned? `Intl` with
   `en-GB` prints "Sept" in current ICU. Is the format computed against a ticking clock or
   only at render?
8. **Workspace switch timing.** Does the navigation to `/d` happen at the click, before the
   new token exists (so the old workspace's list could show), or on the session's workspace
   change (so a design fetch under the new token could start first)? What makes "before any
   fetch … can render a not-found" true?
9. **Malformed id** (`/d/not-a-uuid`). Is it a 400 from FastAPI's path validation or the
   same 404? And does the SPA show the not-found message for it?
10. **The failed-rename path (Req 7, second half).** Does the input close? Is "the old name
    back" the input's value or the title?
11. **The 404's `detail`.** Is it one string for both cases, asserted in the tests?
12. **Soft delete.** `documents.deleted_at` exists. Do reads filter it (CH009), even though
    nothing deletes yet?
13. **Infinite list refetch.** Does a mount or focus refetch every loaded page, or reset to
    page 1? "Refetched from the start" admits either.

### Conflicts
- Req 6 / Decided 4 (last write wins, both 200) against conventions §3 (version check, 409)
  and Messaging's practice.
- Decided 3 / Record ("D48") against the register (D48 taken).
- Decided 2 (doc 03 §4 tables) against doc 03 §4's `visibility DEFAULT 'private'`. Does the
  column default change, or does the insert set `workspace`?
- Doc 03 §3.1 says PATCH needs "doc editor", GET "doc viewer" and the list "documents the
  user can access". D48 (the issue's numbering) makes every workspace member an editor.
  What does the rename's authorization check read?
- Req 10 says the test stack publishes Canvas "with its CORS origin". It also needs
  `AUTH_ISSUER` (Asset's test override sets it), or every token fails `iss`. The dev
  `docker-compose.yml` gives Canvas no `CORS_ALLOWED_ORIGINS`, so the dev SPA on :5173
  can't call :8003.

### Tests that must exist
- Name rule (unit): trim, 0, 1, 100, 101 code points, an emoji (1 code point, 2 UTF-16
  units), internal whitespace kept, whitespace-only refused.
- Relative time (Vitest): each boundary on both sides — 59.999 s / 60 s, 59 min / 60 min,
  23 h / 24 h, 6 d / 7 d, 31 Dec / 1 Jan of the year, with an injected `now`.
- Title edit: Enter, blur, Escape (no save, including the blur after Escape), unchanged
  sends nothing (a guard with its positive), Enter then blur saves once, refused keeps the
  text and shows `errors.name`, failed restores and shows the banner, no optimistic title
  (asserted while the PATCH is held).
- One press, one design: a second click while the POST is held makes no second POST, and a
  click after it settles does.
- Workspace switch: on `/d/:id` lands on `/d` with the new list, and the not-found is never
  rendered (with a held fetch).
- Integration: each route; the cursor across pages with tied `updated_at` (two candidates
  per tie, straddling the page boundary); rename to the top; last write wins; 404 for
  another workspace and for a missing id, with the `detail` asserted equal; a refused rename
  leaves `name` and `updated_at` untouched; `owner` row written on create; `workspace_id`
  from the claim, not the body.
- BDD: Ada creates and renames; Grace (a second context) opens it from her Designs page and
  sees the new name. That is server state.
- Ripple tests: config's `CANVAS_URL` fallback and empty string; the migration runs from a
  fresh database.

### Risks
- **Deps and lockfile.** Canvas's `pyproject.toml` has no `alembic`, so `uv.lock` changes.
  Which stage writes it, given the test-writer's fixtures import `canvas.migrations`?
- **The Dockerfile** has no entrypoint. `RUN_MIGRATIONS: "false"` and a migrate Job are
  needed in the chart, and `values.yaml` canvas env.
- **The test harness:** `stack_ready` and a canvas DSN for truncation in `tests/bdd/conftest.py`;
  `generate:api` and `src/frontend/openapi/canvas.json`; MSW stubs in `test/api.ts`.
- **A rename response after navigation away or a workspace switch** must land only in that
  design's cache key, which includes the workspace.
- **Escape unmounting the input fires blur**, which would save.
- **The `Intl` month abbreviation** depends on the ICU version.
- **README "seven ports"**: README line 171, and line 207 "Canvas … not published",
  line 70 "*scaffold*". `CLAUDE.md` says seven ports too, and is not a delivery's to edit.
- **Tied `updated_at` in tests** needs explicit timestamps. `now()` is per-transaction.

## Coverage

| Issue item or expectation | Plan | Outcome |
|---|---|---|
| Req 1 create: "Untitled design", `owner` row, opens `/d/:newId`, one press one design | Dec 8; T2 `test_create_makes…`; T4 `one press makes one design…` (POST held, second click, navigation) | covered |
| Req 2 name rule: trim, 1–100 code points, inner whitespace, not unique | T1 rules tests (0/1/100/101, emoji ×100/×101, trim before count); T2 `two_creates`, stored trimmed | covered |
| Req 3 list: `/d`, sidebar below DMs, newest `updatedAt`, cursor 50/200, Load more, row content | Dec 10; T2 order, tie cursor, wrong-shape cursor; T4 DesignsPage, App sidebar order | covered (default and max are the shared dependency's, proven there) |
| Req 4 relative-time strings and hover | Dec 16; T4 `relativeTime.test.ts` both sides of every boundary; `title` = `formatDateTime` | covered — see findings 1 and 2 |
| Req 5 open: title, owner, update, empty canvas | T4 DesignView tests | covered |
| Req 6 rename: click → input, Enter/blur/Escape/unchanged, not optimistic, `updatedAt`, LWW both 200 | Dec 4, 9, 14, 15; T2 to-the-top, sequential both orders, concurrent; T4 rename tests | covered |
| Req 7 refused / other failure | T2 `refused_name_changes_nothing` (name, `updated_at`, `version`); T4 refused and failed | covered |
| Req 8 one 404, one message, link back | Dec 7, 13; T2 identical bodies for missing, other workspace and malformed; T4 any 404 → fixed text | covered |
| Req 9 workspace switch → `/d` | Dec 19; T4 App test with AWAY's GET stubbed 404 and the detail-GET count pinned | covered (stricter than the issue) |
| Req 10 Canvas like Asset: Alembic, entrypoint, Job, `install_*`, openapi, Ingress, `CANVAS_URL`, test stack, harness | T1 wiring; T3 chart; T5 conftest; T6–T8; the entrypoint proven by the journey (declared) | covered |
| Where the rules meet ×5 | Self-review maps each to a test | covered |
| Paths table, 7 rows | T4 DesignsPage/DesignView/App tests, one per row | covered |
| What this assumes ×3 | Dec 10; T9 cites `focusManager.js` and `queryObserver.js` | covered — verified, see *Checked and sound* |
| Decided 1–6 | Decisions 1–5; nearest 🔴s named and not built on | covered |
| Tests: unit, integration, one BDD | T1, T2, T4, T5 | covered |
| Record: doc 03, doc 06, register, READMEs | T10 (also conventions §3, D23, vocabulary) | covered — see finding 5 |
| Not in this issue | *Not in this plan* | covered |
| Exp. 1: register number | Corrections 1 → D49 | settled |
| Exp. 2: `version` vs conventions §3 | Dec 9: kept, incremented, not returned or checked; recorded in conventions §3, doc 03, D49 | settled |
| Exp. 3: `myRole` for others | Dec 12 (assumed): `editor` | settled |
| Exp. 4: create body | Dec 8: no body | settled |
| Exp. 5: unchanged, trimmed or not | Dec 14 (assumed): exact | settled |
| Exp. 6: which whitespace is trimmed, stored trimmed | Interfaces: `raw.strip()`; T2 stored trimmed | settled |
| Exp. 7: relative-time edges | Dec 16 (assumed) | settled — findings 1 and 2 on its tests |
| Exp. 8: switch timing | Dec 19 | settled |
| Exp. 9: malformed id | Dec 13 (assumed): 404 | settled |
| Exp. 10: failed rename closes input | T4: heading shows saved name | settled |
| Exp. 11: one `detail` | Global constraints: "No such design." | settled |
| Exp. 12: soft-delete filter | Global constraints (CH009) | settled |
| Exp. 13: infinite refetch | Dec/T9: `useInfiniteQuery` defaults. Checked: refetch re-walks loaded pages from page 1 (`infiniteQueryBehavior.js:64-72`) | settled |
| Conflict: `visibility` default `private` | Dec 11: CHECK, default `workspace`, explicit insert | settled |
| Conflict: doc 03 "doc editor" on PATCH | Dec 3, 12; `role_for` | settled |
| Conflict: test stack `AUTH_ISSUER`; dev CORS | T7 both | settled |
| Risk: `alembic` dep and `uv.lock` | T6 (code-writer; conftest imports `canvas.*` inside fixtures, so red is `ModuleNotFoundError`) | settled |
| Risk: Escape → blur saves | T4 `Escape cancels… no PATCH after the input goes` | settled |
| Risk: rename after navigation or switch | T9 options-level callbacks, key carries workspace; T4 App test | settled |
| Risk: Intl month spelling | Dec 16 names the months | settled — finding 2 |
| Risk: READMEs, `CLAUDE.md` | T10; *Left for the human* | settled |

## Findings

### 1. No test pins a span of under 7 days across New Year — minor
**Where:** Decision 16; Task 4 `relativeTime.test.ts` · **Checked:** the test table against Req 4.
Decision 16 checks the year only for "7 days or more", so 30 Dec 2025, seen on 2 Jan 2026,
reads "3 days ago". But the only earlier-year fixture is 14 days old. A build that checks
"earlier year" first would print "30 Dec 2025" and pass every planned test. One case, with
the year changing inside 6 days, separates the two readings.

### 2. No fixture uses September, the month `Intl` spells differently — minor
**Where:** Decision 16; Task 4 · **Checked:** the fixtures use Jan, Nov and Dec only;
*unverified* whether this runtime's ICU prints "Sept" for `en-GB`. This is the CLDR 42+
behaviour I know of.
The decision pins `Sep`, but a build that formats with `Intl` `en-GB` passes "12 Nov",
"3 Jan" and "20 Dec 2025". A September case catches it.

### 3. Task 8's "typecheck clean" can't be met before Task 9 — minor
**Where:** Task 8, last step · **Checked:** `src/frontend/tsconfig.json` includes all of
`src`. Task 4's tests import `./DesignsPage`, `./DesignView` and `./relativeTime`, which only
Task 9 creates.
The code-writer should read Task 8's gate as "no type errors outside the tests waiting on
Task 9". Task 9's gate is the real one.

### 4. A create in flight across a workspace switch is not answered — minor
**Where:** Task 9 `useCreateDesign`; Decision 19 · **Checked:** `CreateChannelDialog.tsx:39`
navigates in `onSuccess` the same way. `/d` stays mounted through a switch.
Press **New design** on `/d`, then switch before the 201 arrives. The navigation goes to the
old workspace's `/d/<id>`, `DesignView` opens it under the new workspace, and the user gets
the not-found message. Creating a channel behaves the same today, and the window is short,
so this is not a blocker. One line in the code ("skip the navigation if the workspace
changed"), or a recorded "accepted", would close it.

### 5. Doc 06 §3's D48 paragraph should name the Designs link — minor
**Where:** Task 10, doc 06 · **Checked:** doc 06 lines 98–109 list every `onNavigate`
site and every "shell screen" with the ☰ bar.
Decision 20 adds a drawer-closing link, and `/d` and `/d/:id` become shell screens. Task 10
updates §3's tree, but not that paragraph.

## Left for later stages

- **Test-writer:** findings 1 and 2 — add the cross-year 3-day case and a September case to
  `relativeTime.test.ts`.
- **Code-writer:** finding 3 (Task 8's typecheck gate), finding 4 (guard or record the
  create/switch race), finding 5 (doc 06's D48 paragraph).
- **Acceptance-reviewer / human:** the **assumed** rows a person should read. Dec 12
  (`myRole` "editor"), 13 (a malformed id is a 404), 14 (exact compare: a padded unchanged
  name is sent, and bumps `updatedAt`), 15, 16 (no ticking clock: "just now" stays until a
  re-render), 17, 18 and 20.
- `CLAUDE.md`'s "seven ports" is already under the plan's *Left for the human*.

## Checked and sound

- Header and base: `git log` shows `a707fca` under the plan-writer's commit; 580 lines;
  the exemplar's sections in order; *Found while building* empty; no task commits.
- Correction 1: D48 is gh-9's layout (register line 175), and D49 is free.
- Every RED task (1–5) comes before every GREEN one, gated by the test-reviewer. Each
  file-map row sits in its stage's write scope (`deliver-rules.json`). `tests/bdd/conftest.py`,
  `test/api.ts`, `factories.ts`, `config.test.ts` and `App.narrow.test.tsx` are RED.
- Expected reds are what the runtime reports. `test_rules.py` fails to load, and every test
  in it needs the module. The integration conftest imports inside fixtures (Asset's pattern),
  so tests fail in setup. `canvas.openapi` is imported inside the test. CORS fails because
  `extra="ignore"`. The routes give 404 `application/json`. Vitest files whose modules are
  missing fail to resolve; App tests fall to `NotFound`. `CANVAS_URL` is `undefined`.
- Library claims, read in the primary checkout's `@tanstack/query-core` 5.101.4:
  `visibilitychange` on `window` (`focusManager.js:12`); per-call `mutate` callbacks are
  dropped without listeners (`mutationObserver.js:77`); infinite refetch re-walks from
  page 1. `test/page.ts` fires a bubbling `visibilitychange`.
- Helpers and references exist: `setPageAttention`, `auth.membersBy`,
  `auth.switchWorkspace`, `aReturningUser`, `App.settings.test.tsx:253-282`,
  `renderWithProviders({route, path})` with `location()`, `_ensure_drawer_open`,
  `Given Ada is signed in`, vocabulary §36 as the last section (§37 is next),
  `test_preview_charts.py`'s `--show-only` render, `asset_dsn`/`reset_messaging`, and
  `members_page`'s `tuple_` keyset.
- Ripple: dev and test Compose (CORS, issuer, port, `VITE_CANVAS_URL`), `.env.example`
  `BDD_CANVAS_PORT`, `values.yaml` `RUN_MIGRATIONS`, the Ingress, the Dockerfile entrypoint,
  `uv.lock`, `generate:api`, OpenAPI JSON, MSW stubs, READMEs. Correctly left alone:
  `deploy.sh:178` (issuer), `build.sh` and the frontend Dockerfile (`VITE_CANVAS_URL`),
  `test_dockerfiles.py` (subset check), `App.test.tsx`'s "No such page" (`/no/such/page`).
  `tests/smoke` names no prefix.
- Tenancy and conventions: `wsp` only, 404 never 403, CH009 filter, no FK to Auth, `uuid7`,
  `require_user` and not fail-closed, no internal route, and `/canvas` is not routed.
- Races: LWW by a single `UPDATE … RETURNING` under the row lock, tested concurrently
  (`version` +2). Rename versus navigation and versus a switch, by a workspace-keyed cache
  with options-level writes.
- The journey proves the server: the last `Then` is Grace's own fetch in her own context.
- Verification names `lint unit integration` then `e2e`, plus the conventions and security
  hooks and a first real run.
