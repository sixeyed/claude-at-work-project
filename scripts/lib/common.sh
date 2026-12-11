# shellcheck shell=bash
# Shared by scripts/build.sh, deploy.sh and test.sh — sourced, never executed.
#
# Everything a CI pipeline might need to change is an environment variable with a
# local default, so the pipeline runs the same scripts a developer does and
# overrides only these:
#
#   IMAGE_REGISTRY  where images are tagged and pushed. Default: the registry
#                   `deploy.sh cluster` creates. Set it empty for bare
#                   `collabhub/<component>` names.
#   IMAGE_TAG       default: the short commit SHA, plus `-dirty` when the
#                   worktree has uncommitted changes. Never `latest`. A release
#                   is its `vX.Y.Z` tag (.github/workflows/release.yml). The SPA
#                   shows it at the foot of the sidebar.
#   KUBE_CONTEXT    default: the k3d cluster's context. Nothing here falls back
#                   to kubectl's current context, which might be a real cluster.
#   DEPLOY_ENV      default: k3d. Selects charts/*/values-$DEPLOY_ENV.yaml.
#   NAMESPACE       default: collabhub. One instance per namespace.
#   APP_ORIGIN      the origin the browser uses, e.g. http://a.localhost:8080.
#                   Default: http://localhost:8080 on k3d; required elsewhere.
#   OBJECT_STORE_ORIGIN  the origin the browser uses for object storage, when it
#                   is not `s3.<APP_ORIGIN host>` — a preview's second tunnel.
#                   Default: empty (derive it from APP_ORIGIN).
#   BRANCH          the branch a `deploy.sh preview` is named after. Default: the
#                   checked-out branch.
#   DEMO_MODE       1 or true: the app is the public read-only demo, signed in as one
#                   shared viewer (register D58). `deploy.sh infra`, `app`, `up` and
#                   `preview up` carry it into the charts, and the `demo` component
#                   resets and replays the demo (register D60); a build then includes
#                   its image. Default: off. Any other value is refused.
#   PREVIEW_STATE_ROOT  where previews keep their tunnel pids, logs and URLs.
#                   Default: <git common dir>/collabhub-previews.
#
# Written for bash 3.2, which is what macOS ships: no associative arrays, and an
# empty array is expanded as ${arr[@]+"${arr[@]}"} because `set -u` rejects it
# otherwise.

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"

COMPONENTS=(auth messaging canvas asset worker frontend)

K3D_CLUSTER=collabhub
# k3d's only published port. Every instance on the cluster shares it, told apart
# by host: http://localhost:8080, http://a.localhost:8080, ...
K3D_ORIGIN=http://localhost:8080

# Which values files the charts install with: charts/*/values-$DEPLOY_ENV.yaml.
DEPLOY_ENV="${DEPLOY_ENV:-k3d}"
# One instance of CollabHub: its namespace, and the origin the browser reaches it
# on. The SPA, the APIs and Dex all sit behind that one origin, which is what
# register D22's SameSite=Strict cookie needs. deploy.sh resolves an empty
# APP_ORIGIN, because only k3d has a sensible default.
NAMESPACE="${NAMESPACE:-collabhub}"
APP_ORIGIN="${APP_ORIGIN:-}"
OBJECT_STORE_ORIGIN="${OBJECT_STORE_ORIGIN:-}"

# The cluster add-on charts/collabhub's Worker pools scale with. Keep in step with
# the KEDA entry in docs/platform/versions.md.
KEDA_VERSION=2.20.2

# The repo every image is built from, as its `org.opencontainers.image.source` label.
IMAGE_SOURCE=https://github.com/sixeyed/claude-at-work-project

# `-` not `:-` so an explicitly empty registry stays empty.
IMAGE_REGISTRY="${IMAGE_REGISTRY-localhost:5500}"
KUBE_CONTEXT="${KUBE_CONTEXT:-k3d-$K3D_CLUSTER}"

# Worked out once, when the script starts, so a build that runs for minutes
# cannot straddle an edit and tag half its images differently.
if [ -z "${IMAGE_TAG:-}" ]; then
    IMAGE_TAG="$(git -C "$REPO_ROOT" rev-parse --short=12 HEAD)"
    if [ -n "$(git -C "$REPO_ROOT" status --porcelain)" ]; then
        IMAGE_TAG="${IMAGE_TAG}-dirty"
    fi
fi

# Files charts/collabhub-deps reads from the repo rather than keeping a copy of.
# Helm cannot reach outside a chart's directory, so they arrive as --set-file.
DEPS_CHART_FILES=(
    --set-file "postgres.initSql=$REPO_ROOT/docker/postgres/init.sql"
    --set-file "garage.config=$REPO_ROOT/docker/garage/garage.toml"
    --set-file "otelCollector.config=$REPO_ROOT/docker/otel-collector/config.yaml"
)

if [ -t 2 ]; then
    _bold=$'\033[1m' _red=$'\033[31m' _reset=$'\033[0m'
else
    _bold='' _red='' _reset=''
fi

log() { printf '%s==> %s%s\n' "$_bold" "$*" "$_reset" >&2; }
die() {
    printf '%serror:%s %s\n' "$_red" "$_reset" "$*" >&2
    exit 1
}

# Prints the comment block at the top of the calling script, minus the `#`s.
usage() { sed -n '2,/^[^#]/s/^# \{0,1\}//p' "$0" | sed '$d'; }

require_cmd() {
    local cmd
    for cmd in "$@"; do
        command -v "$cmd" >/dev/null 2>&1 || die "'$cmd' is required and is not on PATH"
    done
}

# The six components, and `demo`: an image of its own (docker/demo/) that only a demo deploy
# runs, so a bare build or an image check adds it only when DEMO_MODE is on.
is_component() {
    local c
    for c in "${COMPONENTS[@]}" demo; do
        [ "$c" = "$1" ] && return 0
    done
    return 1
}

# DEMO_MODE=1 (or `true`) makes a deploy the public read-only demo (register D58); unset,
# empty, 0 or `false` is an ordinary deploy. Anything else is refused: a typo that left
# a demo off, or an ordinary deploy on, would not be noticed until someone used it.
# The same values pydantic reads as true.
_demo_mode_value() {
    case "${DEMO_MODE:-}" in
        1 | true) printf 'on' ;;
        '' | 0 | false) printf 'off' ;;
        *) die "DEMO_MODE must be 1, true, 0, false or unset — not '${DEMO_MODE}'" ;;
    esac
}

# Status 0 when DEMO_MODE is on, 1 when off. Dies on a value that is neither.
demo_enabled() {
    local value
    value="$(_demo_mode_value)" || exit 1
    [ "$value" = on ]
}

# The Helm arguments for the switch, one a line: `--set`, `demo.enabled=true`; nothing
# when off. `--set`, not `--set-string`: the chart wants a boolean.
demo_helm_args() {
    local value
    value="$(_demo_mode_value)" || exit 1
    [ "$value" = off ] || printf '%s\n' --set demo.enabled=true
}

# Refuses a seed package whose checksum is not the one beside it. $1 is the package; its
# `.sha256` is the same path plus the suffix.
verify_seed_package() {
    local package="$1" expected actual
    [ -f "$package" ] || die "no package at $package"
    [ -f "$package.sha256" ] || die "no checksum at $package.sha256"
    log "Checking $package"
    expected=$(cut -d' ' -f1 <"$package.sha256")
    actual=$(shasum -a 256 "$package" | cut -d' ' -f1)
    [ "$expected" = "$actual" ] || die "checksum mismatch for $package"
}

# The seed package (a GitHub Release asset of sixeyed/claude-at-work-project) for release
# $1, downloaded into build/seed when it is not there, and checked against its checksum.
# Prints its path relative to the repo root — what the demo image's build context wants.
# Used by seed.sh and by `build.sh demo`.
seed_package() {
    local version="$1" dir=build/seed package
    package="$dir/seed-v$version.tar.gz"
    mkdir -p "$REPO_ROOT/$dir"
    if [ ! -f "$REPO_ROOT/$package" ]; then
        log "Downloading seed-v$version"
        if command -v gh >/dev/null 2>&1; then
            gh release download "seed-v$version" --repo sixeyed/claude-at-work-project \
                --dir "$REPO_ROOT/$dir" --pattern "seed-v$version.tar.gz*" --clobber
        else
            local base="https://github.com/sixeyed/claude-at-work-project/releases/download/seed-v$version"
            curl -fsSL -o "$REPO_ROOT/$package" "$base/seed-v$version.tar.gz"
            curl -fsSL -o "$REPO_ROOT/$package.sha256" "$base/seed-v$version.tar.gz.sha256"
        fi
    fi
    verify_seed_package "$REPO_ROOT/$package"
    printf '%s' "$package"
}

image_ref() { printf '%scollabhub/%s:%s' "${IMAGE_REGISTRY:+$IMAGE_REGISTRY/}" "$1" "$IMAGE_TAG"; }

# The host part of an origin: http://a.localhost:8080 → a.localhost.
origin_host() {
    local host="${1#*://}"
    host="${host%%/*}"
    printf '%s' "${host%%:*}"
}

# An origin as the charts want it: one trailing slash trimmed, and refused unless it
# is a scheme and a host with no path. $1 names the variable, for the message.
normalize_origin() {
    local name="$1" value="${2%/}"
    case "$value" in
        http://* | https://*) ;;
        *) die "$name must start with http:// or https:// (got '$value')" ;;
    esac
    case "${value#*://}" in
        */*) die "$name is an origin, with no path (got '$value')" ;;
    esac
    printf '%s' "$value"
}

# The object-store endpoint for an app origin ($1): the object-store origin ($2)
# when there is one, else the `s3.` host origin_s3_endpoint derives.
object_store_endpoint() {
    if [ -n "${2:-}" ]; then
        printf '%s' "$2"
    else
        origin_s3_endpoint "$1"
    fi
}

# The default for object storage when no object-store origin is given: the same
# scheme and port on an `s3.` host of its own — http://a.localhost:8080 →
# http://s3.a.localhost:8080.
# A presigned URL's host is part of its signature and the SPA's origin routes to the
# SPA, so Garage's S3 API gets a host (and an Ingress, in charts/collabhub-deps).
origin_s3_endpoint() {
    local scheme="${1%%://*}" rest="${1#*://}" port=""
    rest="${rest%%/*}"
    case "$rest" in *:*) port=":${rest##*:}" ;; esac
    printf '%s://s3.%s%s' "$scheme" "$(origin_host "$1")" "$port"
}
