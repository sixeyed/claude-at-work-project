# shellcheck shell=bash
# The Cloudflare API calls behind named-tunnel previews — sourced by scripts/deploy.sh
# after common.sh and preview.sh, never executed. Tested from pytest with a fake curl
# (src/services/testkit/tests/unit/test_cloudflare_script.py).
#
# Needs CLOUDFLARE_API_TOKEN (Tunnel Write on the account, DNS Write on the zone),
# CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_ZONE_ID, and jq. The token never reaches argv,
# where `ps` would show it: printf is a builtin, and curl reads the header from stdin.
#
# Only tunnels named collabhub-preview-* and CNAMEs named *-collabhub* are ever changed or
# deleted — the token can't be scoped tighter than a zone and an account, so the code is.

CF_API="${CF_API:-https://api.cloudflare.com/client/v4}"

# METHOD PATH [JSON]: prints the response's `result` as JSON, or dies with Cloudflare's
# first error message.
cf_api() {
    local method="$1" path="$2" body="${3:-}" out
    if [ -n "$body" ]; then
        out="$(printf 'Authorization: Bearer %s\n' "$CLOUDFLARE_API_TOKEN" |
            curl -sS -X "$method" -H @- -H 'Content-Type: application/json' \
                --data "$body" "$CF_API$path")" || die "Cloudflare API: $method $path failed"
    else
        out="$(printf 'Authorization: Bearer %s\n' "$CLOUDFLARE_API_TOKEN" |
            curl -sS -X "$method" -H @- "$CF_API$path")" || die "Cloudflare API: $method $path failed"
    fi
    if ! printf '%s' "$out" | jq -e '.success == true' >/dev/null 2>&1; then
        die "Cloudflare API: $method $path — $(printf '%s' "$out" |
            jq -r '.errors[0].message // "no error message"' 2>/dev/null || echo "not JSON")"
    fi
    printf '%s' "$out" | jq -c '.result'
}

_cf_tunnels() { printf '/accounts/%s/cfd_tunnel' "$CLOUDFLARE_ACCOUNT_ID"; }
_cf_records() { printf '/zones/%s/dns_records' "$CLOUDFLARE_ZONE_ID"; }

# NAME: a remotely-managed tunnel — its ingress is set through the API, not a local file.
cf_tunnel_create() {
    local result
    result="$(cf_api POST "$(_cf_tunnels)" \
        "$(jq -nc --arg n "$1" '{name: $n, config_src: "cloudflare"}')")" || exit 1
    printf '%s' "$result" | jq -r '.id'
}

# ID APP_HOST S3_HOST SERVICE: both hostnames to one service — Traefik routes by Host —
# and a 404 for anything else.
cf_tunnel_configure() {
    cf_api PUT "$(_cf_tunnels)/$1/configurations" "$(jq -nc --arg a "$2" --arg s "$3" --arg svc "$4" \
        '{config: {ingress: [{hostname: $a, service: $svc}, {hostname: $s, service: $svc},
            {service: "http_status:404"}]}}')" >/dev/null || exit 1
}

# ID: the token `cloudflared tunnel run` needs. Print it only into a variable.
cf_tunnel_token() {
    local result
    result="$(cf_api GET "$(_cf_tunnels)/$1/token")" || exit 1
    printf '%s' "$result" | jq -r '.'
}

# ID: its connections go first, or Cloudflare refuses to delete a tunnel still connected.
# A tunnel already gone — another run's sweep deleted it while this machine slept — is
# done, not an error: only a tunnel Cloudflare still lists as live fails.
cf_tunnel_delete() {
    local err still
    if err="$({ cf_api DELETE "$(_cf_tunnels)/$1/connections" >/dev/null &&
        cf_api DELETE "$(_cf_tunnels)/$1" >/dev/null; } 2>&1)"; then
        return 0
    fi
    if still="$(cf_api GET "$(_cf_tunnels)/$1" 2>/dev/null)" &&
        [ -z "$(printf '%s' "$still" | jq -r '.deleted_at // empty')" ]; then
        printf '%s\n' "$err" >&2
        exit 1
    fi
    log "tunnel $1 is already gone"
}

# HOST: the CNAME records of that name, as a JSON array.
_cf_cnames_named() {
    cf_api GET "$(_cf_records)?type=CNAME&name=$1"
}

# HOST TUNNEL_ID: a proxied CNAME from HOST to the tunnel, made or moved. The last `up`
# owns a hostname, so a preview handed from one runner to another is never served by two.
cf_dns_upsert() {
    local host="$1" id="$2" found record body
    found="$(_cf_cnames_named "$host")" || exit 1
    record="$(printf '%s' "$found" | jq -r '.[0].id // empty')"
    body="$(jq -nc --arg n "$host" --arg c "$id.cfargotunnel.com" \
        '{type: "CNAME", name: $n, content: $c, proxied: true}')"
    if [ -n "$record" ]; then
        cf_api PUT "$(_cf_records)/$record" "$body" >/dev/null || exit 1
    else
        cf_api POST "$(_cf_records)" "$body" >/dev/null || exit 1
    fi
}

# HOST TUNNEL_ID: deletes HOST's CNAME only while it still points at this tunnel — after
# a newer `up` it is that preview's.
cf_dns_delete_if_ours() {
    local found record
    found="$(_cf_cnames_named "$1")" || exit 1
    for record in $(printf '%s' "$found" |
        jq -r --arg c "$2.cfargotunnel.com" '.[] | select(.content == $c) | .id'); do
        cf_api DELETE "$(_cf_records)/$record" >/dev/null || exit 1
    done
}

# Deletes preview tunnels a runner left behind — every delivery run's preview ends with
# its runner, not a `down` — and their CNAMEs. Only collabhub-preview-* tunnels with no
# connection, created over CF_SWEEP_MIN_AGE seconds ago (default 1800): a younger one
# may be mid-`up` on another runner, and so may one whose age can't be read.
cf_sweep() {
    local tunnels records stale id record
    tunnels="$(cf_api GET "$(_cf_tunnels)?is_deleted=false&per_page=100")" || exit 1
    # `$made` is bound in its own step: jq 1.8 binds `a and b as $x | c` as
    # `(a and b) as $x`, where 1.7 bound only `b`. A filter that errors fails the sweep —
    # an empty answer would read as "nothing to sweep".
    stale="$(printf '%s' "$tunnels" | jq -r --argjson age "${CF_SWEEP_MIN_AGE:-1800}" '
        .[]
        | ((.created_at // "") | try (sub("\\.[0-9]+Z$"; "Z") | fromdateiso8601) catch null) as $made
        | select((.name | startswith("collabhub-preview-"))
            and ((.connections // []) | length) == 0
            and $made != null and (now - $made) > $age)
        | .id')" || die "Cloudflare API: can't read the tunnel list to sweep it"
    [ -n "$stale" ] || return 0
    records="$(cf_api GET "$(_cf_records)?type=CNAME&per_page=100")" || exit 1
    for id in $stale; do
        for record in $(printf '%s' "$records" | jq -r --arg c "$id.cfargotunnel.com" \
            '.[] | select((.name | contains("-collabhub")) and .content == $c) | .id'); do
            cf_api DELETE "$(_cf_records)/$record" >/dev/null || exit 1
        done
        log "sweeping preview tunnel $id, left by a runner that ended without preview down"
        cf_tunnel_delete "$id"
    done
}
