# Code review — gh-52, round 1: (in progress)

## Expectations                 (round 1 — written before the code was opened)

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
