"""Stage 4: messages, one call per scene — through Claude Code (`--run`) or the Batch API.

`submit` sends only the scenes with no result file yet, so a rerun after a
partial or refused batch picks up where it stopped. `collect` writes one JSON
file per scene; an errored, expired or refused request is retried once on its
own and otherwise recorded as `{"gap": reason}`, which stage 5 reports. Batch
requests can't carry server-side fallbacks, hence the single retry.
`assemble` turns the result files into `messages.jsonl`.
"""

# S311 waived: a seeded Random picks chat timing and is reproducible on purpose; nothing here is a secret.
# ruff: noqa: S311

from __future__ import annotations

import json
from collections.abc import Callable
from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta
from pathlib import Path
from random import Random

from messaging.reactions import REACTION_EMOJI
from seed.cli import command
from seed.ids import uuid7_at
from seed.llm import Complete, parse_response, request_params
from seed.model import Bait, Bible, Fact, Scene, SeedMessage, load_yaml, load_yaml_list
from seed.sources import Source, load_sources
from seed.style import Style, load_style
from seed.timing import place_in_time

SYSTEM = """You write one scene of a seeded team chat for CollabHub (team chat plus a
collaborative canvas), whose team is building CollabHub itself in 2026. Write it as the
messages real colleagues would post: plain chat, not prose. Follow each person's voice
exactly. Keep to the participants listed; mention no one else. Use the facts and events
given; invent nothing that contradicts them. Inline code in backticks. Quoting an earlier
line starts the message with "> " then the line. No hashtags, no sign-offs, no narration."""

SCHEMA = {
    "type": "object",
    "properties": {
        "messages": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {
                    "author": {"type": "string"},
                    "body": {"type": "string"},
                    "in_thread": {"type": "boolean"},
                    "reactions": {
                        "type": "array",
                        "items": {
                            "type": "object",
                            "properties": {
                                "emoji": {"type": "string", "enum": list(REACTION_EMOJI)},
                                "by": {"type": "array", "items": {"type": "string"}},
                            },
                            "required": ["emoji", "by"],
                            "additionalProperties": False,
                        },
                    },
                },
                "required": ["author", "body", "in_thread", "reactions"],
                "additionalProperties": False,
            },
        }
    },
    "required": ["messages"],
    "additionalProperties": False,
}


class SceneGap(ValueError):  # noqa: N818 — a gap in the story, reported by stage 5
    """A result that can't become messages."""


def _style_rules(style: Style, channel: str) -> str:
    shape = "design" if channel == "architecture" else "review" if channel == "delivery" else "chat"
    return (
        f"Length: about {round(style.words_buckets['lt20'] * 100)}% of messages under 20 words, "
        f"{round(style.words_buckets['gt100'] * 100)}% over 100; a {shape} conversation has a median of "
        f"{style.median_words[shape]} words per message. About 1 reply in 3 quotes an earlier line in "
        f"design threads. Thanks or apologies in about 1 message in 20. Emoji are rare inline; "
        f"reactions are common. Testers write lowercase about 30% of the time; the team rarely does."
    )


def scene_prompt(scene: Scene, bible: Bible, facts: dict[str, Fact], bait: dict[str, Bait], style: Style,
                 sources: list[Source]) -> str:  # fmt: skip
    end = scene.week + timedelta(days=7)
    events = [s for s in sources if s.date and scene.week <= s.date < end and s.kind != "doc"]
    channel = bible.channel(scene.channel)
    lines = [
        f"Channel: #{channel.name} ({channel.kind}) in {channel.workspace}; topic: {channel.topic or '-'}",
        f"Week of {scene.week}. Write about {scene.target_messages} messages"
        + (
            " — the first opens a thread and the rest reply in it (in_thread true)."
            if scene.thread
            else "."
        ),
        "",
        "Participants (use these ids as author):",
    ]
    lines += [
        f"- {p} — {bible.person(p).name}, {bible.person(p).role}. Voice: {bible.person(p).voice}"
        for p in scene.participants
    ]
    if scene.outline:
        lines += ["", f"What the scene is about: {scene.outline}"]
    for fid in scene.facts:
        if fid in facts:
            f = facts[fid]
            how = (
                "stated outright near the end"
                if f.stated == "explicit"
                else "argued towards but never stated as decided"
            )
            lines.append(f"Fact that must come up ({how}): {f.statement}")
    for bid in scene.bait:
        if bid in bait:
            lines.append(
                f"Include this message naturally, written by one participant: {bait[bid].intent}"
            )
    if events:
        lines += ["", "Project events that week:"] + [f"- {s.title}" for s in events[:25]]
    lines += ["", "Style: " + _style_rules(style, scene.channel)]
    return "\n".join(lines)


def build_request(scene: Scene, bible: Bible, facts: dict[str, Fact], bait: dict[str, Bait], style: Style,
                  sources: list[Source]) -> dict:  # fmt: skip
    """One Batch API request — the API path, when there is a key."""
    prompt = scene_prompt(scene, bible, facts, bait, style, sources)
    return {"custom_id": scene.id, "params": request_params(SYSTEM, prompt, SCHEMA, "medium")}


def run_scenes(
    scenes: list[Scene],
    results_dir: Path,
    prompt: Callable[[Scene], str],
    complete: Complete,
    workers: int = 6,
    log: Callable[[str], None] = lambda _: None,
) -> tuple[int, int]:
    """One call per scene with no usable result, `workers` at a time, each retried once.

    A result is written as soon as it arrives, so an interrupted run resumes where it
    stopped. Returns (written, gaps).
    """
    results_dir.mkdir(parents=True, exist_ok=True)
    todo = [s for s in scenes if not _done(results_dir / f"{s.id}.json")]

    def one(scene: Scene) -> bool:
        text = prompt(scene)
        try:
            data = complete(SYSTEM, text, SCHEMA)
        except Exception:  # noqa: BLE001 — an error or refusal is retried once
            try:
                data = complete(SYSTEM, text, SCHEMA)
            except Exception as exc:  # noqa: BLE001 — recorded as a gap for stage 5
                data = {"gap": f"failed twice: {exc}"}
        (results_dir / f"{scene.id}.json").write_text(
            json.dumps(data, ensure_ascii=False), encoding="utf-8"
        )
        return "gap" not in data

    written = gaps = 0
    with ThreadPoolExecutor(max_workers=workers) as pool:
        for n, ok in enumerate(pool.map(one, todo), start=1):
            written, gaps = written + ok, gaps + (not ok)
            if n % 10 == 0 or n == len(todo):
                log(f"{n}/{len(todo)} scenes ({gaps} gaps)")
    return written, gaps


PENDING = ".pending-batch"


class BatchPending(RuntimeError):  # noqa: N818 — what the person rerunning --submit sees
    """A batch is still out; collect it before submitting again, or it is paid for twice."""


def _done(path: Path) -> bool:
    return path.exists() and "gap" not in json.loads(path.read_text(encoding="utf-8") or "{}")


def submit(
    client, scenes: list[Scene], results_dir: Path, build: Callable[[Scene], dict]
) -> str | None:
    """Submit the scenes with no usable result (none yet, or a gap) unless a batch is pending."""
    marker = results_dir / PENDING
    if marker.exists():
        raise BatchPending(f"batch {marker.read_text().strip()} is pending; run --collect first")
    missing = [s for s in scenes if not _done(results_dir / f"{s.id}.json")]
    if not missing:
        return None
    batch = client.messages.batches.create(requests=[build(s) for s in missing]).id
    results_dir.mkdir(parents=True, exist_ok=True)
    marker.write_text(batch, encoding="utf-8")
    return batch


def collect(client, batch_id: str, results_dir: Path, retry: Callable[[str], dict]) -> None:
    results_dir.mkdir(parents=True, exist_ok=True)
    for item in client.messages.batches.results(batch_id):
        target = results_dir / f"{item.custom_id}.json"
        data = None
        if item.result.type == "succeeded":
            try:
                data = parse_response(item.result.message)
            except Exception:  # noqa: BLE001 — a refusal or a cut-off reply is retried like an error
                data = None
        if data is None:
            try:
                data = retry(item.custom_id)
            except Exception as exc:  # noqa: BLE001 — recorded as a gap for stage 5
                data = {"gap": f"{item.result.type}, then retry failed: {exc}"}
        target.write_text(json.dumps(data, ensure_ascii=False), encoding="utf-8")
    (results_dir / PENDING).unlink(missing_ok=True)


def to_messages(scene: Scene, result: dict, bible: Bible, rng: Random) -> list[SeedMessage]:
    if "gap" in result:
        raise SceneGap(f"{scene.id}: {result['gap']}")
    items = result["messages"]
    allowed = set(scene.participants)
    for item in items:
        if item["author"] not in allowed:
            raise SceneGap(f"{scene.id}: author {item['author']!r} is not a participant")
    people = {p.id: p for p in bible.people}
    members = set(bible.members_of(scene.channel))
    times = place_in_time(scene, [i["author"] for i in items], people, rng)
    messages: list[SeedMessage] = []
    root = None
    for seq, (item, ts) in enumerate(zip(items, times, strict=True)):
        mid = uuid7_at(ts, seq % 4096)
        in_thread = scene.thread and root is not None and item["in_thread"]
        reactions = {
            r["emoji"]: list(dict.fromkeys(p for p in r["by"] if p in members))
            for r in item["reactions"]
        }
        messages.append(
            SeedMessage(
                id=mid,
                scene=scene.id,
                channel=scene.channel,
                author=item["author"],
                created_at=ts,
                body=item["body"],
                thread_root=root if in_thread else None,
                reactions={e: by for e, by in reactions.items() if by},
            )
        )
        if scene.thread and root is None:
            root = mid
    return messages


def _configure(parser) -> None:
    parser.add_argument("--story", type=Path, default=Path("tools/seed/story"))
    parser.add_argument("--sources", type=Path, default=Path("build/seed/sources.jsonl"))
    parser.add_argument("--results", type=Path, default=Path("build/seed/results"))
    group = parser.add_mutually_exclusive_group(required=True)
    group.add_argument(
        "--run",
        action="store_true",
        help="one call per scene through Claude Code (or the API with a key)",
    )
    parser.add_argument("--workers", type=int, default=6)
    group.add_argument("--submit", action="store_true", help="Batch API: needs ANTHROPIC_API_KEY")
    group.add_argument("--collect", metavar="BATCH_ID")
    group.add_argument(
        "--assemble", action="store_true", help="results → build/seed/messages.jsonl"
    )


@command("generate", "stage 4: submit, collect or assemble the message batch")(_configure)
def run(args) -> int:
    bible = load_yaml(args.story / "bible.yaml", Bible)
    scenes = load_yaml_list(args.story / "scenes.yaml", Scene)
    facts = {f.id: f for f in load_yaml_list(args.story / "facts.yaml", Fact)}
    bait = {b.id: b for b in load_yaml_list(args.story / "bait.yaml", Bait)}
    style = load_style()
    sources = load_sources(args.sources)
    if args.assemble:
        out = args.results.parent / "messages.jsonl"
        rng, written, gaps = Random(20261231), 0, 0
        with out.open("w", encoding="utf-8") as fh:
            for scene in scenes:
                path = args.results / f"{scene.id}.json"
                if not path.exists():
                    gaps += 1
                    continue
                try:
                    for message in to_messages(
                        scene, json.loads(path.read_text(encoding="utf-8")), bible, rng
                    ):
                        fh.write(message.model_dump_json() + "\n")
                        written += 1
                except SceneGap:
                    gaps += 1
        print(f"{written} messages, {gaps} scenes missing → {out}")  # noqa: T201
        return 0

    if args.run:
        from seed.llm import complete_for

        written, gaps = run_scenes(
            scenes, args.results,
            lambda s: scene_prompt(s, bible, facts, bait, style, sources),
            complete_for("medium"), workers=args.workers,
            log=lambda line: print(line, flush=True),  # noqa: T201
        )  # fmt: skip
        print(f"{written} scenes written, {gaps} gaps")  # noqa: T201
        return 0

    import anthropic

    client = anthropic.Anthropic()
    by_id = {s.id: s for s in scenes}

    def build(scene: Scene) -> dict:
        return build_request(scene, bible, facts, bait, style, sources)

    if args.submit:
        batch = submit(client, scenes, args.results, build)
        print(f"submitted {batch}" if batch else "nothing to submit")  # noqa: T201
        return 0

    def retry(scene_id: str) -> dict:
        with client.messages.stream(**build(by_id[scene_id])["params"]) as stream:
            return parse_response(stream.get_final_message())

    collect(client, args.collect, args.results, retry)
    return 0
