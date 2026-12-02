# Move every CollabHub address to collabhub.example

## Summary

Every address CollabHub uses for itself moves to the reserved domain `collabhub.example` (RFC 2606). Today the repo uses `collabhub.dev`, `collabhub.io` and friends, which are real domains owned by other people: `collabhub.dev` is registered and hosted on Vercel, and `collabhub.io` since 2015. That covers the Dex test accounts (`ada@`, `grace@`, `alan@`), the Problem Details `type` URIs, the Worker's `collabhub.io/pool` label key, and every test, script, chart, workflow and live doc that names them. A book reader who copies an address or follows a link should never land on someone else's site.

## Services touched

- **shared** — `PROBLEM_BASE_URI` in `shared/problems.py`.
- **auth** — tests, `api.http`, `scripts/sign-in.py`, the `cookies.py` docstring, the README. No behaviour change.
- **messaging, asset, canvas** — integration tests and their conftests only.
- **frontend** — Vitest tests and `src/test/factories.ts` only.
- **Dex** — all three configs: `docker/dex/config.yaml`, `docker/dex/config.test.yaml`, `charts/collabhub-deps/templates/dex.yaml`.
- **Chart** — the `collabhub.io/pool` label key in `charts/collabhub/templates/_helpers.tpl` and the comment in `worker/networkpolicy.yaml`.
- **Tooling** — `testkit` (`dex.py`, `tokens.py`), `tests/bdd/conftest.py`, `tests/smoke/fixtures.py`, `scripts/deploy.sh`, `scripts/manual/seed-chat.py`, `.github/workflows/preview.yml`, `tools/delivery/delivery/run/__init__.py`.

## What exists already

- Dex's static passwords are `ada@collabhub.dev`, `grace@collabhub.dev` and `alan@collabhub.dev`, password `collabhub`, with fixed `userID`s (`6f9619ff-…`, `7a9619ff-…`, `8b9619ff-…`). The three Dex configs are kept identical by hand (CLAUDE.md).
- `shared/problems.py` sets `PROBLEM_BASE_URI = "https://collabhub.dev/problems"`. Every Problem Details response's `type` is that base plus a slug (`not-found`, `conflict`, `validation-error`, `forbidden`, `unauthorized`, `service-unavailable`, `internal`). Conventions doc line 128 shows one as its example. The SPA never reads `type`; only `shared`'s tests assert it.
- `collabhub.selectorLabels` in `_helpers.tpl` adds `collabhub.io/pool: <pool>` to the Worker pools' Deployment selectors and pod labels.
- `scripts/deploy.sh`, `preview.yml` and the delivery runner print "sign in as ada@collabhub.dev" in their output and Slack messages.
- Auth's `link_identity` (`auth/identities.py`) matches a Dex sign-in by `(provider, subject)` first, then by verified email, and only then creates an account.
- `email-validator`, behind pydantic's `EmailStr`, accepts `@collabhub.example` and `@example.com` and rejects `.test`, `.local`, `.localhost`, `.invalid`, `.onion` and `.arpa` as special-use. This was checked against the installed library.
- The live files, found with `git grep -lIiE 'collabhub\.(dev|app|io|chat)'` and excluding `docs/plans`, `docs/adr`, `docs/issues`, `docs/project` and `.claude`, are: `.env.example`, `README.md`, `docs/design/00-platform-conventions.md`, and the files listed under *Services touched*. That is about 48 files and 115 lines.

## Requirements

1. Every Dex static-password account's email is `<name>@collabhub.example`: `ada@`, `grace@` and `alan@`. The usernames, `userID`s and password are unchanged. All three Dex configs say exactly the same.
2. No Dex config keeps a `@collabhub.dev` account. There is no alias, and the old address does not sign in.
3. `PROBLEM_BASE_URI` is `https://collabhub.example/problems`. Every slug is unchanged.
4. The Worker pool label key is `collabhub.example/pool`, everywhere `collabhub.io/pool` appears today: the selector helper, pod labels and comments.
5. Every test, fixture, factory, script, workflow, chart comment, runner message and live doc that names a test account or a CollabHub address uses `collabhub.example`. That includes `app.collabhub.example` and `api.collabhub.example` in the `cookies.py` docstring.
6. After the change, `git grep -nIiE 'collabhub\.(dev|app|io|chat)' -- ':!docs/plans' ':!docs/adr' ':!docs/issues' ':!docs/project' ':!.claude'` finds nothing.
7. No address moves to `.test`, `.local` or any other special-use name. `email-validator` rejects those.

## Where the rules meet

- **Req 1 and Auth's linking.** A fresh stack has no accounts, so the first sign-in as `ada@collabhub.example` goes through case 3 and provisions an account with the new email. That is the only path that matters (see *Paths*).
- **Req 1 and Req 5 in the test layers.** `testkit.dex`, `testkit.tokens`, the BDD conftest and the smoke fixtures must name the same addresses Dex serves. A test that mints a token for `ada@collabhub.dev` while Dex knows only `.example` passes at unit level and fails end-to-end, so change them together.
- **Req 4 and the chart.** The selector key and the pod label must change together, or a Deployment would select no pods.

## Paths each rule holds on

| Path | What must be true |
|---|---|
| Fresh Compose stack, first sign-in as ada@collabhub.example | Signs in and provisions an account with that email |
| Fresh test stack (`scripts/test.sh e2e`) | The BDD suite signs in with `.example` addresses and passes |
| A PR preview (`preview.yml`) | Its comment and Slack line name `ada@collabhub.example`; signing in with the preview password works |
| `scripts/deploy.sh up` on a fresh k3d cluster | Worker pools come up with the `collabhub.example/pool` label; the closing log line names `ada@collabhub.example` |
| Any 4xx/5xx from any service | `type` starts with `https://collabhub.example/problems/` |

There are no existing deployments to carry over, so no stack is upgraded in place. A leftover deploy is recreated, not upgraded: the Worker selector change is immutable to Kubernetes.

## What this assumes — check before building on it

- **Nothing outside this repo reads a Problem Details `type`.** The SPA was checked and doesn't. If the plan finds a reader, it changes in this slice too.
- **The Dex static-password `email` field accepts `.example`.** Dex doesn't validate deliverability; the plan confirms on the test stack.
- **No secret or external config names a `collabhub.dev` address,** such as a GitHub secret or a Slack setting. The preview password is random and has no email in it.

## Timing

n/a — nothing here has time or order in it.

## Decided already

- The domain is `collabhub.example`. `.test` was rejected because `email-validator` refuses it, and so does Auth's `EmailStr`.
- History stays as written: `docs/plans/**`, `docs/adr/**`, `docs/issues/**`, and proofs and reviews under `docs/plans`. They record what happened.
- `.claude/agents/acceptance-reviewer.md` is changed by a person before this delivery starts (branch `chore/example-domain-reviewer`), because no delivery stage may edit `.claude/`.
- There is no data migration. Auth never updates a stored email, and there are no existing deployments to carry.
- The seed tool (`tools/seed`, on `feature/ch10-assistant-seed`) may or may not be on `main` when this is delivered. If it is, its loader's `TESTER_EMAIL` (`tools/seed/seed/load.py`) is in scope like any other file and moves to `{username}@collabhub.example`, and Req 6's grep covers it. If it isn't, its own branch makes that change before it merges. The seed package itself holds no addresses.

## Tests

- The unit and integration tests that assert addresses change with them: `test_problems.py` asserts the new base URI, and `test_oidc.py` and `test_security.py` use the new addresses.
- No new test layer is needed beyond the grep check in Req 6, which the code-writer runs as part of its final verification.
- `scripts/test.sh all` passes, the e2e layer included, because the BDD suite signs in against the changed Dex.

## Record in this slice

- `docs/design/00-platform-conventions.md`: the Problem Details example at line 128, and any other address there.
- `README.md`, `src/services/auth/README.md` and `.env.example`: the sign-in instructions.
- `docs/test-report.md` is rewritten by `scripts/test.sh`, as always.

## Not in this issue

- Rewriting history: plans, ADRs, issues and proofs.
- The seed tool's tester email, unless `tools/seed` is already on `main` (see *Decided already*).
- Any change to how Auth links identities or stores emails.
- The `.claude/` change, which is the person's, made first.

## Acceptance — on the branch's preview

Each check fails on `main`, and each sign-in uses a different account.

1. **grace@collabhub.example** signs in with the preview password and lands in the app. On `main`, Dex has no such user.
2. **ada@collabhub.dev** with the preview password is refused at Dex's sign-in page. On `main`, it signs in.
3. Signed in as **alan@collabhub.example**, `GET /api/v1/channels/<a random UUID v7>` returns 404, and its body's `type` is `https://collabhub.example/problems/not-found`. On `main`, the `type` is on `collabhub.dev`.
4. On the branch, the grep in Req 6 prints nothing. On `main`, it prints about 115 lines.

## References

- RFC 2606, Reserved Top Level DNS Names (`.example`, `.test`, `.invalid`, `.localhost`).
- `src/services/auth/auth/identities.py`, `link_identity`.
- `charts/collabhub/templates/_helpers.tpl`, `collabhub.selectorLabels`.
