#!/usr/bin/env bash
# The public demo's Cloudflare tunnel (docs/plans/ch10/06-demo-environment-design.md), run on
# the controller by ops/demo — never on the demo VM, which holds only a run token.
#
#   scripts/demo-tunnel.sh up APP_HOST S3_HOST TOKEN_FILE
#       a new remotely-managed tunnel, collabhub-demo-<UTC timestamp>, serving both names from
#       DEMO_ORIGIN (default http://localhost:8080, the VM's Traefik) and a 404 for anything
#       else; both names' proxied CNAMEs moved to it; its run token written to TOKEN_FILE
#       (mode 600) and nowhere else. Prints the tunnel's id.
#   scripts/demo-tunnel.sh down APP_HOST S3_HOST
#       each name's CNAME deleted while it points at a demo tunnel, then every
#       collabhub-demo-* tunnel deleted.
#
# Needs CLOUDFLARE_API_TOKEN, CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_ZONE_ID — the named-tunnel
# preview token does — and jq. Only collabhub-demo-* tunnels and the two names given are ever
# changed or deleted.
set -euo pipefail

. "$(dirname "$0")/lib/common.sh"
. "$(dirname "$0")/lib/cloudflare.sh"

DEMO_TUNNEL_PREFIX=collabhub-demo-

usage() { die "usage: demo-tunnel.sh up APP_HOST S3_HOST TOKEN_FILE | down APP_HOST S3_HOST"; }

# A bare DNS name: labels of letters, digits and inner hyphens, at least two of them.
hostname_ok() {
    printf '%s' "$1" |
        grep -Eq '^[A-Za-z0-9]([A-Za-z0-9-]{0,61}[A-Za-z0-9])?(\.[A-Za-z0-9]([A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+$'
}

demo_settings() {
    local name
    for name in CLOUDFLARE_API_TOKEN CLOUDFLARE_ACCOUNT_ID CLOUDFLARE_ZONE_ID; do
        [ -n "${!name:-}" ] || die "$name is not set"
    done
    require_cmd curl jq
}

demo_up() {
    local app="$1" s3="$2" file="$3" id token
    id="$(cf_tunnel_create "$DEMO_TUNNEL_PREFIX$(date -u +%y%m%d%H%M%S)")"
    log "demo tunnel $id"
    cf_tunnel_configure "$id" "$app" "$s3" "${DEMO_ORIGIN:-http://localhost:8080}"
    cf_dns_upsert "$app" "$id"
    cf_dns_upsert "$s3" "$id"
    (umask 077 && : >"$file")
    chmod 600 "$file"
    token="$(cf_tunnel_token "$id")"
    printf '%s\n' "$token" >"$file"
    token=""
    printf '%s\n' "$id"
}

demo_down() {
    local app="$1" s3="$2" tunnels ids id
    tunnels="$(cf_api GET "$(_cf_tunnels)?is_deleted=false&per_page=100")"
    ids="$(printf '%s' "$tunnels" |
        jq -r --arg p "$DEMO_TUNNEL_PREFIX" '.[] | select(.name | startswith($p)) | .id')" ||
        die "Cloudflare API: can't read the tunnel list"
    for id in $ids; do
        cf_dns_delete_if_ours "$app" "$id"
        cf_dns_delete_if_ours "$s3" "$id"
        log "deleting demo tunnel $id"
        cf_tunnel_delete "$id"
    done
}

command="${1:-}"
case "$command" in
up) [ $# -eq 4 ] || usage ;;
down) [ $# -eq 3 ] || usage ;;
*) usage ;;
esac
hostname_ok "$2" || die "not a hostname: '$2'"
hostname_ok "$3" || die "not a hostname: '$3'"
demo_settings

case "$command" in
up) demo_up "$2" "$3" "$4" ;;
down) demo_down "$2" "$3" ;;
esac
