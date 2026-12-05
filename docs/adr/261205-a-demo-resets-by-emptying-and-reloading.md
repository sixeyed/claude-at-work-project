# A demo starts over by emptying every store and reloading, and its browsers learn of it by polling a cycle

- **Status:** Accepted
- **Date:** 2026-12-05

## Context

Issue gh-51 gives the public demo (register D58) a way to start again: after visitors have used it, or on a schedule
later, its stores go back to the seeded team and the first two weeks of the corpus, dated to end a minute ago, so
the demo always looks live. Two decisions were open. How the stores get back to that state: rebuild search from the
database through a reindex path (register D29, still open), or throw everything away and load again as `seed load`
already does. And how an open browser finds out: Auth pushes it, or the SPA asks.

## Decision

We will **empty and reload**. `seed reset` (a dev and demo tool; no service gains a route or a job type) takes a
Postgres advisory lock on Auth's database, empties R1, every table but `alembic_version` in the four databases, the
two job streams, the bucket and the search index, writes the team and the opening through the loader's own writers,
queues one `message.upsert` job per opening message, and writes `demo:cycle` (a UUID v7) to R1 last. It refuses unless
`DEMO_MODE` is on in its own environment. `seed load` takes the same lock, so the two never interleave.

Browsers **poll**. `GET /auth/config` carries `cycleId`, read from R1 in demo mode only and null when the key is
absent or R1 is down. A viewer session reads it every 60 seconds through TanStack Query; a different non-null cycle
takes a fresh bare viewer token, resets every query, goes to `/` and shows a notice until dismissed.

## Consequences

Search is rebuilt by deleting `messages-v1` and recreating it empty, then queueing the opening's jobs — the same path
a first load takes — so D29 stays open: an ordinary deploy still has no way to rebuild its index. The cycle is written
last, so a reset that fails part-way leaves no cycle and browsers keep the one they have; the cost is that a failed
reset leaves a half-loaded demo until the next run.

A visitor notices a restart within about a minute, not at once, and a null read (R1 down) is "no news". There is no
connection to hold open or lose across a Redis outage, and Auth gains one R1 read per poll in demo mode only.

## Alternatives Considered

### A reindex path (D29) instead of deleting the index

It would also serve ordinary deploys, but it is a Messaging endpoint, a job type and a second index version for a
tool that only ever runs on a demo. Emptying and reloading needs none of them.

### Pushing the restart over Socket.IO

Immediate, but it makes Auth a Socket.IO publisher on R2 and needs every tab connected at the moment of the reset.
A poll needs neither and degrades to "later".
