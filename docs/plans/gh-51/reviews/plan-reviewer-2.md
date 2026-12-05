# Plan review — gh-51, round 2: approved

All six round-1 findings are fixed in the plan, and each fix holds against the repo. The three
majors now have tests a wrong build fails. The cache test holds the sidebar's refetch. The
cycle-last proof uses one server-ordered MONITOR stream. `seed load` takes the same lock as
the reset. The changes broke nothing nearby. No critical or major finding is open.

## Responses checked

| Earlier finding | Writer's response | Outcome |
|---|---|---|
| 1. Nothing pins "drops its whole query cache" (major) | `a_new_cycle_drops_the_cache…` holds the channel-list refetch: while it is held, `old-room` is nowhere and the location stays `/`. Paired with `an_unchanged_cycle_keeps_the_cache`. Dec 28: `resetQueries`, not awaited | **resolved.** `useChannels` is keyed by workspace (`useChannels.ts:42`, `channelKeys.list(workspaceId)`), not token, so `restartViewer` alone doesn't empty it. `Home` returns `null` while `channels.isPending` (`App.tsx:137`), so only a reset cache holds it at `/`. A navigate-only build redirects at once from cached data. An `invalidateQueries` build keeps `old-room` showing. A `clear()` build leaves the sidebar observer's old result. Each fails. The paired test fails a reset on every poll. |
| 2. Cycle-last can pass in one millisecond (major) | MONITOR on testkit's shared Redis: `SET demo:cycle` on db 0 after every `XADD jobs:index` on db 2, closed by an `ECHO` anchor. Index-before-queue proven by a refused Elasticsearch | **resolved.** `JobQueue.enqueue` is a plain `xadd` (`shared/jobs.py:87`), so it shows in MONITOR. Installed redis-py's `Monitor.next_command` returns `db` and `command` (`.venv/…/redis/asyncio/client.py:945-979`). The ES-refused test fails any build that loads or queues before search (dec 18's order). |
| 3. `load --force` against a running reset (major) | Dec 34: `load` always takes `seed.stores.seed_lock`; exits 3. Held-lock and gather tests, both orders, judged by which one raised | **resolved.** `load` has one caller beyond the CLI (`test_load.py:10`). Advisory locks are per database, so parallel test databases don't collide. The seven/five message counts match `reset_pkg`. |
| 4. FLUSHDB / R3 scope not pinned (minor) | `jobs:keep` on R3 survives | resolved |
| 5. "Every table" only for planted tables (minor) | A row in every table of the four `models.py`, and ≥ 1 asserted before the reset | **resolved.** The list matches every `__tablename__` and every `create_table` in the four services' migrations (Auth 6, Messaging 7, Canvas 4, Asset 1). The "reloaded set" matches exactly the tables `load.py`'s writers insert into (`_load_auth`, `_load_messaging`, `_load_demo_viewer`; `_load_canvas` is not run). |
| 6. Req 12 "outside demo mode"; `--force` on an empty stack (minor) | Dec 26 **assumed**, "every mode"; search emptied outside the `_count` branch; `test_force_on_an_empty_stack_still_empties_search` | resolved |

## Findings

None open.

## Left for later stages

- **The test-writer:** `Monitor.next_command` splits arguments with a regex over Redis's quoted
  echo (`client.py:921-958`). The job payload is JSON full of escaped quotes. Match on the
  first token (`XADD` / `SET`) and the key, never on a parsed payload. Also, the monitor
  connection must not inherit a short `socket_timeout` while the reset runs.
- **The code-writer:** `seed_lock` holds a connection for the whole run. If it takes the lock
  inside SQLAlchemy's autobegun transaction, that connection sits idle in a transaction.
  Today's Postgres has no `idle_in_transaction_session_timeout`, so the change is harmless.
  Still, commit after `pg_try_advisory_lock` (session-level locks survive a commit), so a
  deploy with that timeout set doesn't kill the lock mid-reset.
- **Carried from round 1, still for the code pair:** testkit's Elasticsearch allows wildcard
  deletes and a real deploy doesn't. Dec 16 deletes concrete names; keep it that way. Auth's R1
  client has no socket timeout (`main.py:59`); this change makes nothing worse there.
- **The human:** decisions 13, 15, 19–23, 25–31 and 34 are **assumed**. The visible ones:
  - dec 20: channels keep their June dates;
  - dec 21: a design link in the opening opens the not-found view;
  - dec 22 and 34: exit codes 2 and 3, and `seed load` now refuses while a reset runs;
  - dec 29: a restart takes a Northwind visitor back to CollabHub.

## Checked and sound

- Base: worktree branched from `main` at `e67142e`, as the header says; HEAD is the runner's round-2 plan commit.
- Length: 590 lines, 564 without *Review responses*.
- Shape: RED 1–5 come before GREEN 6–11; *Found while building* is empty; no task commits.
- Round 1's other "checked and sound" items are untouched by this round's diff (plan only), so they stand.
