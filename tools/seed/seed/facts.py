"""Stage 2: the answer key.

Every dated register decision and every ADR is a fact by construction — the
register is the answer key's spine, and no model call can drop one. Claude then
reads the other sources (issues, transcripts, commits) in chunks and proposes
further facts. About 1 fact in 6 is `explicit` (a thread ends by stating it); the
rest are `implied`. Which ones is a hash of the id, so a rerun agrees with itself.
Hand edits to `story/facts.yaml` survive a rerun: an existing id wins.
"""

from __future__ import annotations

import hashlib
import re
from datetime import date
from pathlib import Path

from seed.cli import command
from seed.llm import Complete
from seed.model import Bible, Fact, dump_yaml, load_yaml, load_yaml_list
from seed.sources import Source, load_sources

CHUNK = 40
_DECISION = re.compile(r"\*\*Decided \([0-9-]+\):\*\*\s*([^|]+)")

SYSTEM = """You build the answer key for a seeded team-chat workspace. The workspace is the
CollabHub team building CollabHub (team chat plus a collaborative canvas). Read the sources
and list the concrete, checkable facts a teammate might later ask an assistant about:
decisions, dates, who did what, why something was chosen, what broke and how it was fixed.
One fact per item, one sentence, no names except the cast's. Skip anything vague."""

SCHEMA = {
    "type": "object",
    "properties": {
        "facts": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {
                    "ref": {"type": "string"},
                    "statement": {"type": "string"},
                    "decided": {"type": "string"},
                    "questions": {"type": "array", "items": {"type": "string"}},
                },
                "required": ["ref", "statement", "decided", "questions"],
                "additionalProperties": False,
            },
        }
    },
    "required": ["facts"],
    "additionalProperties": False,
}


def stated_for(fact_id: str) -> str:
    return (
        "explicit" if int(hashlib.sha256(fact_id.encode()).hexdigest(), 16) % 6 == 0 else "implied"
    )


def _fact(fid: str, statement: str, decided: date, source: list[str], questions: list[str]) -> Fact:
    return Fact(
        id=fid,
        statement=statement.strip(),
        decided=decided,
        source=source,
        visible_to="collabhub",
        stated=stated_for(fid),
        questions=questions,
    )


def _spine(sources: list[Source]) -> list[Fact]:
    facts = []
    for s in sources:
        if s.kind == "decision" and s.date:
            decided = _DECISION.search(s.text)
            body = decided.group(1).strip() if decided else s.title
            facts.append(_fact(f"F-{s.ref}", f"{s.title}: {body}", s.date, [s.ref], [s.title]))
        elif s.kind == "adr" and s.date:
            facts.append(
                _fact(f"F-{s.ref}", s.title, s.date, [s.ref], [f"Why did we decide: {s.title}?"])
            )
    return facts


def _describe(bible: Bible) -> str:
    return "Cast: " + ", ".join(f"{p.name} ({p.role})" for p in bible.people)


def slug(ref: str) -> str:
    """A source ref as an id part: commit titles and transcript paths become `a-z0-9-`."""
    return re.sub(r"[^a-z0-9]+", "-", ref.lower()).strip("-")[:56].rstrip("-") or "source"


def propose_facts(sources: list[Source], bible: Bible, complete: Complete) -> list[Fact]:
    facts = _spine(sources)
    others = [s for s in sources if s.kind in {"issue", "transcript", "commit"} and s.date]
    counts: dict[str, int] = {}
    for start in range(0, len(others), CHUNK):
        chunk = others[start : start + CHUNK]
        user = (
            _describe(bible)
            + "\n\n"
            + "\n\n".join(
                f"<source ref={s.ref!r} date={s.date}>\n{s.title}\n{s.text[:6000]}\n</source>"
                for s in chunk
            )
        )
        for item in complete(SYSTEM, user, SCHEMA)["facts"]:
            key = slug(item["ref"])
            counts[key] = counts.get(key, 0) + 1
            fid = f"F-{key}-{counts[key]}"
            facts.append(
                _fact(
                    fid,
                    item["statement"],
                    date.fromisoformat(item["decided"]),
                    [item["ref"]],
                    item["questions"],
                )
            )
    return facts


def merge_facts(existing: list[Fact], proposed: list[Fact]) -> list[Fact]:
    kept = {f.id: f for f in existing}
    return list(existing) + [f for f in proposed if f.id not in kept]


def _configure(parser) -> None:
    parser.add_argument("--sources", type=Path, default=Path("build/seed/sources.jsonl"))
    parser.add_argument("--story", type=Path, default=Path("tools/seed/story"))
    parser.add_argument(
        "--offline", action="store_true", help="the register and ADR spine only; no model calls"
    )


@command("facts", "build or extend story/facts.yaml, the answer key")(_configure)
def run(args) -> int:
    from seed.llm import complete_for

    bible = load_yaml(args.story / "bible.yaml", Bible)
    sources = load_sources(args.sources)
    complete = (lambda *_: {"facts": []}) if args.offline else complete_for("high")
    target = args.story / "facts.yaml"
    existing = load_yaml_list(target, Fact) if target.exists() else []
    merged = merge_facts(existing, propose_facts(sources, bible, complete))
    for fact in merged:
        fact.check_against(bible)
    dump_yaml(target, merged)
    print(f"{len(merged)} facts ({len(merged) - len(existing)} new) → {target}")  # noqa: T201
    return 0
