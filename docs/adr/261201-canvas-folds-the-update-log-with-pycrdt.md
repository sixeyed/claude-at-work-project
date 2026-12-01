# Canvas folds its update log server-side with pycrdt

- **Status:** Accepted
- **Date:** 2026-12-01

## Context

Canvas relays Yjs updates between everyone with a design open, and what a person drew must survive a reload, a dropped connection and a restart. Register D10 (storage strategy) and D11 (server-side Yjs or a debounced client push) were open; issue gh-16 answers both. Pods hold no document between events, so any state a joiner needs must be rebuilt from the database.

## Decision

We will keep **a snapshot plus an append log**. Every update is appended to `document_updates` and committed before it is relayed or acknowledged. `pycrdt` is used server-side **only to fold**: the log is merged into `document_state` when it reaches 200 rows and when a join finds one, to answer `sync_step1` with what the client lacks, and to refuse a payload that is not an update. Updates are otherwise opaque bytes on the wire. A fold locks the design's `documents` row `FOR NO KEY UPDATE` and deletes exactly the rows it read, so appends never wait for a fold and an update appended during one is kept for the next.

## Consequences

An acknowledged change is durable, and a late joiner or a restarted pod needs nothing but Postgres. The server depends on `pycrdt` reading the same v1 format a browser's `yjs` writes; that is proven only by the journey's reload. Every join to a design with a log pays one fold, and a design that holds any delete appends one extra row per handshake (harmless; folded later). There is no timer and no R1 cache, so a design that nobody joins keeps up to 199 unfolded rows. An export or search projection (D12, D19) would build on `canvas.crdt` but is not built.

## Alternatives Considered

### Snapshot only, pushed by the client on a debounce

Simpler, but a crash between pushes loses every change since the last one, and the server could not validate or merge what it stored.

### Fold on a timer and when the last editor leaves

Doc 03 §5's original triggers. They need a process that remembers who is connected and a clock; neither survives a pod restart, and the count and join triggers cover the same ground without them.
