# A demo is replayed through the APIs, as the team, with an internal `act-as`

- **Status:** Accepted
- **Date:** 2026-12-07

## Context

A demo deploy (D58) shows a visitor a read-only workspace, and a reset (D59) loads the first
two weeks of the seed corpus. After that the demo stands still. We want it to come alive:
the rest of the corpus arriving as messages, replies, reactions and mentions, and the team's
designs drawn shape by shape with a moving cursor, so a visitor sees a team at work.

The visitor must see these arrive live. Messaging publishes to a channel's room after a
message commits, and Canvas relays a drawing's updates over its socket, so anything written
straight to the database would reach nobody until a reload. The Worker cannot do it either:
it never writes as a user (D25).

## Decision

A new one-replica component, `demo`, replays the corpus through Messaging's and Canvas's own
APIs as the people who wrote it. It needs a token for each of them, and nothing issues one
except sign-in, so Auth gets one internal route, `POST /api/v1/internal/demo/act-as`, guarded
by `require_service("demo:act")` and existing only in demo mode. It answers 404 for the
viewer, for a non-member and for an unknown user, and mints a 15-minute token with the
person's real role. Only a `demo` service client holds that scope, and only when demo mode
is on. The component's tokens never leave the cluster: it calls the services' in-cluster
addresses, never the ingress, and `/api/v1/internal/` is never routed.

This is a recorded exception to "a user's token comes only from signing in". Each cycle
starts with the reset, then replays at a pace that fits `DEMO_CYCLE_HOURS`, and the next
reset follows a minute after the last message. Separately, every service's R1 client now
times out after one second, so a silent cache costs a request one second, not five.

## Consequences

Visitors see exactly what a real user's writes would produce, including unread badges, mention
rows and the search index, with no new write path in any service. The cost is a route that
can mint a token for any non-viewer member: it is held in by the scope, the demo-mode
switch, the cluster-only address and the ingress allow-list, and a deploy that is not a demo
has no route, no client and no component. Replay load is real traffic, about one message a
second at the default cycle, so the Worker indexes it live.

A write that fails is retried and then skipped, and a create whose outcome is unknown is
not retried, so a rare message can be missing, and replies to it go top-level. A person's
`seed.sh --reset` while a cycle runs wipes the cycle under it.

## Alternatives Considered

### Writing rows with the loader

Simple, and it is how the opening is loaded. But no visitor would see anything arrive, and
the replay would bypass every rule the services apply to a write.

### Sending over the Messaging socket

It needs one connection per person and gives no advantage: REST publishes to the room after
the commit just as the socket's handler does.

### A real sign-in for each team member

Dex accounts and refresh cookies for people who are fiction, and a browser flow inside a pod.
`act-as` is one small internal route instead.
