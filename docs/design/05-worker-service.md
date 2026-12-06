# CollabHub — Worker Service

> Headless background processor: indexing, thumbnails, notifications, exports, retention.
> Read [Platform Conventions](./00-platform-conventions.md) first.

**Status:** Draft · **Runtime:** Python 3.12 worker (headless asyncio, no HTTP except health)
**Owns:** all async job processing + the Elasticsearch index lifecycle
**Depends on:** Redis Streams (R3), Elasticsearch, Garage, Auth (service tokens) — **no PostgreSQL**

---

## 1. Purpose & Responsibilities

A headless Python worker that consumes jobs from **Redis Streams (R3)** and does the heavy,
non-interactive work. Scales horizontally via **KEDA** based on stream depth.

**Owns:**
- Consuming all `jobs:*` streams (Conventions §7).
- The **Elasticsearch index lifecycle**: mappings, aliases, reindexing, and writes. ES is
  write-only from the Worker; services read from ES directly (or via a search gateway).
- Image thumbnailing/optimisation (Pillow).
- Notification dispatch.
- Export generation (canvas → PNG/SVG/PDF).
- Data retention / cleanup sweeps.

**Does NOT:** serve user requests, or touch any service's database in either direction. Data
arrives in the job payload or through the owning service's internal endpoint (§5.2).

---

## 2. Runtime & Dependencies
- A long-running **asyncio** process; one supervised consumer coroutine per job type
  (no web framework for business logic).
- `redis-py` (`redis.asyncio`) for R3 consumer groups (`XREADGROUP` / `XAUTOCLAIM`).
- `elasticsearch` (the async `elasticsearch-py` client) for ES.
- `Pillow` for image work.
- The shared S3-compatible `ObjectStore` (boto3) for Garage, reused from `collabhub-shared`
  — not built yet; `shared` currently carries Problem Details, UUID v7, token verification,
  the denylist, cursor pagination, CORS, and the job envelope and queue (`shared/jobs.py`).
- `httpx` for internal calls to owning services. **No SQLAlchemy and no database driver** —
  🟢 **Decided 2026-07-27 (register D25):** the Worker connects to no service database. See §5.2.
- Exposes only `/health/live` and `/health/ready` (Conventions §10) via a minimal
  Starlette/FastAPI health app; no business HTTP.

---

## 3. Interface — Jobs Consumed

All jobs use the Conventions §7 envelope. One consumer group `worker` per stream; handlers keyed
by `type`.

| Stream | `type` | Payload | Handler action |
|--------|--------|---------|----------------|
| `jobs:index` | `message.upsert` / `message.delete` | `{ messageId, channelId, workspaceId, authorId, body, createdAt, version }` (`contracts.MessageIndexPayload`; delete sends `body: ""`) | External-versioned `index` into `messages`. `message.delete` writes a **tombstone** — identifiers, `deleted: true`, no `body` — rather than deleting the document. A version conflict (409) is success. **Built 2026-09-14.** |
| `jobs:index` | `document.index` | `{ documentId, workspaceId, name, textProjection, version }` | Index canvas text projection (if canvas search enabled). |
| `jobs:index` | `asset.index` | `{ assetId, workspaceId, fileName, contentType, ownerId, createdAt, version }` | Index file metadata for file search. |
| `jobs:thumbnail` | `thumbnail.generate` | `{ assetId, objectKey, variants[] }` | Fetch from Garage, generate variants (Pillow), store back, report variants to Asset svc. |
| `jobs:notify` | `notify.dispatch` | `{ userId, kind, data }` | Resolve the recipient via Auth's internal endpoint, then deliver. (Auth has no such endpoint yet — see §9.) |
| `jobs:export` | `canvas.export` | `{ documentId, format, requestedBy }` | Fetch state from `GET /internal/documents/{id}/state`, render, store in Garage, notify requester. |
| `jobs:retention` | `retention.sweep` | `{ scope }` | Call the owning service's internal sweep endpoint — `POST /internal/messages/sweep`, `/internal/documents/sweep`, `/internal/assets/sweep`. The Worker deletes nothing itself. |

🟢 **Decided 2026-07-27 (register D25).** Index payloads carry the whole document rather than
an identifier, because the producer already holds it and the read-back would land on the
busiest path in the system. `version` is a monotonic value from the source row, used as the
Elasticsearch external version so a late-arriving older document is rejected instead of
applied — without it, two rapid edits can be indexed out of order. `messages.version` exists
for exactly this (Messaging doc §4) and is bumped on every edit and delete. See the
[ADR](../adr/260727-worker-never-reads-service-databases.md).

🟢 **Decided 2026-09-14 — tombstones, not deletes.** Elasticsearch remembers a deleted
document's version only for `index.gc_deletes` (60 s by default); after that, a stale upsert
reclaimed late would recreate the document and its text. A tombstone document keeps the
version forever and still removes the body. The same 409 that rejects a stale upsert makes a
duplicate delivery harmless, so handlers need no `jobId` bookkeeping. See the
[ADR](../adr/260914-message-search-index-is-a-candidate-list.md).

The Worker emits no events of its own except results delivered back through owning services
(e.g. Asset `POST /assets/{id}/variants`) or notifications.

---

## 4. Elasticsearch Index Design

Worker owns mappings + aliases. Read-side queries (from Messaging/SPA) hit the aliases.

| Alias | Doc shape (key fields) | Source |
|-------|------------------------|--------|
| `messages` | `messageId, channelId, workspaceId, authorId, body, createdAt, deleted` | `jobs:index` — built |
| `files` | `assetId, workspaceId, fileName, contentType, ownerId, createdAt` | `jobs:index` |
| `canvas` | `documentId, workspaceId, name, textProjection, updatedAt` | `jobs:index` (if enabled) |

- Use index-per-alias with date or version suffix to allow zero-downtime reindex
  (`messages-v1` ← alias `messages`).
- Analyzer: standard + edge-ngram field for autocomplete on names/file names — not on message
  `body`, which uses the standard analyzer.
- Reindex is a maintenance job (manual trigger or a `jobs:index` `reindex` type). **Not built
  — register D29 🔴.**

**`messages-v1`, as built 2026-09-14** (`worker/index.py`). Created with its alias at Worker
startup, before any consumer starts; "already exists" is success, so replicas cannot fail
each other. `dynamic: strict`, so an unmapped field from a producer is rejected loudly.

| Field | Type |
|---|---|
| `messageId`, `channelId`, `workspaceId`, `authorId` | `keyword` |
| `body` | `text` (absent on a tombstone) |
| `createdAt` | `date` |
| `deleted` | `boolean` |

A demo reset (register D59) deletes the concrete indices behind `messages` and `messages-v1` and
creates `messages-v1` again through `ensure_messages_index`, then queues the opening's jobs. That is for
demo mode only and is not the reindex path above (D29 stays 🔴).

Readers query the alias, never `messages-v1`. Messaging filters on `workspaceId`,
`channelId` and `deleted: false` and sorts on `messageId` (doc 02 §3.1.6); no visibility or
membership data is stored in the index.

---

## 5. Internal Design

### 5.1 Consumer loop (per stream)
Built 2026-09-14 as `worker/consumer.py`, one `StreamConsumer` per stream in
`WORKER_STREAMS`.

1. `XGROUP CREATE jobs:x worker 0 MKSTREAM` (`BUSYGROUP` is success), then
   `XREADGROUP GROUP worker {consumer} COUNT n BLOCK m STREAMS jobs:x >`. The consumer name
   is the hostname — the pod name.
2. For each entry: parse envelope, dispatch by `type`, run handler **idempotently** (keyed on
   `jobId`/natural key — for index jobs, the Elasticsearch external version).
3. On success `XACK` **and `XDEL`**, so processed payloads — message bodies, for index jobs —
   do not sit in R3. On handler exception, do **not** ack; the entry stays pending.
4. Periodically `XAUTOCLAIM` pending entries idle past the visibility timeout. **Attempts are
   Redis's delivery count** (from `XPENDING`), not the envelope's `attempt`, which cannot be
   rewritten. A job runs at most `WORKER_MAX_ATTEMPTS` times; the next delivery is `XADD`ed to
   `jobs:x:dead` (with `error`, `deliveries`, `sourceId`, capped by
   `WORKER_DEAD_LETTER_MAXLEN`) and acked and deleted from the original stream.
5. A malformed envelope, an unknown `type`, or a handler raising `PermanentJobError` is
   dead-lettered on first delivery. Logs carry job ids, types and exception class names —
   never payloads.

6. On a Redis error the loop backs off for two seconds and, on the retry, **ensures the group
   again** before reading. If R3 loses the stream under a running Worker — flushed, or the key
   deleted — a producer's next `XADD` recreates it without the `worker` group, and every read
   fails with `NOGROUP`; a consumer that only created its group at startup would log that
   forever and consume nothing. Found and fixed 2026-09-15 by the integration backfill
   (`test_consumer.py::test_the_consumer_recovers_when_its_stream_and_group_are_lost`). Jobs
   that were pending when the stream was lost are gone with it — a reindex (D29) is what
   recovers search from that.

The Worker **refuses to start** if `WORKER_STREAMS` names a stream with no handlers. The
`messages` index is ensured (retrying until Elasticsearch answers) before consumers start. On
SIGTERM each consumer finishes the entry in hand and exits; anything unfinished stays pending
and is reclaimed.

Each consumer runs as its own asyncio task; CPU-heavy handlers (thumbnail/export) offload the
blocking work to a thread/process pool so they don't stall the event loop.

### 5.2 Data access rule
The Worker touches no service database, in either direction. Everything a handler needs
arrives one of two ways:

- **In the job payload**, where the producing service already held it — index jobs carry the
  full document (§3).
- **From the owning service's internal endpoint**, where it could not travel in the payload —
  too large (canvas state), too live (a user's notification address), or a deletion that only
  the owner should perform. These calls are authenticated with a **service token**
  (Conventions §5.5), which is the same mechanism as the variant write-back.

Results that must update a service's database follow the same rule: call the internal
endpoint, e.g. `POST /api/v1/internal/assets/{id}/variants` with scope
`assets:write-variants`. Retention inverts — the Worker calls each service's internal sweep
endpoint and that service deletes its own rows.

ES and Garage are shared infrastructure the Worker is authorized to write directly.

🟢 **Decided 2026-07-27 (register D14)** — internal endpoint, not an event and not a direct
write. See the [ADR](../adr/260727-service-tokens-for-internal-calls.md). Note this makes
Auth a runtime dependency of the Worker: fetch a token at startup and refresh before expiry,
retrying with backoff. A job whose write-back fails is left unacked and reclaimed, so an
Auth outage delays processing rather than losing work.

🟢 **Decided 2026-07-27 (register D25)** — the read side follows the same shape, and the
Worker gets no database connection at all. That widens the Auth coupling above: notification
and export handlers now need a service token too, so an Auth outage delays more of the
Worker's surface. The failure mode is unchanged — delay, not loss. See the
[ADR](../adr/260727-worker-never-reads-service-databases.md).

### 5.3 Scaling (KEDA)
🟢 **Decided 2026-09-14 (register D17)** — two pools, split on latency. See the
[ADR](../adr/260914-worker-pools-split-on-latency.md).

| Pool | Streams | Replicas |
|------|---------|----------|
| `notify` | `jobs:notify` | 1 → N. The floor holds the < 5 s p95 target (§8). **Off until a `jobs:notify` handler exists** |
| `batch` | `jobs:index` today; `jobs:thumbnail`, `jobs:export`, `jobs:retention` as their handlers ship | 0 → N |

**Pools list only streams with handlers — updated 2026-09-15.** The Worker exits at startup
on a stream it cannot handle (§5.1), so a pool naming an unbuilt stream crash-loops. Under KEDA
it is worse: the crashing pod never creates its consumer group, KEDA reads `XLEN` as lag, and it
keeps adding pods that crash the same way. The chart gives each pool an `enabled` flag, ships
`notify` disabled and `batch` on `jobs:index` alone, and fails the render for an enabled pool
with no streams.

Each pool is its own Deployment with `WORKER_STREAMS` set to its streams, and its own
`ScaledObject` with one Redis Streams trigger per stream on **`lagCount`** for consumer group
`worker`. **Corrected 2026-09-14 — this section said `pendingEntriesCount`**, which counts
entries a consumer has read and not acked. With zero pods nothing is read, so the count never
leaves 0 and a pool at zero never wakes. Lag is what the group has not yet read; it is the only
Redis Streams metric KEDA can scale from zero on, and needs Redis 7+.

The split is on latency, not the CPU/IO axis this doc first suggested, because one Deployment
cannot both scale to zero and hold a notify floor. Splitting `batch` by CPU/IO later needs no
code change — only another pool.

**Consumer groups and scale-from-zero — updated 2026-09-15.** The Worker creates each
stream's group at startup, from ID `0` with `MKSTREAM` (§5.1), which closes the sequencing gap
this section recorded on 2026-09-14. Checked against KEDA v2.20.1's scaler: a missing stream
reads as lag `0` with no error, so an idle `batch` stays at zero. Once a producer has written to
a stream whose group does not exist yet, KEDA reads `XLEN` as the lag — again no error — scales
the pool up, and the pod it starts creates the group from `0`, so the lag becomes real and
drains. That holds only for a pod that starts, which is why pools list only handled streams. The
`fallback` covers Redis being unreachable or the trigger's auth failing, never a missing group.
`XDEL` after `XACK` (§5.1) removes entries at or before the group's last-delivered ID, which
does not make Redis report the lag as unavailable.

---

## 6. Configuration
Common vars (Conventions §8). Plus:

| Var | Notes |
|-----|-------|
| `ELASTICSEARCH_URL` | ES endpoint. |
| `WORKER_STREAMS` | Which streams this deployment consumes — only streams with handlers, or the Worker refuses to start. Default `jobs:index`, the only one built. The chart sets it per pool (§5.3, register D17). |
| `WORKER_MAX_ATTEMPTS` | Default 5 — the most times one job runs. |
| `WORKER_DEAD_LETTER_MAXLEN` | Default 10 000. Approximate cap on each `*:dead` stream. |
| `WORKER_VISIBILITY_TIMEOUT_SECONDS` | Reclaim threshold. |
| `WORKER_BATCH_SIZE` | `COUNT` per read. |
| `RETENTION_MESSAGE_DAYS` / `RETENTION_ASSET_PENDING_HOURS` / etc. | Retention policy knobs. |
| `NOTIFY_*` | Provider config for push/email. |

## 7. Cross-Cutting
No inbound auth (no business HTTP); uses a **service token** for outbound internal calls.
Trace continuity: read `traceId` from the job envelope and continue the span (Conventions §9).
Metrics: `jobs_processed_total{type,result}`, `jobs_dead_total{stream}`, handler duration
histograms, ES bulk latency.

## 8. Non-Functional & Limits
- Every handler idempotent and safe to retry.
- No user-facing latency contract except `jobs:notify` (target < 5 s p95).
- Back-pressure handled by stream depth + KEDA, never by dropping jobs.
- Poison messages land in `*:dead` for inspection, never block the stream.
- Index payloads now carry message bodies, so `jobs:index` and `jobs:index:dead` hold user
  content. **Trimming, decided 2026-09-14:** processed entries are `XDEL`ed after `XACK`, and
  there is no producer-side `MAXLEN` on `jobs:index` — it would drop unread jobs during a
  Worker outage. Dead-letter streams are capped by `WORKER_DEAD_LETTER_MAXLEN`. Treat
  dead-letter access as handling user data (register D25). Delete jobs carry `body: ""`.

## 9. Open Decisions
- ~~**Whether the Worker reads service databases**~~ — 🟢 **Decided 2026-07-27 (register
  D25).** It does not. Fat job payloads plus internal endpoints. See §5.2 and the
  [ADR](../adr/260727-worker-never-reads-service-databases.md).
- ~~**Specialised worker pools**~~ — 🟢 **Decided 2026-09-14 (register D17).** Two pools,
  `notify` and `batch`, split on latency, with `notify` off until its handler ships. See §5.3 and the
  [ADR](../adr/260914-worker-pools-split-on-latency.md).
- ~~Notification channels in scope for v1~~ — 🟢 **Decided 2026-12 (register D18, gh-29): in-app
  only.** Mentions are stored and signalled by Messaging (doc 02 §3.1.8); `jobs:notify`, `notify.dispatch`
  and the `notify` pool stay unused until push or email is wanted.
- Whether canvas search (`canvas` index) ships in v1 — depends on Canvas producing a text
  projection.
- ~~Result write-back mechanism~~ — 🟢 **Decided 2026-07-27:** internal endpoint + service
  token. See §5.2.
- Export rendering engine for canvas (headless renderer / server-side Yjs via `pycrdt` + skia) —
  non-trivial; may defer.
- **The internal endpoints this Worker depends on do not exist yet.** `jobs:notify` needs a way
  to resolve a recipient's notification address from Auth, and every `retention.sweep` scope
  needs its owning service's sweep endpoint. They are specified in each service's §3 but
  unbuilt, so those handlers cannot ship before them.
- ~~**Consumer-group creation before the first producer**~~ — closed 2026-09-15. The Worker
  creates each stream's group from ID `0` at startup (§5.1), so KEDA's scale-up on `XLEN` starts
  a pod that creates the group and drains the stream (§5.3). Only a pool that lists a stream
  without a handler defeats it, and the chart's pools list none.
