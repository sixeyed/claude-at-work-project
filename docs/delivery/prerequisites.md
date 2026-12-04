# Delivery prerequisites

What `scripts/deliver.sh` and the GitHub Actions workflows need before a delivery can run,
for a person setting it up and for an agent checking it. One command checks all of it:

```bash
uv run delivery prereqs                                                    # the local backend
uv run delivery --backend github --url https://github.com/OWNER/REPO prereqs
```

It prints one line per prerequisite: ✔ in place, ✗ missing, with a link to the section
below that says how to fix it, and ○ for an optional one that isn't set up. It exits 1 if
anything required is missing, so a script or an agent can gate on it. It reads only names
and settings, never a secret's value.

The local backend (`issue-N`, `docs/issues/NNN.md`) needs only [the machine](#the-machine).
The GitHub backend (`gh-N`) needs everything below. A delivery on a hosted runner needs the
repo's side, and a delivery run from a laptop against GitHub needs both sides.

## The machine

Where `scripts/deliver.sh` runs. A laptop, or the hosted runner, which `deliver.yml` sets up
itself. The runner's pre-flight refuses to start without these, and lists them all at once:

- `claude`, `git`, `uv`, `node`, `npm`, `python3`: the workflow and what its stages run.
- `docker` with a reachable daemon and `docker compose` v2: the e2e layer's stack.
- `helm`, `k3d`, `kubectl`, `curl`, `cloudflared`: the acceptance-reviewer's preview.
- `htpasswd`, only when Slack is set up: a preview's own password is bcrypted with it. It
  ships with macOS, and on Debian or Ubuntu it is in `apache2-utils`.
- `.env.example` at the repo root.

## gh, signed in

The GitHub backend calls the `gh` CLI for everything: it fetches issues, and it opens,
updates and drafts PRs, comments on them, and dispatches `preview.yml`. Install it
(https://cli.github.com) and sign in:

```bash
gh auth login        # scopes: repo, workflow
gh auth status
```

On the hosted runner, `GH_TOKEN` is the job's own token, with the permissions the workflow
asks for. Nothing to set up.

## The repo

- **Issues are on**, and **you can write to the repo**: a delivery reads its issue, and the
  issue-writer skill creates issues and labels.
- **Actions are enabled.**

## Claude's secret

One of these repo secrets, for the agents on the hosted runner. Settings → Secrets and
variables → Actions, or:

```bash
gh secret set CLAUDE_CODE_OAUTH_TOKEN -R OWNER/REPO     # from `claude setup-token`
gh secret set ANTHROPIC_API_KEY -R OWNER/REPO           # or an API key
```

A stub run (`deliver.yml`'s `stub` input) runs no model and needs neither.

## Actions may open pull requests

An accepted delivery opens its PR with the job's own token. Settings → Actions → General →
*Workflow permissions* → **Allow GitHub Actions to create and approve pull requests**.

If the checkbox is greyed out, the organisation forbids it. An owner allows it first, at
`https://github.com/organizations/ORG/settings/actions`, and then it can be ticked on the repo.

## Squash merges only

A delivery's PR carries its screenshots in two commits of their own: one adds them, the next
removes them. Only a squash merge keeps those commits, and their images, out of `main`'s
history (ADR `261019-delivery-opens-its-pr`). Settings → General → *Pull Requests*: allow
**squash merging** only, and **automatically delete head branches**. Or:

```bash
gh api -X PATCH repos/OWNER/REPO -F allow_squash_merge=true -F allow_merge_commit=false \
    -F allow_rebase_merge=false -F delete_branch_on_merge=true
```

## The workflows, on the default branch

`.github/workflows/deliver.yml` runs a delivery, `deliver-on-label.yml` starts one when a
person adds `delivery:ready` to its issue, and `preview.yml` holds a PR's preview. GitHub runs
an `issues` workflow and dispatches one only from the default branch, so all three have to be
on `main`.

## The delivery labels

A delivery is started, and reports, through labels on its issue:

| Label | Meaning |
|---|---|
| `delivery` | written for delivery, by the `issue-writer` skill; starts nothing |
| `delivery:ready` | a person adds it to start a delivery, or to resume one |
| `delivery:restart` | a person adds it to start again from plan-writer |
| `delivery:in-progress` | a run is going |
| `delivery:accepted` | the run ended accepted, with its PR open |
| `delivery:needs-human` | stopped: answer `needs-human.md` on the branch, then add `delivery:ready` |
| `delivery:out-of-time` | add `delivery:ready` to carry on |
| `delivery:failed` | read the run's log before adding `delivery:ready` |
| `preview:demo` | a person's choice, not the run's: the issue's previews — the runner's and the PR's — run CollabHub in demo mode (`DEMO_MODE=1` to `scripts/deploy.sh preview up`) |

Only someone with write or admin access starts a run; a label added by anyone else, or on a
closed issue, is taken off again, and `deliver-on-label`'s job summary says why. The runner
makes a label it is missing as it sets it, but a person needs `delivery:ready` in the label
picker before any run has happened. Make all nine with:

```bash
uv run delivery --backend github --url https://github.com/OWNER/REPO ensure-labels
```

To prove the trigger without a model, set the repo variable `DELIVER_STUB` to `1`: every run a
label starts is then a stub run. Delete it afterwards.

```bash
gh variable set DELIVER_STUB --body 1 --repo OWNER/REPO
gh variable delete DELIVER_STUB --repo OWNER/REPO
```

## Slack (optional)

With Slack set up, a delivery reports to one thread per delivery: each stage starting and
ending, stops, failures and the PR. Each preview also gets a random password, posted in that
thread and nowhere else. Without it, nothing is posted and every preview keeps the shared
password `collabhub`, which anyone who reads a public PR can use.

1. At https://api.slack.com/apps, **Create New App → From a manifest**, with:
   ```yaml
   display_information:
     name: CollabHub Delivery
     description: Posts delivery runs and preview passwords
   features:
     bot_user:
       display_name: delivery
       always_online: false
   oauth_config:
     scopes:
       bot:
         - chat:write
   settings:
     org_deploy_enabled: false
     socket_mode_enabled: false
     token_rotation_enabled: false
   ```
2. **Install to Workspace**. Then go to **OAuth & Permissions** and copy the **Bot User OAuth
   Token** (`xoxb-…`).
3. Make a **private** channel, say `#deliveries`. Its members are everyone who can sign in to
   a preview. Run `/invite @delivery` in it. Its ID (`C…`) is at the bottom of the channel's
   details.
4. Set both repo secrets. Both, or neither: one alone is a mistake the check reports.
   ```bash
   gh secret set SLACK_BOT_TOKEN -R OWNER/REPO
   gh secret set SLACK_CHANNEL -R OWNER/REPO
   ```

For a run on a laptop, export the same two variables. They stay with the runner: no agent is
given them.

## Previews on your own domain (optional)

**Set this up if previews keep failing** with `quick tunnel provisioning failed with status
429: [10000] Tunnelstore request failed` in the tunnel's log, and the acceptance-reviewer
stopping because the preview never came up. Without it, a preview is public on two anonymous
Cloudflare quick tunnels (`*.trycloudflare.com`). Cloudflare rate-limits those per IP, and
GitHub's hosted runners share IPs, so busy days bring 429s. `preview up` already backs off on a
429 (30, 60, then 120 seconds), which is often enough.

With a Cloudflare account, previews use a **named tunnel** instead: no rate limit, and a stable
address for each branch — `https://<branch>-collabhub.<domain>`, and `<branch>-collabhub-s3`
for object storage — that stays the same across reruns. Each `preview up` makes a new tunnel
and moves the branch's DNS records to it; `preview down` deletes its own tunnel, and the
records only while they still point at it; and every `up` first sweeps away preview tunnels a
finished runner left behind.

1. **A domain on Cloudflare.** One you can spare: the preview hostnames sit one level under it,
   so Cloudflare's free certificate covers them.
2. **An API token** (My Profile → API Tokens → Create Custom Token) with exactly two
   permissions and an expiry:
   - *Account → Cloudflare Tunnel → Edit*
   - *Zone → DNS → Edit*, for that one zone

   Neither can be scoped tighter: the token can change **any DNS record in the zone** and any
   tunnel in the account. The code only ever touches `*-collabhub*` records and
   `collabhub-preview-*` tunnels, but a leaked token is not bound by that — so prefer a zone
   and an account that hold nothing you'd miss.
3. **Three secrets and a variable** — all four, or none; some is a mistake the check reports:
   ```bash
   gh secret set CLOUDFLARE_API_TOKEN -R OWNER/REPO
   gh secret set CLOUDFLARE_ACCOUNT_ID -R OWNER/REPO     # the dashboard's Account ID
   gh secret set CLOUDFLARE_ZONE_ID -R OWNER/REPO        # the zone's Overview page
   gh variable set PREVIEW_DOMAIN --body example.com -R OWNER/REPO
   ```

The machine also needs `jq` for named tunnels (the hosted runner has it). The token goes to
`scripts/deploy.sh preview up` and `down` only — the runner strips it from every agent, and
`preview url`, which is all an agent runs, needs none. For a run or a preview on a laptop,
export the same four variables.
