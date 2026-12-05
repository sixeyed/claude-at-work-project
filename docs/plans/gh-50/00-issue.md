# Demo mode and the read-only viewer

## Summary

CollabHub gets a **demo mode**: one switch, `DEMO_MODE`, that turns a deploy into a public, read-only showcase. In demo mode there are no real users. Nobody signs in. The SPA and every public API offer no sign-in and no write path. The only identity a browser can get is the shared **viewer**, which sees both workspaces' public channels and their designs and can change nothing, not even a read marker.

This is the first of four demo-mode issues: A (this one) is the switch and the viewer; B wipes and reloads the stores; C replays the seed corpus live as the team; D deploys it. This issue builds nothing that writes content, so a demo-mode deploy shows what the seed loaded and stays still.

## Services touched

**Auth, Messaging, Canvas, Asset, the SPA, the seed tool (`tools/seed`), the chart and `scripts/deploy.sh`, and the smoke pack.** Read `docs/design/00-platform-conventions.md` §5 (auth) and §2 (errors), `docs/design/01-auth-service.md`, `02-messaging-service.md` (channels, read state, the socket), `03-canvas-service.md` (presence, D51), `04-asset-service.md` (upload), and `06-frontend-spa.md` (session, routes).

## What exists already

- **Sign-in** is Dex through Auth only (D5): `GET /api/v1/auth/login/{provider}`, `GET /api/v1/auth/callback/{provider}`, `POST /api/v1/auth/token`, then `POST /auth/refresh` and `POST /auth/switch-workspace` with the `collabhub_rt` cookie, and `POST /auth/logout` (`auth/routers/federation.py`, `auth/routers/auth.py`). Users are created only by `identities.provision_user` on a first sign-in.
- **Tokens** come from `TokenIssuer.access_token(user_id, display_name, email, workspace_id, roles)` (`auth/tokens.py`): claims `sub, name, email, wsp, roles, iss, aud, iat, exp, jti`, 15 minutes. `roles` is `[membership.role]`; `workspace_members.role` is a free string; the roles are `OWNER, ADMIN, MEMBER, GUEST` in `auth/identities.py`.
- **`require_user`** (`shared/security.py`) returns a `UserPrincipal` with `roles` from the token, and `has_role()`. **No service but Auth reads roles**: Messaging, Canvas and Asset authorize each write on its own — Messaging on channel visibility (`channels.get_visible`), so any signed-in user may post in any public channel.
- **Visibility** is one query, `channels._visible_query`: the token's workspace, not archived, and `kind == 'public'` or a `channel_members` row. The sidebar (`list_page`), history, search (`visible_ids`) and message links all use it. Designs are always workspace-visible (D49).
- **Writes a reader makes without meaning to:** the SPA sends `mark_read` over the socket while the list is read (`useMarkRead.ts`), `POST /messages/{id}/thread/seen` when a thread opens, and `typing` on keystrokes; Canvas emits `peer_joined`/`peer_left` to `presence:{id}` on `join_document`, leave and disconnect, and relays `awareness_update` (D51).
- **The SPA** reads its session in `lib/auth/session.ts` (`restore()` tries `/auth/refresh`; renewal 60s before expiry; any failure signs out). Every app route is inside `Protected` (`App.tsx`), which sends a signed-out visitor to `/sign-in`. `WorkspaceSwitcher.tsx` calls `changeWorkspace`.
- **Config** is per service — each has its own `Settings(BaseSettings)`; nothing is shared and no feature flag exists anywhere.
- **The seed loader** (`tools/seed/seed/load.py`) writes Auth, Messaging and Canvas rows directly; `scripts/seed.sh --target k3d` runs it from the `seed-v1` release.
- **Previews:** an issue labelled `preview:demo` has its previews — the runner's and the PR's — deployed with `DEMO_MODE=1` passed to `scripts/deploy.sh preview up` (`delivery.labels.demo_preview`). Today `deploy.sh` ignores it.
- **The standard smoke pack** (`tests/smoke/test_platform.py`) signs in as Ada, posts a message and uploads an image.

## Requirements

1. **The switch.** Auth, Messaging, Canvas and Asset each read `DEMO_MODE` (a boolean, default false). The chart's `demo.enabled` (default false) sets it on all four. `scripts/deploy.sh` sets `demo.enabled=true` when `DEMO_MODE=1` is in its environment, for `app`, `up` and `preview up`. With `DEMO_MODE` off, every route, event and screen behaves exactly as on `main` today.
2. **No sign-in in demo mode.** `GET /auth/login/{provider}`, `GET /auth/callback/{provider}`, `POST /auth/token`, `POST /auth/refresh`, `POST /auth/switch-workspace` and `POST /auth/logout` answer 404. No user is ever provisioned.
3. **The config route.** `GET /api/v1/auth/config`, public and unauthenticated, in every mode, returns `{"demoMode": <bool>, "cycleId": null}`. `cycleId` stays null until issue B fills it.
4. **The viewer token.** `POST /api/v1/auth/viewer`, body `{"workspaceId": <uuid>}` (optional), unauthenticated, exists only in demo mode (404 otherwise). It returns an access token for the viewer user in that workspace, in the same response shape `POST /auth/token` uses, and sets **no** cookie. With no `workspaceId` it picks the viewer's membership in the workspace named `CollabHub`, or else the earliest-created one. A workspace the viewer is not a member of is a 404. The token's `roles` is `["viewer"]`.
5. **The viewer user.** One shared user row with a fixed id, display name `Demo viewer`, and a `viewer` role (`VIEWER` beside the others in `auth/identities.py`) in each workspace it belongs to. A `viewer` membership never counts as managing (`_must_manage`), and the viewer has no Dex identity, so it can never sign in.
6. **One read-only rule, in every mode.** A principal whose `roles` contains `viewer` is refused every write with **403** Problem Details, detail `This demo is read-only.` The rule lives once in `shared` and is applied to every user write route — Messaging: `POST /channels`, `POST /channels/dm`, `PATCH`/`DELETE /channels/{id}`, `POST`/`DELETE /channels/{id}/members…`, `POST /channels/{id}/messages`, `PATCH`/`DELETE /messages/{id}`, `POST`/`DELETE /messages/{id}/reactions…`, `POST /channels/{id}/read`, `POST /messages/{id}/thread/seen`, `POST /mentions/{id}/seen`; Canvas: `POST /documents`, `PATCH /documents/{id}`; Asset: `POST /assets/upload-url`, `POST /assets/{id}/confirm`; Auth: `PATCH /users/me`, `PATCH /users/me/preferences`, and the workspace-member writes. A new write route that forgets it is a bug the tests catch (see Tests).
7. **Socket writes refused.** On `/messaging`, a viewer may connect and `join_channel`/`leave_channel`; `send_message`, `edit_message`, `delete_message`, `mark_read` and `typing` are refused with the same error the socket gives today for a refused write. On `/canvas`, a viewer may `join_document`, `leave_document` and `sync_step1`, and receives every update and cursor; `sync_update` and `awareness_update` are refused.
8. **A viewer leaves no trace.** A viewer's `join_document`, `leave_document` and disconnect emit no `peer_joined`/`peer_left`, so it is never in a design's "who's here".
9. **No token but the viewer's reaches a browser.** In demo mode the only token any public route returns is the viewer's. Issue C's tokens for the team are issued on `/api/v1/internal/` routes, which the ingress never routes (D40); this issue adds none.
10. **The SPA in demo mode.** Before anything else it reads `/auth/config`. In demo mode it never shows `/sign-in` (that route sends to `/`), gets a viewer token instead of restoring a session, renews it by calling `/auth/viewer` again 60s before expiry, and switches workspace by calling `/auth/viewer` with the other `workspaceId`. A first load of `/` opens `#general` in CollabHub; a deep link (`/c/{id}`, `/d/{id}`, `/c/{id}?message=…`) opens what it names.
11. **The SPA shows nothing it can't do.** In demo mode: a banner on every screen — "A read-only demo of CollabHub." — and no composer, reaction picker or reaction toggle, message actions (edit, delete), new channel, new DM, channel settings or member add, new design, design rename, canvas tools or shape editing, Share, Settings or profile. The Mentions page and its sidebar entry are hidden. Reply in thread opens the thread to read, with no reply box. The SPA sends no `mark_read`, no `thread/seen`, no `typing`, no `awareness_update`.
12. **Unread badges stay.** The sidebar's unread counts and the unread divider work as they do today, from the server's counts against the viewer's (unchanging) read markers.
13. **The seed loader makes the viewer.** `seed load --demo` also writes the viewer user; its `viewer` membership in every workspace; a `channel_members` row (role `member`) in every **public** channel, as though an admin had added it — never a private channel or a DM; and a `channel_reads` marker at each public channel's newest loaded message. Without `--demo`, no viewer is written. `scripts/seed.sh --demo` passes it on.
14. **A demo preview is seeded.** `scripts/deploy.sh preview up` with `DEMO_MODE=1` seeds the preview from the release with `--demo` once the app is up, so a demo preview always has the viewer and the corpus's opening.
15. **The smoke pack knows the mode.** `tests/smoke` reads `/auth/config`. In demo mode it skips the checks that sign in or write, with the reason `demo mode: no sign-in`, and runs instead: the app opens as the viewer without errors, and a viewer's `POST /channels/{id}/messages` is a 403.

## Where the rules meet

- **Read-only and visibility.** The 403 is decided on the role before visibility, so a viewer writing to a private channel's id gets the 403, not a 404 — this tells it nothing, since the 403 answers every write it could try. A viewer *reading* a private channel's id still gets the 404 visibility gives today.
- **Read-only and unread.** The viewer's markers are written once by the loader and never moved (Req 12, Req 7), so a channel's badge counts what was posted after the load. Every visitor shares the one viewer and sees the same counts.
- **Read-only and presence.** Cursors of other people in a design (issue C's team) still reach a viewer; the viewer's own never go out, and it is never listed (Req 8).
- **Demo mode and the role rule.** Req 6 holds with `DEMO_MODE` off too: a viewer token can't be issued then (Req 4), but a role that may never write is safer refused everywhere than only where a flag is set.

## Paths each rule holds on

| Path | What must be true |
|---|---|
| First load of `/` in demo mode | `/auth/config`, then a viewer token, then `#general` in CollabHub — no sign-in page at any point |
| Deep link to a channel, message or design | opens it as the viewer; a private channel's id is the not-found view |
| `/sign-in` typed in demo mode | sends to `/` |
| Workspace switch | a new viewer token for the other workspace; the sidebar shows its public channels only |
| Viewer token near expiry | renewed by `/auth/viewer` before it lapses; a failed renewal retries and never shows a sign-in page |
| Reconnect after a dropped socket | rejoins as the viewer; no presence goes out |
| Two tabs of the demo | both are the one viewer; neither shows the other in a design's "who's here" |
| `DEMO_MODE` off | `/auth/viewer` is 404, `/auth/config` says `demoMode: false`, sign-in works as on `main` |

## What this assumes — check before building on it

- **Assumption:** Socket.IO's existing refusal for a write event (an error ack) is what the SPA already handles; check `realtime_writes.py` and use the same shape for the viewer.
- **Assumption:** `scripts/seed.sh --target k3d` can run inside `preview up` on a hosted runner — it needs `gh` to download the release (the runner has `GH_TOKEN`) and the preview's namespace; check `seed.sh` honours `NAMESPACE`.
- **Assumption:** nothing in Messaging or Canvas reads `workspace_members` — the viewer's membership exists only for Auth to issue its token (D44 says Messaging never checks a user against Auth).
- **Checked:** `workspace_members.role` has no constraint on its values.

## Timing

The viewer token lives 15 minutes, as every access token does; the SPA asks for a new one 60s before expiry, as it renews today. Nothing else here is timed.

## Decided already

- **D58 (new): demo mode and the read-only viewer** — everything in this issue. Record it in the register.
- **The 403 is a recorded exception** to "a resource the caller may not see is a 404, not a 403": the refusal is by role, answers every write alike, and reveals nothing the viewer can't already read. Record it in the conventions doc beside that rule, and in D58.
- In demo mode there are no real users and no sign-in; a deploy for live demos with real users is an ordinary deploy.
- The viewer is one shared user; no per-visitor identity, no visitor count.

## Tests

Test-first at the lowest layer: unit tests for the read-only rule in `shared`, the config route, and the SPA's demo-mode session and hidden controls (Vitest); integration tests for each service's write routes and socket events refusing a viewer, and for Canvas sending no presence for one; a test that walks every service's routes and fails for any non-GET user route not refusing a viewer (so Req 6 can't be forgotten by the next route); the seed loader's `--demo` rows. One `tests/bdd` scenario: a visitor opens the demo and reads `#general` without signing in.

## Record in this slice

- `docs/design/07-open-decisions-register.md` — D58.
- `docs/design/00-platform-conventions.md` — the 403 exception, under the 404-not-403 rule; demo mode under auth.
- `docs/design/01-auth-service.md` — the config and viewer routes, the `viewer` role, the routes off in demo mode.
- `docs/design/06-frontend-spa.md` — demo mode.
- `.env.example` — `DEMO_MODE`.
- `README.md` — how to run a demo-mode deploy (`DEMO_MODE=1 scripts/deploy.sh up`, then `scripts/seed.sh --target k3d --demo`).

## Not in this issue

- Wiping and reloading the stores, and `cycleId` (issue B).
- Anything that posts: the live replay and the team's tokens (issue C).
- The demo deployment, its tunnel and rate limits (issue D).
- A per-visitor identity, a count of visitors, a way to choose which channels show.

## Acceptance — on the branch's preview

This issue carries `preview:demo`, so its preview runs in demo mode, seeded with `--demo`.

1. A fresh browser opening the origin lands in `#general` of CollabHub with the demo banner and no sign-in page. *On `main`: the sign-in page.*
2. `GET /api/v1/auth/login/dex` and `POST /api/v1/auth/token` answer 404. *On `main`: a redirect to Dex, and an answer other than 404.*
3. The sidebar lists CollabHub's public channels and not `#leads` or any DM; after switching, Northwind's lists `#general` and `#collabhub-canvas`, not `#client-orion`. Opening `#leads` by id is the not-found view. *On `main`: nothing is visible without signing in.*
4. With the viewer's token, `POST /api/v1/channels/{general}/messages`, `POST /api/v1/documents` and `POST /api/v1/assets/upload-url` each answer 403 with `This demo is read-only.`; a socket `send_message` is refused. *On `main`: there is no viewer token to try.*
5. No composer, reaction control, message actions, new-channel, new-design or Settings control is on screen in a channel, a thread or a design. *On `main`: every one of them is there for a signed-in user, and there is no other way in.*
6. Two browsers open the same design: neither shows the other in "who's here". *On `main`: two sessions in one design each list the other.*
7. `scripts/smoke.sh` passes, with its sign-in checks skipped for demo mode. *On `main`: its sign-in checks fail against a demo-mode deploy.*

## References

- Register: D5, D22, D31, D40, D44, D49, D51, D53, D54.
- The preview label: `tools/delivery/delivery/labels.py` (`PREVIEW_DEMO`).
