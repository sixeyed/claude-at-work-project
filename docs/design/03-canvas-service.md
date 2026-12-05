# CollabHub — Canvas Service

> Collaborative design documents: Yjs CRDT relay, presence, and snapshot persistence.
> Read [Platform Conventions](./00-platform-conventions.md) first.

**Status:** Draft · **Runtime:** Python 3.12 / FastAPI + Socket.IO
**Owns:** documents, document membership/permissions, snapshot persistence
**Depends on:** PostgreSQL (own DB), Redis Real-time (R2), Redis Cache (R1)

---

## 1. Purpose & Responsibilities

The Figma-like half of CollabHub. Hosts real-time, conflict-free collaborative editing of
design documents.

**Critical design point:** the **CRDT merge logic lives entirely in the Yjs client library**.
This service is a **relay + persistence layer**, not a merge engine. It moves opaque Yjs
binary updates between clients and periodically snapshots document state to Postgres. It does
not interpret or merge the document's internal structure.

**Owns:** document metadata, membership/permissions, persisted Yjs state (snapshots),
awareness/presence routing.
**Does NOT own:** the document's semantic structure (layers/components live inside the Yjs
doc, opaque to the backend), thumbnails/exports (Asset + Worker), font/image blobs (Asset).

---

## 2. Runtime & Dependencies
- FastAPI REST (metadata + lifecycle) + a Socket.IO server on the `/canvas` namespace, on
  the R2 backplane. Both run on one Uvicorn process.
- SQLAlchemy 2.0 (async) + asyncpg; Yjs state stored as `bytea` (see §4). Alembic migrations.
- `redis-py` (`redis.asyncio`): R2 (relay backplane + awareness). R1 is configured but unused (§4.1).
- The server treats Yjs updates as opaque `bytes` on the wire. **`pycrdt`** (y-crdt Python
  binding) is adopted (D11, gh-16) **for folding only**: `canvas.crdt` folds the log into a
  snapshot, answers `sync_step1` with a diff, and checks a payload is an update. Nothing
  indexes, exports or renders a design server-side.

---

## 3. Public Interface

### 3.1 REST (`/api/v1`)

| Method | Path | Auth | Purpose |
|--------|------|------|---------|
| GET | `/documents` | member | List documents the user can access. |
| POST | `/documents` | member | Create document (empty Yjs doc). |
| GET | `/documents/{id}` | doc viewer | Metadata (name, owner, updatedAt, members). |
| PATCH | `/documents/{id}` | doc editor | Rename / move / change visibility. |
| DELETE | `/documents/{id}` | doc owner | Soft-delete. |
| GET | `/documents/{id}/snapshot` | doc viewer | Latest persisted Yjs state (binary) for initial load over REST. |
| GET | `/documents/{id}/members` | doc viewer | Membership + roles. |
| POST | `/documents/{id}/members` | doc owner/editor | Share with a user/role. |
| DELETE | `/documents/{id}/members/{userId}` | doc owner | Unshare. |
| POST | `/documents/{id}/export` | doc viewer | Enqueue export job (PNG/SVG/PDF) → returns job id. |

**Built (2026-11-30, issue gh-12, register D49):** `GET`/`POST /documents` and `GET`/`PATCH
/documents/{id}`. Not yet built: the snapshot, members, delete and export routes and both
internal routes. One `DocumentResponse` (`id, name, ownerId, createdAt, updatedAt, myRole`)
serves the list and the detail; the list is `{items, nextCursor}`, newest `updatedAt` first,
keyset-paginated on `(updated_at, id)`. `POST` takes no body and makes "Untitled design". The
`PATCH` body is `{name}` only: trimmed, 1–100 code points, else 400 with `errors.name`.
Until sharing is built every design is workspace-visible and any member may open and rename
it (`myRole` is `owner` for the creator, `editor` for anyone else), and a rename is
last-write-wins (D49). A design in another workspace, a missing one and a malformed id are the
same 404 `"No such design."`.

In the SPA a design's address is `/d/<id>`, and it is shared as that absolute link in an ordinary
message (gh-40, D56): whoever follows it passes the same workspace check as any open (D49), so another
workspace's link is the not-found view with no name.

**Internal** (`/api/v1/internal/`, service token only — Conventions §5.5; never reachable
from the public ingress, and never carrying `require_user`):

| Method | Path | Scope | Purpose |
|--------|------|-------|---------|
| GET | `/internal/documents/{id}/state` | `canvas:read-state` | The compacted Yjs state, for the Worker's export handler. Too large for a job payload, which is why it is fetched rather than pushed (register D25). |
| POST | `/internal/documents/sweep` | `canvas:retention` | Delete soft-deleted documents past the retention window. The Worker deletes nothing itself. |

**Every document is scoped to the workspace in the token's `wsp` claim.**
`documents.workspace_id` comes from the claim, never from the request — Conventions §5.4.
Document roles (`owner`/`editor`/`viewer`) are this service's own per-resource permissions
(Conventions §5.3) and are separate from workspace roles.

List endpoints use the cursor pagination in `collabhub-shared` (Conventions §4.1).

### 3.2 Socket.IO namespace — `/canvas`

The sync protocol mirrors the Yjs sync protocol carried over Socket.IO. All update payloads
are `bytes` (Yjs binary), opaque to the server. These event names follow the Yjs sync
protocol rather than the generic verb/past-tense convention.

**Client → Server**

| Event | Args | Effect |
|--------|------|--------|
| `join_document` | documentId | Authorize, join rooms `doc:{id}` + `presence:{id}`. Server responds with `sync_step1` (its state vector). |
| `sync_step1` | documentId, bytes | Client/server exchange of state vectors; server replies `sync_step2` with the diff it holds. |
| `sync_update` | documentId, bytes | Broadcast a Yjs update to others in `doc:{id}` and buffer it for snapshotting. |
| `awareness_update` | documentId, `{cursor: {x, y} \| null, selection: string[]}` | Pointer and selection as JSON (register D51), not Yjs awareness; fan out to `presence:{id}`; **not persisted**; no ack. |
| `leave_document` | documentId | Leave rooms; emit `peer_left` if the connection was present. |

**Server → Client (events)**

| Event | Payload | Notes |
|-------|---------|-------|
| `sync_step1` | `bytes` (state vector) | Sent on join so the client can compute its diff. |
| `sync_step2` | `bytes` (update) | The server's buffered/persisted state as a Yjs update. |
| `update` | `bytes` | A peer's `sync_update`, relayed. |
| `awareness_update` | `{ userId, connectionId, cursor, selection }` | A peer's state, relayed to `presence:{id}` skipping the sender. `userId` is the principal's and `connectionId` the socket's `sid`, both the server's — nothing in the sender's payload names either. |
| `peer_joined` | `{ userId, connectionId }` | Sent to `presence:{id}` (skipping the joiner) once the rooms are entered, before the join's `sync_step1` and ack, on every authorized join. Peers answer by re-sending their state. |
| `peer_left` | `{ userId, connectionId }` | Sent (skipping the leaver) on `leave_document` if the connection was in the room, and on `disconnect` for each design it was in: once per design. For clearing remote cursors. |

**As built (gh-16; register D50).** engine.io is served at **`/canvas/socket.io`** (Messaging
owns `/socket.io`), namespace `/canvas`, WebSocket only (D30), backplane
`AsyncRedisManager(channel="canvas")`. Binary arguments are `bytes` in Python and
`ArrayBuffer` in the browser. Every acknowledged event answers `{ok: true, data?}` or
`{ok: false, problem}` (`shared.realtime`):

| Event | Ack |
|-------|-----|
| `join_document(id)` | `{ok: true, data: {role: "owner"\|"editor"}}`, or 404 `"No such design."` |
| `sync_step1(id, stateVector)` | `{ok: true}` after emitting `sync_step2(diff)` to this connection; 404; 400 for a vector that is not one |
| `sync_update(id, update)` | `{ok: true}` after the append commits; 404; 413 `"That change is too large."`; 400 `"That is not a Yjs update."` |
| `leave_document(id)` | `{ok: true}`; leaves both rooms |

A missing, foreign and malformed design id are the **same** 404, never a 403 (Conventions
§5.4), and so is `sync_step1`/`sync_update` from a connection that has not joined the design —
otherwise any socket could write to any id it guessed. `awareness_update` is the exception: it has
no ack to carry a 404, so from a connection that has not joined, or with a payload of the wrong
shape (not `{cursor, selection}`, a cursor that is not finite `x`/`y`, more than 100 ids, an id
over 64 characters, a wrong number of arguments), it is **dropped, silently** — as doc 02 §3.2's
`typing` is. Keys beyond those two are stripped, never relayed. The handshake is refused with a `connect_error` carrying the Problem detail when
the token is missing or invalid.

**A `viewer` (register D58) reads and says nothing.** It joins `doc:` and `presence:` like anyone and
hears every `update`, `peer_joined`, `peer_left` and `awareness_update`, but its own `peer_joined`
(on join), `peer_left` (on leave or disconnect) and `awareness_update` are not relayed, so it is never
in a design's "who's here" — two viewer tabs never see each other. Its `sync_update` is refused with
`{ok: false, problem: {status: 403, detail: "This demo is read-only."}}` before anything else is read.
A viewer therefore sees an idle peer's cursor only at that peer's next awareness heartbeat.

**Join sequence:** client `join_document` → server `peer_joined` to the others in the design (not for a viewer) →
server `sync_step1` → client `sync_step1`/`sync_step2`
exchange → steady state where `sync_update`/`update` flow both ways. New updates are relayed via
the R2 backplane so any pod can serve any client.

---

## 4. Data Model (PostgreSQL)

```sql
CREATE TABLE documents (
    id            uuid PRIMARY KEY,
    workspace_id  uuid NOT NULL,
    name          text NOT NULL,
    owner_id      uuid NOT NULL,
    visibility    text NOT NULL DEFAULT 'private',  -- private | workspace | link
    -- Built (register D49): DEFAULT 'workspace' until sharing exists, and a CHECK to
    -- ('private', 'workspace'); `link` returns with sharing. `version` is incremented by
    -- every rename and never checked (last write wins).
    created_at    timestamptz NOT NULL DEFAULT now(),
    updated_at    timestamptz NOT NULL DEFAULT now(),
    deleted_at    timestamptz NULL,
    version       integer NOT NULL DEFAULT 0
);

CREATE TABLE document_members (
    document_id   uuid NOT NULL REFERENCES documents(id),
    user_id       uuid NOT NULL,
    role          text NOT NULL DEFAULT 'editor',   -- owner | editor | viewer
    PRIMARY KEY (document_id, user_id)
);

-- Persisted Yjs state. Two viable storage strategies (pick one — see Open Decisions):
--  (a) latest compacted snapshot only
--  (b) snapshot + an append log of updates since the snapshot
CREATE TABLE document_state (
    document_id   uuid PRIMARY KEY REFERENCES documents(id),
    yjs_state     bytea NOT NULL,            -- compacted Yjs document (binary)
    state_vector  bytea NOT NULL,            -- for fast SyncStep1
    snapshot_at   timestamptz NOT NULL DEFAULT now(),
    update_seq    bigint NOT NULL DEFAULT 0  -- updates folded into this snapshot
);

-- The append log (D10): durable between snapshots, replayed on top of the snapshot.
-- Built (gh-16): `seq` is `GENERATED ALWAYS AS IDENTITY` — one sequence for every design, so
-- two pods never race for `max(seq)+1`. Yjs updates commute, so a gap or a commit out of
-- `seq` order is harmless. Neither this table nor `document_state` has `deleted_at`.
CREATE TABLE document_updates (
    document_id   uuid NOT NULL REFERENCES documents(id),
    seq           bigint NOT NULL,
    update        bytea NOT NULL,
    created_at    timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (document_id, seq)
);
```

> 🟢 **Decided 2026-07-27 (register D9): `bytea`.** The original architecture said JSONB;
> Yjs state is binary and this service is a relay that never interprets document structure,
> so JSONB would store something that is not the source of truth. The "optional derived
> JSONB" idea is dropped. If canvas search lands (register D12), the text projection is a
> separate derived artefact produced by the Worker — not a change to this column.

### 4.1 Redis usage
- **R2:** Socket.IO backplane for relaying `update` and the presence events. Awareness lives in
  **no store**: R2 carries it only as relayed events, no pod holds it, and it is never in Postgres
  or R1 (register D51).
- **R1:** configured but **not used** by the socket (gh-16): there is no hot-document cache.
  A join reads Postgres. A cache of the state vector is a later optimisation, not a rule.

---

## 5. Internal Design — Edit & Snapshot
As built (gh-16; D10, D11):
1. Client A emits `sync_update(documentId, update)`; the connection must have joined the design.
2. Server checks size and that it decodes, **appends to `document_updates` and commits**, then
   relays via R2 to room `doc:{id}` (skipping the sender), then folds if due, then acks.
3. **Snapshot triggers** — only two: the log reaching `CANVAS_SNAPSHOT_EVERY_UPDATES` rows
   (checked on each append, inline, after the relay and before the ack), and a join that finds
   a log. There is no timer and no last-editor trigger: pods hold no document between events.
4. A fold takes `SELECT … FROM documents WHERE id = … FOR NO KEY UPDATE` — an append's foreign
   key check takes `FOR KEY SHARE`, which this does not block, so appends never wait for a fold
   — folds the rows it read with `pycrdt` into `document_state` (`yjs_state`, `state_vector`,
   `update_seq += n`), deletes exactly those `seq`s, and sets `documents.updated_at =
   clock_timestamp()`, which is what moves a design up the Designs list. An update appended
   during a fold stays for the next. A state read takes the log first and the snapshot second,
   so a fold committing between the two reads loses nothing (a row seen in both applies twice,
   which Yjs ignores). A fold that raises after the append committed gives the
   sender a 500 ack for a stored update; the SPA acts only on 413.
5. Join: authorize → enter `doc:`/`presence:` → emit `peer_joined` to the others (unless the principal is a `viewer`, D58) → fold if the log has rows → read state → emit
   `sync_step1` to this connection → return the ack. The ack is the handler's return value, so
   `sync_step1` reaches the client **before** it.

`pycrdt` is used for folding, diffing and validating only; the server never reads a shape.

---

## 6. Configuration
Common vars (Conventions §8). Plus `CANVAS_SNAPSHOT_EVERY_UPDATES` (200),
`CANVAS_MAX_DOC_BYTES` (e.g. 25 MB), `CANVAS_AWARENESS_TIMEOUT_SECONDS` (30; a **client** rule the
SPA mirrors as a constant — Canvas keeps no presence to time out and reads it nowhere), and
`CANVAS_SOCKET_PING_INTERVAL_SECONDS` (25) / `CANVAS_SOCKET_PING_TIMEOUT_SECONDS` (20) —
python-socketio's defaults, shortened in the test stack so a dropped network is noticed in
seconds. `CANVAS_SNAPSHOT_INTERVAL_SECONDS` was removed (gh-16): there is no timer.

## 7. Cross-Cutting
Auth on the Socket.IO connection per Conventions §6 (handshake `auth` payload). Errors, health,
observability per Conventions. Metrics: `canvas_updates_relayed_total`,
`canvas_snapshots_total`, `canvas_active_docs` gauge, `canvas_awareness_msgs_total`.

## 8. Non-Functional & Limits
- Update relay p99 < 500 ms.
- Max document size cap (`CANVAS_MAX_DOC_BYTES`) enforced on snapshot — not built yet (out of
  scope for gh-16; no fold checks it).
- Awareness is best-effort and lossy by design; updates are not.
- **Append, commit, relay, then ack** (built, gh-16): an update is acknowledged only after its
  row has committed, so an ack means durable. Peers see it after the commit too, never before.
- One update is at most `MAX_UPDATE_BYTES` = 1,048,576 bytes (one binary MiB; exactly that is
  accepted). Over it the ack is `413` `"That change is too large."`; a payload that is not a
  Yjs update is `400` `"That is not a Yjs update."`; neither is stored or relayed. engine.io
  closes a socket on a frame over its limit before any handler runs, so Canvas sets
  `max_http_buffer_size` to twice the update limit and the SPA never sends over the limit.

## 9. Open Decisions
- ~~**Storage strategy**~~ — 🟢 **Decided 2026-12-01 (D10):** snapshot + append log.
- ~~**Server-side Yjs**~~ — 🟢 **Decided 2026-12-01 (D11):** `pycrdt`, for folding only.
- ~~**JSONB vs bytea** for `yjs_state`~~ — 🟢 **Decided 2026-07-27:** `bytea`, no derived
  JSONB. See §4.
- Whether canvas content is indexed in Elasticsearch (the architecture lists "canvas content"
  under search) — requires a derived text projection produced by the Worker.
