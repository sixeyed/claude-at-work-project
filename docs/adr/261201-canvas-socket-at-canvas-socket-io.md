# Canvas's socket is served at /canvas/socket.io on its own backplane channel

- **Status:** Accepted
- **Date:** 2026-12-01

## Context

Messaging and Canvas both run Socket.IO behind one ingress origin. Messaging already owns `/socket.io`, and python-socketio's default Redis backplane channel, `socketio`, is the same string in every service, so two managers on one R2 would deliver each other's emits.

## Decision

We will serve Canvas's engine.io at **`/canvas/socket.io`** (namespace `/canvas`) and give its `AsyncRedisManager` `channel="canvas"` (register D50). The ingress routes the prefix to Canvas; the SPA's `connectCanvas` sets `path: '/canvas/socket.io'` with `/canvas` on the URL. The chart sets Canvas's `CORS_ALLOWED_ORIGINS` to `[origin]`, as Messaging's, because Traefik reports `X-Forwarded-Proto: http`/`ws` and an empty list makes engine.io refuse the browser's `https://` origin. WebSocket only (D30).

## Consequences

Each service's traffic routes by prefix with no rewriting, and neither sees the other's emits. The client must set both namespace and path, and forgetting one gives a handshake that fails without saying which. Another real-time service must choose its own path and channel. engine.io closes a socket on a frame over `max_http_buffer_size`, so Canvas sets it to twice the update limit and the SPA never sends more than the limit.

## Alternatives Considered

### Share `/socket.io` and tell services apart by namespace

Both services' engine.io servers would need the one path; an ingress cannot route a namespace, so one process would have to host both.

### Rewrite a prefix at the ingress

Works, but hides the real path from the chart's allow-list test and from anyone reading the client.
