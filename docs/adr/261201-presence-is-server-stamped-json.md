# Presence in a design is a JSON event the server stamps, and nothing stores it

- **Status:** Accepted
- **Date:** 2026-12-01

## Context

Doc 03 §3.2 gave presence as `awareness_update` carrying opaque Yjs awareness bytes, and doc 06 §5.3 had the SPA use Yjs awareness. Showing people where each other point and what they have selected needs three things the bytes do not give: a name and colour the sender cannot forge, a way to tell one person's two tabs apart, and a rule for a peer that vanishes without a goodbye. Yjs awareness is also a protocol of its own (`y-protocols`), carrying a state the server would have to treat as opaque and so could not validate or bound.

## Decision

We will carry presence as a small JSON event, `awareness_update(documentId, {cursor, selection})`, that the server validates and then **stamps** with the handshake principal's `userId` and the socket's `sid` as `connectionId` before relaying it to `presence:{id}`, skipping the sender (register D51). `join_document` sends `peer_joined`; `leave_document` and `disconnect` send `peer_left`. A connection that has not joined, or a payload of the wrong shape, is dropped with no ack. **Nothing is stored**: no Postgres, no R1, no per-pod table. A peer's timeout is a client rule — the SPA drops a connection it has not heard from in 30 s, and re-sends its own state every 15 s.

## Consequences

A client cannot claim to be anyone else, and the server can bound what it relays (100 ids of 64 characters at most). Names come from the workspace directory in the browser, so a payload never carries one. Canvas needs no storage and no cleanup job, and any pod serves any client over R2. The cost is that a pod crash is noticed only by the clients' timeout, up to 30 s, and that the SPA's timeout is a constant mirroring `CANVAS_AWARENESS_TIMEOUT_SECONDS`, which Canvas keeps but reads nowhere. Presence is lossy by design; there is no history and no "last seen".

## Alternatives Considered

### Yjs awareness over the socket

Standard, with a library, but opaque to the server: it could not stamp or bound the state, and a sender could name itself. It would add `y-protocols` to both ends for a feature that is a pointer and a list of ids.

### Keep presence in R1 with a TTL

Would let a new joiner read who is here and let the server expire a crashed peer, but adds a write per heartbeat for state that is only ever useful live, and a store to keep consistent with the rooms. Re-sending on `peer_joined` gives the same result with no state.
