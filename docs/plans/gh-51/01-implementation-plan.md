# Demo reset — implementation plan

> **For agentic workers:** this plan is executed by `scripts/deliver.sh`: the test-writer does every
> RED task, the code-writer every GREEN one. Three project rules override the superpowers skills.
> **Never commit** — every task ends with the worktree dirty. **Red first** — no production code
> until the test-reviewer has approved the failing tests. **Plans live in `docs/plans/`.**

**Goal:** `seed reset` empties every store of a demo deploy, loads the team and the first two weeks
of the corpus moved to now, and starts a new cycle; a visitor's SPA sees the new cycle within 60 s
and starts again at `#general` with a notice.

**Architecture:** A new `seed reset` command in `tools/seed` (`seed/reset.py`) built from three
parts: pure rules in `seed/demo.py` (the opening, the time shift, the env switches), store-emptying
in `seed/stores.py` (shared with `seed load --force` for the search index), and `seed/load.py`'s
existing writers for the rows. It holds a Postgres advisory lock on Auth's database for the whole
run and writes `demo:cycle` to R1 last. Auth's `GET /auth/config` reads that key in demo mode,
failing open to null. The SPA polls the config every 60 s with TanStack Query while it holds a
viewer session; a new non-null cycle takes a fresh viewer token, resets every query, goes to `/`
and shows a notice. `scripts/seed.sh --reset` and a demo preview's `preview up` run it.

**Tech Stack:** Python 3.12, SQLAlchemy 2 async, redis-py, elasticsearch-py 9, boto3, FastAPI,
pytest + testcontainers · React 19, TanStack Query 5.101, Vitest + MSW · bash 3.2.

**Issue:** `docs/plans/gh-51/00-issue.md` — read it first. This plan argues from it and does not
repeat it.

**Worktree:** `/home/runner/work/claude-at-work-project/caw-gh-51`, branch `feature/gh-51`, from
`main` at `e67142e`.

## Decisions

Decided by the issue:

| # | Question | Answer |
|---|---|---|
| 1 | The command and its guard | `seed reset`; refuses and changes nothing unless `DEMO_MODE` is true in its own environment |
| 2 | What it empties | All tables but `alembic_version` in Auth, Messaging, Canvas, Asset; R1; `jobs:index` and `jobs:index:dead`; every object in `collabhub-assets`; the search index, deleted and recreated by `worker.index.ensure_messages_index` |
| 3 | What it loads | The team, workspaces, channels, the viewer, and messages before *first + `DEMO_OPENING_DAYS`* (default 14) with their reactions and mentions; no designs |
| 4 | Time | One shift for every opening timestamp; the last lands one minute before the reset started; ids unchanged |
| 5 | The cycle | A UUID v7 at R1 `demo:cycle`, written last; `cycleId` on `/auth/config`, null when absent or R1 unreachable |
| 6 | One at a time | A Postgres advisory lock on the Auth database for the whole run; a second reset exits with a message |
| 7 | The SPA | Reads config at start and every 60 s in demo mode; a different non-null cycle → drop the cache, `/`, notice `The demo started again from the beginning.` until dismissed; null changes nothing |
| 8 | Scripts | `preview up` under `DEMO_MODE=1` runs `seed reset`; `scripts/seed.sh --reset` against compose or k3d with `DEMO_MODE` passed through |
| 9 | `seed load --force` | Also empties the search index as decision 2 does |
| 10 | The record | D59 beside D58; D29 noted; doc 01, 06, ch10 seed design, `.env.example`, README |

Taken in this plan — each needs the plan-reviewer's yes or no:

| # | Question | Answer | Why, and the alternative |
|---|---|---|---|
| 11 | Where the reset lives | `seed/reset.py`, writing rows through `seed/load.py`'s own `_ids`, `_load_auth`, `_load_messaging`, `_load_demo_viewer`, `_index`, `with_origin` | The rows must be exactly what `seed load --demo` writes (Req 3); one writer, not two. Pure rules go in `seed/demo.py` so they are unit-tested |
| 12 | "All tables" | One constant `DO` block per database that truncates every table in `current_schema()` but `alembic_version`, quoting names with `format('%I')` inside Postgres (Task 6) | A table added later is emptied too, which hard-coded lists like `_TRUNCATE_AUTH` miss. The statement is constant text, so CH006 holds. Alternative: four constant lists, and a test that compares them to `pg_tables` |
| 13 | Emptying R1 — **assumed** | `FLUSHDB` on the R1 URL's database, not `FLUSHALL` | "R1 entirely" is the R1 instance; in tests (and any deploy sharing one Redis by index, testkit `containers.py:40-45`) `FLUSHALL` would wipe R3 and R2 too. Cost of changing: one call |
| 14 | Emptying R3 | `DEL jobs:index jobs:index:dead`; the consumer group goes with the stream | The Worker re-creates the group from id `0` on its next `NOGROUP` (`worker/consumer.py:151-169`), so the opening's jobs, queued after, are all read |
| 15 | Emptying the bucket — **assumed** | boto3 `list_objects_v2` + `delete_objects` (≤1000 a call) in `seed/stores.py`, path-style, region `garage`, as `asset/object_store.py:69-85` builds its client; Asset's `ObjectStore` protocol is not extended | A delete-everything does not belong on a service's store. The S3 API serves Garage and any S3 store; Azure Blob would need this one function swapped (dev/demo tool only) |
| 16 | Emptying search | `resolve_index(name=["messages", "messages-v1"], ignore_unavailable=True)` (elasticsearch-py `_async/client/indices.py:5150`), delete every concrete index it returns — an alias's targets and a concrete `messages` alike — then `ensure_messages_index`; if that fails because `messages` exists as an index (a Worker upsert auto-created it in the gap), delete it and ensure once more | Deleting through an alias name is refused by Elasticsearch; the issue names the auto-created index as the hazard |
| 17 | `tools/seed` depends on `collabhub-worker` | Added to its `pyproject.toml` and `uv.lock` | Today the import works only because the root venv installs every member; the issue's assumption, made true (see *Corrections* 2) |
| 18 | Order inside a reset | demo check → lock → R1 → four databases → streams → bucket → search → load opening (Auth, Messaging, viewer) → queue → `demo:cycle` → unlock | The issue's timeline. A failure anywhere leaves R1 without `demo:cycle`, so `cycleId` is null and the SPA keeps its cycle |
| 19 | "Before the first message plus N days" — **assumed** | First = least `created_at` in the whole package; cutoff strict (`<`); `now` taken when `reset()` is entered, before the lock | "Dated before" is strict. Changing to inclusive is one operator and one test |
| 20 | What moves — **assumed** | Only messages' `created_at` (reactions, read markers and mentions take theirs from the message, as `load.py` already does). Users, workspaces, channels and memberships keep the story's start date | The issue's "opening timestamps" are the messages'. A channel created in June holding December messages reads fine. Cost: shift `_story_start` too |
| 21 | Links in the opening — **assumed** | `with_origin` runs on the whole package, then the opening is cut, so a `{{message:id}}` always resolves; a design link in the opening stays and opens the not-found view, since no design is loaded | Cutting first would make `with_origin`'s lookup raise on a link to a later message. Dropping design-link messages later is one filter |
| 22 | The lock and the exits — **assumed** | `pg_try_advisory_lock(0x5EED0D59)` on one Auth connection held for the run (Auth's own lock is `0x0C011AB1`, `identities.py:62`), through `seed.stores.seed_lock`. `seed reset` exits **2** when not in demo mode (`seed reset refuses: DEMO_MODE is not on; nothing was changed`), **3** when locked (`another seed load or reset is running; nothing was changed`), on stderr | Distinct codes let issue C tell "skip" from "broken". Cost: two literals |
| 23 | Parsing `DEMO_MODE` and `DEMO_OPENING_DAYS` — **assumed** | `DEMO_MODE` through pydantic's `TypeAdapter(bool)`, as every service's `Settings.demo_mode` reads it; unset or empty is off; a value pydantic rejects is refused. `DEMO_OPENING_DAYS`: unset or empty → 14; a positive integer → it; anything else refused naming the variable | The seed tool agrees with the services on what "demo mode" means |
| 24 | Where `demo:cycle` is named | `auth.cycle.DEMO_CYCLE_KEY = "demo:cycle"` and `read_cycle(redis) -> str | None` (fails open on `RedisError`); the seed tool imports the constant | One definition, as `auth.identities` names the viewer for both (gh-50) |
| 25 | `cycleId` outside demo mode — **assumed** | Always null; R1 is read only when `demo_mode` is on | An ordinary deploy never has the key and gains no R1 read per page load. Cost: drop one condition |
| 26 | `seed load --force` and search — **assumed** | `load(..., elasticsearch_url=None)`; with `force` and a URL, search is emptied (decision 16) before loading — **on every `--force`, whether or not the stack already has users or messages**, so outside today's "already loaded" branch (`load.py:477-488`). In **every mode**: Req 12's "outside demo mode" is read as "also outside demo mode" (in demo mode the reset is the usual path, but a `--force` there leaves no stale documents either). The `load` command refuses `--force` without `ELASTICSEARCH_URL` (exit 2, nothing changed) | Req 12's "never leaves stale documents" through the real command — a stale index beside an empty database included — while the function's existing callers stay valid. Alternative: empty search only outside demo mode; that adds a `DEMO_MODE` read to `load` for no gain. Cost of changing: one condition |
| 27 | The SPA's poll — **assumed** | `useQuery({ queryKey: ['auth', 'config'], queryFn: api.config, enabled: <signed in with a viewer session>, refetchInterval: 60_000, refetchIntervalInBackground: true })`. The held cycle is a `useRef` (client state, D24); `nextCycle` decides | "In demo mode" read as the viewer session, as gh-50 decision 15 ties the UI to the token's role. In background too, so a hidden tab still notices within 60 s |
| 28 | "Drops its whole query cache" — **assumed** | `queryClient.resetQueries()`, not `clear()` | `clear()` removes queries under mounted observers without refetching (`query-core/src/queryCache.ts:144-164`), leaving the sidebar showing stale rows; `resetQueries` empties every query and refetches the active ones (`queryClient.ts:256-274`). Not awaited before `navigate`: an awaited reset would refetch the old route's queries first. Pinned by `a_new_cycle_drops_the_cache…` (the sidebar's held list) and `an_unchanged_cycle_keeps_the_cache` |
| 29 | Another workspace — **assumed** | On a new cycle the SPA first asks a **bare** viewer token, `session.restartViewer()`, so it lands where a bare request lands (`CollabHub`, `identities.viewer_membership`) | Northwind also has a channel named `general` (test bible `bible.yaml:279-281`), so `/` alone would open Northwind's. `restartViewer` waits its turn in the `spending` queue like `changeWorkspace`; a failure keeps the session |
| 30 | The notice — **assumed** | Fixed at the top of the viewport: `<div role="status" data-testid="demo-restarted">The demo started again from the beginning. <button>Dismiss</button></div>`, rendered by `App` outside `Routes`, so it survives the navigation | Rendering it in `ChatLayout` would tie it to a component that may remount on the way to `/` |
| 31 | `seed.sh` — **assumed** | `--reset` runs `seed reset`; with `--force` or `--demo` it dies (`--reset empties every store and writes the viewer; drop --force and --demo`). `DEMO_MODE` comes from the caller's environment only, never `.env`. Every run now gives the loader `ELASTICSEARCH_URL`; `--reset` adds R1, Garage and Asset. Local ports: R1 56380, Elasticsearch 59200, Garage 53900 on k3d; compose's own 9200 and 3900, R1 through `docker-compose.seed.yml` | A demo reset must be asked for on purpose. High ports keep a k3d forward clear of a running compose stack |
| 32 | `preview_seed_demo` | Runs `seed.sh --target k3d --reset` with `NAMESPACE`, `APP_ORIGIN` and `DEMO_MODE` passed explicitly | Req 11 |
| 33 | The register | **D59** 🟢 once built, beside D58; D29 stays 🔴 with a note; an ADR with `adr-writer` | |
| 34 | `seed load` against a running reset — **assumed** | `load()` takes the same `seed_lock` on the Auth database for its whole run, force or not; held → `SeedInProgress`, nothing changed; the `load` command exits **3** with decision 22's message | Both truncate the same tables and delete the same index, and a reset would otherwise write a fresh `demo:cycle` over a corpus `load` put there. One lock, one key, for every writer of the seeded stores — which also makes issue C's scheduled reset safe beside an operator's `seed.sh --force`. Alternative: lock only `--force`; a plain load on an emptied stack mid-reset would still interleave. Cost of changing: one `async with` |

Nothing here builds on a 🔴 entry. The nearest is **D29** (a reindex path): the reset deletes and
recreates `messages-v1` and re-queues `message.upsert` jobs exactly as `seed load` does — no
reindex job, no `messages-v2`, no Messaging endpoint — so an ordinary deploy still has no way to
rebuild its index, and D29 stays open. **D16** (tombstone retention) is untouched: nothing is
hard-deleted by rule, the stores are emptied whole. **D38** is untouched: `restartViewer` is a
viewer call and spends no cookie.

## Corrections to the issue

1. **Req 6 says the viewer's markers are at "the newest opening message"; gh-50 put them at the
   newest *top-level* message** (gh-50 plan decision 26, `load.py:426-455`), because unread counts
   top-level messages only (D8a). The reset reuses `_load_demo_viewer`, so the marker is the newest
   top-level opening message. Task 2's marker test fixes this.
2. **The issue assumes `tools/seed` can import `worker.index`.** It runs only because the root venv
   installs every member; `tools/seed/pyproject.toml` does not list `collabhub-worker`. Task 6 adds it.
3. **Checked, holding:** Auth keeps no in-process copy of a user or workspace — its caches are in R1
   (`auth/settings.py:70-73`), which the reset empties; k3d's Secrets carry every credential the
   reset needs (`charts/collabhub-deps/templates/app-secrets.yaml:63-64, 107-113`), and Elasticsearch
   and Garage are plain Services (`elasticsearch:9200`, `garage:3900`).

## Test approach — recommendation to the test pair

**TDD.** The visitor's journey matters, but demo mode cannot run on the e2e stack (gh-50 plan,
*Corrections* 2: a second Auth sharing a key and a second SPA build). The reset's rules are unit
tests, its stores integration tests against real containers, the notice Vitest at `App` level, and
the cycle on a real preview a smoke test the acceptance-reviewer runs.

| Behaviour | Layer | File |
|---|---|---|
| The opening's cutoff, the time shift, `DEMO_MODE` and `DEMO_OPENING_DAYS` | unit | `tools/seed/tests/unit/test_demo.py` |
| `seed reset` against four databases, R1, R3, Elasticsearch and Garage; the lock; the cycle last; the command's refusal | integration | `tools/seed/tests/integration/test_reset.py` |
| `seed load --force` leaves no stale search document | integration | `tools/seed/tests/integration/test_load.py` |
| `cycleId` from R1, null without it or without R1 | integration | `auth/tests/integration/test_demo_mode.py` |
| `seed.sh --reset`, `preview up` resetting | unit (bash) | `testkit/tests/unit/test_seed_script.py`, `test_demo_scripts.py` |
| `nextCycle` | Vitest | `features/demo/cycle.test.ts` |
| `restartViewer` | Vitest | `lib/auth/session.test.ts` |
| The poll, the notice, each path of the issue's table | Vitest | `App.cycle.test.tsx` |
| A demo preview has a cycle | smoke | `tests/smoke/test_platform.py` |

**What no test covers:** the search race of decision 16 (a Worker upsert landing between delete and
create) — its branch is read in review; two tabs (each tab's `App` holds its own cycle in a ref,
nothing is shared through storage, so one `App`'s test is each tab's); `seed.sh --target compose`
(it reads the developer's `.env`; the k3d path is tested); the Worker indexing the opening after a
real reset — the acceptance pass searches the preview (Acceptance 3).

**Baseline**, from `docs/test-report.md` at `bd859f5119f0-dirty` (HEAD is `e67142e`): unit 3523
passed, 11 skipped; integration 857 passed; end-to-end 36 passed; lint failed —
`tools/delivery/delivery/labels.py` not `ruff format`-clean, there before this branch (gh-50 *Found
while building* 5). Expected counts are "N or more".

## Global constraints

- **Dev and demo tool only** (D25 as the issue restates it): the reset writes each service's
  database directly, never through the Worker; no service gains a route or a job type.
- **Fail open on R1** for `cycleId` (Req 8), like the denylist (Conventions §5.2): a `RedisError`
  is null, never a 500.
- No new public route: `/api/v1/auth/config` exists and is routed (`ingress.yaml`, checked under
  gh-50). No chart change: `demo.enabled` already carries `DEMO_MODE` to Auth.
- One new env var, `DEMO_OPENING_DAYS`, read only by the seed tool: `.env.example` only. The seed
  command also reads existing names — `ASSET_POSTGRES_DSN`, `REDIS_CACHE_URL`, `ELASTICSEARCH_URL`,
  `OBJECT_STORE_ENDPOINT`, `OBJECT_STORE_ACCESS_KEY`, `OBJECT_STORE_SECRET_KEY`,
  `OBJECT_STORE_BUCKET` (default `collabhub-assets`). `SEED_REDIS_CACHE_PORT=56380` goes into
  `.env.example` beside `SEED_REDIS_STREAMS_PORT`.
- No OpenAPI change: Auth's SPA types are hand-written (`lib/auth/api.ts`, D23), and `AuthConfig`
  already has `cycleId: string | null`.
- Zustand holds no server state (D24): the config is a query; only the held cycle id is client
  state.

## File map

Paths shortened from `src/services/` and `src/frontend/src/` where obvious.

| File | Change | Responsibility | Task |
|---|---|---|---|
| `tools/seed/tests/unit/test_demo.py` | create | the rules | 1 |
| `tools/seed/tests/integration/conftest.py` | modify | `asset_dsn`, `cache_url`, `ASSET_TABLES` in `empty` | 2 |
| `tools/seed/tests/integration/test_reset.py` | create | the reset | 2 |
| `tools/seed/tests/integration/test_load.py` | modify | Req 12 | 2 |
| `auth/tests/integration/test_demo_mode.py` | modify | `cycleId`; the existing config test flushes R1 | 3 |
| `testkit/tests/unit/test_seed_script.py` | create | `seed.sh --reset`, load's ES | 4 |
| `testkit/tests/unit/test_demo_scripts.py` | modify | the preview resets — an existing test the change breaks | 4 |
| `features/demo/cycle.test.ts` · `App.cycle.test.tsx` | create | rule; poll and notice | 5 |
| `lib/auth/session.test.ts` | modify | `restartViewer` | 5 |
| `tests/smoke/test_platform.py` | modify | a demo deploy has a cycle | 5 |
| `tools/seed/seed/demo.py` · `stores.py` · `reset.py` | create | rules; emptying and the seed lock; the command | 6 |
| `tools/seed/seed/load.py` · `stages.py` · `pyproject.toml` · `uv.lock` | modify | `Dsns.asset`, search on `--force`, the seed lock; register `reset`; the worker dependency | 6 |
| `auth/auth/cycle.py` · `routers/demo.py` · `schemas.py` · `main.py` | create · modify ×3 | read the cycle; `app.state.cache` | 7 |
| `scripts/seed.sh` · `scripts/lib/preview.sh` · `scripts/deploy.sh` · `docker-compose.seed.yml` · `.env.example` | modify | `--reset`, the stores' ports, the preview | 8 |
| `features/demo/cycle.ts` · `useDemoCycle.ts` · `DemoRestartedNotice.tsx` | create | rule; poll; notice | 9 |
| `lib/auth/session.ts` · `lib/auth/api.ts` · `App.tsx` | modify | `restartViewer`; doc comment; mount hook and notice | 9 |
| `docs/design/{01,05,06,07}-*.md` · `docs/plans/ch10/01-seed-data-design.md` · `README.md` · `charts/collabhub/values.yaml` (comment) · `worker/worker/index.py` (docstring) · `docs/adr/…-demo-reset.md` | modify · create | the record | 10 |

Deliberately unchanged: `charts/collabhub/templates/*` (no new app env); `tests/bdd/conftest.py`
(no table); `docker-compose.yml` (Elasticsearch 9200 and Garage 3900 are already published);
`asset/object_store.py` (decision 15); `src/frontend/src/test/api.ts` (`auth.config` and
`auth.viewer` exist, `api.ts:479-487`).

## How this plan runs

| Phase | Tasks | Who | Ends with |
|---|---|---|---|
| **RED** | 1–5 | test-writer | failing unit, integration, bash and Vitest tests, each for the reason given; the smoke test written — **test-reviewer gate** |
| GREEN — seed tool | 6 | code-writer | Tasks 1–2 pass |
| GREEN — Auth | 7 | code-writer | Task 3 passes |
| GREEN — scripts | 8 | code-writer | Task 4 passes |
| GREEN — SPA | 9 | code-writer | Task 5's Vitest passes; `tsc` clean |
| Finish | 10–11 | code-writer | the record, then verification |

---

## Task 1: The opening's rules (RED)

**Files:** `tools/seed/tests/unit/test_demo.py` (create)

**Interfaces** — `seed.demo` (Task 6):
- `OPENING_DAYS: int = 14`
- `opening(pkg: Package, *, days: int = OPENING_DAYS) -> Package` — messages with `created_at <
  first + days` where *first* is the least `created_at` in `pkg.messages`; a reply whose root is not
  kept is dropped; `designs=[]`; every other field as given. `dataclasses.replace`, never mutate.
- `moved_to(pkg: Package, now: datetime) -> Package` — every message's `created_at` plus one
  delta, so the latest is `now - 1 minute`; ids, bodies, roots and reactions unchanged.
- `demo_mode_on(environ: Mapping[str, str]) -> bool` — decision 23; raises `ValueError` naming
  `DEMO_MODE` for a value pydantic refuses.
- `opening_days(environ: Mapping[str, str]) -> int` — decision 23; `ValueError` naming
  `DEMO_OPENING_DAYS`.

Build `Package(manifest={}, bible=BIBLE, facts=[], bait=[], messages=[…])` in memory, `BIBLE` from
`tests/fixtures/story/bible.yaml` as `test_load.py:16` reads it, `SeedMessage` rows as its `m()`
helper does — but spread over **days**, and handed over **out of time order**, so "first" by list
and "first" by time differ. Every test imports `seed.demo`: red for the file is
**`ModuleNotFoundError: No module named 'seed.demo'`**.

| Test | Proves |
|---|---|
| `test_the_opening_is_every_message_before_the_cutoff` | first F (not first in the list); F+13 d 23:59:59 kept; **F+14 d exactly left out**; F+15 d left out; reactions kept on the kept rows |
| `test_days_moves_the_cutoff` | the same package with `days=1` keeps only messages before F+1 d; with `days=20`, F+15 d is kept |
| `test_a_reply_after_the_cutoff_is_left_out_though_its_root_is_in` | root at F, reply at F+20 d → root kept, reply not |
| `test_a_reply_in_the_opening_keeps_its_root` | root F, reply F+1 d → both, `thread_root` intact |
| `test_the_opening_has_no_designs` | a package with one `Design` → `opening(...).designs == []` and the messages still there |
| `test_moving_puts_the_latest_message_one_minute_before_now` | the latest *by time* (not last in the list) is `now - 60 s` exactly |
| `test_moving_keeps_order_gaps_and_ids` | gaps of 1 min, 3 h and 2 d between consecutive messages are the same after; ids, bodies, `thread_root`s equal; the earliest is moved by the same delta |
| `test_demo_mode_on_reads_the_services_values` | `1`, `true`, `True` → on; unset, `""`, `0`, `false` → off; `maybe` → `ValueError` mentioning `DEMO_MODE` |
| `test_opening_days_defaults_to_14_and_reads_DEMO_OPENING_DAYS` | unset and `""` → 14; `7` → 7; `0`, `-1`, `two` → `ValueError` mentioning `DEMO_OPENING_DAYS` |

- [ ] Write, run (`uv run pytest tools/seed/tests/unit/test_demo.py`), record the red. Leave uncommitted.

## Task 2: The reset against real stores (RED)

**Files:** `tools/seed/tests/integration/{conftest.py, test_reset.py, test_load.py}`

**Interfaces** — `seed.stores` and `seed.reset` (Task 6):

```python
# seed/stores.py — imported by both seed.load and seed.reset (reset imports load, so the lock
# can't live in reset without a cycle)
SEED_LOCK_KEY = 0x5EED0D59
class SeedInProgress(RuntimeError): ...
@asynccontextmanager
async def seed_lock(auth: AsyncEngine) -> AsyncIterator[None]   # one connection, held; try-lock or raise

# seed/reset.py — re-exports SeedInProgress
class NotDemoMode(RuntimeError): ...
@dataclass(frozen=True)
class Bucket:  endpoint: str; access_key: str; secret_key: str; name: str = "collabhub-assets"
@dataclass(frozen=True)
class Stores:  auth: str; messaging: str; canvas: str; asset: str   # DSNs
               cache_url: str; streams_url: str; elasticsearch_url: str; bucket: Bucket
async def reset(pkg: Package, stores: Stores, *, demo_mode: bool, origin: str | None = None,
                days: int = 14, now: datetime | None = None) -> LoadReport
```

`seed reset <package>` reads every store from the environment (Global constraints) and exits 0, 2
or 3 (decision 22). `seed.load.load(…, elasticsearch_url: str | None = None)` runs inside
`seed_lock` (decision 34); `Dsns` gains `asset: str | None = None`.

**conftest** (test helpers, no production import at module level): `asset_dsn` as `canvas_dsn`
with `asset.migrations.upgrade_to_head`; `ASSET_TABLES = ("assets",)` added to `empty`;
`cache_url` = `redis_server.url(RedisRole.CACHE)`. Garage is `garage_server`, Elasticsearch
`elasticsearch_url` / `elasticsearch` (testkit).

**`test_reset.py`** imports `seed.reset` at the top — every test needs it, so the red for the file
is **`ModuleNotFoundError: No module named 'seed.reset'`**. Its `reset_pkg` fixture (first message
F = 2026-09-14 10:00 UTC): `architecture` root at F, reply at F+1 d, reply at **F+20 d**; `general`
`hi all` at F+2 d and `@ada later` at **F+15 d**; `general` `@ada can you try it?` at F+3 d; the DM at
F+4 d; `random` has none. Reactions on the F+1 d reply and on the F+20 d reply, so "only the
opening's" is told apart. The opening is five messages. A `planted` fixture first runs `load(…,
demo=True)` with the whole package (so every reloaded table holds *more* than the opening), then
plants, through each service's own models: an `assets` row; a Canvas design (`designs_pkg`'s shape)
with a `document_updates` and a `document_members` row on it; `external_identities`,
`user_preferences` and `refresh_tokens` rows for a bible person; a `message_attachments` row on a
loaded message — so **every table in the four `models.py` holds a row** (Auth: `users`,
`user_preferences`, `external_identities`, `workspaces`, `workspace_members`, `refresh_tokens`;
Messaging: `channels`, `channel_members`, `channel_reads`, `messages`, `message_attachments`,
`message_mentions`, `message_reactions`; Canvas: `documents`, `document_state`, `document_updates`,
`document_members`; Asset: `assets`). Then R1 keys `auth:revoked:x` and `demo:cycle` = `old`; on R3,
`jobs:index:dead` with one entry, a `worker` group on `jobs:index`, and **`jobs:keep`**, a stream
with one entry that is neither of the issue's two; two objects in the bucket (one under a prefix);
`ensure_messages_index` plus one document for a message id not in the package, refreshed. Tests call
`reset(…, demo_mode=True, now=NOW)` with `NOW` = 2026-12-05 12:00 UTC unless they say otherwise.
testkit's R1 (`/0`) and R3 (`/2`) are one Redis server (`testkit/containers.py:40-45`), which is
what lets `jobs:keep` catch a `FLUSHALL` and the MONITOR test below see both on one sequence.

| Test | Proves |
|---|---|
| `test_without_demo_mode_nothing_changes_and_with_it_everything_does` | `demo_mode=False` raises `NotDemoMode`; every planted thing is still there (message count 7, both R1 keys, the dead stream, the stale document, both objects, the asset row). Then `demo_mode=True` on the same stores: `auth:revoked:x` gone — the positive |
| `test_every_table_but_alembic_version_is_emptied` | **first, before the reset**: every `pg_tables` row in `public` but `alembic_version`, in each database, counts ≥ 1 — so a table the fixture forgot fails here rather than passing at 0. After: every such table not in the reloaded set (`users`, `workspaces`, `workspace_members`, `channels`, `channel_members`, `messages`, `message_reactions`, `message_mentions`, `channel_reads`) counts 0 — read from `pg_tables`, so a future table is covered; `alembic_version` still holds one row in each; `messages` is exactly the five opening ids |
| `test_r1_holds_only_the_new_cycle` | R1's keys are exactly `["demo:cycle"]`, its value not `old` |
| `test_the_streams_hold_only_the_openings_jobs` | `jobs:index:dead` is gone; `jobs:index` has exactly five entries, their `messageId`s the opening's; the `worker` group is gone (`XINFO GROUPS` empty); **`jobs:keep` still holds its one entry** — fails a `FLUSHALL` for R1 (decision 13) and a `FLUSHDB` of R3 (Req 2's "the two streams") |
| `test_the_bucket_is_emptied_and_kept` | `list_objects_v2` returns no key (both planted, prefix included); `head_bucket` still succeeds |
| `test_search_is_rebuilt_empty_and_mapped` | `messages` is an alias for `messages-v1` only; the stale document is gone; `get_mapping` is `worker.index.MESSAGES_MAPPINGS`; indexing a document with an unknown field is refused (strict) |
| `test_search_with_no_index_at_all_is_created` | the `elasticsearch` fixture's empty cluster (nothing planted there): reset succeeds and `messages` → `messages-v1` |
| `test_a_concrete_messages_index_is_replaced_by_the_alias` | plant a concrete index named `messages` (what an auto-create makes) instead of the real one → after reset `messages` is an alias to `messages-v1` |
| `test_the_team_and_the_opening_are_loaded_and_nothing_else` | users = bible people + the viewer; workspaces 2; channels = bible; messages = the five ids; reactions only on opening messages; a mention row for `@ada can you try it?`, none for `@ada later`; Canvas `documents` 0 |
| `test_the_opening_is_moved_to_now` | the newest `created_at` is `NOW - 1 min`; consecutive gaps equal the package's (1 d, 1 d, 1 d…); ids unchanged; a reaction's `created_at` equals its message's moved one |
| `test_ids_that_outlive_a_reset_are_the_same` | channel, workspace and user ids after `load` (captured before the plant) equal those after a reset and after a second reset; the viewer's id is `00000000-0000-7000-8000-00000000d3e0` |
| `test_the_viewers_markers_are_each_public_channels_newest_opening_top_level_message` | `architecture` → the root (not the F+1 d reply, not the F+20 d one); `general` → `@ada can you try it?` (not `later`); `random` none; no viewer marker in the DM |
| `test_a_reset_that_cannot_reach_search_queues_nothing_loads_nothing_and_writes_no_cycle` | `elasticsearch_url="http://127.0.0.1:1"` (refused): `reset` raises; `jobs:index` holds **no** entry (it was deleted, and nothing was queued before the search step), `messages` counts 0, `demo:cycle` absent. Proves index-before-queue by order, not by clocks: a build that queues (or loads) before rebuilding search leaves entries here. Each job's `createdAt` being the moved time is asserted in `…moved_to_now` |
| `test_the_cycle_is_a_new_uuid7_written_after_the_last_job` | a `redis.asyncio` `monitor()` on the shared testkit server is entered **before** the reset and drained by a task; after the reset, the test sends `ECHO end-of-reset` and reads until it (the anchor). In that one server-ordered sequence: exactly one `SET demo:cycle …` on db 0, and its position is after every `XADD jobs:index …` on db 2 (there are five). `demo:cycle` parses as a UUID, version 7; a second reset writes a different one. One sequence, one clock: a build writing the cycle before `_index` fails whatever the milliseconds (`redis/asyncio/client.py:905-984`: `MonitorCommandInfo` carries `db` and `command`) |
| `test_a_reset_that_fails_part_way_leaves_no_cycle` | `Bucket` with a wrong secret: `reset` raises; `demo:cycle` (planted `old`) is absent — emptied at the start, never rewritten |
| `test_a_held_lock_refuses_a_reset_and_changes_nothing` | the test takes `pg_try_advisory_lock(1592593753)` (the literal) on its own Auth connection: `reset` raises `SeedInProgress`, nothing planted changed; after `pg_advisory_unlock`, the same call succeeds |
| `test_two_resets_at_once_one_runs_and_one_exits` | `asyncio.gather(reset(…), reset(…), return_exceptions=True)`: exactly one `SeedInProgress`, one `LoadReport`; messages exactly the five, no duplicate — run once with each listed first |
| `test_a_load_and_a_reset_at_once_one_runs_and_one_exits` | `asyncio.gather(load(whole pkg, force=True, demo=True, elasticsearch_url=…), reset(…), return_exceptions=True)`, parametrized with each listed first: exactly one `SeedInProgress`, and the stores hold exactly the other's corpus, judged by **which one raised** (start order doesn't fix who wins the lock): reset refused → the seven messages and `demo:cycle` still `old`; load refused → the five and a new cycle. Fails a `load` without the lock: neither raises (decision 34) |
| `test_the_command_refuses_without_DEMO_MODE_and_runs_with_it` | `await asyncio.to_thread(seed.cli.main, ["reset", str(path)])` (the command runs `asyncio.run`; a thread has no loop), environment set by `monkeypatch` with every store's variable: `DEMO_MODE` unset → 2, stderr names `DEMO_MODE`, nothing changed; `DEMO_MODE=1` → 0 and `auth:revoked:x` gone |

**`test_load.py`** additions. The file's top-level import stays `from seed.load import …` (it
exists); `seed.stores` is imported **inside** the one test that needs it, so the file's existing
tests keep running at red:

| Test | Proves | Expected red |
|---|---|---|
| `test_force_reload_leaves_no_stale_search_document` | stale document planted; `load(force=False, elasticsearch_url=…)` on the empty stack keeps it (positive: only force clears), then `load(force=True, …)` → gone, `messages` → `messages-v1`, mapping strict | `TypeError: load() got an unexpected keyword argument 'elasticsearch_url'` |
| `test_force_on_an_empty_stack_still_empties_search` | no users or messages, a stale document in `messages-v1`: `load(force=True, elasticsearch_url=…)` → the stale document is gone. Fails a build that empties search only inside the "already loaded" branch (decision 26) | `TypeError`, as above |
| `test_load_force_without_an_elasticsearch_url_is_refused` | `cli.main(["load", path, "--force"])` in a thread, `ELASTICSEARCH_URL` unset, a loaded stack: exit 2, stderr names `ELASTICSEARCH_URL`, the messages are still there | exit 0 ≠ 2 (today `--force` truncates and reloads) |
| `test_a_held_lock_refuses_a_load_and_changes_nothing` | the test holds `pg_try_advisory_lock(1592593753)` on its own Auth connection over a loaded stack: `load(force=True, …)` raises `seed.stores.SeedInProgress`, the messages and the stale document are still there; after unlock, the same call succeeds (positive) | `ModuleNotFoundError: No module named 'seed.stores'` (the in-test import) |

- [ ] Write, run (`uv run pytest tools/seed/tests/integration`), record each red. Leave uncommitted.

## Task 3: `cycleId` on Auth (RED)

**Files:** `src/services/auth/tests/integration/test_demo_mode.py` (modify)

**Interface** (Task 7): `auth.cycle.DEMO_CYCLE_KEY = "demo:cycle"`, `async read_cycle(redis) -> str |
None`; `GET /api/v1/auth/config` → `{"demoMode": bool, "cycleId": str | null}` (decision 25).

| Test | Proves | Expected red |
|---|---|---|
| `test_config_says_demo_mode_in_both_modes` (existing) | gains the `redis_cache` fixture, so R1 is flushed and its `cycleId: None` is deterministic | passes — a helper change |
| `test_config_carries_the_cycle_from_r1_in_demo_mode` | `redis_cache.set("demo:cycle", X)`: demo on → `cycleId == X`; demo off, same key → null; key deleted, demo on → null | `None != X` |
| `test_config_cycle_is_null_when_r1_is_unreachable` | demo on, settings with `redis_cache_url="redis://127.0.0.1:1/0"` → 200 `{"demoMode": true, "cycleId": null}` | **passes at red — pins fail-open**; fails a build that lets `RedisError` reach the handler (500) |

The key is the literal `"demo:cycle"` in the test, not an import.

- [ ] Write, run, record. Leave uncommitted.

## Task 4: The scripts (RED)

**Files:** `testkit/tests/unit/test_seed_script.py` (create), `test_demo_scripts.py` (modify)

**Interfaces** (Task 8): `scripts/seed.sh --reset` (decision 31). On k3d it port-forwards
`svc/postgres` 55432, `svc/redis-streams` 56379, `svc/elasticsearch` 59200, and with `--reset` also
`svc/redis-cache` 56380 and `svc/garage` 53900; reads `POSTGRES_DSN` from `collabhub-asset` and
`OBJECT_STORE_ACCESS_KEY` / `OBJECT_STORE_SECRET_KEY` from it; runs `uv run --all-packages seed
reset <package>` with `ASSET_POSTGRES_DSN` rewritten to `localhost:55432`,
`REDIS_CACHE_URL=redis://localhost:56380/0`, `ELASTICSEARCH_URL=http://localhost:59200`,
`OBJECT_STORE_ENDPOINT=http://localhost:53900`, `DEMO_MODE` as the caller's. `preview_seed_demo`:
`seed.sh --target k3d --reset`.

`test_seed_script.py` runs the real `scripts/seed.sh` under `/bin/bash` as `test_demo_scripts.py`'s
`_deploy` runs `deploy.sh`: a fake-bin `PATH` with `kubectl` (records argv; for `get secret …
jsonpath={.data.X}` prints base64 of a fixed value per key — a DSN with host `postgres`, keys
`AK`/`SK`), a fake `uv` (records argv and `DEMO_MODE`, `REDIS_CACHE_URL`, `ELASTICSEARCH_URL`,
`OBJECT_STORE_ENDPOINT`, `ASSET_POSTGRES_DSN`), and a real `--package` file in `tmp_path` with its
`.sha256`. (`seed.sh` sleeps 3 s after forwarding; accepted.)

| Test | Proves | Expected red |
|---|---|---|
| `test_reset_on_k3d_runs_seed_reset_with_every_store` | `DEMO_MODE=1`: uv argv `run --all-packages seed reset <pkg>`; the five env values above, `DEMO_MODE=1`; kubectl forwarded `svc/redis-cache`, `svc/elasticsearch`, `svc/garage` | exit ≠ 0, `unknown argument: --reset` |
| `test_load_on_k3d_gives_the_loader_elasticsearch_and_no_reset_stores` | no `--reset`: argv `… seed load <pkg>`; `ELASTICSEARCH_URL=http://localhost:59200`; no `svc/redis-cache` or `svc/garage` forward | `ELASTICSEARCH_URL` unset in the record |
| `test_reset_with_force_or_demo_is_refused` | parametrized `--force`, `--demo`, each with `--reset` in both orders: exit ≠ 0, stderr contains `--reset` **and** the other flag; uv never ran | the order `--force --reset` dies on `unknown argument: --reset`, which lacks `--force` |

`test_demo_scripts.py` — **an existing test the change breaks**, so RED work: `FAKE_SEED` also records
`DEMO_MODE=${DEMO_MODE-unset}`; `test_preview_up_seeds_with_demo_after_the_app_is_installed` expects
`["seed.sh --target k3d --reset"]`; `test_a_demo_preview_seeds_with_demo_and_force` becomes
`test_a_demo_preview_resets`, expecting `--target k3d --reset`, `NAMESPACE`, `APP_ORIGIN` and
`DEMO_MODE=1`; `test_an_ordinary_preview_does_not_seed`'s positive line expects `--target k3d
--reset`. Red: the old argv `--target k3d --demo --force`.

- [ ] Write, run (`uv run pytest src/services/testkit/tests/unit/test_seed_script.py
  src/services/testkit/tests/unit/test_demo_scripts.py`), record. Leave uncommitted.

## Task 5: The SPA and the smoke test (RED)

**Interfaces** (Task 9):
- `features/demo/cycle.ts`: `nextCycle(held: string | null, read: string | null): { held: string |
  null; restarted: boolean }` — `restarted` only when `held !== null && read !== null && read !==
  held`; `held` becomes `read ?? held`.
- `lib/auth/session.ts`: `restartViewer(): Promise<void>` — demo mode only (else returns, no
  request); waits for `spending` (`while (spending) await spending`) and runs in `spend`, asking
  `api.viewer()` with **no** workspace; adopts the answer; a failure keeps the session.
- `features/demo/useDemoCycle.ts`: `useDemoCycle(): { restarted: boolean; dismiss(): void }` —
  decision 27's query; on a read, `nextCycle`; the ref is updated **before** anything is awaited; on
  `restarted`: `await session.restartViewer()`, then `void queryClient.resetQueries()` — **not
  awaited**, so leaving the old route never waits on its refetch (a design's 404 included) — then
  `navigate('/', { replace: true })`; `restarted` true until `dismiss()`.
- `features/demo/DemoRestartedNotice.tsx`: decision 30's markup; `App` renders it when `restarted`.

`cycle.test.ts` — red **`Failed to resolve import "./cycle"`**, right because every test needs it:
`test_a_first_cycle_is_recorded_without_a_restart` (null, `c1`); `test_the_same_cycle_is_nothing`
(`c1`, `c1`); `test_a_different_cycle_is_a_restart` (`c1`, `c2` → held `c2`); `test_null_keeps_the_held_cycle`
(`c1`, null → held `c1`, no restart); `test_null_with_nothing_held_is_nothing`.

`session.test.ts` additions (`session.restartViewer` is reached through the module, so the red is
**`TypeError: session.restartViewer is not a function`** per test; the file loads). Fake only
`setTimeout`, as the file does; the viewer handler answers `pair(body.workspaceId ?? HOME)`:

| Test | Proves |
|---|---|
| `restart_viewer_asks_a_bare_token_and_lands_in_its_workspace` | in `AWAY` after a switch; `restartViewer()` → the recorded body is `{}` (no `workspaceId`); `activeWorkspaceId` is `HOME` |
| `a_failed_restart_keeps_the_session` | viewer 500 → still signed in, in `AWAY`; never `signedOut` |
| `a_restart_waits_for_a_renewal_in_flight` | hold the renewal at 840 001 ms (as `a_switch_requested_during_a_viewer_renewal…` does); call `restartViewer()`; release → ends in `HOME`, the restart's request sent after the renewal's answer |
| `a_renewal_firing_during_a_restart_joins_it` | the other order: hold the restart's request; advance past the renewal instant → no second viewer request recorded; release → `HOME`, and exactly one request since the restart began |
| `a_restart_with_demo_off_sends_nothing` | default config: no `POST /auth/viewer` recorded — the positive is the first test |

`App.cycle.test.tsx` (new; fresh `App` per test with `vi.resetModules()`, a demo deploy stubbed as
`App.demo.test.tsx`'s `aDemoDeploy` does — copy it, never import a test module). `auth.config` is
re-stubbed mid-test to change the cycle. **Fake only `setInterval`** (`vi.useFakeTimers({ toFake:
['setInterval'] })`, installed before render): TanStack's `refetchInterval` is a
`timeoutManager.setInterval` (`query-core/src/queryObserver.ts:404`, `timeoutManager.ts:48`); the
session's timers stay real. Advance with `await act(() => vi.advanceTimersByTimeAsync(n))`. **Never
`vi.waitFor`** in this file: under fake timers it advances the clock every retry. Wait with Testing
Library's `waitFor`/`findBy`, which use real timers when `jest` is undefined
(`@testing-library/dom/dist/helpers.js:14-24`); note its polling interval is the faked global
`setInterval`, so it re-checks on DOM mutation — check `dist/wait-for.js` before relying on more.
Each test anchors a negative after a later positive or after a real-timer settle (`await new
Promise((r) => setTimeout(r, 50))`).

Expected red for each: the app runs as today, so no poll is made and no notice appears — the
assertion named below fails.

| Test | Proves | Red |
|---|---|---|
| `the_poll_reads_config_every_60_seconds` | after landing, config requests N; +59 999 ms → still N; +1 ms → N+1 | stays N |
| `a_new_cycle_drops_the_cache_goes_to_general_and_shows_the_notice` | on `/c/channel-random` (cycle `c1`), the sidebar showing channels `general`, `random`, `old-room`. The stubs change to `c2`, and the channel list's handler now **holds** its answer on a deferred and, when released, answers `general`, `random`, `fresh-room`. +60 000 → a bare `POST /auth/viewer` recorded; once the held channel-list request has **arrived** (the handler records it — the anchor): `old-room` is in the document nowhere and the location is still `/` (`Home` waits on `channels.isPending`, `App.tsx:135-139`). (Both with Testing Library's `waitFor`, real-timer.) Release → `fresh-room` shown, the notice, location `/c/channel-general`. Without the cache dropped, `Home` reads the cached list and redirects at once, and the sidebar keeps `old-room` while the request is held — this is what pins dec 28 | no notice |
| `an_unchanged_cycle_keeps_the_cache` | the pair to the above: the server's channel list changes to `fresh-room` but the cycle stays `c1`; +60 000 → the config request count rises by one (the anchor), then a real-timer settle → `old-room` still shown, `fresh-room` absent, no channel-list request after the poll, location unchanged | the anchor: the count stays N (no poll today). Green, it fails a build that resets or invalidates on every poll |
| `the_notice_stays_until_dismissed` | notice present after another 60 000 with `c2`; click `Dismiss` → gone; +60 000 with `c2` → not back | no notice |
| `a_first_load_during_a_reset_records_the_first_cycle_without_a_notice` | config null at start, `c1` at +60 000 → no notice, location unchanged; `c2` at +120 000 → notice (positive) | the positive half |
| `a_null_cycle_changes_nothing` | held `c1`; null at +60 000 → no notice, no extra viewer request, location unchanged; `c1` again → nothing; `c2` → notice | the positive half |
| `from_a_design_it_lands_on_general_with_the_notice_not_the_not_found_view` | on `/d/{id}`; after the change the design GET is a 404; ends at `/c/general`, notice shown, the design not-found text absent | no notice |
| `from_northwind_it_lands_on_collabhubs_general` | the channels stub answers by the bearer token's `wsp`: Northwind → `general` (`channel-nw-general`), CollabHub → `random`, `general` (`channel-general`); first token Northwind (a bare request answered with Northwind, later bare ones with CollabHub); after the change → `/c/channel-general` | no notice |
| `demo_off_never_polls` | default config, an ordinary session: +120 000 → exactly the one config request `start()` made; no notice | **passes at red — pins decision 27**; fails a build that polls in every mode |

`tests/smoke/test_platform.py`: `test_a_demo_deploy_has_a_cycle(api, demo_mode)` — skips when not
demo; `GET /api/v1/auth/config` → `cycleId` parses as a UUID, version 7. Written, not run; check
`uv run pytest tests/smoke --collect-only -p smoke.fixtures` collects.

- [ ] Write, run Vitest on the three files, record each red. Leave uncommitted.

## Task 6: The seed tool (GREEN)

- [ ] `pyproject.toml`: `collabhub-worker` in `dependencies` and `[tool.uv.sources]`; `uv lock`.
- [ ] `seed/demo.py` to Task 1's interface.
- [ ] `seed/stores.py`: `empty_databases(dsns)`, `empty_cache(url)` (`FLUSHDB`),
  `empty_job_streams(url)` (`DEL` both, names from `contracts.JOBS_INDEX` and `f"{JOBS_INDEX}:dead"`),
  `empty_bucket(bucket)`, `empty_search(url)` (decision 16), `write_cycle(url) -> str`
  (`shared.uuid7()`, `SET auth.cycle.DEMO_CYCLE_KEY`), and `SEED_LOCK_KEY`, `SeedInProgress`,
  `seed_lock(engine)` (decisions 22, 34: `SELECT pg_try_advisory_lock(:k)` on a connection kept
  open; false → raise; `finally` `pg_advisory_unlock` and close). The truncate, constant text:

```sql
-- Every table in this database but Alembic's, quoted by Postgres — never by Python (CH006).
DO $$ DECLARE tables text; BEGIN
  SELECT string_agg(format('%I.%I', schemaname, tablename), ', ') INTO tables
    FROM pg_tables WHERE schemaname = current_schema() AND tablename <> 'alembic_version';
  IF tables IS NOT NULL THEN EXECUTE 'TRUNCATE ' || tables || ' CASCADE'; END IF;
END $$;
```

- [ ] `seed/reset.py`: decision 18's order, the body inside `async with seed_lock(auth_engine)`. Rows: `pkg = moved_to(opening(
  with_origin(pkg, origin, _ids(bible).channels), days=days), now)`, then `_load_auth`,
  `_load_messaging`, `_load_demo_viewer`, `_index` (load.py's own). The command (`@command("reset",
  …)`): read the environment, map `NotDemoMode` → 2 and `SeedInProgress` → 3 with decision 22's
  messages, print the report as `load` does.
- [ ] `seed/load.py`: `Dsns.asset`; the whole of `load`'s `try` inside `seed_lock(auth)`
  (decision 34); `load(…, elasticsearch_url=None)` empties search when `force` and a URL, **before
  and outside** the `if await _count(…)` branch (decision 26); `run` passes `ELASTICSEARCH_URL`,
  refuses `--force` without it, and maps `SeedInProgress` → 3; update the module docstring.
  `stages.py` imports `reset`.
- [ ] Tasks 1 and 2 pass; `test_load.py` still passes whole. Leave uncommitted.

## Task 7: Auth (GREEN)

- [ ] `auth/cycle.py`: the constant and `read_cycle` (`GET`, `RedisError` → `None`).
- [ ] `main.py`: `app.state.cache = redis_client`. `routers/demo.py` `config`: `cycle_id=await
  read_cycle(request.app.state.cache) if demo_mode else None`. `schemas.py`: the docstring now says
  what `cycle_id` is.
- [ ] Task 3 passes. Leave uncommitted.

## Task 8: The scripts (GREEN)

- [ ] `seed.sh`: `--reset` (and decision 31's refusal), the forwards and env of Task 4, compose:
  `up -d --wait postgres redis-streams elasticsearch` plus `redis-cache garage` for `--reset`,
  `ASSET_POSTGRES_DSN` and the `OBJECT_STORE_*` keys from `.env`, Elasticsearch and Garage on
  `localhost:9200` / `:3900`; the usage block. `docker-compose.seed.yml`: `redis-cache` on
  `${SEED_REDIS_CACHE_PORT:-56380}:6379`; the put-back line names `redis-cache` too.
- [ ] `preview.sh` `preview_seed_demo` (decision 32) and its comment; `deploy.sh`'s usage lines
  42-43. `.env.example`: `DEMO_OPENING_DAYS=14` with a comment beside `DEMO_MODE`;
  `SEED_REDIS_CACHE_PORT=56380`; the `DEMO_MODE` comment names `scripts/seed.sh --reset`.
- [ ] Task 4 passes. Leave uncommitted.

## Task 9: The SPA (GREEN)

- [ ] `cycle.ts`, `session.restartViewer`, `useDemoCycle.ts`, `DemoRestartedNotice.tsx` to Task 5.
  `App.tsx`: call `useDemoCycle()` and render the notice before `<Routes>`. `api.ts`: the
  `AuthConfig` comment says what `cycleId` is.
- [ ] Task 5's Vitest passes; `App.demo.test.tsx` and `session.test.ts` still pass whole;
  `npm --prefix src/frontend run typecheck` clean. Leave uncommitted.

## Task 10: The record

- [ ] Register: **D59** 🟢 beside D58 — the reset, the opening, the cycle, the notice, the decisions
  marked assumed above (by number), built-against files. D29's row: a demo reset rebuilds the index
  from scratch for demo mode only; D29 stays 🔴. D58's text that `preview up` seeds with `--demo
  --force` now says `--reset`.
- [ ] Doc 01: the config row's `cycleId`; `demo:cycle` in R1's keys (§ near line 259). Doc 05 §4: a
  demo reset deletes and recreates the index through `ensure_messages_index`; `worker/index.py`'s
  docstring says the same in a line. Doc 06 *Demo mode*: the poll and the notice.
  `docs/plans/ch10/01-seed-data-design.md` *Loading*: the reset and the opening.
- [ ] `README.md` (lines 505-535): `DEMO_MODE=1 scripts/seed.sh --target k3d --reset`; a demo
  preview resets itself. `charts/collabhub/values.yaml:41` comment: the viewer is loaded by
  `seed.sh --reset`.
- [ ] ADR with `adr-writer`: a reset that empties and reloads over a reindex path, and a polled cycle
  over a push.
- [ ] Sweep: `grep -rn "\-\-demo \-\-force\|cycleId.*null\|always null\|wipe-and-reload" docs src
  scripts charts README.md .env.example` for text that predates this.

## Task 11: Verification

- [ ] `scripts/test.sh lint unit integration`, then `scripts/test.sh e2e`, each once. Integration
  because the seed tool and Auth change; e2e, the whole layer, because every journey mounts `App`,
  which now carries the hook. Counts at or above the baseline.
- [ ] `python3 .claude/hooks/checks/conventions.py` naming `tools/seed/seed/{demo,stores,reset,load}.py`,
  `src/services/auth/auth/{cycle,main}.py`, `src/services/auth/auth/routers/demo.py` — no `$(…)`.
  `.claude/hooks/security.sh`.
- [ ] **No deploy in this stage.** The first real run is the acceptance pass: the workflow deploys
  the `preview:demo` preview, whose `preview up` runs `seed.sh --target k3d --reset`.
- [ ] Fill in *Found while building*. Leave the worktree dirty and report.

**For the acceptance-reviewer — what the first real run should watch:** the reset's log ends with
the report and exit 0; `/auth/config` carries a UUID v7; `#general`'s newest message is "1 minute
ago" at deploy time and its oldest about 14 days before; a search for a word from it finds it once
the Worker has caught up; Designs is empty; the viewer opens `#architecture` with no unread divider.
Running `seed.sh --target k3d --reset` against the preview a second time while watching the app
shows the notice within 60 s, lands on `#general`, and a dismissed notice stays gone.

## Found while building

Round 1 (code-writer):

1. **`Dsns.asset` is carried but only `seed reset` reads it** (plan Task 6): `empty_databases`
   takes an iterable of DSNs, not a `Dsns`, because `seed.stores` cannot import `seed.load`
   (load imports stores). No test.
2. **`seed.sh` builds its forwards in a loop** over `service:local:remote` words rather than one
   `kubectl` line each; the argv per forward is the plan's. Pinned by `test_seed_script.py`.
3. **A bug in a test, not the code** — `test_seed_script.py`'s fake `kubectl` reads the secret key
   with `${*##*.data.}`, which bash applies to *each* positional parameter, so it never yields the
   bare key and `OBJECT_STORE_ACCESS_KEY` / `ASSET_POSTGRES_DSN` can never be `AK` / the DSN.
   Sent back (`reviews/code-writer-sendback-3.md`).
4. **A bug in a test, not the code** — `test_reset.py::test_without_demo_mode…` asserts the whole
   bucket listing equals the two planted keys, but `garage_server` is one bucket for the whole
   pytest session and Asset's integration tests leave objects in it, so the full
   `scripts/test.sh integration` run fails there (the files alone pass). Sent back.
5. **`scripts/test.sh lint` fails before and after this branch** on
   `tools/delivery/delivery/labels.py` (not `ruff format`-clean; the plan's baseline). Not touched:
   the delivery tool is not the code-writer's.
6. **`tools/seed/tests/integration/test_zz_probe.py`** (the test-writer's stray, a docstring only)
   is still in the tree: a test file, so the write check forbids `rm` here. A person deletes it.

## Not in this plan

- Running the reset on a schedule or at the end of a replay; posting live (issue C).
- Designs in the opening (issue C draws them).
- A reindex path for ordinary deploys (D29).
- A `tests/bdd` demo journey (gh-50 *Corrections* 2).

## Self-review

- **Requirements:** 1 → Tasks 1 (`demo_mode_on`), 2 (`…without_demo_mode…`, the command test), 6;
  2 → 2 (tables, R1, streams, bucket, search ×3), 6; 3 → 1, 2 (`…team_and_the_opening…`), 6;
  4 → 1, 2 (`…moved_to_now`), 6; 5 → 2 (`…ids_that_outlive…`), 6; 6 → 2 (markers), *Corrections*
  1; 7 → 2 (`…cannot_reach_search_queues_nothing…`); 8 → 2 (`…written_after_the_last_job`,
  `…fails_part_way…`), 3, 6, 7; 9 → 2 (lock, gather), 6; 10 → 5 (incl. the cache pair), 9;
  11 → 4, 8; 12 → 2 (`test_load.py`, empty stack included), 6.
- **Where the rules meet:** a viewer reading mid-reset → nothing special in the SPA, `a_first_load_
  during_a_reset…`; the viewer token → ids test plus the viewer's memberships reloaded (R1's
  denylist emptied by `test_r1_holds_only_the_new_cycle`); search → rebuilt before the queue; the
  Worker → streams deleted, group recreated from `0` (decision 14).
- **Paths:** first load → `a_first_load_during_a_reset…`; channel → `a_new_cycle_drops_the_cache…`;
  design → `from_a_design…`; another workspace → `from_northwind…` and `restart_viewer_asks_a_bare
  _token…`; two tabs → *What no test covers*; `DEMO_MODE` unset → `…without_demo_mode…` and the
  command test; second reset → the lock and gather tests.
- **Names:** `demo:cycle`, `cycleId`, `restartViewer`, `useDemoCycle`, `nextCycle`,
  `seed.stores.SEED_LOCK_KEY = 0x5EED0D59` (= 1592593753), `SeedInProgress`, `seed_lock`
  throughout.
- **Every writer of the seeded stores** — `seed reset` and `seed load`, force or not — goes through
  `seed_lock` (decision 34): the held-lock tests for each, and `…load_and_a_reset_at_once…`.
- **Known ripple:** `test_demo_scripts.py`'s three preview tests and `test_demo_mode.py`'s config
  test change in RED (Tasks 3, 4); no GREEN task writes a test.

## Review responses

Round 1 (`reviews/plan-reviewer-1.md`):

1. **Fixed.** `a_new_cycle_drops_the_cache…` now holds the sidebar's channel-list refetch: while it
   is held, `old-room` is nowhere and `Home` stays at `/` — both only true if the cache was dropped
   (`Home` would otherwise redirect from the cached list, `App.tsx:135-139`). Paired with the new
   `an_unchanged_cycle_keeps_the_cache`. Dec 28 and Task 5's interface now pin `resetQueries` as
   not awaited before `navigate` (the code-pair note under *Left for later stages*, settled here).
2. **Fixed.** Cycle-last is proven on one server-ordered sequence: a Redis `MONITOR` over testkit's
   shared server sees `SET demo:cycle` after every `XADD jobs:index`
   (`test_the_cycle_is_a_new_uuid7_written_after_the_last_job`). Index-before-queue is proven by
   failure, not clocks: `…cannot_reach_search_queues_nothing_loads_nothing_and_writes_no_cycle`
   replaces the `creation_date` comparison.
3. **Fixed.** Decision 34: `seed load` (force or not) takes the same lock, now `seed.stores.seed_lock`
   with `SEED_LOCK_KEY`/`SeedInProgress` (moved from `seed.reset` — reset imports load, so the lock
   can't live there); `load` exits 3 when held. Tests: `test_a_held_lock_refuses_a_load…` and
   `test_a_load_and_a_reset_at_once…`, both start orders.
4. **Fixed.** `planted` adds `jobs:keep` on R3; the streams test asserts it survives, failing a
   `FLUSHALL` and an R3 `FLUSHDB`.
5. **Fixed.** `planted` puts a row in every table of the four `models.py` (listed), and the tables
   test asserts every non-Alembic table is non-empty *before* the reset.
6. **Fixed.** Decision 26 now states the "every mode" reading as **assumed**, and that search is
   emptied on every `--force`, outside the "already loaded" branch;
   `test_force_on_an_empty_stack_still_empties_search` tells the two builds apart.
