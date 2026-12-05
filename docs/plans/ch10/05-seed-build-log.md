# Seed data — overnight build log (30 Nov → 1 Dec 2026)

For the morning review. The plan is `02-seed-data-plan.md`, run natively, with every
task test-first. Nothing is committed (CLAUDE.md); the worktree is
`../caw-ch10-seed` on `feature/ch10-assistant-seed`.

## Where it got to

| Task | State |
|---|---|
| 1 Package, schema, ids | done |
| 2 Style numbers, checker | done |
| 3 Sources | done — 294 sources (50 register rows, 36 ADRs, 7 design docs, 134 commits, 9 GitHub + 9 local issues, 49 transcripts) |
| 4 Bible | done — **review it**: `tools/seed/story/bible.yaml` |
| 5 Answer key, bait | code done; **offline** key built (60 register/ADR facts + 8 hand-written private ones); **Opus enrichment not run** |
| 6 Scenes | code done; **scheduled offline**: 1,035 scenes, 13,553 messages planned, outlines empty; **Opus outlines not run** |
| 7 Messages (Batch API) | code done; **batch not run** |
| 8 Validation | code done; not yet run on real output |
| 9 Package | code done; **release not published** (as asked) |
| 10 Loader | done — integration-tested against real Postgres and Redis |
| 11 `scripts/seed.sh` | done; not run against your dev stack (see below) |

Tests: 71 unit + 10 integration in `tools/seed`, and `scripts/test.sh unit` passes
(which rewrote `docs/test-report.md`).

## Why the Opus runs didn't happen

There is no `ANTHROPIC_API_KEY` in the session, and tokenbin needs you to open an
approval window. Everything up to the API call is built and tested; each stage has a
`--offline` mode or a fake-model test. To run them in the morning:

```bash
cd ../caw-ch10-seed
export SEED_PUBLIC_REPO=~/scm/github/sixeyed/claude-at-work-public
export SEED_FORBIDDEN_NAMES_FILE=<scratchpad>/rust/forbidden-names.txt   # 363 Rust usernames; outside the repo
uv run seed facts                     # ~10 Opus calls (only non-register sources go to the model)
uv run seed scenes                    # 29 Opus calls, one per week
uv run seed generate --submit         # one Batch of 1,035 requests; note the batch id
uv run seed generate --collect <id>   # when the batch has ended
uv run seed generate --assemble
uv run seed validate
uv run seed package --version 1
```

Expect stage 4 at roughly $30–60 on Opus 5.5 with the Batch discount; stages 2–3 are a
few dollars.

## Decisions I made (the ledger's rulings)

- **Tester names:** Ada Brennan, Grace Liu, Alan Osei — not Lovelace, Hopper, Turing,
  which are real people (the design's anti-goal).
- **Testers sign in through Dex unchanged:** the loader gives them their Dex email and
  no external identity; Auth links the identity on first sign-in by verified email
  (`auth/identities.py`, case 2). No Dex subject is forged.
- **Every message is indexed, replies included** — as Messaging does for live traffic.
- **No attachments in v1**, so the loader writes Auth and Messaging only (no Asset or
  Garage). The attachment bait item is a pasted file in a message body until v2.
- **Read markers are derived:** the team has read everything; each tester has the last 5
  top-level messages per channel unread, so the assistant's catch-up has something to do.
- **One bait item moved** from #platform to #general: testers aren't in #platform, and
  chapter 12's evals run as testers (a test caught it).
- `Scene.target_messages` added, and scene sizes tuned ~15% so the plan lands at 12–15k.
- `docker-compose.seed.yml` publishes Postgres and the job-stream Redis only while
  `scripts/seed.sh` loads, because the dev stack keeps them off the host.

## Not done on purpose

- **`scripts/seed.sh` against your dev stack:** without `--force` it's refused (you have
  users), and with it your data would be replaced — your call, not mine.
- **Publishing the release** — you asked me not to.

## Also overnight

- **gh-12 (Designs) was accepted** at 22:18 after a rerun — PR #20. The first run's push
  was refused because #15 changed a workflow file mid-run (GitHub compares a new branch
  against `main`).

## Final review (fresh reviewer, Opus) — all Critical and Important findings fixed

Each fix was test-first (red, then green), and `tools/seed`'s suite is **93/93**.

- **Critical — a `--force` reload orphaned search.** Channels and workspaces got new ids on
  every load, but the Worker keeps the first indexed document (version 0), so every seeded
  message dropped out of search. Ids are now derived from the bible's ids.
- **Reactions** used emoji; Messaging only knows `thumbsup`, `heart`, `tada`, `smile`, `eyes`,
  `check`. The generation schema now allows only those, a repeated reactor counts once (it
  would have broken the load's primary key), and the validator rejects anything else.
- **Every fact is judged**, not just explicit ones (implied facts: "does it argue towards
  this?"), and `seed package` refuses a corpus that doesn't validate.
- **No private fact in a public prompt:** outlines are planned per week *and* per visibility
  scope, so `#leads`, DM and Northwind facts never sit beside public scenes.
- **Refused scenes are resubmitted**, and a `.pending-batch` marker stops a second `--submit`
  paying for a batch that's still running.
- **The answer key says where each fact was said** (`stated_in`: channel, thread, who), filled
  when the package is built, for chapter 12's evals.

Deferred minors (in the ledger, for you to decide): `scripts/seed.sh` assumes it runs from
the repo root; the dev stack *does* publish Postgres (my earlier note here was wrong), so
`docker-compose.seed.yml` only needs the job-stream Redis; a password containing `@` breaks
the DSN rewrite; a failed load leaves the override ports up; the k3d path waits on `sleep 3`;
timestamps in the first and last weeks can fall a few days outside 19 Jun–31 Dec; `#random`
isn't given weekends; `collect` on an unfinished batch gives the SDK's error; the `anthropic`
floor should be `>=2.15`; owners are hard-coded in the loader; rerunning `seed scenes`
overwrites hand edits to `scenes.yaml`.

## 1 Dec — generation moved to Claude Code

The only credential to hand was a Claude Code sign-in token, not an API key, so every
model call can now go through the signed-in `claude -p` instead (`seed.llm.complete_for`:
the API when `ANTHROPIC_API_KEY` is set, otherwise Claude Code). Each call runs Opus with
no tools, no settings and no MCP servers, from an empty directory, with the schema passed
as `--json-schema`.

- `seed generate --run [--workers N]` makes one call per scene, several at a time. Each
  result is written as it arrives, so a stopped run picks up where it left off, and a
  failed scene is retried once and otherwise recorded as a gap. `--submit`/`--collect`
  (the Batch API) remain for anyone with a key.
- Scene outlines are planned in parallel too: one call per week and scope, as before.
- Tests: `test_llm.py` (the `claude -p` arguments and reading its JSON), plus
  `run_scenes` and `scene_prompt` in `test_generate.py`. The unit suite is now 91 tests.
- Cost: no batch discount; the calls count against the subscription's usage instead.

## 1 Dec — generation complete, validation

- The answer key grew to 330 facts, so the plan grew to 1,297 scenes. All of them are
  generated: 17,567 messages. The first run hit the 5-hour usage limit at 998 scenes;
  the remaining 231 were rerun at 2 workers with no gaps.
- **Fixed, test-first:** fact ids are now a slug of their source ref, because commit
  titles and transcript paths broke result file names (227 ids renamed in place, outlines
  kept). Forbidden names drop any that are English words (`/usr/share/dict/words`), and
  mentions ignore code, scoped packages and `@here`. Unit suite: 99.
- **Validation (no judge): 19 problems.** 13 are false positives: `@mention(s)` is the
  feature being discussed, `@presence` is a BDD tag, `multi` is a word, and Donella
  Meadows is a book author. The other 6 are real gates for the author to rule on:
  - message count 17,567 against a target of 12–15k;
  - style: messages under 20 words 0.42 (target 0.50), 20–100 words 0.49 (0.35), over 100
    words 0.08 (0.15), quote rate 0.14 (0.33), emoji rate 0.02 (0.05).
- `seed package` refuses while those stand. Not run: the judged validation (one Opus
  call per fact, about 330 calls).

## 1 Dec — packaged and loaded into k3d

- **Author's rulings:** accept 17,567 messages (`COUNT_RANGE` is now 12–18k), and record
  the style numbers instead of gating on them. `seed package` measures the corpus and writes
  it to `manifest.json` as `style`. `@mention(s)` and `@presence` no longer count as people.
  Tests first; unit suite 104.
- `build/seed/seed-v1.tar.gz`: 2 MB, sha256 `02f903fa…99896`.
- `main` (31c3e756, with Designs) deployed to k3d in `collabhub`, and the seed loaded with
  `scripts/seed.sh --target k3d --force` in 26 seconds: 14 people, 20 channels,
  17,567 messages, 14,209 reactions, 97 read markers. The Worker scaled up from zero
  and began indexing.
- Not yet: the judged validation (about 330 low-effort calls), and the release.

## 1 Dec — judged validation (Sonnet) and the facts dropped

- The judge now runs on `claude-sonnet-5-5` at low effort (`validate.JUDGE_MODEL`, the
  author's ruling); the client functions take a `model`. Unit suite 106.
- 320 of 330 facts passed. The 10 that failed were all "implied" facts that are really
  events (merges, "issue 3 done", a 76-minute build run): the prompt said to argue towards
  them without stating them, which doesn't fit an event. **Dropped from the answer key**
  on the author's say, and removed from their scenes; the messages stay.
- `seed-v1.tar.gz` rebuilt (320 facts) and reloaded into k3d. Validation without the
  judge now reports only the 5 style numbers, which are recorded in the manifest.

## 4 Dec — up to date with main, and @-mentions

- The branch is on today's `main` (#37, gh-34), which has gh-29's mentions: a mention is stored
  as `<@userId>`, with a `message_mentions` row each. The corpus had only 9 `@handle`s, because
  the team addresses each other by name.
- **The author's ruling: edit the data, don't regenerate.** `seed package` now turns the first
  naming of each teammate into an `@handle` for half of them (`MENTION_FRACTION`), chosen by a
  hash of the message id and person, so every run agrees. Possessives, names in code, people the
  author couldn't mention in that channel (private members, the other workspace) and existing
  handles are left alone. The generated `messages.jsonl` is untouched.
- **The loader** stores each `@handle` as `<@userId>` (`tokenise`, outside code, cast only) and
  writes the mention rows by messaging's own `eligible` rule. The team's mentions are seen; a
  tester's is new after their read marker. Tests first; seed suite 153.
- `seed-v1.tar.gz` rebuilt: **711 mentions in 529 messages**, sha256 `a55cd4c4…`. Not yet
  reloaded into k3d: its deploy predates `message_mentions`.
- A `seed validate` without `--no-judge` started the judge again by mistake and was stopped after
  about five minutes; its results were not written.

## 4 Dec — designs

- **Seven hand-written designs** in `tools/seed/story/designs.yaml`: Service map, Delivery
  pipeline, Sidebar — Pop, Phone layout, Go-live checklist (CollabHub), Cursor palette and
  Canvas feedback (Northwind). Dated 30 Nov–20 Dec, after designs shipped (gh-12).
- **Nothing private on a design:** designs are visible to the whole workspace (D49), so there is
  no Orion design and the go-live checklist carries no dates (`F-P-golive-date` is `#leads`
  only). A test guards the Orion rule.
- `seed.designs` builds each drawing as one Yjs update with `pycrdt`, in the SPA's own shape
  fields and defaults, with a fixed client id and stable UUIDv7 shape ids, so the bytes and the
  design ids never change between packages or loads. Browser Yjs reads `pycrdt`'s numbers as
  plain numbers (checked).
- The package carries `designs.json` (and a `designs` count); `seed load` writes Canvas's
  `documents` and `document_state` through Canvas's own models and `fold`, and `--force` clears
  Canvas too. `seed.sh` passes `CANVAS_POSTGRES_DSN` for compose and k3d. Tests first; seed
  suite 176.
- Reloaded into k3d: 7 designs, load 24 s.
- Next, after gh-40: messages that share these designs by link.

## 4 Dec — designs shared in messages

- **Nine shares, nine replies**, hand-written under each design's `shares:` in
  `designs.yaml`: every design is shared at least once, as gh-40's Share sends it — the
  design's name and its link, or the author's own words around `{link}` — and most get a
  reply in its thread. Service map goes to `#architecture` and Petra's DM with Rui; Sidebar —
  Pop to `#frontend` and to `#testers`, where Asha @-mentions Ada, Grace and Alan; Cursor
  palette and Canvas feedback to Northwind's `#collabhub-canvas`. None to `#leads`, nothing
  about Orion, no go-live dates.
- **The link is the SPA's own:** `<origin>/d/<design id>`. An origin belongs to a deploy, so the
  package holds `{{origin}}` and `seed load` fills it in from `APP_ORIGIN`, in Postgres and in
  the index jobs alike; a package with design links and no origin is refused. `seed.sh`
  passes `http://localhost:8080` for k3d (`K3D_ORIGIN`) and the SPA's
  `http://localhost:$FRONTEND_PORT` for compose; `APP_ORIGIN` overrides either.
- **Checks:** a share goes to a channel in its design's workspace, from a member (replies
  too), after the design was made and before the story ends, and its text holds `{link}`.
  Message ids are stable UUIDv7s keyed on the design and the share. Tests first: 15 unit, 3
  integration; seed suite 194.
- Package: 17,585 messages (+18), 714 mentions (+3, the `#testers` share), 7 designs. Loaded
  into k3d running `feature/gh-40` (main with gh-40 merged in): every share links to its
  design's id.
- **Found:** about 260 generated messages link to made-up thread addresses such as
  `https://collabhub.example/c/architecture/t/canvas-sync-options`. Plain text before gh-40;
  with it they are links to a domain that doesn't exist. Not changed yet.

## 4 Dec — real thread links, and no dead ones

- The generated text has about 300 made-up links to CollabHub threads
  (`https://collabhub.app/c/random/t/trail-snacks`), most to threads from before the story
  starts. With gh-40 every `http(s)` URL is a link, so they would all be links to nowhere.
- **Where the story has the thread, it is now a real link.** Word-matching each link against
  the earlier threads in its channel gave 46 candidates; read one by one, 23 cite the thread
  they match (round caps, the trail-mix argument, leftover test databases, the drawer race…).
  They are `story/thread_links.yaml`. The package turns each into `{{message:<id>}}` for the
  scene's first top-level message, and `seed load` makes that the SPA's own `messageLink`,
  `<origin>/c/<channel>?message=<id>`. 24 messages carry one; every target checked in k3d.
  A few citing messages say "in August" of a June or July thread; the wording is the model's.
- **Everywhere else, plain text:** an unmapped made-up link (any `collabhub.app/.chat/.dev/
  .io/.slack` host, `github.com/collabhub/`) keeps its text but loses its scheme, so it shows
  as `collabhub.example/c/…`, not as a link. Real outside links (playwright.dev) stay links.
  One older test changed with it: a bare `https://collabhub.app` now packages as plain
  `collabhub.example`.
- The package refuses a mapping to a scene with no messages, a URL no message uses, or a
  thread in another channel than the one the URL names. Tests first: 17 unit (`test_links.py`),
  1 package, 2 integration; seed suite 214.

## 4 Dec — the story out of the repo

- The story files — `bible`, `facts`, `bait`, `scenes`, `designs`, `thread_links` — are no
  longer committed: `tools/seed/story/` is gitignored except `style.yaml`, which the
  generator and validator read. `seed package` writes them as a second release asset,
  `seed-v1-story.tar.gz` (208 KB) with its `.sha256`, beside `seed-v1.tar.gz`; both archives
  are now the same bytes for the same contents (no timestamps in the tar or gzip headers).
- Tests read a test bible in `tests/fixtures/story/` — the story's ids, workspaces and
  channel membership, none of its writing. The tests of the real story (the story files,
  the seven designs and their shares, no Orion, the thread links) run only where the story
  is unpacked, and skip in a fresh clone. Seed suite 216, and passes with the story moved
  away.

## 4 Dec — seed-v1 released, and proved on a fresh deploy

- **Released:** [`seed-v1`](https://github.com/sixeyed/claude-at-work-project/releases/tag/seed-v1),
  built from `8f80c81` (main with #47). Four assets:

  | Asset | Bytes | sha256 |
  |---|---|---|
  | `seed-v1.tar.gz` | 2,055,228 | `70257124af94ddd1d36faa84e9503105819b709d69bd3f40217b59f48e04c466` |
  | `seed-v1-story.tar.gz` | 213,877 | `c378e71635cc35a6cd35e0b6dad2032571f9d3a48a96cba8d34416d7e25999d7` |

  and a `.sha256` beside each. The story asset rebuilt from main to the same sha256 it had
  on the branch, so the archives are reproducible.
- **A fresh deploy, seeded as a reader would:** main deployed to a new k3d namespace,
  `collabhub-fresh` on `http://fresh.localhost:8080` (build 81 s, deploy 89 s). Then
  `scripts/seed.sh --target k3d` from a checkout with no `build/seed/`: it downloaded only
  `seed-v1.tar.gz` and its `.sha256`, checked it, and loaded it in 31 s — 14 people, 20
  channels, 17,585 messages, 14,209 reactions, 97 read markers, 714 mentions, 7 designs.
- **Checked on that stack:** the 9 design links and 24 thread links all carry
  `http://fresh.localhost:8080` and each resolves (a design in Canvas, a top-level message in
  the named channel); no link carries another origin; no made-up CollabHub link is still
  clickable; the SPA answers 200; and all 17,585 messages were in the search index about a
  minute and a half after the load (the Worker scaling up from zero). The story asset
  downloads separately and its checksum holds.
