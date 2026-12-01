# Designs: create, list, open and rename a design

## Summary

Any workspace member can make a design. **New design** on a Designs page creates an "Untitled design" and opens it at `/d/:documentId`, where anyone in the workspace can rename it by clicking its title. The Designs page lists every design in the workspace, most recently updated first. This is the first slice of the canvas. A design has a name and an empty canvas area, and nothing can be drawn yet. To get here, the Canvas service is brought up from a health-only scaffold to the same footing as Asset.

## Services touched

**Canvas, the SPA, the chart's Ingress and the test Compose stack.** Read `docs/design/03-canvas-service.md` §3.1 and §4, `docs/design/06-frontend-spa.md` §3, and `docs/design/00-platform-conventions.md` §4–§5.

## What exists already

- **Canvas is a scaffold.** `src/services/canvas/canvas/main.py` builds a FastAPI app that answers health probes only. It has no Alembic, `migrate.py`, `migrations.py`, `entrypoint.sh` or chart migrate Job. It does not call `install_cors`, `install_problem_handlers` or `install_security`, and its `Settings` has no `cors_allowed_origins`. Its only test is `tests/unit/test_health.py`.
- **Asset is the template for all of that.** It has `asset/migrate.py` → `upgrade_to_head`, `docker/asset/entrypoint.sh` gated on `RUN_MIGRATIONS`, and `charts/collabhub/templates/asset/migrate-job.yaml` (a `pre-install,pre-upgrade` hook, with `RUN_MIGRATIONS: "false"` in values). Its `asset/openapi.py` and `asset/main.py` call the three `install_*` functions.
- **The database and Secret exist already.** `docker/postgres/init.sql` creates `collabhub_canvas`. `charts/collabhub-deps/templates/app-secrets.yaml` has the `collabhub-canvas` Secret with its `POSTGRES_DSN`, which `envFromSecrets` names. The Canvas NetworkPolicy admits the ingress controller. `.env.example` has `CANVAS_POSTGRES_DSN` and `VITE_CANVAS_URL=http://localhost:8003`.
- **Nothing routes to Canvas.** `charts/collabhub/templates/ingress.yaml` lists Auth, Messaging and Asset prefixes only. `docker-compose.test.yml` gives Canvas `ports: !override []`. The SPA's `lib/config.ts` has no Canvas URL (its `baseUrlFrom` keeps an empty value as "same origin", which is how deployed builds reach every API), though `docker/frontend/Dockerfile` and `scripts/build.sh` already pass a `VITE_CANVAS_URL` build arg. `docker-compose.test.yml` passes only `VITE_MESSAGING_URL` and `VITE_ASSET_URL`, and `npm run generate:api` covers messaging and asset only.
- **Pagination:** `page_request_for(...)` and `build_page(...)` in `shared/pagination.py`. A timestamp-and-id cursor is already built in Auth's `members_page` (`auth/identities.py`) with `tuple_(joined_at, id) > ...`.
- **Scoping:** `require_user` returns a `UserPrincipal` whose `workspace_id` comes from `wsp`. A row in another workspace is filtered out by the query and answered with `ProblemException.not_found` (`asset/routers/assets.py`). IDs come from `uuid7()` in `shared/ids.py`.
- **SPA:** the sidebar's scrolling `<nav>` in `ChatLayout.tsx` holds `ChannelList` and `DirectMessageList`. `/settings` renders inside the shell through `Protected`. Query keys carry the workspace second (`channelKeys`, `directoryKeys`). A channel's 404 shows inline as `channel-error`. The owner's name comes from `useWorkspaceMembers().nameFor`, which refetches for ids it doesn't know (issue 7's `directoryRefresh.ts`). Times use `formatDateTime(iso, clock)` and `useClock()` in `features/settings/clock.ts`. There is no relative-time helper. Field errors are read with `ProblemError.fieldError('name')`.
- **BDD:** `tests/bdd/conftest.py` checks the Auth, Messaging and Asset ports in `stack_ready`, and truncates `MESSAGING_TABLES` and `ASSET_TABLES` before each scenario. `ada`, `grace` and `alan` are separate browser contexts.

## Requirements

1. **Create.** Any workspace member presses **New design** on the Designs page. One design named "Untitled design" is created, the caller is recorded as its `owner` in `document_members`, and the SPA opens `/d/:newId`. The button is disabled while the request is in flight, so one press makes one design, never two.
2. **The name rule.** A name is trimmed, then must be 1–100 characters, counted in code points. Internal whitespace is kept as typed. Names are **not** unique: any number of designs may share one, including "Untitled design".
3. **The list.** The Designs page (`/d`, linked as **Designs** in the sidebar below the DMs) lists the workspace's designs, newest `updatedAt` first. The API is cursor-paginated (default 50, max 200), and the page shows a **Load more** button while `nextCursor` is set. Each row shows the name, the owner's display name and when it was last updated.
4. **Updated time.** Exactly these strings, in English, not localised: under 1 minute "just now"; 1–59 minutes "1 min ago" … "59 min ago"; 1–23 hours "1 h ago" … "23 h ago"; 1–6 days "1 day ago", "2 days ago" … "6 days ago"; 7 days or more in the current year "12 Nov"; an earlier year "12 Nov 2025". Hovering shows the full timestamp in the user's chosen clock (`formatDateTime`).
5. **Open.** `/d/:documentId`, inside the chat shell, shows the name as the title, the owner and the last update (in Req 4's format), and an empty, neutral canvas area with no placeholder text.
6. **Rename.** Any workspace member renames any design. Clicking the title turns it into an input. Enter or blur saves, Escape cancels, and an unchanged name sends nothing. The title changes once the response arrives (not optimistically). A rename sets `updatedAt`, so the design moves to the top of the list. If two renames land, the later one stands, and both get 200.
7. **A refused name.** A blank or over-long name is refused with a 400 Problem Details carrying `errors.name`. The input stays open with the typed text and the error beneath it, and the saved name is unchanged. The SPA does not check the name itself: the server is the only judge, and its `errors.name` is what is shown. Any other failure puts the old name back and shows a `ProblemBanner`.
8. **Not found.** A design that doesn't exist and one in another workspace get the same 404 from the API and the same inline message in the shell: "This design doesn't exist, or you can't see it", with a link back to Designs. The two cases cannot be told apart.
9. **Workspace switch.** Switching workspace while on `/d/:documentId` navigates to `/d`, showing the new workspace's list. It never shows the not-found message for the design that was open.
10. **Canvas runs like Asset.** Migrations run through Alembic: from `entrypoint.sh` in Compose, and from a pre-install/pre-upgrade Job in the chart. CORS, Problem Details and security are installed. There is an `openapi` module, and the SPA's Canvas types are generated from it (D23). The Ingress routes `/api/v1/documents` to Canvas. `lib/config.ts` gains `CANVAS_URL` from `VITE_CANVAS_URL` (dev fallback `http://localhost:8003`). The test stack publishes Canvas on 8013 with its CORS origin and builds the SPA with `VITE_CANVAS_URL` pointing at it, and the BDD harness waits for it and truncates its tables before each scenario.

## Where the rules meet

- **Rename and the list (Req 6, Req 3):** a renamed design moves to the top of the list, because the list sorts on `updatedAt`. A cursor taken before the rename may then show the design on two pages, or skip it. That is accepted, because the list is refetched from the start on every mount.
- **Two renames (Req 6):** last write wins. Neither caller sees an error, and each sees the winning name on their next refetch.
- **A refused rename and the saved name (Req 7, Req 6):** a refusal never changes the stored name or `updatedAt`.
- **Create and the list (Req 1, Req 3):** a new design is at the top of the list the next time it is fetched. The creator goes straight to the design, not the list.
- **Not found and the workspace switch (Req 8, Req 9):** a switch while a design is open goes to the list before any fetch of the old design under the new token can render a not-found.

## Paths each rule holds on

| Path | What must be true |
|---|---|
| First visit to `/d`, no designs yet | an empty list with **New design** |
| Return to `/d` with the list cached | refetched on mount; a design created or renamed by someone else since is shown |
| The tab becomes visible again on `/d` or `/d/:id` | refetched; a rename made meanwhile is shown |
| Deep link to `/d/:id` while signed out | sign in, then land on the design (`isSafeReturnPath` already allows `/d/...`) |
| Workspace switch on `/d` or `/d/:id` | `/d` with the new workspace's list; nothing from the old one shows |
| An owner who joined after the directory loaded | named, through issue 7's directory refresh |
| Rename in flight, then navigate away | the response lands in the cache for that design or nowhere; no other page changes |

## What this assumes — check before building on it

- **TanStack Query's `refetchOnWindowFocus` refetches on tab visibility**, with the default `staleTime` of 0. No global default in `main.tsx` overrides it (search turns it off for itself only).
- **`page_request_for(datetime.fromisoformat, uuid.UUID)` and `build_page`** handle a `(updated_at, id)` key as they do Auth's `(joined_at, id)`, ordered descending here, not ascending.
- **Asset's migrate Job, entrypoint and `install_*` calls** carry over to Canvas unchanged, apart from names and the DSN.

## Timing

There is no throttle or window. The one ordering that matters:

```
t0  Ada saves "Homepage"   → PATCH in flight
t1  Grace saves "Landing"  → PATCH in flight
t2  Ada's 200              → Ada's title shows "Homepage"
t3  Grace's 200            → stored name is "Landing"
t4  Ada returns to /d      → she sees "Landing" at the top
```

## Decided already

1. Scope is Req 1–10. Everything in *Not in this issue* stays out.
2. Only `documents` and `document_members` are created, as doc 03 §4 has them. `visibility` is constrained to `private` or `workspace`, and every design in this slice is `workspace`. `document_state` and `document_updates` come with drawing, as does register D10.
3. **D48 (new):** until sharing is built, every design is `workspace`-visible and every workspace member may rename it. Doc 03's `private` default returns with sharing.
4. Names are not unique; last write wins on rename; no optimistic title.
5. No socket. The Socket.IO path for Canvas (`/canvas/socket.io`) is not routed in this issue.
6. Register entries nearest: **D12** and **D19** (🔴: canvas search, export) are untouched; nothing here indexes or renders. **D10** and **D11** are untouched: no Yjs state is stored. **D44** (checking a `userId` against Auth) does not arise: the only member row is the caller's.

Left to the plan, on purpose: the route and response field names beyond `id`, `name`, `ownerId`, `updatedAt`, `myRole`; whether `version` is returned; the component names; and how the relative time is computed.

## Tests

- **Unit and Vitest below the journey:** the name rule (trim, 0, 1, 100, 101 code points, an emoji), the relative-time format at each boundary, the inline title edit (Enter, blur, Escape, unchanged, refused, failed), one design per press, and the workspace-switch navigation.
- **Integration:** each route against Postgres, the cursor across pages with tied `updated_at`, rename moving a design to the top, last write wins, and the 404 for another workspace's token and for a missing id.
- **One BDD journey:** Ada creates a design and renames it; Grace opens it from her Designs page and sees the new name.

## Record in this slice

- Doc 03: §3.1 marks which routes are built, and that export, members, delete and the internal routes are not yet. §4 notes the `visibility` constraint and D48's interim default.
- Doc 06 §3: `features/canvas` exists, with the `/d` routes.
- Register: **D48**, 🟢 for this slice's interim rule, naming sharing as what replaces it.
- `README.md` and `src/frontend/README.md`: the test stack publishes Canvas on 8013, so it is no longer "seven ports", and canvas is no longer absent from the SPA.

## Not in this issue

- Drawing, Yjs, any Socket.IO, and live updates of names or the list.
- Sharing, private designs, roles beyond `owner`, and delete.
- Search across designs, sorting or filtering the list, and thumbnails.
- Mobile layout for the Designs pages.

## Acceptance — on the branch's preview

With Ada and Grace in two browsers. Each check fails on `main`, which has no Designs page or `/api/v1/documents` route. Each check makes its own design with a unique name, so none needs a fresh preview:

- Ada presses **New design**, lands on "Untitled design", and renames it "Accept-<timestamp>". Her Designs page lists it first.
- Grace loads her Designs page **before** Ada creates "Accept2-<timestamp>". When Grace navigates away and back to Designs, it is listed first. This is the refetch on return, which a first load would not prove.
- Grace opens Ada's design and renames it. Ada, who has the design open, leaves it and returns, and sees Grace's name. Its row on Designs shows the name Grace gave it and "just now".
- Ada opens `/d/` followed by a made-up UUID v7 and reads "This design doesn't exist, or you can't see it", with a link to Designs.
- Ada creates a new design, types a blank title and presses Enter. She reads the error, and on reload the old name is still there.

## References

- `docs/design/03-canvas-service.md` §3.1, §4
- `docs/design/06-frontend-spa.md` §3
- `docs/design/00-platform-conventions.md` §4.1, §4.2, §5.4
- Asset's service plumbing (`src/services/asset/`, `docker/asset/`, `charts/collabhub/templates/asset/`) — the template for Req 10
- Auth's `members_page` — the template for a timestamp-and-id cursor
