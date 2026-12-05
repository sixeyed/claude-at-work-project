# Demo reset: empty every store and start a new cycle

## Summary

A demo-mode deploy can be **reset**: every store is emptied, then the team, the workspaces, the channels and the viewer are loaded again with the first two weeks of the seed corpus as history, moved in time so the last of it happened just now. The reset ends by starting a new **cycle**, and a visitor watching the demo is told the demo started again from the beginning.

This is issue B of four for demo mode (gh-50 is A, the switch and the viewer). Issue C will run this reset at the end of each live replay; here it is a command, run by hand, by `scripts/seed.sh`, and by a demo preview's deploy.

## Services touched

**The seed tool (`tools/seed`), Auth (one field on its config route), the SPA, and `scripts/seed.sh` / `scripts/deploy.sh`.** Read `tools/seed/seed/load.py` and its module docstring, `docs/plans/ch10/01-seed-data-design.md`, `docs/design/05-worker-service.md` (the search index), `docs/design/06-frontend-spa.md` (session and query cache), and gh-50 for demo mode.

## What exists already

- **`seed load`** (`tools/seed/seed/load.py`) writes Auth (`workspaces`, `users`, `workspace_members`), Messaging (`channels`, `channel_members`, `messages`, `message_reactions`, `message_mentions`, `channel_reads`) and Canvas (`documents`, `document_state`) rows directly through each service's own models, then puts one `message.upsert` job per message on `jobs:index` (`_index`) for the Worker to index. With gh-50, `--demo` also writes the viewer.
- **`--force`** truncates the seeded tables of Auth, Messaging and Canvas first (`_TRUNCATE_*`). It does not touch the search index, any Redis, the Asset database or Garage — so after a `--force` reload, search keeps documents for messages that no longer exist. Search hides them on hydration (`messaging/search.py`), but they take page slots and can leave pages short or empty.
- **Ids:** users, workspaces and channels have keyed ids from `uuid7_at(..., key=...)` (`tools/seed/seed/ids.py`), the same in every load. Message ids are fixed in the package's `messages.jsonl`.
- **The search index** is `messages-v1` with alias `messages`, created by the Worker's `ensure_messages_index` (`worker/index.py`) at its startup. Writing to the alias with no index behind it would auto-create an unmapped index.
- **Redis:** R1 holds the denylist (`auth:revoked:*`) and sign-in state (`auth:login:*`, `auth:code:*`); R2 is only the Socket.IO backplane (Pub/Sub, no keys); R3 holds `jobs:index`, its consumer group `worker`, and `jobs:index:dead`. The Worker recreates its group if R3 loses it (`worker/consumer.py`).
- **Garage** holds attachments in the bucket `collabhub-assets`; the Asset database has one table, `assets`.
- **`GET /api/v1/auth/config`** (gh-50) returns `{demoMode, cycleId}`, with `cycleId` always null so far.
- **`scripts/seed.sh --target k3d`** port-forwards Postgres and `redis-streams` and reads the DSNs from the services' Secrets; with gh-50, `scripts/deploy.sh preview up` under `DEMO_MODE=1` seeds the preview with `--demo`.

## Requirements

1. **`seed reset`** is a new command in `tools/seed`. It refuses to run, and changes nothing, unless `DEMO_MODE` is true in its own environment — a reset empties every store, so it never runs against an ordinary deploy by mistake.
2. **It empties every store.** All tables of the Auth, Messaging, Canvas and Asset databases except `alembic_version`; R1 entirely; R3's `jobs:index` and `jobs:index:dead` streams; every object in Garage's `collabhub-assets` bucket; and the search index, which is deleted and created again with the Worker's own `ensure_messages_index`, so it is empty and mapped before anything is indexed. R2 has nothing to empty.
3. **It loads the opening.** The team, workspaces and channels as `seed load` writes them, the viewer as `seed load --demo` writes it, and the **opening**: every message of the corpus dated before the corpus's first message plus `DEMO_OPENING_DAYS` days (default 14), with their reactions and mentions. A thread reply in the opening whose root is too is loaded; a reply after the cutoff is not, even if its root is. No designs: issue C draws them live.
4. **The opening is moved to now.** Every opening timestamp is shifted by one amount, so that the last opening message is one minute before the reset started. The order and the gaps between messages are kept. Ids stay the package's, unchanged.
5. **The ids that outlive a reset stay the same.** The viewer, every person, both workspaces and every channel get the same ids in every cycle, so a viewer token issued before a reset still works after it, and a link to a channel still opens it.
6. **The viewer's markers** are at the newest opening message of each public channel, as gh-50's Req 13 says for the newest loaded message.
7. **The opening is searchable.** Its messages go onto `jobs:index` as `seed load` does today, after the index exists.
8. **A new cycle, last.** Once everything above has committed and been queued, `seed reset` writes a new cycle id (a UUID v7) to R1 at `demo:cycle`. `GET /api/v1/auth/config` returns it as `cycleId`; with the key absent, or R1 unreachable, `cycleId` is null.
9. **One reset at a time.** A reset holds a Postgres advisory lock on the Auth database for its whole run; a second reset started meanwhile exits with a message and changes nothing.
10. **Visitors are told.** In demo mode the SPA reads `/auth/config` when it starts and every 60 seconds. When it holds a cycle id and reads a **different non-null** one, it drops its whole query cache, goes to `/` (which opens `#general`, gh-50 Req 10), and shows a notice, `The demo started again from the beginning.`, until dismissed. A null `cycleId` changes nothing — the SPA keeps the one it holds.
11. **Seeding a demo preview resets it.** `scripts/deploy.sh preview up` under `DEMO_MODE=1` runs `seed reset` where gh-50 ran `seed load --demo`. `scripts/seed.sh --reset` runs `seed reset` against compose or k3d the way it runs `load`, with `DEMO_MODE` passed through.
12. **`seed load --force` clears search too.** Outside demo mode, `--force` also empties the search index the same way as Req 2 before it loads, so a reload never leaves stale documents behind.

## Where the rules meet

- **Reset and a viewer reading.** Between Req 2 and Req 8 a visitor may see errors or an empty channel as the stores empty and fill. The SPA does nothing special for that: it shows what it shows today on a failed request, and the notice follows within 60 seconds of Req 8.
- **Reset and the viewer token.** The token names the viewer and a workspace whose ids are reloaded unchanged (Req 5), and the denylist R1 held is gone, so the token stays good. A socket stays connected through a reset and its rooms, named by channel id, still mean the same channels.
- **Reset and search.** The index is empty from Req 2 until the Worker has indexed the opening; search finds less than it will for those seconds.
- **Reset and the Worker.** Jobs queued before the reset are deleted with `jobs:index`; a job the Worker had already read is acked into a stream that no longer holds it, and indexes a message that may no longer exist — hydration hides it, and the next reset's Req 2 deletes it.

## Paths each rule holds on

| Path | What must be true |
|---|---|
| A visitor's first load during a reset | it may see errors or emptiness, then works once the load commits; it records the new cycle id as its first, with no notice |
| A visitor on a channel when the cycle changes | within 60s: cache dropped, at `#general`, notice shown |
| A visitor with a design open when the cycle changes | the same — the design is gone, so the notice, not the not-found view, is what it lands on |
| A visitor in another workspace when the cycle changes | lands on `/`, which is CollabHub's `#general` |
| Two tabs | each notices on its own poll |
| `seed reset` with `DEMO_MODE` unset | refuses, changes nothing |
| A second `seed reset` while one runs | exits, changes nothing |

## What this assumes — check before building on it

- **Assumption:** `tools/seed` can import `worker.index.ensure_messages_index` as it imports the services' models; if not, the plan creates the index from the same mapping, one definition, not a copy.
- **Assumption:** the seed tool can reach R1, Elasticsearch and Garage from `scripts/seed.sh --target k3d` with more port-forwards, and read their credentials from the existing Secrets as it reads the DSNs.
- **Assumption:** truncating the Auth tables while Auth runs is safe — Auth keeps no cached copy of a workspace or user that would outlive its row.
- **Checked:** keyed ids for people, workspaces and channels are the same in every load (`seed/ids.py`, `load.py`).

## Timing

```
t=0      seed reset starts; takes the lock
t=0+     R1 emptied: /auth/config now says cycleId null — the SPA keeps its old one
t=0..~30s tables truncated, bucket and streams emptied, index deleted and created, opening loaded
t≈30s    opening queued on jobs:index; the Worker scales up and indexes it
t≈31s    demo:cycle written: /auth/config says the new cycle id
t≤91s    each visitor's next poll sees it: cache dropped, #general, notice
```

The opening's last message reads "1 minute ago" at `t=0` (Req 4).

## Decided already

- **D59 (new): the demo reset** — everything in this issue. Record it in the register beside D58 (gh-50).
- The reset writes every service's database directly, as `seed load` already does: a dev and demo tool, never a service, and never the Worker (D25).
- The SPA polls; nothing is pushed over the socket backplane for a reset.
- Message ids are the package's, not re-derived from the moved times.

## Tests

Unit tests for the opening's cutoff and time shift, and for the cycle check in the SPA (Vitest, with a fake clock). Integration tests, against containers testcontainers starts, for `seed reset` emptying each store (four databases, R1, R3, the index and a bucket with an object in it), loading the opening, writing the cycle last, refusing without `DEMO_MODE`, and a second run exiting on the lock; and for `seed load --force` leaving no stale search document.

## Record in this slice

- `docs/design/07-open-decisions-register.md` — D59; and D29 (reindex) notes that a reset rebuilds the index from scratch for demo mode only.
- `docs/plans/ch10/01-seed-data-design.md` — the reset and the opening.
- `docs/design/06-frontend-spa.md` — the cycle notice.
- `docs/design/01-auth-service.md` — `cycleId` on the config route.
- `.env.example` — `DEMO_OPENING_DAYS`.
- `README.md` — `scripts/seed.sh --reset`.

## Not in this issue

- Running the reset on a schedule or at the end of a replay (issue C), and posting anything live.
- Designs: none are loaded by a reset; issue C draws them.
- A reindex path for ordinary deploys (D29 stays open).

## Acceptance — on the branch's preview

This issue carries `preview:demo`: its preview is deployed in demo mode and seeded by `seed reset`.

1. `GET /api/v1/auth/config` returns a non-null `cycleId`. *On `main`: `cycleId` is always null.*
2. `#general`'s newest message is dated within the hour before the preview was deployed, and its oldest about 14 days before that. *On `main`: a seeded preview's messages are dated from June 2026.*
3. A search for a word from `#general`'s opening messages returns them; the Designs list is empty. *On `main`: the seed's designs are loaded.*
4. The viewer opens `#architecture` and sees no unread divider and no badge on it. *On `main`: no viewer exists outside gh-50's demo mode.*
5. `scripts/smoke.sh` passes.

## References

- gh-50 (demo mode and the viewer), D58.
- Register: D25, D29.
- `tools/seed/seed/load.py`, `worker/index.py`, `worker/consumer.py`.
