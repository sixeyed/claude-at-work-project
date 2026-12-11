# A release is a version tag whose images are built once and published on ghcr.io

- **Status:** Accepted
- **Date:** 2026-12-11

## Context

Until now nothing in CollabHub was released. Every deploy built its own images from a commit:
k3d from the developer's checkout, a preview on its runner, and the public demo inside its own
VM. The VM cloned the repo at a ref, then ran `scripts/build.sh --push` into the k3d registry
it had just created. That build is about two-thirds of the demo's 25-minute rebuild. Because a
ref like `main` moves, it also left no reliable answer to "what is the demo running?". The
first layout bug found on the live demo raised that question at once: was the bug from an old
build?

The demo VM is sealed once it is built. It holds no credential except its tunnel's run token,
and after the build phase it can reach nothing but Cloudflare's edge. Anything it pulls must
therefore be pullable anonymously, during the build window.

`CLAUDE.md` also requires that CI run the same `scripts/` a developer does. A step that exists
only in a pipeline file counts as a bug. `build.sh` was already registry-agnostic: images are
`${IMAGE_REGISTRY}/collabhub/<component>:${IMAGE_TAG}`, and `deploy.sh app` deploys whatever
those two settings name.

## Decision

A release is a `vX.Y.Z` tag on `main`. Pushing one runs `.github/workflows/release.yml`, which:

- logs in to ghcr.io with the workflow's own token;
- runs `scripts/build.sh --push` with `IMAGE_REGISTRY=ghcr.io/<owner>`, `IMAGE_TAG=<the tag>`
  and `DEMO_MODE=1`, so the demo's replay image is built and pushed alongside the six components.

Every image carries an `org.opencontainers.image.source` label naming the repo. ghcr.io uses
the label to link each package to the repo, which is what lets the repo's workflow write to it.

The packages are public, as the repo is. A package that a workflow creates starts private, and
no API changes that, so each new package is made public once, by hand, after the first release
that pushes it.

A deploy pins a release by setting the same two variables. The public demo does this with
`demo_image_registry` in `ops/demo`: when it is set, the VM pulls `demo_ref`'s images instead
of building them. With it unset, the VM builds the ref itself, as before.

The SPA names its own build. `build.sh` passes the image tag to the frontend as
`VITE_APP_VERSION`, and the sidebar's user panel ends with "CollabHub <version>". A release
shows `v0.3.0` and a commit build shows its short SHA. A build with no tag set, which means the
dev server, Vitest or a bare `docker build`, shows `dev`.

## Consequences

- **A release's images are built once.** Every deploy of that tag runs byte-for-byte the same
  images, and the footer says which ones. A bug report with a screenshot names its release.
- **The demo rebuilds faster.** The VM pulls the images instead of building them, which removes
  most of the roughly 18 minutes it spent building.
- **Publishing is a manual step the first time.** Making each new package public is one click
  per package, and the release workflow can't do it. Until it's done, a pinned deploy fails at
  `deploy.sh app`'s up-front image check with "not in the registry". That is loud, but it's a
  step to remember whenever a component is added.
- **The released images are public.** Anyone can pull and inspect them. That's already true of
  the source, and no image holds a credential: config comes from the environment and secrets
  from the deploy.
- **A tag is the only trigger.** Merging to `main` publishes nothing, so a fix reaches the demo
  only through a new tag and a rebuild. That's deliberate: the demo should change when someone
  decides it should.
- **The version is build metadata baked into the bundle.** The rule that nothing is baked into
  images covers configuration, not what the image is. The frontend's same-origin URLs stay
  empty, so one image still serves any environment.
- **The registry's owner is a setting, not a constant.** It's read from the repo the workflow
  runs in, so a fork releases to its own namespace. The `source` label is fixed to this repo in
  `scripts/lib/common.sh`, as the seed package's download already is.

## Alternatives Considered

### Keep building in the demo VM

This needs no registry and no release step, and it already worked. But every rebuild repeats
the slowest part, and what the demo runs depends on what the ref pointed at when the VM cloned
it. The build-in-VM path is kept as a fallback for trying an unreleased ref. It is no longer
how a release is deployed.

### Docker Hub

It is equally public, but it needs an account and a stored access token as a repo secret, and
anonymous pulls are rate-limited. ghcr.io authenticates with the workflow's own token, ties
packages to the repo, and has no pull limit that a single demo VM would come near.

### A build-and-push action instead of `build.sh`

`docker/build-push-action` would give caching and multi-platform builds out of the box. But the
image list, the frontend's build args, the demo image's seed-package download and checksum, and
the labels would then exist twice, once in the script and once in YAML, and drift. `CLAUDE.md`
treats a step that exists only in a pipeline file as a bug, so the workflow only signs in and
calls the script.

### Release on every merge to `main`

This is simpler, with no tagging, but it would make "the latest release" the same thing as
"`main` right now", and fill the registry with versions nobody deploys. A tag is a decision to
ship, and the demo should move on a decision.
