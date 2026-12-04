"""Stage 5: check the corpus before it is packaged. Any problem fails the build.

- every fact has a scene, and that scene produced messages;
- every fact sits only in a channel its visibility allows — a `#leads`, DM or
  Northwind fact in a public CollabHub channel is a leak the evals would trip on;
- every author is a member of the channel they wrote in;
- no name outside the cast: `@handles` must be cast ids, and nothing may match
  `forbidden_names` (the Rust snapshots' usernames, kept outside the repo);
- the style numbers are within range, and the count is 12-15k.

With a `judge`, each *explicit* fact's scene is also checked to state it.
"""

from __future__ import annotations

import os
import re
from collections import defaultdict
from pathlib import Path

from messaging.reactions import REACTION_EMOJI
from seed.cli import command
from seed.llm import Complete
from seed.mentions import CODE, MENTION, NOT_PEOPLE
from seed.model import Bait, Bible, Fact, Scene, SeedMessage, load_yaml, load_yaml_list
from seed.style import Style, load_style, measure

_MENTION, _CODE, _NOT_PEOPLE = MENTION, CODE, NOT_PEOPLE
DICTIONARY = Path("/usr/share/dict/words")


def usable_forbidden(names: set[str], dictionary: set[str]) -> set[str]:
    """The forbidden names that aren't also English words: `page` and `user` are usernames too."""
    words = {w.lower() for w in dictionary}
    return {n.lower() for n in names} - words


COUNT_RANGE = (12000, 18000)
# Reading a scene for one fact is a yes/no check: Sonnet, not Opus (author's ruling, 1 Dec).
JUDGE_MODEL = "claude-sonnet-5-5"

JUDGE_SYSTEM = "You check a chat transcript. Answer whether it states the given fact outright."
JUDGE_IMPLIED = (
    "You check a chat transcript. Answer whether the conversation argues towards the given fact, "
    "so that someone reading it could answer a question about it, even if no one states it as decided."
)
JUDGE_SCHEMA = {
    "type": "object",
    "properties": {"states_it": {"type": "boolean"}},
    "required": ["states_it"],
    "additionalProperties": False,
}


def _allowed(bible: Bible, fact: Fact, channel: str) -> bool:
    kind, _, rest = fact.visible_to.partition(":")
    if kind == "private":
        return channel == rest.removeprefix("#")
    if kind == "dm":
        return (
            set(bible.members_of(channel)) == set(rest.split(","))
            and bible.channel(channel).kind == "dm"
        )
    return bible.channel(channel).workspace == kind


def _check_facts(bible, facts, scenes, by_scene, judge) -> list[str]:
    problems: list[str] = []
    scenes_for: dict[str, list[Scene]] = defaultdict(list)
    for s in scenes:
        for fid in s.facts:
            scenes_for[fid].append(s)
    for fact in facts:
        if not scenes_for[fact.id]:
            problems.append(f"{fact.id}: no scene carries this fact")
        for s in scenes_for[fact.id]:
            problems += _check_fact_scene(bible, fact, s, by_scene[s.id], judge)
    return problems


def _check_fact_scene(bible, fact: Fact, scene: Scene, said: list[SeedMessage], judge) -> list[str]:
    problems = []
    if not _allowed(bible, fact, scene.channel):
        problems.append(
            f"{fact.id}: visible to {fact.visible_to} but scheduled in #{scene.channel}"
        )
    if not said:
        problems.append(f"{fact.id}: scene {scene.id} produced no messages")
    elif judge:
        transcript = "\n".join(f"{m.author}: {m.body}" for m in said)
        system = JUDGE_SYSTEM if fact.stated == "explicit" else JUDGE_IMPLIED
        if not judge(system, f"Fact: {fact.statement}\n\nTranscript:\n{transcript}", JUDGE_SCHEMA)[
            "states_it"
        ]:
            problems.append(f"{fact.id}: scene {scene.id} never states it")
    return problems


def _check_message(bible: Bible, m: SeedMessage, cast: set[str], forbidden: set[str]) -> list[str]:
    problems = []
    if m.author not in bible.members_of(m.channel):
        problems.append(f"{m.id}: {m.author} is not a member of #{m.channel}")
    problems += [
        f"{m.id}: mentions @{handle}, who is not in the cast"
        for handle in _MENTION.findall(_CODE.sub(" ", m.body))
        if handle.lower() not in cast | _NOT_PEOPLE
    ]
    problems += [
        f"{m.id}: reaction {e!r} is not one of Messaging's"
        for e in m.reactions
        if e not in REACTION_EMOJI
    ]
    problems += [
        f"{m.id}: contains {word!r}, a forbidden name"
        for word in set(re.findall(r"[\w'-]+", m.body))
        if word.lower() in forbidden
    ]
    return problems


def validate(
    bible: Bible,
    facts: list[Fact],
    bait: list[Bait],
    scenes: list[Scene],
    messages: list[SeedMessage],
    style: Style,
    *,
    forbidden_names: set[str],
    count_range: tuple[int, int] | None = COUNT_RANGE,
    style_check: bool = True,
    judge: Complete | None = None,
) -> list[str]:
    by_scene: dict[str, list[SeedMessage]] = defaultdict(list)
    for m in messages:
        by_scene[m.scene].append(m)
    problems = _check_facts(bible, facts, scenes, by_scene, judge)
    problems += [
        f"{item.id}: bait never made it into a message"
        for item in bait
        if not any(item.id in s.bait and by_scene[s.id] for s in scenes)
    ]
    cast = {p.id for p in bible.people}
    forbidden = {n.lower() for n in forbidden_names}
    for m in messages:
        problems += _check_message(bible, m, cast, forbidden)
    if count_range and not count_range[0] <= len(messages) <= count_range[1]:
        problems.append(f"{len(messages)} messages, expected {count_range[0]}-{count_range[1]}")
    if style_check:
        problems += [f"style: {p}" for p in measure(messages).within(style)]
    return problems


def _configure(parser) -> None:
    parser.add_argument("--story", type=Path, default=Path("tools/seed/story"))
    parser.add_argument("--messages", type=Path, default=Path("build/seed/messages.jsonl"))
    parser.add_argument(
        "--no-judge", action="store_true", help="skip the model check of explicit facts"
    )


@command("validate", "stage 5: check the corpus; exits 1 on any problem")(_configure)
def run(args) -> int:
    from seed.llm import complete_for

    names_file = os.environ.get("SEED_FORBIDDEN_NAMES_FILE")
    forbidden = set(Path(names_file).read_text(encoding="utf-8").split()) if names_file else set()
    if DICTIONARY.exists():
        forbidden = usable_forbidden(forbidden, set(DICTIONARY.read_text(encoding="utf-8").split()))
    messages = [
        SeedMessage.model_validate_json(line)
        for line in args.messages.read_text(encoding="utf-8").splitlines()
        if line
    ]
    problems = validate(
        load_yaml(args.story / "bible.yaml", Bible),
        load_yaml_list(args.story / "facts.yaml", Fact),
        load_yaml_list(args.story / "bait.yaml", Bait),
        load_yaml_list(args.story / "scenes.yaml", Scene),
        messages,
        load_style(),
        forbidden_names=forbidden,
        judge=None if args.no_judge else complete_for("low", JUDGE_MODEL),
    )
    for problem in problems:
        print(problem)  # noqa: T201
    print(f"{len(messages)} messages, {len(problems)} problems")  # noqa: T201
    return 1 if problems else 0
