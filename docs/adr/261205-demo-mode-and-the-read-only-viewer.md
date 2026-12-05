# Demo mode: one read-only `viewer` role, refused every write in every mode

- **Status:** Accepted
- **Date:** 2026-12-05

## Context

Issue gh-50 turns a deploy into a public showcase: nobody signs in, everyone is one shared identity, and that
identity sees both workspaces' public channels and designs and can change nothing. The question was where
"can change nothing" lives. A flag read by every service ("demo mode: refuse writes") is the obvious shape,
but it makes the rule a property of a deploy, so a missed route is invisible until someone finds it on the
public site, and the rule is untestable in the ordinary stack.

## Decision

We will make read-only a **role**, `viewer`, carried in the token's `roles` claim and refused every write in
**every** mode. `shared.RequireUser(writes=True)` (`require_writer`, `require_writer_sensitive`) is the
single rule: after the token is verified and before the handler it answers `403 "This demo is read-only."`.
Every user write route takes it in place of `require_user`, and the Socket.IO write handlers call
`refuse_read_only`. `DEMO_MODE` is then only what makes a deploy hand out that identity: Auth answers 404 on
its six sign-in routes and `POST /auth/viewer` issues the token, with no refresh cookie. The 403 is a recorded
exception to 404-not-403, because it follows no lookup and answers every write alike (register D58).

## Consequences

The rule is proven by route walks run with demo mode **off**: each service's test finds every write route that
takes `RequireUser` and asserts a viewer is refused, so a new write route that forgets the dependency fails a
test rather than shipping. The role beats visibility for free, since the dependency runs before the handler.

Costs: a viewer's socket `typing` and `awareness_update` have no ack, so they are dropped silently; a viewer
sees an idle peer's cursor only at that peer's next heartbeat, because it never announces itself. Messaging,
Canvas and Asset read `DEMO_MODE` and act on nothing yet. `viewer` is deliberately not grantable through the
API, so only the seed loader can create one. Any new write route must take `require_writer`; the walks enforce it.

## Alternatives Considered

### A demo-only flag checked in each service

Cheaper to describe, but the rule would exist only when the flag does, would not be exercised by the ordinary
test stack, and every service would need its own check.

### A method-based middleware refusing non-GET for viewers

Would also catch `/auth/token`, `/refresh` and `/logout`, and would verify every token a second time. A
dependency on the routes that write is narrower and reuses the one verification path.
