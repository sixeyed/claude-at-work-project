# shellcheck shell=bash
# Preview environments — sourced by scripts/deploy.sh after common.sh, never executed.
#
# The parts of `deploy.sh preview` that can be proven without a cluster: the
# branch → namespace rule, and starting, detecting and stopping the two
# cloudflared quick tunnels. They are tested from pytest, through /bin/bash
# (src/services/testkit/tests/unit/test_preview_script.py).
#
# Callers that capture a function's output must not rely on `die` inside `$(…)`
# ending the script: assign on its own line so `set -e` turns the status into one.

# Lowercase, every byte outside [a-z0-9] a dash, runs collapsed, ends trimmed. LC_ALL=C
# so macOS and Linux agree whatever the locale. May print nothing.
preview_slug() {
    printf '%s' "$1" | LC_ALL=C tr 'A-Z' 'a-z' | LC_ALL=C tr -c 'a-z0-9' '-' |
        tr -s '-' | sed 's/^-//; s/-$//'
}

# First 6 hex characters of the SHA-1 of $1.
_preview_hash6() {
    local hex
    if command -v sha1sum >/dev/null 2>&1; then
        hex="$(printf '%s' "$1" | sha1sum)"
    else
        hex="$(printf '%s' "$1" | shasum -a 1)"
    fi
    printf '%s' "${hex:0:6}"
}

# preview-<slug>, within a namespace's 63 characters. Longer is cut to 56, trimmed of a
# trailing dash and suffixed with the branch's hash, so two long branches that share
# a slug prefix don't share a namespace.
preview_namespace() {
    local slug name
    slug="$(preview_slug "$1")"
    [ -n "$slug" ] || die "branch '$1' has no letters or digits to name a preview after"
    name="preview-$slug"
    if [ ${#name} -gt 63 ]; then
        name="${name:0:56}"
        name="${name%-}"
        name="$name-$(_preview_hash6 "$1")"
    fi
    printf '%s' "$name"
}

# The DNS label a named tunnel serves the app on: <slug>-collabhub, one level under
# PREVIEW_DOMAIN so Cloudflare's free certificate covers it. Object storage is
# <label>-s3, and a DNS label is 63 characters at most, so a label over 60 has its
# slug cut and suffixed with the branch's hash. It always ends -collabhub: that is what
# the sweep and `down` look for before touching a DNS record.
preview_host_label() {
    local slug label
    slug="$(preview_slug "$1")"
    [ -n "$slug" ] || die "branch '$1' has no letters or digits to name a preview after"
    label="$slug-collabhub"
    if [ ${#label} -gt 60 ]; then
        slug="${slug:0:43}"
        slug="${slug%-}"
        label="$slug-$(_preview_hash6 "$1")-collabhub"
    fi
    printf '%s' "$label"
}

# `named` when a Cloudflare account is set up for previews — all four of the settings —
# and `quick` when none is. Some but not all is a mistake to report, as Slack's pair is.
preview_tunnel_mode() {
    local name have=0 missing=""
    for name in CLOUDFLARE_API_TOKEN CLOUDFLARE_ACCOUNT_ID CLOUDFLARE_ZONE_ID PREVIEW_DOMAIN; do
        if [ -n "$(eval "printf '%s' \"\${$name:-}\"")" ]; then
            have=$((have + 1))
        else
            missing="$missing $name"
        fi
    done
    case "$have" in
        0) printf 'quick' ;;
        4) printf 'named' ;;
        *) die "named-tunnel previews need all four Cloudflare settings — missing:$missing" ;;
    esac
}

# The tag a preview's images are pushed at. A dirty tag names only the commit, and
# every worktree branched from one commit shares it — so previews left up side by
# side would pull each other's images on a restart. The namespace goes in before
# `-dirty`, which stays last: cmd_app restarts a dirty tag's pods on an upgrade. A
# clean tag is one build of one commit, and is shared.
preview_image_tag() {
    case "$1" in
        *-dirty) printf '%s-%s-dirty' "${1%-dirty}" "$2" ;;
        *) printf '%s' "$1" ;;
    esac
}

# $BRANCH, else the branch checked out in $1 (default: the repo this script is in).
preview_branch() {
    local dir="${1:-$REPO_ROOT}" branch
    if [ -n "${BRANCH:-}" ]; then
        printf '%s' "$BRANCH"
        return 0
    fi
    branch="$(git -C "$dir" symbolic-ref --quiet --short HEAD 2>/dev/null)" || branch=""
    [ -n "$branch" ] || die "HEAD is detached — set BRANCH to name the preview"
    printf '%s' "$branch"
}

# Inside .git, so never tracked and shared by every worktree: a preview belongs to a
# branch, and `down` has to work from any checkout of it.
preview_state_dir() {
    local root="${PREVIEW_STATE_ROOT:-}" common
    if [ -z "$root" ]; then
        common="$(cd "$REPO_ROOT" && cd "$(git rev-parse --git-common-dir)" && pwd)"
        root="$common/collabhub-previews"
    fi
    printf '%s/%s' "$root" "$1"
}

# The first quick-tunnel URL in a cloudflared log. The hyphen rule excludes
# api.trycloudflare.com, which error lines name.
tunnel_url_from_log() {
    local url
    url="$(grep -Eo 'https://[a-z0-9]+(-[a-z0-9]+)+\.trycloudflare\.com' "$1" 2>/dev/null | head -n 1)"
    [ -n "$url" ] || return 1
    printf '%s\n' "$url"
}

# Polls a log once a second for a URL, for up to $2 seconds.
preview_wait_for_url() {
    local log="$1" seconds="$2" waited=0
    while :; do
        tunnel_url_from_log "$log" && return 0
        [ "$waited" -lt "$seconds" ] || return 1
        sleep 1
        waited=$((waited + 1))
    done
}

# True when the pid file names a running process whose command is cloudflared. A pid
# file can outlive its process, and a reboot can hand the pid to something else.
tunnel_alive() {
    local pid command
    [ -f "$1" ] || return 1
    pid="$(cat "$1" 2>/dev/null)"
    case "$pid" in '' | *[!0-9]*) return 1 ;; esac
    kill -0 "$pid" 2>/dev/null || return 1
    command="$(ps -p "$pid" -o command= 2>/dev/null)"
    case "$command" in
        *"cloudflared tunnel"*) return 0 ;;
    esac
    return 1
}

_preview_url_in() { [ -s "$1" ]; }

# True when the tunnel's public URL still reaches Cloudflare's end of it. A running
# process is not enough: when its connection drops for long enough — the laptop
# sleeps — Cloudflare deletes a quick tunnel, its hostname stops resolving, and the
# process retries for ever with "Tunnel not found". No answer at all, or 530 (a
# tunnel with no connection), is dead; any other status is the instance answering,
# Garage's 403 at its root and a 502 mid-rollout included.
tunnel_url_answers() {
    local url code
    url="$(cat "$1" 2>/dev/null)"
    [ -n "$url" ] || return 1
    code="$(curl --silent --output /dev/null --write-out '%{http_code}' \
        --max-time 10 "$url" 2>/dev/null)" || true
    case "$code" in '' | 000 | 530) return 1 ;; esac
}

# Both tunnels running, both URLs recorded, and both answering. The cheap process
# checks come first, so a killed tunnel costs no network round trip. A named tunnel is
# one process serving both URLs, and needs no token to check: `preview url` is run by
# the acceptance agent, which is never given one.
preview_tunnels_live() {
    if [ "$(cat "$1/mode" 2>/dev/null)" = named ]; then
        tunnel_alive "$1/tunnel.pid" || return 1
    else
        tunnel_alive "$1/app.pid" && tunnel_alive "$1/s3.pid" || return 1
    fi
    _preview_url_in "$1/app.url" && _preview_url_in "$1/s3.url" &&
        tunnel_url_answers "$1/app.url" && tunnel_url_answers "$1/s3.url"
}

# DIR BRANCH: a named tunnel for this `up` — collabhub-<namespace>-<run>, a new one each
# time — serving <label>.PREVIEW_DOMAIN and <label>-s3.PREVIEW_DOMAIN, with both CNAMEs
# moved to it. One cloudflared, given its run token in TUNNEL_TOKEN, never in argv.
# The tunnel's id is recorded as soon as it exists, so a `down` after a failure can
# delete it. Waits up to $3 seconds (default 60) for cloudflared to connect.
preview_start_named() {
    local dir="$1" branch="$2" seconds="${3:-60}" namespace label app s3 id token waited=0
    namespace="$(preview_namespace "$branch")"
    label="$(preview_host_label "$branch")"
    app="$label.$PREVIEW_DOMAIN"
    s3="$label-s3.$PREVIEW_DOMAIN"
    mkdir -p "$dir"
    rm -f "$dir/app.url" "$dir/s3.url"
    id="$(cf_tunnel_create "collabhub-$namespace-${GITHUB_RUN_ID:-$(date +%s)}")" || exit 1
    printf 'named\n' >"$dir/mode"
    printf '%s\n' "$id" >"$dir/tunnel.id"
    # Before the CNAMEs move, so a `down` after a failed start finds them.
    printf '%s\n%s\n' "$app" "$s3" >"$dir/hosts"
    cf_tunnel_configure "$id" "$app" "$s3" "$K3D_ORIGIN"
    cf_dns_upsert "$app" "$id"
    cf_dns_upsert "$s3" "$id"
    token="$(cf_tunnel_token "$id")" || exit 1
    TUNNEL_TOKEN="$token" nohup cloudflared tunnel --no-autoupdate run \
        >"$dir/tunnel.log" 2>&1 </dev/null &
    echo $! >"$dir/tunnel.pid"
    token=""
    until grep -q 'Registered tunnel connection' "$dir/tunnel.log" 2>/dev/null; do
        if [ "$waited" -ge "$seconds" ] || ! tunnel_alive "$dir/tunnel.pid"; then
            die "the named tunnel $id did not connect in ${seconds}s — see $dir/tunnel.log"
        fi
        sleep 1
        waited=$((waited + 1))
    done
    printf 'https://%s\n' "$app" >"$dir/app.url"
    printf 'https://%s\n' "$s3" >"$dir/s3.url"
}

# DIR: stops this `up`'s cloudflared, deletes each CNAME only while it still points at
# this tunnel — a newer `up` may own it now — then the tunnel.
preview_stop_named() {
    local dir="$1" id host
    preview_stop_tunnels "$dir" tunnel
    id="$(cat "$dir/tunnel.id" 2>/dev/null)" || id=""
    if [ -n "$id" ]; then
        for host in $(cat "$dir/hosts" 2>/dev/null); do
            cf_dns_delete_if_ours "$host" "$id"
        done
        cf_tunnel_delete "$id"
    fi
    rm -f "$dir/mode" "$dir/tunnel.id" "$dir/hosts" "$dir/app.url" "$dir/s3.url"
}

# cf_sweep is housekeeping: a refused listing, or a tunnel it can't read, is logged and
# the preview goes ahead. In a subshell, because the API calls end in `exit`.
preview_sweep() {
    (cf_sweep) || log "warning: sweep skipped — the preview goes ahead without it"
}

# True when a named tunnel can be deleted: the token and both ids. PREVIEW_DOMAIN only
# names new hostnames, and a `down` must not leave a tunnel because it is missing.
preview_can_delete_named() {
    [ -n "${CLOUDFLARE_API_TOKEN:-}" ] && [ -n "${CLOUDFLARE_ACCOUNT_ID:-}" ] &&
        [ -n "${CLOUDFLARE_ZONE_ID:-}" ]
}

# Starts one tunnel to the k3d load balancer. $3 is `>` for a fresh log or `>>` to keep
# what the attempts before it said. Output goes to the log and stdin to /dev/null, so no
# pipe of the caller's stays open behind a process that outlives it.
_preview_start_tunnel() {
    local dir="$1" role="$2"
    if [ "${3:->}" = ">>" ]; then
        nohup cloudflared tunnel --no-autoupdate --url "$K3D_ORIGIN" \
            >>"$dir/$role.log" 2>&1 </dev/null &
    else
        nohup cloudflared tunnel --no-autoupdate --url "$K3D_ORIGIN" \
            >"$dir/$role.log" 2>&1 </dev/null &
    fi
    echo $! >"$dir/$role.pid"
}

# How long to wait before restarting a tunnel that printed no URL. Cloudflare rate-limits
# quick tunnels per IP, and hosted runners share IPs: a tunnel refused with a 429 waits
# PREVIEW_TUNNEL_429_WAIT seconds (default 30), doubled for each 429 its log holds — a
# retry inside the same window is refused again. Any other miss waits
# PREVIEW_TUNNEL_RETRY_WAIT (default 10).
_preview_tunnel_wait() {
    local log="$1" refused wait
    # gh-34's runner logged `status 429: [10000] Tunnelstore request failed`; older
    # cloudflared versions say `status_code="429 Too Many Requests"`.
    refused="$(grep -cE 'status 429|429 Too Many Requests' "$log" 2>/dev/null)" || refused=0
    if [ "$refused" -eq 0 ]; then
        printf '%s' "${PREVIEW_TUNNEL_RETRY_WAIT:-10}"
        return 0
    fi
    wait="${PREVIEW_TUNNEL_429_WAIT:-30}"
    while [ "$refused" -gt 1 ]; do
        wait=$((wait * 2))
        refused=$((refused - 1))
    done
    printf '%s' "$wait"
}

# Starts the two tunnels, each with its own log, and waits up to $2 seconds (default 30)
# for both URLs. Cloudflare sometimes hands out no quick tunnel, so a tunnel that prints
# no URL in time is stopped and started again on its own — the other keeps its URL — up
# to PREVIEW_TUNNEL_ATTEMPTS times (default 4), after the longest wait any missing tunnel
# asks for (_preview_tunnel_wait). When the last attempt misses, both stop.
preview_start_tunnels() {
    local dir="$1" seconds="${2:-30}" attempts="${PREVIEW_TUNNEL_ATTEMPTS:-4}"
    local pause attempt=1 role waited missing app s3 wait
    mkdir -p "$dir"
    rm -f "$dir/app.url" "$dir/s3.url"
    for role in app s3; do
        _preview_start_tunnel "$dir" "$role"
    done
    while :; do
        waited=0
        while :; do
            app="$(tunnel_url_from_log "$dir/app.log")" || app=""
            s3="$(tunnel_url_from_log "$dir/s3.log")" || s3=""
            [ -n "$app" ] && [ -n "$s3" ] && break 2
            [ "$waited" -lt "$seconds" ] || break
            sleep 1
            waited=$((waited + 1))
        done
        missing=""
        [ -n "$app" ] || missing="app"
        [ -n "$s3" ] || missing="$missing s3"
        if [ "$attempt" -ge "$attempts" ]; then
            role="${missing# }"
            role="${role%% *}"
            preview_stop_tunnels "$dir"
            printf 'error: no quick-tunnel URL from the %s tunnel in %ss, after %s attempts — see %s\n' \
                "$role" "$seconds" "$attempts" "$dir/$role.log" >&2
            return 1
        fi
        attempt=$((attempt + 1))
        pause=0
        for role in $missing; do
            wait="$(_preview_tunnel_wait "$dir/$role.log")"
            [ "$wait" -le "$pause" ] || pause="$wait"
        done
        for role in $missing; do
            printf 'warning: no quick-tunnel URL from the %s tunnel in %ss — starting another, waiting %ss before attempt %s of %s\n' \
                "$role" "$seconds" "$pause" "$attempt" "$attempts" >&2
            preview_stop_tunnels "$dir" "$role"
        done
        sleep "$pause"
        for role in $missing; do
            _preview_start_tunnel "$dir" "$role" ">>"
        done
    done
    printf '%s\n' "$app" >"$dir/app.url"
    printf '%s\n' "$s3" >"$dir/s3.url"
}

# TERM, then KILL after 5 s, for each tunnel a pid file names — and only when
# tunnel_alive accepts it, so a reused pid is never signalled. Keeps the logs. Roles
# after the directory stop only those; none stops both.
preview_stop_tunnels() {
    local dir="$1" role pid waited roles
    shift
    roles="${*:-app s3}"
    for role in $roles; do
        if tunnel_alive "$dir/$role.pid"; then
            pid="$(cat "$dir/$role.pid")"
            kill -TERM "$pid" 2>/dev/null || true
            waited=0
            while kill -0 "$pid" 2>/dev/null && [ "$waited" -lt 50 ]; do
                sleep 0.1
                waited=$((waited + 1))
            done
            if kill -0 "$pid" 2>/dev/null; then
                kill -KILL "$pid" 2>/dev/null || true
            fi
        fi
        rm -f "$dir/$role.pid" "$dir/$role.url"
    done
    return 0
}

# A demo preview (DEMO_MODE on) is started over with `seed.sh --reset` once the app release
# is up: every store emptied, the opening and the read-only viewer loaded, a new cycle
# written (register D59). A demo deploy holds nothing anyone wrote. Nothing for an ordinary
# preview. `NAMESPACE`, `APP_ORIGIN` and `DEMO_MODE` are the caller's shell variables,
# passed on explicitly because seed.sh reads them from its environment, and `seed reset`
# refuses without `DEMO_MODE`.
preview_seed_demo() {
    demo_enabled || return 0
    NAMESPACE="$NAMESPACE" APP_ORIGIN="$APP_ORIGIN" DEMO_MODE="$DEMO_MODE" \
        "${SEED_SH:-$REPO_ROOT/scripts/seed.sh}" --target k3d --reset
}

# The Helm arguments that give a preview's Dex its own password: PREVIEW_PASSWORD, bcrypted,
# as the deps chart's dex.passwordHash, one argument a line. Nothing without it — the k3d
# values' shared `collabhub` stands. The password goes to htpasswd on stdin, never in argv,
# where `ps` would show it. (Handoff 09, decision 10: random only when Slack can carry it.)
preview_password_args() {
    [ -n "${PREVIEW_PASSWORD:-}" ] || return 0
    require_cmd htpasswd
    local hash
    hash="$(printf '%s\n' "$PREVIEW_PASSWORD" | htpasswd -niBC 10 "" | tr -d ':\n')"
    [ -n "$hash" ] || die "htpasswd gave no hash for PREVIEW_PASSWORD"
    printf '%s\n' --set-string "dex.passwordHash=$hash"
}
