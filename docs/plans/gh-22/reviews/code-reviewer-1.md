# Code review — gh-22, round 1: approved

Approved. The build is exactly the plan's Tasks 4 and 5: six `email:` lines across three Dex
configs, one constant, one label key, two comments and the text/record edits. Nothing else moved.
Every layer the plan names passed at the code-writer's tree (unit 2707, integration 747, e2e 33).
Req 6's search finds only the four lines people have to change plus the new test's own negative
check. One minor finding, about wording.

## Expectations

Written from the issue, the plan, the red report, both earlier reviews, the approved test file
and `git show 15f83a1:` of `_helpers.tpl` and the deps chart's `dex.yaml`, before the green report
or any file the code-writer touched was opened. (The plan's *Found while building* had already
been filled in when I read the plan whole; I note it, and judged nothing by it.)

### Task 4 — Dex, the Problem base, the pool label
- **No test pins:** the `_helpers.tpl:65` comment and `worker/networkpolicy.yaml:4` comment
  (only the grep); the deps chart's `THIRD COPY` comment staying true; that *only* the `email:`
  lines moved in each Dex config (the exact-list test pins `email/username/userID/hashFromEnv`, not
  the issuer, redirect URIs, client secret or password hash — a stray edit there is unpinned for
  the Compose configs).
- **Takes for granted:** that `collabhub.selectorLabels` is the *only* place the pool key is
  written. The test renders only `worker/deployment.yaml`; a KEDA `ScaledObject`, a PDB, a
  NetworkPolicy, a `kubectl -l` in `scripts/` or a chart test that hard-codes `collabhub.io/pool`
  would be missed by the test, though not by Req 6's grep. That `PROBLEM_BASE_URI` is the only
  source of a `type` — a hand-built Problem dict elsewhere (Socket.IO acks, the Asset stub)
  would be caught only by integration tests and the grep.
- **Could go wrong:** too little — one Dex config missed (tests catch); a comment left on `.io`
  (grep). Too much — an alias kept (test catches); the issuer/redirect URL rewritten along with
  the address (not pinned for Compose configs); the deps chart's checksum changed or not (a
  `helm upgrade` won't restart Dex — the plan's answer is "recreate", README).
- **Wrong build:** helper key changed but a hard-coded `collabhub.io/pool` elsewhere — grep only.
  `PROBLEM_BASE_URI` with a trailing slash → `…/problems//not-found`: unit tests catch.

### Task 5 — scripts, docs, the record
- **No test pins any of it.** Each line in the file map: `deploy.sh:207`, `seed-chat.py:44`,
  `sign-in.py:11,41`, `cookies.py:29` (both `app.` and `api.collabhub.example`), `api.http`
  (5 lines), `auth/README.md` (2), `README.md` (3 + the recreate note), `.env.example:248`,
  conventions `:131`. Wording otherwise unchanged.
- **README recreate note** must say: a k3d cluster deployed before is recreated, not upgraded,
  because a Deployment's selector is immutable — and, per plan-review *Left for later stages*,
  must cover Dex too (checksum doesn't hash `staticPasswords`), not "the app" only; plus finding 3:
  an old Compose Postgres keeps the stored `.dev` email.
- **Wrong build:** the note itself naming `ada@collabhub.dev` verbatim, which re-adds a grep hit
  (the plan's decision #10 says exactly four lines). A `.test`/`.local` address anywhere (Req 7).

### Task 6 — verification
- `scripts/test.sh lint unit integration` and `e2e` all pass at this tree's revision `-dirty`;
  unit ≥ 2707; e2e 33 scenarios passed.
- Req 6's grep prints exactly the four human-owned lines (+ the new test's own `collabhub.io/`
  negative string, which the plan's list doesn't anticipate — check the report says so).
- Convention checks clean; `testkit/dex.py`'s `nosemgrep` waiver untouched.
- First real run: the plan review allowed it to be replaced by e2e if not runnable; the report
  must say which.

### Record
- Conventions doc example's `type` on `.example`; READMEs and `.env.example` sign-in lines; no
  ADR or register change (decision #14, assumed). *Found while building* lists any departure.
- Nothing outside the file map changed — in particular no test, no `.github/`, `tools/`, `tests/smoke`.

## What ran

- `git status --short`: only this review untracked. The code-writer's work is in `3dfa0af`.
  `git diff --name-only 15f83a1 3dfa0af`: 21 files. These are the 15 production, doc and script
  files in the plan's Task 4–5 map, the plan's *Found while building*, the green report,
  `docs/test-report.md` and the runner's `run/` files. No test, fixture, helper, `.github/`,
  `tools/` or `tests/smoke` file. I read the full diff of each of the 15.
- `uv run pytest src/services/testkit/tests/unit src/services/shared/tests/unit src/services/auth/tests/unit -q`:
  **369 passed**. That includes all 7 tests in `test_example_domain.py`, which really render both charts.
- `uv run ruff check src/services/shared src/services/auth scripts/manual/seed-chat.py`: all checks passed.
- `bash -n scripts/deploy.sh`: clean. `helm lint charts/collabhub` (k3d values, origin/host set):
  1 linted, 0 failed (the KEDA message is the chart's own info line).
- `python3 .claude/hooks/checks/conventions.py` over the four changed Python files: no findings.
- **Req 6's search:** I used the Grep tool, case-insensitive `collabhub\.(dev|app|io|chat)`, with
  the five directories excluded. It found exactly `tools/delivery/delivery/run/__init__.py:651`,
  `tests/smoke/fixtures.py:31`, `.github/workflows/preview.yml:167`, `:184`, and
  `testkit/tests/unit/test_example_domain.py:194`, which is the test's own `collabhub.io/`
  negative check. The green report and *Found while building* both record that fifth line.
- I searched `pool` across `scripts/` and `charts/collabhub/templates`. The key is written only by
  `collabhub.selectorLabels`. The ScaledObject targets by name, and no `kubectl -l` uses the key.
  So the premise that one edit moves both the selector and the pod labels holds.
- **Evidence for `scripts/test.sh`'s layers:** `docs/test-report.md` shows Lint, Unit 2707,
  Integration 747 and End-to-end 33, all passed, at `15f83a1c494a-dirty`. That is the
  code-writer's working tree, committed by the runner as `3dfa0af`. The counts match *What ran*.
  `build/test-results/e2e.xml` shows `tests="33" failures="0" errors="0"`. The green report says
  only `README.md` changed after the run. That file is Markdown and no layer's input.
- **Mutant (Python sketch):** `shared/shared/problems.py`, `PROBLEM_BASE_URI` given a trailing
  `/`. I ran `test_problems.py` and `test_security.py`: **caught**, 6 failed with `…/problems//<slug>`.
  I couldn't mutate the Dex configs or charts in the sketch: `test_example_domain.py` reads them
  from the real repo root (`parents[5]`), not the copy, and I may not edit the real files. I
  settled those by reading instead (exact-list and two-pool assertions, below). `sketch.sh clean` was run.

## Conformance

| Plan task or decision | Code | Outcome |
|---|---|---|
| T4: `PROBLEM_BASE_URI` host only, slugs unchanged | `problems.py:31` | as planned |
| T4: the six `email:` lines in three Dex configs, nothing else | `config.yaml`, `config.test.yaml`, deps `dex.yaml`. The diff touches only `email:` | as planned |
| T4: deps chart `THIRD COPY` comment stays true | still true (only URLs differ) | as planned |
| T4: `_helpers.tpl:75` key and `:65` comment; `networkpolicy.yaml:4` comment | all three | as planned |
| T5: `deploy.sh:207`, `seed-chat.py:44`, `sign-in.py:11,41`, `cookies.py:29` (`app.`/`api.`), `api.http` ×5, `auth/README.md` ×2, `README.md` ×3, `.env.example:248` | every line | as planned |
| T5: conventions `:131` example | `.example` `validation-error` | as planned |
| T5: README recreate note (D15) | `README.md:282-285`. It covers the selector, Dex and the old Compose DB | as planned, extended per plan review |
| T6: lint/unit/integration/e2e | report at the writer's tree, all passed | as planned |
| T6: grep = the four lines | four + the test's own `collabhub.io/` (recorded) | departed, with a reason that holds |
| T6: first real run on Compose | not run (no `docker compose`/browser in the stage). Recorded, and left for the human | departed, as plan review finding 1 allowed |
| D9 three files left for the human | untouched, and listed in the green report | as planned |
| D14 no ADR/register | none | as planned (assumed) |

## Findings

### 1. README note: "her account" is ambiguous — minor
**Where:** `README.md:284` · **Checked:** read.
"An existing Compose database keeps the old `.dev` address stored for her account". No woman has
been named in that paragraph, and the fact holds for all three accounts. "…keeps each account's
old `.dev` address" would say it plainly. This is wording only.

## Unpinned

- Comments, docs, `deploy.sh`'s log line, `cookies.py`'s docstring, `api.http`, `sign-in.py`'s and
  `seed-chat.py`'s defaults: nothing tests these but Req 6's search, which I reran. Each line is
  as the plan names it.
- That the Compose Dex configs' issuer, redirect URIs and client secret are untouched isn't
  pinned (the test pins only `email/username/userID/hashFromEnv`). The diff shows only `email:`
  lines changed.
- The deps chart's Dex `checksum/config` doesn't hash `staticPasswords`, so a `deploy.sh infra`
  on an old cluster won't restart Dex. The README note answers it ("recreated, not upgraded …
  Dex would keep serving the old accounts").

## Left for the human

- Finding 1 (wording): change "for her account" to "for each account" in `README.md:284`, if you like.
- The plan's three edits no stage may write: `tests/smoke/fixtures.py:31`,
  `.github/workflows/preview.yml:167,184` and `tools/delivery/delivery/run/__init__.py:651`.
  The smoke fixture is needed before the standard pack's three `ada` tests pass on the preview.
- First real run, by hand: run `docker compose down -v && docker compose up -d --build`. Then
  `ada@collabhub.example` signs in, `ada@collabhub.dev` is refused, and a random-UUID channel GET
  returns 404 with the `.example` `type`.
- The worktree's `-dirty` test report is at `15f83a1`, the pre-commit parent of `3dfa0af`. Its
  inputs are identical to `3dfa0af` except the Markdown edit.

## Checked and sound

- Exact-list Dex test: an alias, a `userID` change or one config left behind each fails it
  (read: list equality per config, plus the three-equal guard).
- Worker test: two pools are rendered, and it checks the selector and pod labels separately, that
  the values differ, and that no `collabhub.io/` key remains. That's sound against a key changed in
  one place only.
- testkit `DEX_CONFIG` matches `config.test.yaml` field by field, so the unit and e2e accounts agree.
- `PROBLEM_BASE_URI` trailing-slash mutant: caught by 6 shared unit tests.
- No `.test`/`.local` address was introduced (Req 7). No suppression comment was added. `dex.py`'s waiver is untouched.
- The green report's results each match evidence I saw. *Found while building* records both departures.
