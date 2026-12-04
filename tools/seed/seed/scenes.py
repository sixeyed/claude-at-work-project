"""Stage 3, part two: outlines for the scheduled scenes, one Claude call per week.

The scheduler (`seed.schedule`) has already decided where, when, who and how
long. This stage writes what each scene is *about*: two or three sentences a
stage-4 writer can turn into messages. Each week's call sees that week's sources
(commits, issues, transcripts dated in it) and the facts its scenes carry, so the
chatter follows what the project was really doing that week.
"""

from __future__ import annotations

from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
from datetime import date, timedelta
from pathlib import Path

from seed.cli import command
from seed.llm import Complete
from seed.model import Bait, Bible, Fact, Scene, dump_yaml, load_yaml, load_yaml_list
from seed.schedule import monday, plan_weeks
from seed.sources import Source, load_sources

SYSTEM = """You plan conversations for a seeded team-chat workspace: the CollabHub team building
CollabHub (team chat plus a collaborative canvas), June to December 2026. For each scene, write
a 2-3 sentence outline of what is discussed, grounded in that week's real project events. A
scene carrying a fact must have the fact come up (an explicit fact is stated outright near the
end, usually by Asha; an implied one is only argued towards). A scene carrying bait must
include that message naturally. Use only the participants listed. No other names."""

SCHEMA = {
    "type": "object",
    "properties": {
        "outlines": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {"scene": {"type": "string"}, "outline": {"type": "string"}},
                "required": ["scene", "outline"],
                "additionalProperties": False,
            },
        }
    },
    "required": ["outlines"],
    "additionalProperties": False,
}


def commits_per_week(sources: list[Source]) -> dict[date, int]:
    counts: dict[date, int] = defaultdict(int)
    for s in sources:
        if s.kind == "commit" and s.date:
            counts[monday(s.date)] += 1
    return dict(counts)


def _week_prompt(week: date, scenes: list[Scene], sources: list[Source], facts: dict[str, Fact],
                 bait: dict[str, Bait], bible: Bible) -> str:  # fmt: skip
    end = week + timedelta(days=7)
    events = [s for s in sources if s.date and week <= s.date < end and s.kind != "doc"]
    lines = [f"Week of {week}.", "", "What happened in the project this week:"]
    lines += [f"- [{s.kind} {s.ref}] {s.title}" for s in events] or ["- (quiet week)"]
    lines += ["", "Scenes:"]
    for sc in scenes:
        who = ", ".join(bible.person(p).name for p in sc.participants)
        lines.append(
            f"- {sc.id} in #{bible.channel(sc.channel).name}, about {sc.target_messages} messages, with {who}"
        )
        lines += [
            f"    fact ({facts[f].stated}): {facts[f].statement}" for f in sc.facts if f in facts
        ]
        lines += [f"    bait: {bait[b].intent}" for b in sc.bait if b in bait]
    return "\n".join(lines)


def scope_of(bible: Bible, channel: str) -> str:
    """Who may read a scene's facts: a workspace's public channels share a scope; each
    private channel and DM is its own. One outline call per scope keeps a private fact
    out of the prompt that plans public conversations."""
    c = bible.channel(channel)
    return c.workspace if c.kind == "public" else f"{c.workspace}:{c.id}"


def outline_scenes(scenes: list[Scene], sources: list[Source], facts: list[Fact], bible: Bible,
                   complete: Complete, bait: list[Bait] | None = None, workers: int = 6) -> list[Scene]:  # fmt: skip
    by_id = {f.id: f for f in facts}
    bait_by_id = {b.id: b for b in bait or []}
    groups: dict[tuple[date, str], list[Scene]] = defaultdict(list)
    for sc in scenes:
        groups[(sc.week, scope_of(bible, sc.channel))].append(sc)
    outlines: dict[str, str] = {}

    def one(key: tuple[date, str]) -> list[dict]:
        group = groups[key]
        reply = complete(
            SYSTEM, _week_prompt(key[0], group, sources, by_id, bait_by_id, bible), SCHEMA
        )
        wanted = {sc.id for sc in group}
        return [item for item in reply["outlines"] if item["scene"] in wanted]

    with ThreadPoolExecutor(max_workers=workers) as pool:
        for items in pool.map(one, sorted(groups)):
            outlines.update({item["scene"]: item["outline"] for item in items})
    return [sc.model_copy(update={"outline": outlines.get(sc.id, sc.outline)}) for sc in scenes]


def _configure(parser) -> None:
    parser.add_argument("--sources", type=Path, default=Path("build/seed/sources.jsonl"))
    parser.add_argument("--story", type=Path, default=Path("tools/seed/story"))
    parser.add_argument("--offline", action="store_true", help="schedule only; outlines left empty")


@command("scenes", "schedule and outline every scene into story/scenes.yaml")(_configure)
def run(args) -> int:
    from seed.llm import complete_for

    bible = load_yaml(args.story / "bible.yaml", Bible)
    facts = load_yaml_list(args.story / "facts.yaml", Fact)
    bait = load_yaml_list(args.story / "bait.yaml", Bait)
    sources = load_sources(args.sources)
    scenes = plan_weeks(bible, facts, bait, commits_per_week(sources))
    if not args.offline:
        scenes = outline_scenes(scenes, sources, facts, bible, complete_for("high"), bait)
    dump_yaml(args.story / "scenes.yaml", scenes)
    outlined = sum(bool(s.outline) for s in scenes)
    total = sum(s.target_messages for s in scenes)
    print(  # noqa: T201
        f"{len(scenes)} scenes, {outlined} outlined, {total} messages planned → {args.story / 'scenes.yaml'}"
    )
    return 0
