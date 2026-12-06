#!/usr/bin/env bash
# Load the CollabHub seed data — the team building CollabHub, June to December
# 2026 — into a running stack, for the chapter 10 assistant.
#
#   scripts/seed.sh                          release seed-v$SEED_VERSION into compose
#   scripts/seed.sh --target k3d             …into the k3d deploy in $NAMESPACE
#   scripts/seed.sh --package build/seed/seed-v1.tar.gz   a local package
#   scripts/seed.sh --force                  replace whatever users and messages are there
#   scripts/seed.sh --target k3d --demo      …and add the demo's read-only viewer (DEMO_MODE=1)
#   DEMO_MODE=1 scripts/seed.sh --target k3d --reset
#                                            start a demo deploy over (register D59)
#
#   --version  release to download (default: SEED_VERSION, else 1)
#   --package  a local seed-v<N>.tar.gz instead of downloading (its .sha256 beside it)
#   --target   compose (default) or k3d
#   --force    empty the seeded tables and the search index first; without it a stack with
#              data is refused
#   --demo     also write the demo's viewer: a `viewer` in each workspace and a member of
#              each public channel, for a deploy run with DEMO_MODE=1 (register D58)
#   --reset    `seed reset`: empty every store (all four databases, R1, the job streams, the
#              bucket, search), load the team and the first two weeks moved to now with the
#              viewer, and start a new cycle, which a visitor's browser notices within a
#              minute. Refused by the tool unless DEMO_MODE is on in *your* environment —
#              never taken from .env. Cannot be combined with --force or --demo.
#
# Messages that share a design link to it on APP_ORIGIN: by default the k3d origin
# (http://localhost:8080) for k3d, the SPA on localhost:$FRONTEND_PORT for compose.
#
# The package is a GitHub Release asset of sixeyed/claude-at-work-project, checked
# against its .sha256. Loading needs no API key. Generation is `uv run seed …`
# (tools/seed, docs/plans/ch10/).
set -euo pipefail
# shellcheck source=lib/common.sh
source "$(dirname "${BASH_SOURCE[0]}")/lib/common.sh"

version="${SEED_VERSION:-1}"
package=""
target=compose
force=()
demo=()
reset=0
while [ $# -gt 0 ]; do
    case "$1" in
        --version) version="$2"; shift 2 ;;
        --package) package="$2"; shift 2 ;;
        --target) target="$2"; shift 2 ;;
        --force) force=(--force); shift ;;
        --demo) demo=(--demo); shift ;;
        --reset) reset=1; shift ;;
        -h | --help) usage; exit 0 ;;
        *) die "unknown argument: $1 (see --help)" ;;
    esac
done
if [ "$reset" = 1 ] && { [ ${#force[@]} -gt 0 ] || [ ${#demo[@]} -gt 0 ]; }; then
    die "--reset empties every store and writes the viewer; drop --force and --demo"
fi

if [ -z "$package" ]; then
    dir=build/seed
    package="$dir/seed-v$version.tar.gz"
    mkdir -p "$dir"
    if [ ! -f "$package" ]; then
        log "Downloading seed-v$version"
        if command -v gh >/dev/null 2>&1; then
            gh release download "seed-v$version" --repo sixeyed/claude-at-work-project --dir "$dir" \
                --pattern "seed-v$version.tar.gz*" --clobber
        else
            base="https://github.com/sixeyed/claude-at-work-project/releases/download/seed-v$version"
            curl -fsSL -o "$package" "$base/seed-v$version.tar.gz"
            curl -fsSL -o "$package.sha256" "$base/seed-v$version.tar.gz.sha256"
        fi
    fi
fi
[ -f "$package" ] || die "no package at $package"
[ -f "$package.sha256" ] || die "no checksum at $package.sha256"
log "Checking $package"
expected=$(cut -d' ' -f1 <"$package.sha256")
actual=$(shasum -a 256 "$package" | cut -d' ' -f1)
[ "$expected" = "$actual" ] || die "checksum mismatch for $package"

pids=()
cleanup() {
    for pid in ${pids[@]+"${pids[@]}"}; do kill "$pid" 2>/dev/null || true; done
}
trap cleanup EXIT

case "$target" in
    compose)
        pg_port="${SEED_POSTGRES_PORT:-55432}"
        redis_port="${SEED_REDIS_STREAMS_PORT:-56379}"
        cache_port="${SEED_REDIS_CACHE_PORT:-56380}"
        es_url="http://localhost:9200"
        garage_url="http://localhost:3900"
        stores="postgres redis-streams elasticsearch"
        [ "$reset" = 1 ] && stores="$stores redis-cache garage"
        log "Publishing the stores the seed writes on the host"
        # shellcheck disable=SC2086 # the names are ours, split on purpose
        docker compose -f docker-compose.yml -f docker-compose.seed.yml up -d --wait $stores
        # shellcheck disable=SC1091
        auth_dsn=$(set -a; . ./.env; printf '%s' "$AUTH_POSTGRES_DSN")
        # shellcheck disable=SC1091
        messaging_dsn=$(set -a; . ./.env; printf '%s' "$MESSAGING_POSTGRES_DSN")
        # shellcheck disable=SC1091
        canvas_dsn=$(set -a; . ./.env; printf '%s' "$CANVAS_POSTGRES_DSN")
        if [ "$reset" = 1 ]; then
            # shellcheck disable=SC1091
            asset_dsn=$(set -a; . ./.env; printf '%s' "$ASSET_POSTGRES_DSN")
            # shellcheck disable=SC1091
            access_key=$(set -a; . ./.env; printf '%s' "$OBJECT_STORE_ACCESS_KEY")
            # shellcheck disable=SC1091
            secret_key=$(set -a; . ./.env; printf '%s' "$OBJECT_STORE_SECRET_KEY")
            # shellcheck disable=SC1091
            bucket=$(set -a; . ./.env; printf '%s' "${OBJECT_STORE_BUCKET:-collabhub-assets}")
        fi
        # shellcheck disable=SC1091
        origin="${APP_ORIGIN:-http://localhost:$(set -a; . ./.env; printf '%s' "${FRONTEND_PORT:-5173}")}"
        ;;
    k3d)
        require_cmd kubectl
        pg_port=55432
        redis_port=56379
        cache_port=56380
        es_port=59200
        garage_port=53900
        es_url="http://localhost:$es_port"
        garage_url="http://localhost:$garage_port"
        bucket=collabhub-assets
        log "Port-forwarding the stores the seed writes from $NAMESPACE"
        forwards="postgres:$pg_port:5432 redis-streams:$redis_port:6379 elasticsearch:$es_port:9200"
        [ "$reset" = 1 ] && forwards="$forwards redis-cache:$cache_port:6379 garage:$garage_port:3900"
        for forward in $forwards; do
            svc=${forward%%:*}
            ports=${forward#*:}
            kubectl --context "$KUBE_CONTEXT" -n "$NAMESPACE" port-forward "svc/$svc" "$ports" >/dev/null &
            pids+=($!)
        done
        sleep 3
        auth_dsn=$(kubectl --context "$KUBE_CONTEXT" -n "$NAMESPACE" get secret collabhub-auth \
            -o jsonpath='{.data.POSTGRES_DSN}' | base64 -d)
        messaging_dsn=$(kubectl --context "$KUBE_CONTEXT" -n "$NAMESPACE" get secret collabhub-messaging \
            -o jsonpath='{.data.POSTGRES_DSN}' | base64 -d)
        canvas_dsn=$(kubectl --context "$KUBE_CONTEXT" -n "$NAMESPACE" get secret collabhub-canvas \
            -o jsonpath='{.data.POSTGRES_DSN}' | base64 -d)
        if [ "$reset" = 1 ]; then
            asset_dsn=$(kubectl --context "$KUBE_CONTEXT" -n "$NAMESPACE" get secret collabhub-asset \
                -o jsonpath='{.data.POSTGRES_DSN}' | base64 -d)
            access_key=$(kubectl --context "$KUBE_CONTEXT" -n "$NAMESPACE" get secret collabhub-asset \
                -o jsonpath='{.data.OBJECT_STORE_ACCESS_KEY}' | base64 -d)
            secret_key=$(kubectl --context "$KUBE_CONTEXT" -n "$NAMESPACE" get secret collabhub-asset \
                -o jsonpath='{.data.OBJECT_STORE_SECRET_KEY}' | base64 -d)
        fi
        origin="${APP_ORIGIN:-$K3D_ORIGIN}"
        ;;
    *) die "--target is compose or k3d, not $target" ;;
esac

# The DSNs name the in-cluster host; the loader reaches it through the published port.
to_host() { printf '%s' "$1" | sed -E "s#@[^/:]+(:[0-9]+)?/#@localhost:$pg_port/#"; }

# Design links in the seed carry the origin people open this stack on.
if [ "$reset" = 1 ]; then
    # DEMO_MODE is the caller's, inherited as it is: the tool refuses without it.
    log "Resetting, with links to $origin"
    APP_ORIGIN="$origin" \
        AUTH_POSTGRES_DSN=$(to_host "$auth_dsn") \
        MESSAGING_POSTGRES_DSN=$(to_host "$messaging_dsn") \
        CANVAS_POSTGRES_DSN=$(to_host "$canvas_dsn") \
        ASSET_POSTGRES_DSN=$(to_host "$asset_dsn") \
        REDIS_CACHE_URL="redis://localhost:$cache_port/0" \
        REDIS_STREAMS_URL="redis://localhost:$redis_port/0" \
        ELASTICSEARCH_URL="$es_url" \
        OBJECT_STORE_ENDPOINT="$garage_url" \
        OBJECT_STORE_ACCESS_KEY="$access_key" \
        OBJECT_STORE_SECRET_KEY="$secret_key" \
        OBJECT_STORE_BUCKET="$bucket" \
        uv run --all-packages seed reset "$package"
else
    # Design links in the seed carry the origin people open this stack on.
    log "Loading, with links to $origin"
    APP_ORIGIN="$origin" \
        AUTH_POSTGRES_DSN=$(to_host "$auth_dsn") \
        MESSAGING_POSTGRES_DSN=$(to_host "$messaging_dsn") \
        CANVAS_POSTGRES_DSN=$(to_host "$canvas_dsn") \
        REDIS_STREAMS_URL="redis://localhost:$redis_port/0" \
        ELASTICSEARCH_URL="$es_url" \
        uv run --all-packages seed load "$package" ${force[@]+"${force[@]}"} ${demo[@]+"${demo[@]}"}
fi

if [ "$target" = compose ]; then
    log "Putting the stores back off the host"
    docker compose up -d --wait postgres redis-streams redis-cache
fi
log "Done. Sign in as ada, grace or alan; the Worker indexes the history for search over the next minute."
