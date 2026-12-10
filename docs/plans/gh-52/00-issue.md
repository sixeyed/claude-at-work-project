# Demo replay: the team at work, live, in every cycle

## Summary

A demo-mode deploy comes alive: a new **`demo`** component replays the seed corpus through the services' own APIs, as the team who wrote it — messages, thread replies, reactions and mentions arrive as they did, in their order and at a pace that fits a cycle, and the team's designs are drawn shape by shape with the drawer's cursor moving across them. When the corpus runs out, the component resets the demo (gh-51) and starts the next cycle.

A visitor — always the read-only viewer (gh-50) — sees a team at work. The team's tokens exist only inside the cluster: no visitor can see or get one.

This is issue C of four for demo mode: gh-50 is the switch and the viewer, gh-51 the reset, D the deployment.

## Services touched

**A new component, `demo` (its image built from `tools/seed`); Auth (one internal route and one service client); the R1 client of Auth, Messaging, Canvas and Asset (Req 15); the `collabhub` chart, the dependency chart's Secrets, and `scripts/build.sh`.** Read `docs/design/00-platform-conventions.md` §5.5 (internal endpoints and service tokens), `docs/design/01-auth-service.md`, `02-messaging-service.md` (posting, threads, reactions, mentions), `03-canvas-service.md` (the socket and the Yjs sync, D10, D11, D51), `tools/seed/seed/designs.py`, and gh-50 and gh-51.

## What exists already

- **Writing as a user** needs a user token from `require_user`. Messages: `POST /api/v1/channels/{id}/messages` with `{body, threadRootId?}`, or the `/messaging` socket's `send_message`. Reactions: `POST /api/v1/messages/{id}/reactions` with `{emoji}` (the allow-list `REACTION_EMOJI`). A mention is a `<@userId>` token in the body, at most 20 (`MAX_MENTIONS`). Every route picks its own id and `created_at` from now.
- **Designs:** `POST /api/v1/documents` makes an untitled design, `PATCH /api/v1/documents/{id}` names it; shapes go only over the `/canvas` socket (`canvas/socket.io`): `join_document`, then `sync_update` with Yjs update bytes, and `awareness_update` with `{cursor, selection}` (D51). `tools/seed/seed/designs.py` already builds a design's shapes as Yjs state with pycrdt, in the SPA's own fields (`DesignShape`).
- **No route issues a token for a user** except Auth's sign-in, refresh and switch flows (`TokenIssuer.access_token`, `auth/tokens.py`). Service tokens come from `POST /api/v1/auth/service-token` (client credentials, `aud: collabhub-internal`, `scp`), for the clients in `AUTH_SERVICE_CLIENTS` — set by the dependency chart's `app-secrets.yaml` (`worker`, `messaging` today). `require_service(scope)` guards internal routes; the ingress never routes `/api/v1/internal/` (D40).
- **The package** (`seed-v1.tar.gz`, read by `seed/package.py:read_package`) holds `messages.jsonl` — `id, scene, channel, author, created_at, body, thread_root, reactions {emoji: [person ids]}` — and `designs.json`. Bodies hold `@handle` mentions, `{{origin}}` design links and `{{message:<id>}}` thread links (`seed/load.py:with_origin`); `seed/mentions.py:tokenise` turns handles into `<@uuid>`. Share messages are the scenes named `design-share:*`.
- **The reset** (gh-51): `seed reset` empties every store, loads the opening (the first `DEMO_OPENING_DAYS` days) with the package's own message ids, and writes a new cycle id last.
- **Components** in `charts/collabhub` sit under `components.<name>.enabled` with their own `templates/<name>/`, each with a NetworkPolicy; `demo.enabled` (gh-50) sets `DEMO_MODE`.

## Requirements

1. **The `act-as` route.** Auth gets `POST /api/v1/internal/demo/act-as`, body `{"userId", "workspaceId"}`, guarded by `require_service("demo:act")`. It exists only in demo mode (404 otherwise). It returns an access token for that user in that workspace, as sign-in would mint one (15 minutes, the user's role). It answers 404 for the viewer, for a user with no membership in that workspace, and for an unknown user. It is logged without the token.
2. **The `demo` service client.** `AUTH_SERVICE_CLIENTS` gets a `demo` client with the one scope `demo:act`, its secret generated like the others' in the dependency chart, and only when `demo.enabled` is set. No other client gets `demo:act`.
3. **The team's tokens stay in the cluster.** The component calls Auth, Messaging and Canvas at their in-cluster service addresses, never through the ingress. It never logs, prints or exposes a token. It renews each person's token before it expires.
4. **The component.** `components.demo` in `charts/collabhub`: one replica, its own `templates/demo/` (Deployment, NetworkPolicy, ConfigMap), rendered only when both `demo.enabled` and `components.demo.enabled` are true. Its image is built by `scripts/build.sh demo` from `docker/demo/`, with `tools/seed` and the package. Its NetworkPolicy allows exactly what Req 5–12 and gh-51's reset reach: Auth, Messaging, Canvas, Postgres, R1, R3, Elasticsearch and Garage; those accept it.
5. **It starts with a reset.** Every time the component starts — first deploy, a crash, a reschedule — it runs gh-51's reset, then begins a cycle. It never resumes a half-finished cycle.
6. **What is replayed.** Every package message after the opening's cutoff, except share messages (scenes `design-share:*`) and their replies; every reaction on those messages; and all of `designs.json`.
7. **The order and the pace.** Messages are posted in the order of their seed `created_at`. Each gap between two consecutive messages is the seed gap, capped at 2 hours (so nights and weekends shrink), then scaled by one factor so the last message is posted `DEMO_CYCLE_HOURS` (default 6) after the cycle began. A message whose time has passed — the component fell behind — is posted at once; none is skipped for lateness.
8. **Threads and links.** The component keeps, for the cycle, a map from each seed message id to the id the server returned; an opening message maps to itself (gh-51 keeps its ids). A reply goes in with `threadRootId` = its root's mapped id. A `{{message:<id>}}` link becomes `{APP_ORIGIN}/c/{channelId}?message={mapped id}` when its target is mapped, and the plain text `#<channel name>` when it is not yet. `{{origin}}` becomes `APP_ORIGIN`.
9. **Mentions.** `@handle`s are turned into `<@userId>` with the seed's own `tokenise` before posting, so a mention is the same as the loader writes.
10. **Reactions.** Each person in a message's reactions reacts once, as themselves, at a random moment between 5 and 90 seconds after the message is posted, independent of the pace.
11. **Designs, in the first 20% of the cycle.** The seven designs start at evenly spaced times across the first 20% of `DEMO_CYCLE_HOURS`, in `designs.json` order. At its time a design's owner creates it, names it, joins it on the socket, and draws its shapes one every 2 to 3 seconds as Yjs updates built the way `seed/designs.py` builds them; before each shape the owner sends an `awareness_update` with its cursor at that shape's position, and a final one with a null cursor when done.
12. **A failed write** is retried 3 times, 2, 4 and 8 seconds apart; then it is logged with the event's seed id and skipped, and the replay carries on. A skipped message is left out of the map, so its replies and links fall back as Req 8 says for a target not yet mapped — a reply to it is posted top-level.
13. **The end of a cycle.** One minute after the last message, the component runs the reset and begins the next cycle (Req 5's order: reset, then the cycle).
14. **Its status.** The component serves `GET /status` on its own port, inside the cluster only — `{cycleId, cycleStartedAt, posted, total, lastPostedAt}` — and `GET /healthz`, 200 while its loop is alive. Neither is routed by the ingress.
15. **R1 never hangs a request.** The R1 client of each of Auth, Messaging, Canvas and Asset (each `main.py`'s `aioredis.from_url(settings.redis_cache_url, …)`) gets a connect timeout and a socket timeout of 1 second, as `shared.jobs.JobQueue.from_url` already sets for R3. An R1 that accepts connections but never answers then costs a request about a second and fails as an unreachable R1 does today: the denylist fails open (Conventions §5.2), the sensitive operations answer 503, and `/auth/config` in demo mode answers with a null `cycleId` (gh-51). Today such an R1 stalls every request that reads it, and in demo mode that includes `/auth/config`, which the SPA waits on at start, so a public demo would hang on a stuck cache. This holds in every mode.

## Where the rules meet

- **Replay and the viewer.** The viewer can't write (gh-50), so everything a visitor sees arrive is the team's. The viewer's read markers never move, so unread badges grow through a cycle; the reset puts them back.
- **Designs and channels at once.** Designs are drawn while messages carry on; the component does both, so the pace of Req 7 is not held up by a drawing.
- **Reset mid-drawing.** A reset (Req 13 or a restart) deletes a half-drawn design with everything else; a visitor watching it gets gh-51's notice.
- **Thread links and order.** A link usually points backwards; when it points to a message not yet posted it is plain text (Req 8) and stays so — a posted message is not edited later.
- **`act-as` and the read-only rule.** A token from `act-as` carries the person's real role, never `viewer`, so gh-50's rule doesn't refuse it; and Req 1 never issues one for the viewer.

## Paths each rule holds on

| Path | What must be true |
|---|---|
| First deploy | reset, then a new cycle; messages start within a minute |
| Pod restart mid-cycle | a new reset and cycle; visitors get the notice |
| Auth briefly down | writes fail and retry (Req 12); tokens are renewed once it's back |
| A visitor with a channel open | messages arrive live over the socket, as for any member |
| A visitor with a design open while it's drawn | shapes appear one by one, with the owner's named cursor |
| `DEMO_MODE` off | no `demo` component, `act-as` is 404, the `demo` client doesn't exist |
| `/api/v1/internal/demo/act-as` from the public origin | not routed |

## What this assumes — check before building on it

- **Assumption:** posting as a person in a public channel they're a member of works for every replayed message — the seed's authors are members of their channels (`seed load` writes `channel_members` from the bible). DMs and private channels need membership; check every replayed author has it.
- **Assumption:** Canvas accepts `sync_update` from a client that never sent `sync_step1`; if not, the component does the handshake first.
- **Assumption:** the scale of Req 7 lands near one message a second across the app at 6 hours; the plan computes it from the package and records it.
- **Checked:** server-side ids and times (every write route); the ingress allow-list leaves out `/internal/` (`templates/ingress.yaml`).

## Timing

With the default 6-hour cycle:

```
t=0         component starts: reset (≈30s), new cycle id
t≈0:31      first post-opening message; the replay runs at roughly one message a second
t≈5m        first design starts (0.5/7 of the first 72 minutes); shapes every 2–3s, cursor first
t≈72m       last design finished
m+5..90s    each reaction to a message m, one person at a time
t≈6h        last message
t≈6h+1m     reset; visitors' notice within the next 60s; t=0 again
```

## Decided already

- **D60 (new): the demo replay** — everything here. **`act-as` is a recorded exception** to "tokens come only from signing in": an internal, demo-mode-only route that issues a user token to one service client. Record it in the register, in `docs/design/00-platform-conventions.md` §5.5 beside internal endpoints, and in `docs/design/01-auth-service.md`.
- The replay goes through the APIs, never the database, so every visitor gets the live broadcasts.
- No typing indicators; no attachments (the seed has none); design shares are left for a later issue.
- The component is not the Worker (D25: the Worker never writes as a user or reads a service's database).

## Tests

Unit tests for the schedule (the gap cap, the scale, designs in the first 20%, reactions' delays) on the package with a fake clock; for the id map, the link fallback and mention tokenising; and for `act-as` refusing the viewer, a non-member, a token without `demo:act`, and every request outside demo mode. Integration tests: `act-as` against Auth's database; the component replaying a small package against Messaging and Canvas in-process — messages, a reply, a reaction, a design drawn — and running the reset at the end. A chart render test: no `demo` component, client or NetworkPolicy rule without `demo.enabled`. The ingress allow-list test covers `/api/v1/internal/demo/act-as` by name. Req 15: an integration test per service against a Redis that accepts the connection and never replies (a paused container, or a socket that listens and never reads): an ordinary authenticated read answers within 3 seconds, and Auth's `/auth/config` in demo mode answers with `cycleId` null within 3 seconds.

## Record in this slice

- `docs/design/07-open-decisions-register.md` — D60.
- `docs/design/00-platform-conventions.md` §5.5 and `docs/design/01-auth-service.md` — `act-as`, the exception, the `demo` client.
- `docs/plans/ch10/01-seed-data-design.md` — the replay.
- `docs/design/00-platform-conventions.md` §5.2 — R1 clients time out after 1 second, so failing open is fast, not just eventual.
- `.env.example` — `DEMO_CYCLE_HOURS`.
- `README.md` — what a demo-mode deploy does and how long a cycle is.

## Not in this issue

- The public deployment, its tunnel, pinned version, rate limits and alerting (issue D).
- Design shares and links to designs in messages during the replay.
- Typing indicators, attachments, edits and deletes.

## Acceptance — on the branch's preview

This issue carries `preview:demo`: its preview runs in demo mode with the `demo` component.

1. Within two minutes of the preview coming up, the viewer watching `#general` sees new messages arrive without reloading, timed "just now". *On `main`: a demo preview stays still.*
2. Within ten minutes, a reply arrives in a thread under its root, a reaction is added to a message after it appeared, and a message arrives with a mention rendered as a name. *On `main`: nothing is posted.*
3. Within ten minutes, a design appears in the Designs list; opened, it gains shapes one by one with its owner's named cursor. *On `main`: no design is drawn live.*
4. `scripts/smoke.sh` passes — its standard check that `/api/v1/internal/` is not routed covers `act-as`.

## References

- gh-50 (D58), gh-51 (D59).
- Register: D10, D11, D25, D40, D51, D54.
- `tools/seed/seed/designs.py`, `seed/mentions.py`, `seed/load.py:with_origin`, `auth/tokens.py`, `charts/collabhub-deps/templates/app-secrets.yaml`.
