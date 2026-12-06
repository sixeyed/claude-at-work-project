# Code review — gh-51, round 1: approved

Approved. The build does what the plan says, and every planned check is green: Vitest, typecheck,
lint, build, the seed and Auth layers I reran, and the `scripts/test.sh` evidence for unit,
integration and e2e. The record is written. Two minor findings and four unpinned behaviours are
left for the human. In every case the real code is right, by a probe or by reading.

## Expectations                 (round 1 — written before the code was opened)

**Task 6 — seed tool.**
- *Not pinned by a test:* `seed_lock` commits after `pg_try_advisory_lock` (plan-reviewer-2) and
  unlocks + closes in `finally`, on the success path and on every raise; the reset's demo check
  runs before any engine/connection is opened or anything written; `empty_search` deletes only
  concrete names `resolve_index` returns (never a wildcard — testkit allows them, a real cluster
  doesn't), and its "concrete `messages` appeared between delete and ensure" retry branch (dec 16,
  only read in review); the bucket empty paginates (>1000 keys, continuation token) and checks
  `delete_objects`' `Errors` (S3 reports per-key failures in a 200 body, not as an exception);
  boto3 client built as Asset's is (path style, region, checksum settings Garage accepts);
  `opening` drops a reply whose root is out (and a reply of a reply cannot exist); `moved_to`
  uses the latest *by time*; `load` docstring updated; `stages.py` imports `reset`;
  `pyproject.toml` + `uv.lock` list `collabhub-worker`; the command reads every env name the red
  report lists, `OBJECT_STORE_BUCKET` defaulting to `collabhub-assets`, `DEMO_OPENING_DAYS` through
  `opening_days`; refusal messages on stderr with exit 2 / 3, `main()` returns them.
- *Taken for granted:* `_load_demo_viewer` picks the newest top-level message by **id order**
  (`sorted(…, key=id)`) — right only because package ids are v7 in time order and moving keeps
  order; `_read_markers`/reactions/mentions take `created_at` from the (moved) message, so moving
  messages only is enough; `ensure_messages_index` creates `messages-v1` + alias idempotently and
  fails (not silently) when `messages` is a concrete index; the Worker recreates its group from
  `0` on NOGROUP; `with_origin` must run on the whole package before the cut (dec 21).
- *Where it could go wrong:* order (dec 18) — the lock must be taken before R1 is flushed, the
  cycle `SET` after the last `XADD`, search rebuilt before any row load or queue; too much —
  `FLUSHALL`, `FLUSHDB` on R3, deleting the bucket itself, truncating `alembic_version`;
  too little — Canvas/Asset untouched, `jobs:index:dead` left, the bucket's second page left.
  A `load` (non-force) also inside the lock. `--force` emptying search outside the `_count`
  branch, and only when an ES URL is given; the `load` command refusing `--force` without it
  **before** touching anything. `now` taken at entry. Engines disposed on every exit path.
- *Plausible wrong build:* cycle written in a `finally` (would write a cycle after a failure —
  caught by `…fails_part_way…`); search emptied inside the `_count` branch (caught); delete
  via alias name (caught by ES); missing pagination / ignored `Errors` (no test).

**Task 7 — Auth.** `read_cycle` catches `RedisError` (and only that) → None; read only when
`demo_mode`; `app.state.cache` set; key constant imported by the seed tool, not retyped.
*Taken for granted:* the R1 client is `decode_responses=True`, so the value is `str`; it has no
socket timeout, so a black-holed R1 would now hang `/auth/config` in demo mode (refused R1 is
fast) — a new dependency of the SPA's first request on R1.

**Task 8 — scripts.** `--reset` with `--force`/`--demo` refused in both orders after parsing;
`DEMO_MODE` from the caller only (compose sources `.env` in subshells — must not export it);
k3d forwards + Asset secret keys; compose `up` adds `redis-cache garage`; the put-back line names
`redis-cache`; `docker-compose.seed.yml` publishes R1; `preview_seed_demo` passes `NAMESPACE`,
`APP_ORIGIN`, `DEMO_MODE=1`; `deploy.sh` usage; `.env.example` gains `DEMO_OPENING_DAYS`,
`SEED_REDIS_CACHE_PORT`. Not pinned: the compose path entirely, the usage text.

**Task 9 — SPA.** `useQuery(['auth','config'], api.config, enabled: signed-in viewer,
refetchInterval 60_000, refetchIntervalInBackground: true)`; ref updated before any await;
`restartViewer` then `void resetQueries()` then `navigate('/', {replace:true})`.
- *Not pinned:* `refetchIntervalInBackground` (jsdom is always "visible"); `replace: true`;
  notice markup `role="status"` / fixed position; `api.ts` comment; `restartViewer` failure
  path not resetting/navigating (or doing so) — dec says "a failure keeps the session".
- *Taken for granted:* that the effect fires on each *read*, not each *change of data* — with
  structural sharing, `c2` read twice is the same `data`, which is fine for `nextCycle`, but an
  effect keyed on `data` misses nothing that matters; the `['auth','config']` key is not used
  elsewhere with another shape; `resetQueries` also resets the config query itself and refetches
  it — the re-read `c2` must be a no-op; the hook lives in `App` outside `Routes`, so it never
  remounts on navigation (a remount would lose the ref and treat the next read as a first).
- *Could go wrong:* two reads racing (a reset's refetch and a poll) both seeing `c2` before the
  ref updates → two restarts; the restart awaited while unmounted; a restart in flight when
  another cycle lands; the hook enabled for an ordinary signed-in user (caught by
  `demo_off_never_polls`); `restartViewer` outside demo mode sending a request (caught).

**Record.** D59 🟢 beside D58 with built-against files; D29 note, still 🔴; D58's `--demo --force`
now `--reset`; doc 01 `cycleId` and `demo:cycle` among R1 keys; doc 05 §4 and `worker/index.py`
docstring; doc 06 poll + notice; ch10 seed design *Loading*; README `--reset`; values.yaml
comment; ADR; the sweep leaving no "always null" text.

## What ran

- `npm --prefix src/frontend test`: **147 files, 1570 passed**. `run typecheck`: clean.
  `run lint`: clean. `run build`: built, with the usual chunk-size warning.
- `uv run pytest tools/seed/tests/unit src/services/testkit/tests/unit/test_seed_script.py
  src/services/testkit/tests/unit/test_demo_scripts.py`: 226 passed, 11 skipped.
- `uv run pytest tools/seed/tests/integration src/services/auth/tests/integration/test_demo_mode.py`:
  **71 passed** against real Postgres, Redis, Elasticsearch and Garage.
- `uv run ruff check` / `ruff format --check` over `tools/seed`, `auth` and `worker`: clean.
  `conventions.py` over the nine changed Python files: no findings. `bash -n` on `seed.sh` and
  `preview.sh`: clean.
- **`docs/test-report.md`:** unit 3575/0 and integration 883/0 at `5da0d372b46a`. Nothing since
  then is a test input: `git diff --name-only 5da0d37 HEAD` shows only plan-dir files and the
  report. E2E was 36/0 at `fa2d28a-dirty`, the code-writer's first pass. Since `d637c8a`, the
  only changes are `test_seed_script.py` and `test_reset.py`, neither an e2e input. Lint ❌ is
  only `tools/delivery/delivery/labels.py`, the plan's baseline and not this branch's. The green
  report's counts match.
- **Mutants (SPA sketch):**
  1. `useDemoCycle`: `await resetQueries()` before `navigate`. **Caught** by
     `a_new_cycle_drops_the_cache…`.
  2. `useDemoCycle`: `queryClient.clear()` instead of `resetQueries()`. **Survived**, all 9 pass.
     See *Unpinned*.
  3. `useDemoCycle`: `refetchIntervalInBackground: false`. **Survived** the approved tests.
     Probe below.
  4. `useDemoCycle`: the held cycle updated only after `restartViewer` resolves. **Survived**.
     See *Unpinned*.
  5. `session.restartViewer` without `while (spending) await spending`. **Caught** by
     `a_restart_waits_for_a_renewal_in_flight`.
  6. `useDemoCycle`: `enabled` for every signed-in session. **Caught** by `demo_off_never_polls`.
- **Mutant (Auth sketch):** `read_cycle` without its `RedisError` catch. **Caught** by
  `test_config_cycle_is_null_when_r1_is_unreachable` (a ConnectionError reached the handler).
- **Probes, all on the real code:**
  - SPA, `App.cycle.probe.test.tsx`: a tab hidden via `focusManager.setFocused(false)`, then a
    new cycle and +60 000 ms. The real code **passes**: it polls and shows the notice. A visible
    tab passes too. Against mutant 3 the hidden case **fails**, so the probe can tell the two
    builds apart.
  - Seed tool, run via a copied service with the worktree's own `seed.stores`:
    `empty_bucket` over 1205 objects (first listing truncated, so more than one page) leaves
    the bucket empty and in place. **Passes.** `empty_search` with a Worker-style auto-create of
    a concrete `messages` index injected right after the first delete: the retry branch runs
    (two deletes), and `messages` ends as an alias of `messages-v1` with 0 documents.
    **Passes.**
- `sketch.sh clean` was run.

## Conformance

| Plan task or decision | Code | Outcome |
|---|---|---|
| T6 `pyproject.toml` + `uv.lock` list `collabhub-worker` | both | as planned |
| T6 `seed.demo` (cutoff strict, first by time, orphan replies dropped, designs `[]`, one shift to `now − 1 min`, env parsing) | `demo.py` | as planned |
| T6 `seed.stores`: `FLUSHDB`; `DEL` of both streams; constant `DO` truncate; bucket list + delete in pages with `Errors` checked; concrete-name index deletes with the retry; `write_cycle` uuid7; `seed_lock` with commit after the try-lock and unlock in `finally` | `stores.py` | as planned. `empty_databases` takes DSNs (departure 1, reason holds) |
| Dec 18 order: demo check → lock → R1 → DBs → streams → bucket → search → auth → messaging → viewer → `_index` → cycle | `reset.py:85-108` | as planned |
| Dec 22 exits 2 / 3, messages on stderr | `reset.run`, `load.run` | as planned |
| Dec 26 search emptied on every `--force` with a URL, outside the `_count` branch; `--force` with no URL refused before anything | `load.py:486-489`, `run` | as planned |
| Dec 34 `load` holds `seed_lock` the whole run | `load.py:487` | as planned |
| T6 `stages.py` imports `reset`; `load` docstring updated | both | as planned |
| T7 `auth.cycle`, `app.state.cache`, R1 read only in demo mode, schema docstring | `cycle.py`, `main.py:81`, `routers/demo.py`, `schemas.py` | as planned |
| T8 `seed.sh --reset`, its refusal, forwards, Asset secret, env; compose stores; `docker-compose.seed.yml`; `preview_seed_demo`; `deploy.sh` usage; `.env.example` | as listed | as planned. Forwards built in a loop (departure 2) |
| T9 `nextCycle`, `restartViewer`, `useDemoCycle` (dec 27 query, ref first, `void resetQueries`, `navigate('/', {replace:true})`), notice markup (dec 30), `App` renders it outside `Routes`, `api.ts` comment | as listed | as planned |
| T10 register D59, D58 (27), D29 note; docs 01 (row + §4.1), 05 §4, 06; ch10; README; `values.yaml`; `worker/index.py` docstring; ADR; sweep | as listed | as planned. The sweep left only test text and assumed-decision text |
| T11 verification | `docs/test-report.md` | as planned. Lint red is the baseline file only |

## Findings

### 1. `DEMO_OPENING_DAYS` reads as an `.env` setting, but `seed.sh` never takes it from `.env` — minor
**Where:** `.env.example:225-227`, `README.md:533`. **Checked:** read `scripts/seed.sh`. The
compose branch sources `.env` only in `$(…)` subshells, for named variables, so the tool sees
`DEMO_OPENING_DAYS` only when it comes from the caller's shell. `.env.example` lists it with a
value and says nothing about the shell. The `DEMO_MODE` lines just above do say it. A developer
who sets it in `.env` gets 14 days without being told. **Fix:** say "give it in your shell, as
`DEMO_MODE`". Alternatively, have `seed.sh` pass it through from `.env` the way it reads the
DSNs.

### 2. The green report says all three departures are in *Found while building*; the third is not — minor
**Where:** `03-green-report.md:39`, plan *Found while building*. **Checked:** read both.
Departure 3 (`seed reset` prints no `designs` count) is missing from the plan's list. It does no
harm: it is visible in `reset.run` and needs no test. Items 3–4 there also still read as open
send-backs, and both are resolved (test-reviewer-3).

## Unpinned

- **`resetQueries` vs `clear()` (dec 28).** Mutant 2 survives. With `clear()` the sidebar and
  `Home` still pass `a_new_cycle_drops_the_cache…`, so the test does not separate the two as
  plan-reviewer-2 believed. The real code calls `void queryClient.resetQueries()`
  (`useDemoCycle.ts:51`), which empties and refetches active queries. Only reading holds this.
- **Polling in a hidden tab (dec 27).** Mutant 3 survives: jsdom always reports focus. My probe
  shows the real code still polls and restarts while hidden.
- **The held cycle is updated before any await.** Mutant 4 survives: nothing re-runs the effect
  mid-restart with the old ref. The real code sets `held.current` first (`useDemoCycle.ts:46`).
  The effect can re-run on a new `navigate` identity or `dataUpdatedAt`, and each re-run is
  then `nextCycle(c2, c2)`, a no-op.
- **The bucket's second page, `delete_objects` `Errors`, and the search auto-create race.** No
  approved test reaches them. The two probes show the first and the third work against real
  Garage and Elasticsearch. The `Errors` check is read only: Garage gives no easy way to refuse
  one key.
- **`seed_lock` commits after the try-lock.** Nothing configures
  `idle_in_transaction_session_timeout`, so no test can see it. It is present (`stores.py:61`).

## Left for the human

- Findings 1 and 2: wording, each a line.
- Delete `tools/seed/tests/integration/test_zz_probe.py`, the test-writer's inert stray, which
  no stage may remove.
- `scripts/test.sh lint` stays red on `tools/delivery/delivery/labels.py`. That predates the
  branch.
- Auth's R1 client has no socket timeout. In demo mode `/auth/config` now reads R1, so a
  black-holed (not refused) R1 would stall the SPA's `start()`. A refused R1 fails open, which
  is tested. Every verified request already checks the denylist on the same client, so the demo
  already depends on R1 answering. Carried from the plan review, made no worse in kind.
- **First real run (acceptance):** watch that `collabhub-asset` carries the
  `OBJECT_STORE_*_KEY`s and that the five forwards come up. Check that the notice (`fixed top-0
  z-50`) doesn't cover gh-50's demo banner or the channel header in a way that hides the
  **Dismiss** button on a phone. `seed.sh --target compose --reset` has never run.
- Assumed decisions to confirm are listed in D59 (13, 15, 19–23, 25–31, 34).

## Checked and sound

- Mutants caught: awaited reset (1), no `spending` queue (5), polling for every session (6),
  no fail-open (Auth).
- `FLUSHDB` on R1, `DEL` of exactly the two streams, and the cycle after the last `XADD` are
  each pinned by `test_reset.py` (`jobs:keep`, MONITOR), which passed in my run.
- KEDA wakes the Worker after the group is deleted: the ScaledObject reads a missing group as
  `XLEN` (`scaledobject.yaml:31-33`), and the consumer recreates it from `0` with `mkstream`
  (`consumer.py:167-168`).
- R1 holds only the denylist and Auth's sign-in state for the four services (`main.py` of each),
  so no service cache written mid-reset can outlive it.
- `DEMO_MODE` never leaks from `.env` into `seed.sh` (subshell reads only). `preview_seed_demo`
  passes it explicitly, and `demo_enabled` accepts only `1`/`true`, both of which pydantic reads
  as on.
- No test, helper or fixture was changed by the code-writer. Every changed file is in the file
  map or a recorded departure. No generated file was edited.
