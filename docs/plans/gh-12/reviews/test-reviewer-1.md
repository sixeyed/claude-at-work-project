# Test review — gh-12, round 1: changes_requested

The red is real and the suite is strong: every new test fails for the planned reason, and against correct sketches of Canvas (38/38) and the SPA (82/82) everything went green once Finding 1 was routed round. One major: a "not optimistic" assertion fails a natural correct build, because a heading containing the input takes the input's value as its name.

## Expectations
*Written from the issue, the plan and the plan review, with the tests and red report unopened.*

**Canvas rules (`test_rules.py`).** Fails today with `ModuleNotFoundError: canvas.rules` for the whole file (every test needs it — right). Vacuous: a trim test that uses only ASCII spaces; a length test with only `"a"*101` (a UTF-16/byte count passes unless an emoji case exists); counting before trimming (needs padded 100-char case). Wrong build: `len(raw.encode())`, count-then-strip, `role_for` always "owner".

**App wiring (`test_app.py`).** Fails with `ModuleNotFoundError: canvas.openapi` (import inside test), CORS header absent, 404 json instead of 401 problem+json. Vacuous: CORS test with only the allowed origin (positive) and no disallowed one; a 401 test on a route that would 401 regardless. Wrong build: CORS hardcoded `*`; PATCH with bad body 422 before auth.

**Integration (`test_documents.py`, `test_migrations.py`).** Fail in setup with `ModuleNotFoundError: canvas.migrations`. Can't pass without Docker; I can try running. Vacuous: tie-cursor with one tied item or ties not straddling a boundary (an `updated_at`-only cursor or `>` instead of `<` passes); 404 test where the "other workspace" token also fails a different guard (assert detail); refusal tests not checking `updated_at`/`version` unchanged; last-write-wins in one order; ownerless create; workspace taken from body. Wrong builds: sort ascending; cursor on updated_at only; 403 for other workspace; read-then-write rename with version check (409); rename not bumping `updated_at`; unfiltered by workspace.

**Chart (`test_canvas_chart.py`).** Fails with no path/Job template/key absent. Vacuous: matching on any substring of the Ingress; not asserting hook annotation + args + secret. Wrong build: routing `/api/v1/internal` or `/canvas`.

**Vitest.** relativeTime: unresolved import. Needs both sides of every boundary, a future time, cross-year boundary where year changes within <7 days (plan-reviewer left this for the test pair), and September (Intl "Sept"). DesignsPage/DesignView/rename: unresolved imports for the component files; must not load-fail for modules that exist (helpers `test/api.ts` pull `canvas` stubs — typed only). Vacuous: "one press one design" without a held POST; "not optimistic" without held PATCH; Escape test where blur-after-unmount isn't checked; "Enter then blur" count; refused test without the typed text still in input; 404 test not asserting the fixed text vs detail; workspace-switch test where the old-id GET isn't stubbed 404/counted. Wrong builds: client-side trim/validation; optimistic title; blur on Escape saves; `disabled` input; hook cache writes via per-call `mutate` callbacks (rename in flight across navigation); switch effect fetching old id.

**App.designs.test.tsx.** At red `/d` is `NotFound`, fail at first query. Refetch on return needs a count of GETs +1 with a changed server response; visibility test both list and detail.

**BDD.** Must collect; steps bind; last Then is Grace's own context; vocabulary phrases verbatim; `@bdd` on Feature only; `data-testid`s only in page object.

**Existing tests.** `config.test.ts`, `App.narrow.test.tsx`, `tests/bdd/conftest.py`, `test/api.ts`, `factories.ts` modified: nothing existing weakened.

## What ran
- `uv run pytest` canvas unit + `test_canvas_chart.py`: 9 failed, 2 passed (`test_health` ×2, existing) — each first line as the report gives (`ModuleNotFoundError: canvas.rules` collection error for `test_rules.py`, which I ran alone; `canvas.openapi`; CORS `None`; `404 == 401` ×4; chart `0 == 1`, helm "could not find template", `KeyError: 'RUN_MIGRATIONS'`).
- Vitest over `features/canvas`, `App.designs`, `App.narrow`, `config`: 4 files fail to load (unresolved `./DesignView`, `./DesignsPage`, `./relativeTime`, as planned — each file's tests all need the missing module); 12 tests fail on their own (11 `App.designs`, 1 narrow, 1 config = 12 + narrow/config counted in report's 12). Matches the report.
- `typecheck`: errors only from `types/canvas`, `CANVAS_URL`, and the three missing modules — matches *Types*.
- BDD: `--collect-only` 28 items; `--generate-missing` prints nothing. Cannot run (needs the stack), by design.
- `git diff a707fca..HEAD`: 19 files, every one in the plan's file map; existing tests only gained lines (`App.narrow`, `config`).
- **Sketch, frontend, correct** (`features/canvas/*`, `lib/api/canvas.ts`, config, App routes, Designs link): first run failed 3 — two were my sketch's own extra "Designs" link on the design view; one is Finding 1. After moving the editor out of the `<h1>` and dropping the link: **82/82 green**.
- **Sketch, frontend, wrong builds** (one at a time): Escape without a cancel guard but unmount-only → **green** (Finding 2); Escape that calls `blur()` with blur-saves → red (`Escape cancels…`); no in-flight guard → red (`Enter then blur…`); compare trimmed → red (`padded but otherwise unchanged`); per-call `mutate` callbacks for the cache write → red (`App.designs … in flight`); no workspace guard → red (`on a design goes to the new workspace's list`); no `refetchOnWindowFocus` → red ×2; `refetchOnMount: false` → red (`list is refetched on return`); button not disabled → red (`one press`); year check before age → red (`under seven days across New Year`).
- **Sketch, Canvas service, correct** (Asset-shaped; Docker available): `canvas/tests` **38/38 green** (unit, 18 integration, migration CHECK).
- **Sketch, Canvas, wrong builds:** cursor on `updated_at` alone → red (`pages == 3`, got 2); rename without `updated_at` bump → red (`moves to the top`); rename without workspace filter → red (`other workspace … changes nothing`).
- `sketch.sh clean` run; `git status --short` shows only this file.

## Coverage
| Plan test or expectation | Test as written | Outcome |
|---|---|---|
| T1 rules ×8 (trim, inner ws, blank, 1, 100/101, emoji, trim-then-count, role) | all, plus constants test | present |
| T1 app wiring (openapi, CORS both origins, 401 problem+json ×4) | present | present |
| T2 integration ×14 | all present; refusals parametrised ×5 | present |
| T2 `visibility` CHECK | `test_migrations.py` | present |
| T3 chart ×3 | present (ingress incl. no internal/`/canvas`) | present |
| T4 relativeTime ×6 + plan-review findings 1 & 2 | 9 tests incl. Sep, cross-year 3 days, local year | present |
| T4 DesignsPage ×6 | 7 (adds "no Load more on last page") | present |
| T4 DesignView ×5 | 6 (404 ×2 detail rows) | present — see Finding 1/3 |
| T4 rename ×9 | 11 (typed-as-typed ×3) | present — Finding 1 |
| T4 App.designs ×8 | 11 | present |
| narrow, config | present | present |
| T5 journey + page object + conftest | present; collects, binds | present |
| Exp: PATCH 404 for missing id (not only other workspace) | only cross-workspace PATCH | partial — Finding 4 |

## Findings
### 1. The "title is not optimistic" assertion fails a natural correct build — major
**Where:** `DesignView.rename.test.tsx`, `Enter saves, and the title changes only when the response arrives`, line 84 · **Checked:** sketch run.
`expect(screen.queryByRole('heading', { name: 'Homepage' })).not.toBeInTheDocument()` is meant to prove the title has not changed while the PATCH is held. But a heading's accessible name includes an embedded textbox's value, so a build that renders the editor **inside the heading** (`<h1>{editing ? <input/> : <button/>}</h1>` — the first thing anyone writes, and the plan says only that the heading *contains a button* when not editing) has a heading named "Homepage" while the input holds that text. My sketch built that way failed here: `expected document not to contain element, found <h1> <input … readonly value="Homepage">`. The plan leaves the input's place open, so the test pins DOM shape the plan doesn't (shared context, *Pin what the plan pins*), and the code-writer would have to restructure a correct build to pass.
**Fix:** assert the title's own control instead — `queryByRole('button', { name: 'Homepage' })` absent while the textbox is still there (an optimistic build closes the editor and shows that button). Check the other heading assertions in the file still hold either way (they do: each follows the input closing).

### 2. The report's claim about Escape and "the blur Escape's unmount causes" is not shown by the test — minor
**Where:** `02-red-tests.md` wrong-build paragraph; `Escape cancels and sends nothing` · **Checked:** sketch run.
jsdom fires no blur when a focused input unmounts, so a build with no cancel guard (Escape just closes the editor) passed all 11 tests. The test does catch a plausible build — Escape that calls `blur()` with a saving `onBlur` failed it. The claim should read that, and the code-writer should know that a real browser's unmount-blur is only covered by reasoning/the journey, not by this test.

### 3. The owner's name must be its own element — minor
**Where:** `DesignView.test.tsx` lines 52, 80 (`findByText('Grace Hopper')`) · **Checked:** reading; sketch used a `<span>`.
`getByText` with a string needs an element whose whole text is the name, so "Owner: Grace Hopper" in one node would fail a correct build. List it under *For the code-writer*, or use `{ exact: false }`.

### 4. No PATCH for a missing id, or a malformed one — minor
**Where:** `test_documents.py` · **Checked:** reading; the sketch's cross-workspace path and the missing-id path share one `None` branch.
Req 8's "a design that doesn't exist" is tested for GET only; a PATCH with a fresh `uuid7()` or `not-a-uuid` (valid name) is not. A build that 500s on a missing row (`scalar_one`) passes the cross-workspace rename test only if it also fails that one, which it would — so this is low risk. One more request in `test_missing_and_other_workspace_are_the_same_404` closes it.

## Left for later stages
- Findings 2–4 (minor), for the test-writer's next pass or the code pair.
- The DesignView must not add a second **Designs** link on an open design (`App.designs` `designsLink()` is `getByRole`): already in the report's *For the code-writer*; a back-link there would need the tests changed.
- Plan review findings 3–5 (typecheck gate, create-in-flight across switch, doc 06's D48 paragraph) stay with the code-writer.

## Checked and sound
- Red for the right reason: every Python and chart failure is the missing behaviour; Vitest load failures are only in files whose every test needs the missing module; the `App.designs`/narrow/config reds are their own assertions.
- No test is green at the gate; no production code, config or docs written; nothing existing weakened; every changed file is in the plan's file map and in the report.
- Every other clause I walked through a wrong build and it failed: tied cursor straddling both page boundaries, workspace scoping on rename, `updatedAt` bump, padded-unchanged name sent as typed, one request for Enter-then-blur, held PATCH/POST, refetch on return and on visibility (list and detail), workspace switch with a pinned detail-GET count, rename in flight across navigation, year/age ordering at New Year.
- `relativeTime` both sides of every boundary, future time, local year, September.
- The journey's last `Then` is Grace's own fresh fetch; phrases bind; `@bdd` on the Feature line; `data-testid`s only in the page object.

**Verdict: changes_requested** — one major (Finding 1), three minor. Everything else went green against a correct sketch (frontend 82/82, Canvas 38/38) and red against each wrong build above.
