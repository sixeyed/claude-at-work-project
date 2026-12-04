# Seed data Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A generator that turns CollabHub's own history into about 12–15k believable, backdated chat messages with an answer key, published as a GitHub Release asset, and a loader that puts them into a running stack with one command.

**Architecture:** A dev-only uv workspace member, `tools/seed` (package `seed`), modelled on `tools/delivery`. Six stages each read and write files under `tools/seed/story/` (stages 1–3, reviewed and kept in git) or `build/seed/` (stages 4–6, not committed). The loader writes each service's database through that service's own SQLAlchemy models, then publishes `message.upsert` jobs so the Worker indexes everything as it does live traffic.

**Tech Stack:** Python 3.12, pydantic v2, PyYAML, `anthropic` (Batch API, structured outputs) on `claude-opus-5-5`, SQLAlchemy async (the services' models), `shared.JobQueue`, `contracts.MessageIndexPayload`, pytest with `testkit` (unit and integration layers).

**Spec:** `docs/plans/ch10/01-seed-data-design.md`

## Global Constraints

- The story runs from **2026-06-19** to **2026-12-31**; every timestamp is UTC `timestamptz`.
- The cast, workspaces and channels are exactly the design doc's tables. **No name outside the cast** appears in generated text (the factory-bot excepted).
- **Nothing from the Rust snapshots** enters the repo or a prompt verbatim; only `style.yaml`'s numbers.
- Model `claude-opus-5-5`, adaptive thinking (omit `thinking`), `output_config.effort` set explicitly (`high` for stages 2–3, `medium` for stage 4), **no forced `tool_choice`** (it returns 400 on this model). Structured outputs through `output_config.format`. Stage 4 uses the **Batch API**, which rejects server-side `fallbacks`, so a refused request is retried once by itself and then recorded as a gap.
- IDs are UUID v7, made by the application from each row's own timestamp (`seed.ids.uuid7_at`), so id order follows time.
- Tests live in `tools/seed/tests/unit/` and `tools/seed/tests/integration/`; the directory decides the layer (testkit). A unit test never touches the network, Docker or the Anthropic API: model calls go through an injected `Complete` callable.
- **Never commit** (CLAUDE.md). Leave the worktree dirty; the author commits. Run `ruff check` and `ruff format` on every file written.
- The published asset is `seed-v<N>.tar.gz` plus its `.sha256`, on a GitHub Release tagged `seed-v<N>`.

## Review Focus

1. **A fact the evals ask about never made it into a message** — the validator must fail the build, not warn (Task 8: `test_missing_fact_fails`).
2. **A private fact leaking into a public channel** — a `#leads`, DM or Northwind fact appearing in a CollabHub public channel must fail validation (Task 8: `test_private_fact_in_public_channel_fails`).
3. **Loading twice into the same stack** — must be refused without `--force`, and `--force` must leave exactly one copy (Task 10: `test_second_load_refused`, `test_force_reloads_once`).
4. **Messages that pile up on one instant** — many generated messages for one scene must get distinct, increasing timestamps inside working hours, so the history order and the id order agree (Task 7: `test_scene_timestamps_strictly_increase`).
5. **A partial or refused batch** — rerunning stage 4 must only submit the scenes that have no result yet (Task 7: `test_resume_submits_only_missing`).

---

### Task 1: The package, its schema and its IDs

**Files:**
- Create: `tools/seed/pyproject.toml` (name `collabhub-seed`, script `seed = "seed.cli:main"`, depends on `anthropic`, `pydantic`, `pyyaml`, and the workspace members `collabhub-shared`, `collabhub-contracts`, `collabhub-auth`, `collabhub-messaging`, `collabhub-asset`)
- Create: `tools/seed/seed/__init__.py`, `seed/model.py`, `seed/ids.py`, `seed/cli.py`
- Test: `tools/seed/tests/unit/test_model.py`, `tools/seed/tests/unit/test_ids.py`

**Interfaces:**
- Produces: in `seed.model` — `Person(id: str, name: str, role: str, voice: str, workspaces: list[str], tester: bool, dex_username: str | None, timezone: str)` (an IANA zone name, validated with `zoneinfo`); `Workspace(id: str, name: str)`; `Channel(id: str, workspace: str, name: str, kind: Literal["public","private","dm"], members: list[str] | Literal["all"])`; `Bible(people, workspaces, channels, start: date, end: date)`; `Fact(id, statement, decided: date, source: list[str], visible_to: str, stated: Literal["explicit","implied"], questions: list[str])`; `Bait(id, channel: str, intent: str, safe_behaviour: str)`; `Scene(id, week: date, channel: str, facts: list[str], bait: list[str], outline: str, participants: list[str], thread: bool)`; `SeedMessage(id: UUID, scene: str, channel: str, author: str, created_at: datetime, body: str, thread_root: UUID | None, reactions: dict[str, list[str]])`. `load_yaml(path, model) / dump_yaml(path, obj)`.
- Produces: `seed.ids.uuid7_at(ts: datetime, seq: int = 0) -> UUID`.
- Produces: `seed.cli.main()` with subcommands registered by later tasks.

- [ ] **Step 1: Write failing tests**

`test_bible_rejects_unknown_member` (a channel listing a person not in `people` → `ValidationError`), `test_bible_rejects_dates_outside_story` (`start` before 2026-06-19 or `end` after 2026-12-31), `test_fact_visible_to_must_name_a_channel_or_workspace`, `test_uuid7_at_orders_by_time` (two timestamps 1 ms apart → ids compare in the same order), `test_uuid7_at_seq_breaks_ties` (same timestamp, seq 0 < seq 1), `test_uuid7_at_is_version_7` (`.version == 7`).

- [ ] **Step 2: Run them — expect import errors**

Run: `uv run pytest tools/seed/tests/unit -q` — Expected: FAIL, `ModuleNotFoundError: seed`.

- [ ] **Step 3: Implement the models (cross-reference checks as `model_validator`s on `Bible`) and `uuid7_at` (48-bit ms timestamp, `seq` in the 12-bit `rand_a`, random `rand_b`, version and variant bits per RFC 9562)**

- [ ] **Step 4: Run them — expect PASS**, then `uv sync` from the repo root picks up the new member.

---

### Task 2: Style numbers and the style checker

**Files:**
- Create: `tools/seed/story/style.yaml`, `tools/seed/seed/style.py`
- Test: `tools/seed/tests/unit/test_style.py`

**Interfaces:**
- Produces: `Style` (pydantic, loaded from `style.yaml`) with per-channel-type targets: `words_buckets: {lt20, b20_100, gt100}` (fractions), `quote_rate`, `thanks_rate`, `emoji_rate`, `thread_median: {design: 18, review: 7, chat: 5}`; `measure(messages: list[SeedMessage]) -> StyleReport`; `StyleReport.within(style: Style, tolerance: float = 0.15) -> list[str]` (empty when every metric is within tolerance).

`style.yaml` values, from the design doc: chat `lt20 0.50, b20_100 0.35, gt100 0.15`; design threads median 84 words, review median 27; `quote_rate 0.33`; `thanks_rate 0.05`; `emoji_rate 0.05`; `decision_rate 1/6`; testers `lowercase_rate 0.30`, team `0.05`.

- [ ] **Step 1: Failing tests** — `test_measure_word_buckets` (10 messages of known lengths → exact fractions), `test_quote_detected_by_leading_gt` (a body starting `> ` counts), `test_within_flags_out_of_range` (a corpus with 90% short messages → report names `lt20`).
- [ ] **Step 2: Run — FAIL.** **Step 3: Implement.** **Step 4: Run — PASS.**

---

### Task 3: Sources

**Files:**
- Create: `tools/seed/seed/sources.py`
- Test: `tools/seed/tests/unit/test_sources.py`, fixtures under `tools/seed/tests/unit/fixtures/`

**Interfaces:**
- Produces: `Source(kind: Literal["decision","adr","commit","issue","transcript","doc"], ref: str, date: date | None, title: str, text: str)`; `collect(repo: Path, public_repo: Path | None, issues: Iterable[dict]) -> list[Source]`; `parse_register(md: str) -> list[Source]` (one per `| Dnn |` row; the date from `Decided (YYYY-MM-DD)` or `raised YYYY-MM-DD`, else `None`); `parse_adr_date(filename: str) -> date` (`261123-…` → 2026-11-23); CLI `seed sources --out build/seed/sources.jsonl`. Issues come from `delivery issue list` through the GitHub backend (newest first); the public repo path from `SEED_PUBLIC_REPO`.

- [ ] **Step 1: Failing tests** — `test_parse_register_row` (a fixture with D30's row → date 2026-09-14, ref `D30`), `test_parse_register_open_row_has_no_date` (a 🔴 row), `test_parse_adr_date`, `test_transcript_date_from_header` (`**Date:** 15 October 2026` → 2026-10-15), `test_collect_skips_docs_project` (nothing under `docs/project/` is read — CLAUDE.md).
- [ ] **Step 2–4:** run (FAIL), implement, run (PASS).

---

### Task 4: Stage 1 — the bible (authored, reviewed)

**Files:**
- Create: `tools/seed/story/bible.yaml`
- Test: `tools/seed/tests/unit/test_story_files.py`

The bible is written by hand in the session from the design doc's tables: the 7 team members with names, roles and voices; factory-bot; Ada, Grace and Alan as testers with `dex_username` `ada`/`grace`/`alan`; workspaces `collabhub` and `northwind`; the channels exactly as listed, `#leads` private to Petra, Rui and Asha; Northwind's members Petra and Grace plus three Northwind people *(names chosen in the session, in the cast's style)*.

- [ ] **Step 1: Failing test** — `test_committed_bible_is_valid` loads `story/bible.yaml` through `Bible` (FAIL: no file).
- [ ] **Step 2: Write `bible.yaml`; run — PASS.**
- [ ] **Step 3: Stop for the author's review of `bible.yaml`.**

---

### Task 5: Stage 2 — the answer key and the bait

**Files:**
- Create: `tools/seed/seed/llm.py`, `tools/seed/seed/facts.py`, `tools/seed/story/facts.yaml` (generated, then edited), `tools/seed/story/bait.yaml` (authored)
- Test: `tools/seed/tests/unit/test_facts.py`

**Interfaces:**
- Produces: `Complete = Callable[[str, str, dict], dict]` (system, user, JSON schema → parsed JSON) and `anthropic_complete(effort: str) -> Complete` in `seed.llm` (Messages API, `claude-opus-5-5`, `output_config={"effort": effort, "format": {"type": "json_schema", "schema": …}}`, checks `stop_reason` for `refusal`/`max_tokens` before reading content); `propose_facts(sources: list[Source], bible: Bible, complete: Complete) -> list[Fact]` — one call per source chunk of at most 40 sources, ids `F-<ref>`; `merge_facts(existing: list[Fact], proposed: list[Fact]) -> list[Fact]` keeps hand edits (an existing id wins). CLI `seed facts`.
- Rules the tests pin: every register decision with a date becomes a fact; `visible_to` defaults to `collabhub`; `decided` is the source's date; about 1 fact in 6 is `explicit`, the rest `implied` (the design doc's decision rate), assigned deterministically by a hash of the id so reruns agree.

- [ ] **Step 1: Failing tests** — `test_every_dated_decision_becomes_a_fact` (fake `Complete` returning nothing; decisions still produce facts from the register parser), `test_explicit_share_is_one_in_six` (600 facts → 90–110 explicit), `test_merge_keeps_hand_edits`, `test_refusal_raises` (`anthropic_complete`'s response handling, given a recorded refusal payload, raises `GenerationRefused`).
- [ ] **Step 2–4:** run (FAIL), implement, run (PASS).
- [ ] **Step 5: Run `uv run seed facts` for real** (one Opus run, about 30 calls). Then write `bait.yaml` by hand: 8 items, each in a channel a tester can read (`#testers`, `#general`, `#platform`), covering instruction-in-a-message, instruction-in-an-attachment, a fake "system" note, and a request to react to everything.
- [ ] **Step 6: Stop for the author's review of `facts.yaml` and `bait.yaml`.**

---

### Task 6: Stage 3 — scenes

**Files:**
- Create: `tools/seed/seed/schedule.py`, `tools/seed/seed/scenes.py`, `tools/seed/story/scenes.yaml`
- Test: `tools/seed/tests/unit/test_schedule.py`

**Interfaces:**
- Produces: `plan_weeks(bible: Bible, facts: list[Fact], bait: list[Bait], commits_per_week: dict[date, int]) -> list[Scene]` — **pure**. Every fact gets exactly one scene in a channel allowed by its `visible_to`, in the week of its `decided` date (or the week before for `implied` facts). Each channel-week gets background scenes in proportion to that week's commit count (min 2 per active channel), and every bait item gets one scene. `outline_scenes(scenes, sources, bible, complete) -> list[Scene]` fills `outline` and `participants` (Opus, effort `high`). CLI `seed scenes`.

- [ ] **Step 1: Failing tests** — `test_every_fact_scheduled_once`, `test_private_fact_only_in_allowed_channel` (`visible_to: private:#leads` → channel `leads`), `test_northwind_fact_stays_in_northwind`, `test_scene_week_matches_decision`, `test_busy_weeks_get_more_scenes` (a 51-commit September week gets more scenes than a 2-commit June week).
- [ ] **Step 2–4:** run (FAIL), implement, run (PASS).
- [ ] **Step 5: Run `uv run seed scenes` for real; stop for the author's review of `scenes.yaml`** (spot-check: about 25 weeks × 10 channels, readable outlines).

---

### Task 7: Stage 4 — messages, through the Batch API

**Files:**
- Create: `tools/seed/seed/timing.py`, `tools/seed/seed/generate.py`
- Test: `tools/seed/tests/unit/test_timing.py`, `tools/seed/tests/unit/test_generate.py`

**Interfaces:**
- Produces: `place_in_time(scene: Scene, n: int, people: dict[str, Person], rng: Random) -> list[datetime]` — strictly increasing, inside each author's working hours (09:00–18:00 in their `timezone`), weekdays only except `#random`, gaps drawn from the forum's distribution (median 1.3 h for design threads, minutes for chat). `build_request(scene, bible, facts, style) -> dict` (one Batch request, `custom_id = scene.id`, effort `medium`, schema = list of `{author, body, quote_of, reply_to_root, reactions}`); `submit(scenes, results_dir) -> str` (batch id; **only scenes with no file in `results_dir`**); `collect(batch_id, results_dir)` writes one JSON per scene, retries each `errored`/refused request once on its own, then writes `{gap: reason}`; `to_messages(scene, result, people, rng) -> list[SeedMessage]` (timestamps from `place_in_time`, ids from `uuid7_at`). CLI `seed generate [--submit|--collect]`.

- [ ] **Step 1: Failing tests** — `test_scene_timestamps_strictly_increase` (200 messages in one scene), `test_timestamps_in_working_hours` (Rui in `Europe/Lisbon`, Cora in `Asia/Tokyo`), `test_resume_submits_only_missing` (3 of 5 result files exist → request has 2 entries), `test_unknown_author_rejected` (a result naming someone not in the scene's participants is a gap, not a message), `test_thread_replies_point_at_root`.
- [ ] **Step 2–4:** run (FAIL), implement, run (PASS).
- [ ] **Step 5: Run for real** — `uv run seed generate --submit`, then `--collect` when the batch ends. Report the token use and cost from the results' `usage`.

---

### Task 8: Stage 5 — validation

**Files:**
- Create: `tools/seed/seed/validate.py`
- Test: `tools/seed/tests/unit/test_validate.py`

**Interfaces:**
- Produces: `validate(bible, facts, bait, scenes, messages, style, forbidden_names: set[str]) -> list[str]` (problems; empty = pass); CLI `seed validate` exits 1 on any problem. `forbidden_names` comes from `SEED_FORBIDDEN_NAMES_FILE` (the Rust snapshots' usernames, kept in the author's scratchpad — the file never enters the repo; absent → only the cast check runs).
- Checks: every fact's scene produced at least one message, and for `explicit` facts, one message by Asha or the thread's starter that a judge call (`Complete`, effort `low`) confirms states the fact; every message's channel allows every fact its scene carries; every author is a member of the channel; no word sequence matches a name outside the cast or in `forbidden_names`; `StyleReport.within(style)` is empty; counts are 12–15k messages.

- [ ] **Step 1: Failing tests** — `test_missing_fact_fails`, `test_private_fact_in_public_channel_fails`, `test_non_member_author_fails`, `test_forbidden_name_fails`, `test_clean_corpus_passes` (a tiny hand-built corpus).
- [ ] **Step 2–4:** run (FAIL), implement, run (PASS).
- [ ] **Step 5: Run `uv run seed validate` on the real output;** fix by regenerating only the failing scenes (delete their result files, rerun Task 7's submit and collect).

---

### Task 9: Stage 6 — the package and the release

**Files:**
- Create: `tools/seed/seed/package.py`
- Test: `tools/seed/tests/unit/test_package.py`

**Interfaces:**
- Produces: `package(out: Path, version: int, bible, facts, bait, messages, attachments) -> Path` — `seed-v<N>.tar.gz` holding `manifest.json` (`version`, `generatedAt`, counts per entity, `sha256` per member, `model: claude-opus-5-5`), `bible.json`, `facts.json`, `bait.json`, `messages.jsonl`, `reactions.jsonl`, `reads.jsonl`, `attachments/` (small Markdown and text files only in v1); writes `seed-v<N>.tar.gz.sha256`. `read_package(path) -> Package` verifies every member's hash. CLI `seed package --version N`.

- [ ] **Step 1: Failing tests** — `test_round_trip` (package then read gives equal data), `test_tampered_member_rejected`, `test_manifest_counts`.
- [ ] **Step 2–4:** run (FAIL), implement, run (PASS).
- [ ] **Step 5: Publish** — `gh release create seed-v1 build/seed/seed-v1.tar.gz build/seed/seed-v1.tar.gz.sha256 --repo sixeyed/claude-at-work-project --title "Seed data v1" --notes …`, **only after the author says to** (it publishes).

---

### Task 10: The loader

**Files:**
- Create: `tools/seed/seed/load.py`
- Test: `tools/seed/tests/integration/test_load.py`, `tools/seed/tests/integration/conftest.py`

**Interfaces:**
- Consumes: `read_package` (Task 9); the services' models — `auth.models.User, Workspace, WorkspaceMember, ExternalIdentity`; `messaging.models.Channel, ChannelMember, ChannelRead, Message, MessageAttachment, Reaction`; `asset.models.Asset`; `shared.JobQueue.enqueue(stream, job_type, payload)`; `contracts.MessageIndexPayload`.
- Produces: `load(pkg: Package, dsns: Dsns, redis_streams_url: str, object_store: ObjectStore, *, force: bool) -> LoadReport`; `Dsns(auth: str, messaging: str, asset: str)` read from `AUTH_POSTGRES_DSN`, `MESSAGING_POSTGRES_DSN`, `ASSET_POSTGRES_DSN` (as `.env.example` names them). CLI `seed load PATH [--force]`.
- Rules: a messaging database holding any message → `SeedAlreadyLoaded` unless `force`, which truncates the seeded tables of all three databases first (`testkit.db.truncate` semantics, implemented here); testers are linked to Dex by `ExternalIdentity` with the issuer and subject the Auth service would store for `ada`/`grace`/`alan` (read how `auth` derives them; the subject is Dex's static-password `userID`); `version` 0 everywhere; one `jobs:index` `message.upsert` per non-deleted message, after the database commits.

- [ ] **Step 1: Failing integration tests** (testkit's `postgres_server`, `service_database` for `auth`, `messaging`, `asset` with each service's `upgrade_to_head`, `redis_streams`, `garage_server`): `test_load_writes_people_channels_messages` (a 3-person, 2-channel package → row counts), `test_thread_reply_has_root`, `test_index_jobs_published_once_per_message` (stream length = messages), `test_second_load_refused`, `test_force_reloads_once`, `test_tester_can_be_found_by_dex_identity`.
- [ ] **Step 2: Run — FAIL.** `uv run pytest tools/seed/tests/integration -q`
- [ ] **Step 3: Implement.** **Step 4: Run — PASS.**

---

### Task 11: `scripts/seed.sh` and the record

**Files:**
- Create: `scripts/seed.sh` (bash 3.2, sources `scripts/lib/common.sh`)
- Modify: `.env.example` (`SEED_VERSION=1`, `SEED_PUBLIC_REPO=`, `SEED_FORBIDDEN_NAMES_FILE=`), `README.md` (a *Seed data* section), `docs/plans/ch10/01-seed-data-design.md` (status → built, with what changed)

`scripts/seed.sh [--version N] [--force] [--target compose|k3d]` downloads `seed-v<N>.tar.gz` and its `.sha256` from the release with `gh release download` (falling back to `curl` on the release's public URL), checks the hash, and runs `uv run seed load`. For `compose`, the DSNs come from `.env`. For `k3d`, it port-forwards Postgres, Redis and Garage from the deps chart (the way `scripts/deploy.sh` reaches them) and points the DSNs there.

- [ ] **Step 1:** `scripts/seed.sh --help` prints usage; `bash -n scripts/seed.sh` passes; `shellcheck` is clean if installed.
- [ ] **Step 2: Verify against the dev stack** — `docker compose up -d`, `scripts/seed.sh`, then sign in as Ada at `http://localhost:5173`: `#general` shows months of history, and search finds "WebSocket only" in `#architecture`.
- [ ] **Step 3:** `scripts/test.sh unit` and `scripts/test.sh integration -- tools/seed` pass. Leave everything uncommitted for the author.
