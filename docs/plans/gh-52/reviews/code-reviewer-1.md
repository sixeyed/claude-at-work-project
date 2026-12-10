# Code review — gh-52, round 1: approved

**Approved.** Every GREEN and finishing task is built as the plan says, and each departure is recorded in *Found while building* with a reason that holds. I ran the unit layer, the new integration tests, lint, helm lint, bash syntax checks and the convention checks myself, and all passed. I tested the writer's failure paths, which no test pins, with probes, and they behave as the issue requires. No finding is critical or major; four minor ones are listed for the human.

## Expectations                 (round 1 — written before the code was opened)

These were written by the earlier, interrupted pass of this round, before any code was opened. They are kept as first written.

**Task 6 — `cache_client`.** *Unpinned:* that all four `main.py`s use it (the silent-R1 integration
tests pin each); that `decode_responses=True` matches what each service had (all four had it —
seen in the old lines), that no `retry=` and no `health_check_interval` sneak in. *Takes for
granted:* redis-py 8's `from_url` with no `retry` gives zero retries (plan cites the source).
*Could go wrong:* a timeout set only on connect, so a silent server that accepted still hangs 5 s
(the test catches). *Wrong build:* setting timeouts in one service only — caught per service.
*Record:* Conventions §5.2 says R1 clients time out after 1 s.

**Task 7 — `act-as`.** *Unpinned:* the CH001 waiver on the body's workspace with its reason; the
log carries `client`; the token minted with the same arguments sign-in uses (display name, email —
`sessions.py:51-57`). *Takes for granted:* `find_user`/`membership` filter soft-deleted rows;
route-level `only_in_demo` runs before `require_service` and before body validation (FastAPI
inserts decorator dependencies first). *Could go wrong:* a deleted workspace or deleted membership
still minting; a 403 where 404 belongs; `require_user` sneaking onto the route (CH002); the token
in an exception or log. *Wrong build:* viewer check by id only — the unit test pins both.
*Record:* D60, Conv §5.5 exception, doc 01 §3 table and §3.1/§6 client.

**Task 8 — the replay.** Not pinned by any test, so to read:
- `ApiWriter`: the httpx `Timeout(30, connect=5)`; every error converted by `as_write_failed`,
  **including the token fetch** — "Auth briefly down: writes fail and retry; tokens renewed once
  it's back". *Takes for granted* that anything `with_retries` doesn't catch is rare. If `act-as`
  or the service-token call raises a raw `httpx.ConnectError` (or `ServiceTokenSource`'s own
  error), it escapes `with_retries`, kills the post's await in `run_cycle`, and the cycle — and
  perhaps `run_forever` — dies. Both directions: too little (one Auth blip ends the loop; `/healthz`
  goes 503 and the pod restarts with a reset mid-cycle) and too much (a retry storm).
- A reaction task or drawing task raising something other than `WriteFailed`: "Task exception was
  never retrieved", or a cycle crash.
- The 401 path: token dropped and retried (decision 28).
- Sockets: `join` per document, closed on `leave`, on a retry (close the earlier client), on
  cancellation at the cycle end and on `aclose`. `cursor`/`shape` keyed by document, not owner.
  `shape` uses `call(..., timeout=30)`; a socketio `TimeoutError` / `BadNamespaceError` /
  `ConnectionError` must become `WriteFailed`, not escape.
- Which workspace a token is asked for: the channel's workspace for a post and for a reaction, the
  design's workspace for a drawing (Petra is in two).
- `run_cycle`: absolute schedule from one start instant (not cumulative sleeps that drift); reaction
  tasks kept referenced; drawings started as tasks at their `at`; `end_pause` after the last post;
  cancels and awaits pending tasks; status updated.
- `run_forever`: `cycles=None` loops forever; a cycle that raises — reset and go again, or die?
  Plan is silent; either is defensible if the process then restarts.
- `command.py`: `uvicorn.Server` beside `run_forever`; the `alive` callable reflects the loop
  task; exit 2 on bad settings before the package is read; pace and `unpostable` logged; S104
  waiver with reason. Socket.IO/engineio loggers silenced (handshake carries the token).
- `text.py`: `{{message:id}}` substitution before or after `tokenise` must not let `tokenise` touch
  the URL; mapped URL uses the **target's** channel.
- `plan.py`: `opening_ids` from the same `cutoff` as `seed.demo.opening` — and the opening drops a
  reply whose root isn't kept, so `opening_ids` must be what `opening()` keeps, not "everything
  before the cutoff".
- Status `cycle_started_at` aware UTC, set when the reset returns.
*Wrong builds a test would miss:* raw exceptions escaping the writer; sockets leaked across
cycles; tokens asked for the wrong workspace in a DM/private channel (integration only covers
collabhub); an `opening_ids` that disagrees with `opening()`.

**Task 9 — chart, image, scripts.** *Unpinned:* `readOnlyRootFilesystem` holds (no tempfile on the
reset path — checked: only `llm.py` uses one), `PYTHONDONTWRITEBYTECODE`/no pyc writes, the
Dockerfile's user and `CMD`, the liveness probe's timing vs a ~30 s reset (healthz must answer
during the reset — the server must start before or beside the reset), resources; `seed.sh` still
verifies a checksum; usage text in `deploy.sh`; `.env.example` variables. *Record:* README,
values.yaml comment on `components.demo.enabled`.

**Task 10 — the record.** D60 🟢 with assumed decisions by number; D58/D59 preview text updated;
Conv §5.5 and §5.2; doc 01; ch10 *Replaying a demo* and "dev-only" swept; README; ADR; `.env.example`
has `DEMO_CYCLE_HOURS`.

**Task 11.** `docs/test-report.md` at this tree with unit, integration, e2e and lint passed, counts
≥ baseline (unit 3575, integration 883, e2e 36).

## What ran

- `uv sync --all-packages`, then `uv run pytest tools/seed/tests/unit src/services/testkit/tests/unit src/services/shared/tests/unit src/services/auth/tests/unit` printed **755 passed, 11 skipped**. Without the sync, `seed` isn't installed and collection fails, as the red report warned.
- Integration: `uv run pytest` over auth `test_act_as.py` and `test_r1_unreachable.py`, the three `test_r1_silent.py` files and `tools/seed/tests/integration/test_replay.py` printed **21 passed** in 89 s.
- `uv run ruff check` over seed, shared, auth, messaging, canvas, asset and testkit: clean. `python3 .claude/hooks/checks/conventions.py` over all 19 changed production `.py` files: clean. `helm lint charts/collabhub … --set demo.enabled=true`: 0 failed. `bash -n` over the five changed scripts: clean.
- `docs/test-report.md` shows Lint and Unit passed at `db4a549c54a0`, with unit at 3675 (above 3575). Integration (900) and e2e (36) passed at `ed847674e56a-dirty`. `git diff --stat 56ac1b9 HEAD` shows that since that run only `test_demo_scripts.py`, `test_replay_text.py` and the report itself changed. Those are unit-test inputs only, so neither layer needed a rerun.
- The code-writer touched no test. `git diff --name-only ed84767 56ac1b9` lists only production, chart, script and doc files, and every one is in the plan's file map.
- `sketch.sh` copies only `src/services`, so to mutate the seed tool I loaded a pytest plugin from `build/sketch/services/seedmut/`. It applies one text substitution to the real module source before the tests import it.
  - M1 `runner.with_retries`: an unknown-outcome create is retried. Ran `test_replay_runner.py`; **caught** (`'second copy' is None`).
  - M2 `runner.draw`: `leave` only on the normal path, not in `finally`. Ran `test_replay_runner.py`; **survived** (see *Unpinned*).
  - M3 `runner.run_cycle`: no `background.cancel()` at the end. **Caught** (2 failed).
  - M4 `runner.run_cycle`: sleeps relative to the previous post instead of the absolute schedule. **Caught** (1 failed).
  - M5 `tokens`: no 60 s renewal margin. Ran `test_replay_tokens.py`; **caught**.
  - M6 `runner.run_forever`: an exception from a cycle is not caught. **Survived**. The plan says nothing on this, and the code is defensible (see *Unpinned*).
- Probes in `seedmut/test_probe_writer.py` drive the real `ApiWriter` over `httpx.MockTransport`. **All 4 passed:**
  - Auth unreachable gives `WriteFailed(outcome_unknown=False)`, not a raw httpx error. `with_retries` sleeps 2 then 4 s; once Auth is back, one `act-as` call follows and the post succeeds.
  - With Auth down for good, the write is skipped and nothing is raised.
  - A 401 from Messaging drops that person's token, and the retry carries a freshly minted one (`u1` then `u2`).
  - When Canvas can't be reached, `join` raises `WriteFailed` and keeps no client.
- `sketch.sh clean` at the end.

## Conformance

| Plan task or decision | Code | Outcome |
|---|---|---|
| 6 `cache_client` (decision 16) | `shared/cache.py` has 1 s connect and socket timeouts, `decode_responses`, no `retry`. Exported, and used by all four `main.py`s | as planned |
| 7 `act-as` (1, 12–15) | `routers/internal.py`: route-level `only_in_demo`, `require_service("demo:act")`, `find_user` → `membership` → `act_as_membership` → 404 `No such member.`, token from `token_issuer` with the real role, INFO log with ids and client. The CH001 waiver gives its reason. Registered in `main.py` | as planned |
| 8 rules (`plan`, `text`, `tokens`, 25–27, 31, 34, 35, 38) | as the interfaces give them. `cutoff` is shared by `opening` and `replayed`. `loaded_members` is shared by the loader and `unpostable`. `opening_ids` comes from `opening()` itself | as planned |
| 8 runner (28, 29, 30, 37, 39) | `with_retries`, `draw`, `run_cycle` (absolute schedule; background tasks guarded and cancelled; `end_pause`), `run_forever` | as planned |
| 8 writer | `Timeout(30, connect=5)`. Errors go through `as_write_failed`. The token fetch is mapped to a retryable `WriteFailed`. Sockets use `canvas/socket.io`, `/canvas`, `join_document`, `awareness_update`, and `call("sync_update", timeout=30)` | as planned. The 401 is handled inside the writer (FWB 2) |
| 8 `command.py` (33) | settings refused with exit 2 before the package is read; uvicorn beside `run_forever`; pace and refused-count logged; S104 waived; socket loggers quiet | departed: `APP_ORIGIN` is required (FWB 3). Sound |
| 8 `reset`, `LoadReport.cycle_id`, `stores_from_environ`, `shape_updates`, `stages` | present | as planned |
| 9 chart (3, 20–23) | `templates/demo/*` guarded on both switches; `replicas: 1`; `Recreate`; no Service; `ingress: []`; egress exactly as decided; three peer policies accept `demo` only in demo mode | as planned. Liveness probe only (FWB 7) |
| 9 deps chart (2, 17, 18) | `demo` client appended only when on, with the secret required; `collabhub-demo` Secret | as planned |
| 9 image and scripts (19, 24) | Dockerfile; `seed_package` and `verify_seed_package`; `build.sh demo`, and a bare build adds it in demo mode; `infra` passes the demo args; `app` checks the demo image; `preview_seed_demo` removed; usage text updated; `.env.example` | as planned. Split helper (FWB 4) |
| 10 record (36) | D60 🟢 lists the assumed decisions by number; D58 (27) and D59 text updated; Conv §5.2 and §5.5; doc 01 §3 and §6; ch10; README; ADR 261207; sweep finds nothing stale | as planned (minor 1) |
| 11 verification | report, lint, helm, convention checks | as planned |

## Findings

### 1. D58 still lists `app`, `up` and `preview up` as the commands that carry `DEMO_MODE`; `infra` now does too — minor
**Where:** `docs/design/07-open-decisions-register.md` D58 · **Checked:** read
Decision 18 makes `deploy.sh infra` pass `demo.enabled`, and the README and `common.sh` say so. D58 still reads "`scripts/deploy.sh` maps `DEMO_MODE=1` for `app`, `up` and `preview up`", and D60 never mentions `infra`. A person who runs `DEMO_MODE=1 deploy.sh app` alone gets no `demo` client and no Secret, and the pod can't start. **Fix:** add `infra` to that list.

### 2. A `join` cancelled after the socket connects but before it is recorded leaves the client open — minor
**Where:** `tools/seed/seed/replay/writer.py:204-227` · **Checked:** read
If the cycle's cancel lands inside `client.call("join_document")`, the `except` doesn't catch `CancelledError`. The connected client is then neither disconnected nor stored in `_joined`, so `aclose` can't close it either. In practice this can't happen: drawings run only in the first 20 % of a cycle and are cancelled only at its end. **Fix, if wanted:** a `try/except BaseException` that disconnects before re-raising.

### 3. `seed replay` exits 0 when the status server can't start — minor
**Where:** `tools/seed/seed/replay/command.py:173` · **Checked:** read
If uvicorn can't bind the port, `serving` ends first and the loop is cancelled. The exit status then counts only the loop's exception, so the process exits 0. Kubernetes restarts the pod whatever the exit code, so nobody would see a difference. Only the code a person sees changes.

### 4. httpx logs every request at INFO — minor
**Where:** `command.py:_configure_logging` · **Checked:** read
The root logger is set to INFO, so `httpx` writes one `HTTP Request: POST …` line for every post, reaction and token call: about one a second at the default pace. The lines hold no token, only URLs. Setting the `httpx` logger to WARNING would cut the noise. This is your call.

## Unpinned

These are behaviours only reading protects:

- **The writer's failure paths** (FWB 2 and the "Auth briefly down" path). The unit tests cover only `as_write_failed`. The four probes above showed the real `ApiWriter` turning Auth outages, 401s and an unreachable Canvas into `WriteFailed`, then retrying, renewing and recovering. Nothing in the suite would catch a regression here.
- **M2: `draw` leaves in `finally`.** Without it, a drawing cancelled at a cycle's end would keep its socket into the next cycle. The real code has the `finally`. No test cancels a drawing that has already joined.
- **M6: `run_forever` survives a cycle that raises.** It logs `replay cycle stopped` and the next reset follows, so `/healthz` stays 200. The other reading, crashing and letting Kubernetes restart the pod, would end in the same reset. The plan is silent, and the code is defensible.
- **`join` closes an earlier client before reconnecting** (plan-reviewer-2's note). I read it at `writer.py:204`; no test covers it.
- **Socket.IO loggers.** `logger=_QUIET` and `engineio_logger=_QUIET` hold them at WARNING, so the handshake's token is never printed. The integration test pins this only at default levels.
- **The reset doesn't block `/healthz`.** The only synchronous store call, `_empty_bucket`, runs through `asyncio.to_thread`, so the probe is answered during the ~30 s reset.

## Left for the human

- Findings 1–4 above, all minor. Only finding 1 is a doc fix worth making before merging.
- In the first real run, the `preview:demo` preview, watch for:
  - in the pod's log, the `replaying N messages over 6 h: one every S s` line and the `messages Messaging will refuse: N` count, which correction 2 and decision 35 depend on;
  - `/status` `posted` rising, through `kubectl port-forward deploy/collabhub-demo 8000`;
  - the pod's memory against the 512Mi default limit, because the image loads every service package plus the whole seed package;
  - the Worker's indexing lag at about one message a second (plan-reviewer-2);
  - that `docker/demo/Dockerfile` builds. Nothing in this run built it.
- Carried from plan-reviewer-2: a design whose `join` is skipped stays named and empty until the next reset (decision 39). This is accepted and not documented.

## Checked and sound

- Every `act-as` refusal is one 404 with detail `No such member.`. It is a bare 404 outside demo mode, before the token or body is read. Its log carries user ids and never the token. It has no `require_user` (CH002 clean).
- `body_for` replaces `{{origin}}`, then links, then `tokenise`. URLs contain no `@`. A mapped link uses the target's channel.
- Tokens are asked for the channel's workspace for posts and reactions, and the design's workspace for drawings.
- `opening_ids` is exactly what `opening()` keeps.
- `status.cycle_started_at` and `last_posted_at` are aware UTC.
- `seed.sh` still checks a downloaded or given package's checksum.
- `seed_package` logs to stderr only, so `$(…)` captures just the path.
- `.dockerignore` doesn't exclude `build/`, so the package reaches the image.
- `readOnlyRootFilesystem` holds: only `llm.py` uses a temp dir, and `PYTHONDONTWRITEBYTECODE` is set.
- Mutants M1, M3, M4 and M5 were caught.
