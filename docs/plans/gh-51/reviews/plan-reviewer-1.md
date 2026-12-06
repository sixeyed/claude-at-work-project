# Plan review — gh-51, round 1: changes_requested

A thorough plan. It settles almost every expectation in a decision row, and its claims hold
against the repo. Three major findings remain, each a small fix. Two are tests that a wrong
build would pass: nothing pins "drops its whole query cache", and the "cycle last" test can
pass in the same millisecond. The third is a race the plan adds with no answer:
`seed load --force` against `seed reset`.

## Expectations                 (round 1 — written before the plan was opened)

Formed from the issue, `tools/seed/seed/load.py`, `cli.py`, the seed integration conftest,
`worker/index.py`, `worker/handlers/messages.py`, `worker/consumer.py`, `shared/denylist.py`,
`auth/routers/demo.py`, `auth/schemas.py`, the SPA's `session.ts` and `App.tsx`,
`scripts/seed.sh`, `scripts/lib/preview.sh` (`preview_seed_demo`), `scripts/lib/common.sh`
(`_demo_mode_value`), `docker-compose.seed.yml`, `.env.example`, the deps chart's
`app-secrets.yaml`, `testkit/tests/unit/test_demo_scripts.py`, and register D25, D29, D58.

### Decisions
- E1. "`DEMO_MODE` is true in its own environment" (Req 1) — which strings are true? The
  scripts take `1|true` and die on anything else (`_demo_mode_value`); the services use
  pydantic's bool. Same parser, or another?
- E2. "All tables … except `alembic_version`" (Req 2) — a fixed list, or read from the
  catalogue at run time? If read, how is the TRUNCATE built without interpolation (CH006),
  and what proves a table not in today's list is emptied?
- E3. "R1 entirely" — `FLUSHDB` on R1's db, or `FLUSHALL`? testkit puts R1 `/0`, R3 `/2` on
  one server, so the choice is visible in tests and decides whether R3 survives there.
- E4. "the first two weeks" / "before the corpus's first message plus `DEMO_OPENING_DAYS`" —
  strict `<` at the cutoff; first message over the whole corpus (every channel, replies
  included)? What does a non-integer or negative `DEMO_OPENING_DAYS` do?
- E5. "Every opening timestamp is shifted" (Req 4) — which timestamps: message `created_at`
  only, or reactions, mentions' `seen_at`, read markers' `updated_at`, channel / user /
  workspace `created_at`, `joined_at`? A channel created in June 2026 holding messages from
  today is a visible oddity either way; which reading?
- E6. "one minute before the reset started" — the instant captured where: before the lock,
  after it? One clock read, passed in, so tests can pin it?
- E7. Tester read markers and mention `seen_at` (load's `_read_markers`, `_mention_rows`):
  computed over the opening only? "the viewer's markers" are, by Req 6.
- E8. Links: an opening message with `{{message:<id>}}` pointing past the cutoff, or a design
  link (`{{origin}}`) when no designs are loaded (Req 3) — left dangling, rewritten, or
  dropped?
- E9. `cycleId` read in Auth: from which client, with what timeout, and what counts as
  "unreachable" (error → null)? Does Auth's R1 client have a socket timeout so the config
  route can't hang?
- E10. The SPA poll: only in demo mode; does it reuse `start()`'s first read as the first
  cycle id? Is a failed poll the same as null? "Drops its whole query cache" — `clear()`,
  `removeQueries`, `resetQueries`? What happens to mounted observers?
- E11. "goes to `/` (which opens `#general`)" vs the path table "A visitor in another
  workspace … lands on `/`, which is CollabHub's `#general`" — `Home` opens the *active*
  workspace's `#general`. Does the SPA switch the viewer back to CollabHub?
- E12. The notice: where rendered, what dismisses it, what a second cycle change does
  while it's showing, and whether a reload keeps it (the issue: first load records "with
  no notice").
- E13. `scripts/seed.sh --reset`: does it still need a package (the opening comes from
  one)? `--reset` with `--force` or `--demo`? Ports and credentials for R1, Elasticsearch,
  Garage and the Asset DSN — compose (`docker-compose.seed.yml` publishes only Postgres and
  R3) and k3d (which Secrets?).
- E14. Req 12 `seed load --force` "outside demo mode" — and inside demo mode? Does
  `seed load` now need `ELASTICSEARCH_URL`, and what without it?

### Conflicts
- C1. Req 10 "goes to `/`" vs path table "CollabHub's `#general`" for a visitor in Northwind (E11).
- C2. Req 2 "the search index … deleted and created again" and Req 12 vs D29 🔴 and "Not in
  this issue: a reindex path" — does the plan say why this isn't building on D29?
- C3. "Decided already: the reset writes every service's database directly" vs CLAUDE.md
  "every service owns its own database" — recorded exception (D59)?
- C4. Req 3 "the viewer as `seed load --demo` writes it" vs Req 6 markers at the opening's
  newest (not the corpus's).

### Tests
- T1. Unit: cutoff on both sides (just before, exactly at, just after); a reply in, root in;
  a reply after, root in; shift puts the last opening message at start − 60 s; gaps and
  order preserved; ids unchanged; with two candidates for "last".
- T2. Integration: each store non-empty *before* the reset and empty after — four DBs, R1
  (a key besides `demo:cycle`), `jobs:index` and `jobs:index:dead`, a bucket object, a
  stale index doc; R3 keys other than those two streams (e.g. another stream) survive.
- T3. Index recreated *mapped* (strict mapping, alias `messages` → `messages-v1`), and the
  opening queued only after it exists.
- T4. Cycle last: how is "last" proven — a failure injected mid-run leaving no `demo:cycle`?
- T5. Refusal without `DEMO_MODE` with data present that survives (guard proves positive).
- T6. Lock: a held advisory lock on the Auth DB → second reset exits, data unchanged; and the
  lock released after a run (a second run afterwards succeeds).
- T7. Auth: `cycleId` from `demo:cycle`; null when absent; null with R1 down (and the route
  still 200).
- T8. SPA Vitest with fake timers: 59 999 / 60 000 ms poll boundary; same id → nothing;
  null → nothing; different non-null → cache cleared, at `/`, notice; first read null then
  non-null → recorded with no notice; not in demo mode → no polling; dismiss.
- T9. `seed load --force` leaves no stale search document (a doc for a message not in the
  package, gone after).
- T10. `test_demo_scripts.py` pins `--target k3d --demo --force` — the plan's RED must change it.

### Risks
- R1. **A Worker write between index delete and create**: `es.index(index="messages")` to an
  alias with nothing behind it auto-creates a concrete index named `messages`; then
  `ensure_messages_index` fails (an index already holds the alias's name — not
  `resource_already_exists_exception`) and Messaging searches an unmapped index. Order of
  stream deletion vs index deletion, and what about a job already read?
- R2. Deleting `jobs:index` under a Worker blocked in `XREADGROUP`; the Worker recreates the
  group at `0` (`consumer.py`) — before or after the opening is queued, either is fine?
- R3. `FLUSHDB` on R1 mid-run is the moment `cycleId` goes null; SPA keeps its old one.
- R4. A reset that fails midway: stores half-loaded, no new cycle — rerunnable? lock freed?
- R5. `seed load --force` concurrently with `seed reset` — load takes no lock.
- R6. A new 60 s poll from every visitor — load on Auth/R1; and a poll error path must
  not replace the view or sign the viewer out.
- R7. Clearing the cache while a channel's socket stays joined; `DesignView`'s Yjs
  connection to a deleted design — the notice, not the not-found view.
- R8. `with_origin` raising when no `APP_ORIGIN` but links exist — still true for the opening?

## Coverage

| Issue item or expectation | Plan | Outcome |
|---|---|---|
| Req 1 refuses unless `DEMO_MODE` (E1) | dec 1, 22, 23; Task 1 `demo_mode_on`; Task 2 refusal + command test | covered / settled |
| Req 2 all tables but `alembic_version` (E2) | dec 12 (DO block, `%I` in Postgres) | settled; test only partly proves it (minor 5) |
| Req 2 R1 entirely (E3) | dec 13 FLUSHDB, **assumed** | settled; not pinned (minor 4) |
| Req 2 R3's two streams | dec 14; `test_the_streams_hold_only…` | covered; "only those two" not pinned (minor 4) |
| Req 2 bucket | dec 15; `test_the_bucket_is_emptied_and_kept` | covered |
| Req 2 index deleted, recreated by `ensure_messages_index` (R1 risk) | dec 16, 17; three search tests incl. a concrete `messages` | covered: the auto-create risk is answered |
| Req 3 team, viewer, opening, thread replies, no designs (E4) | dec 3, 19; Task 1 cutoff tests (the instant itself, both sides); Task 2 load test | covered |
| Req 4 one shift, last at start − 1 min, ids kept (E5, E6) | dec 19, 20 (**assumed**: messages only); Task 1, Task 2 moved test | settled |
| Req 5 ids outlive a reset | `test_ids_that_outlive_a_reset…` (two resets) | covered |
| Req 6 viewer markers (C4) | *Corrections* 1 (newest top-level, as gh-50 built) | settled |
| Req 7 searchable after the index exists | dec 18; `…queued_after_the_index_exists` | covered (same-ms weakness, finding 2) |
| Req 8 cycle last; null when absent or R1 down (E9) | dec 5, 18, 24, 25; Task 2 cycle tests; Task 3 | **misread at test level** — finding 2 |
| Req 9 advisory lock | dec 22; held-lock test; `gather` test, both orders | covered |
| Req 10 poll every 60 s, demo only (E10) | dec 27; `the_poll…` 59 999 / 60 000; `demo_off_never_polls` | covered |
| Req 10 "drops its whole query cache" | dec 28 `resetQueries` | **missing a test** — finding 1 |
| Req 10 goes to `/`, notice until dismissed (E12) | dec 30; notice tests | covered |
| Req 10 null changes nothing; first read records | `nextCycle`; `a_null_cycle…`; `a_first_load…` | covered |
| Req 11 preview resets; `seed.sh --reset` with `DEMO_MODE` (E13) | dec 31, 32; Task 4 (bash, fake kubectl/uv) | covered |
| Req 12 `load --force` clears search (E14) | dec 26; `test_force_reload…`; refusal test | covered; "outside demo mode" reading left unstated (minor 6) |
| C1 Req 10 `/` vs path table "CollabHub's `#general`" (E11) | dec 29 `restartViewer` bare token; `from_northwind…` | settled |
| C2 index rebuild vs D29 🔴 | Decisions prose; D29 stays 🔴 with a note | settled |
| C3 direct database writes | *Decided already*; Global constraints; D59 | settled |
| Where the rules meet ×4 | Self-review; dec 14, 18 | covered |
| Paths table ×7 | Task 5 App tests; Task 2; two tabs under *what no test covers*, with a reason | covered |
| Assumptions ×3 | *Corrections* 2, 3 (worker dependency added; secrets checked) | covered — I checked them, see below |
| Tests section | Tasks 1–5 | covered |
| Record ×6 | Task 10, plus an ADR and the D58 text | covered |
| Not in this issue | *Not in this plan* | covered |
| E7 tester markers over the opening | `_load_messaging` on the moved opening (Task 6) | settled implicitly — correct |
| E8 links | dec 21, **assumed** | settled |
| R2 Worker group after `DEL` | dec 14 | sound: KEDA reads a missing group as XLEN (`worker/scaledobject.yaml:31-33`) |
| R4 failure midway | dec 18; `…fails_part_way_leaves_no_cycle` | covered |
| R5 `load --force` concurrent with reset | — | **missing** — finding 3 |
| R6 / R7 poll load; the design view | dec 27; `from_a_design…` | covered |
| T10 `test_demo_scripts.py` breaks | Task 4, as RED work | covered |

## Findings

### 1. Nothing pins "drops its whole query cache" — major
**Where:** Task 5, `a_new_cycle_drops_the_cache_goes_to_general_and_shows_the_notice`; dec 28 ·
**Checked:** `main.tsx` (no `staleTime`, so the default is 0), `test/render.tsx`, the query keys
under `features/` (keyed by workspace, not by token), TanStack 5.101.4's `resetQueries`.
The test starts on `/c/random` showing `old words` and ends on `/c/general` showing `new words`.
The navigation alone makes `old words` go away, and `#general`'s page is fetched when it mounts.
So a build that only navigates to `/` and never calls `resetQueries` (or `clear`) passes it.
No other test reaches the clause, so dec 28's careful choice of `resetQueries` has no test
that pins it. Settled when some test shows a query whose observer stays mounted through the
restart — the sidebar's channel list or a badge in `ChatLayout`, say — that changes on the
server and shows the server's new answer only because the cache was dropped. Pair it with
the same view staying stale when only the cycle is unchanged, so the test proves the
positive too.

### 2. The "cycle last" test can pass a wrong build in the same millisecond — major
**Where:** Task 2, `test_the_cycle_is_a_new_uuid7_written_after_the_queue` (and, more weakly,
`test_the_opening_is_queued_after_the_index_exists`) · **Checked:** the plan's own fixture, which
queues five jobs.
Take a build that writes `demo:cycle` before `_index`. Its UUID v7 timestamp is ≤ the first
entry's millisecond, so the test passes whenever the five `XADD`s land in the same millisecond
as the `SET`. Over localhost that is likely, not rare. `…fails_part_way_leaves_no_cycle` fails
at the bucket step, before the load and the queue, so it can't catch this build either.
Req 8's "last" is the point of the requirement. Two clocks are compared too, the test
process's and the Redis container's, so on a Docker VM with drift a correct build can fail
it. Settle with an ordering proof that can't coincide. One way: a failure at the queue step
(or after it) that leaves `demo:cycle` absent. Another: a comparison of positions on one
clock, not two instants on two clocks. Apply the same reasoning to the index-before-queue
test, or say why its gap can't close.

### 3. `seed load --force` against a running `seed reset` has no answer — major
**Where:** dec 22, 26; Global constraints · **Checked:** `load.py:458-497` (load takes no lock),
`preview.sh:368-372`.
The plan makes `load --force` delete and recreate the index (dec 16, 26) and truncate the
databases, as a reset does. Only the reset takes `0x5EED0D59`. Say an operator runs
`scripts/seed.sh --force` on a demo deploy while `preview up`, or issue C's schedule later, is
resetting it. One can then truncate under the other's inserts. Or the reset writes a fresh
`demo:cycle` over the whole corpus loaded by `load`. The checklist asks every pair of writers
of one state for an answer. Settle it with a decision: `load --force` takes the same lock
(cheap, and it makes issue C safer), or "harmless because …" with the reason.

### 4. FLUSHDB, and R3 "only those two streams", are not pinned — minor
**Where:** dec 13, 14; `test_r1_holds_only_the_new_cycle`, `test_the_streams_hold_only…` ·
**Checked:** `testkit/containers.py` (R1 `/0`, R3 `/2` on one server), `contracts` (only
`jobs:index` today).
A `FLUSHALL` build, or one that `FLUSHDB`s R3, passes every planned test: R3 is emptied right
after R1, and only `jobs:index` exists. One planted R3 key that isn't either stream, surviving
the reset, would pin both the assumed dec 13 and Req 2's scope.

### 5. "Every table" is proven only for the tables with planted rows — minor
**Where:** `test_every_table_but_alembic_version_is_emptied` · **Checked:** every `__tablename__`
in the four `models.py`. `refresh_tokens`, `message_attachments`, `document_updates` and
`document_members` get no planted row, so they count 0 under any build. Planting one row in
each is cheap, and it makes the "future table" claim honest about today's tables.

### 6. Req 12's "outside demo mode", and `--force` on an empty database — minor
**Where:** dec 26 · **Checked:** `load.py:477-488`. The plan empties search with `--force` in
every mode, which reads "outside demo mode" as "also outside". That is the reading I'd take,
but no decision row says so. Also, today's force branch runs only when the stack already has
users or messages. Put the emptying of search inside that branch and `--force` against an
empty database with a stale index leaves the stale documents behind, and no planned test
tells the two apart.

## Left for later stages

- Findings 4–6, for the test pair if the writer doesn't take them.
- **The code-writer and code-reviewer:** testkit's Elasticsearch runs with
  `action.destructive_requires_name=false` (`containers.py:123-134`), and a real deploy
  doesn't. Dec 16 deletes concrete names, which works on both. A wildcard delete would pass
  every test and fail on the preview.
- **The code pair:** Auth's R1 client has no socket timeout (`main.py:59`). If R1 hangs
  rather than refuses, `/auth/config` hangs, and in demo mode `start()` waits on it. The
  denylist already shares that client and hangs the same way, so the change makes nothing
  new. Task 3 tests only a refused port.
- **The code pair:** dec 28 leaves open whether `resetQueries` is awaited before `navigate`. An
  awaited reset refetches the old route's queries first — the design's 404 — before it leaves.
- **The human:** decisions 13, 15, 19–23, 25–31 are **assumed**. The visible ones are dec 20
  (channels keep June dates), 21 (design links in the opening open the not-found view), 22
  (exit codes 2 and 3) and 29 (a restart takes a Northwind visitor back to CollabHub).

## Checked and sound

- Base commit: `git merge-base HEAD main` = `e67142e`, as the header says. HEAD is the runner's plan commit.
- `0x5EED0D59` = 1592593753; Auth's own lock `0x0C011AB1` is at `identities.py:62`.
- `viewer_membership` picks `CollabHub` (`identities.py:234-243`). Northwind has its own `general` (`bible.yaml:279-281`).
- TanStack 5.101.4: `resetQueries` resets, then refetches active queries (`queryClient.ts:256-274`). `timeoutManager.setInterval` calls the global at call time (`timeoutManager.ts:48`), so faking only `setInterval` works.
- `resolve_index` exists in the installed elasticsearch-py (`indices.py:5150`). The Worker writes through the alias (`handlers/messages.py:53`).
- KEDA scales on `lagCount` and reads a missing group as XLEN (`scaledobject.yaml:11-33`), so dec 14 holds.
- k3d Secrets: `collabhub-asset` carries `POSTGRES_DSN` and the object-store keys (`app-secrets.yaml:107-113`). Compose publishes 9200 and 3900.
- `tools/seed/pyproject.toml` lacks `collabhub-worker` (*Corrections* 2 is right).
- `test_demo_scripts.py:221, 287, 315` pin `--demo --force`, and the plan changes them in RED.
- The expected reds are right: `ModuleNotFoundError` for whole files whose every test needs the module; `session.restartViewer is not a function` (the module is imported dynamically, `session.test.ts:53`); `TypeError` on the new keyword.
- Write and run scope: testkit tests go to the test-writer. `uv lock`, `scripts/`, `charts/`, `docker-compose.seed.yml`, `.env.example` and `README.md` are within the code-writer's scope (`rules.py:187-203, 267-273`). No workflow is touched.
- Shape: the exemplar's sections and header are all there. 537 lines. RED 1–5 come before GREEN, *Found while building* is empty, no task commits, nothing is built on a 🔴, and the record and verification tasks name lint, unit, integration and e2e.
- Ripple: `seed.sh`, `preview.sh`, `deploy.sh` usage, README 510/532, `values.yaml:41` and D58's text are in the map. The only unmerged branch is `fix/labels-format`, which is unrelated. No new route, so no ingress change.
