"""Stage 0: the story's sources, each with a date where one can be found.

The register's rows, the ADRs, the design docs, git history, the GitHub issues and
the session transcripts in the book's public repo. `docs/project/` is never read
(CLAUDE.md: book-production material, not project input).
"""

from __future__ import annotations

import json
import re
import subprocess
from collections.abc import Iterable
from datetime import date, datetime
from pathlib import Path
from typing import Literal

from pydantic import BaseModel

from seed.cli import command

Kind = Literal["decision", "adr", "commit", "issue", "transcript", "doc"]

_ROW = re.compile(r"^\|\s*(D\d+[a-z]?)\s*\|(.*)$")
_DECIDED = re.compile(r"Decided \((\d{4}-\d{2}-\d{2})\)")
_MONTHS = {m: i for i, m in enumerate(
    ["january", "february", "march", "april", "may", "june", "july",
     "august", "september", "october", "november", "december"], start=1)}  # fmt: skip
_DATE_HEADER = re.compile(r"^\*\*Date:\*\*\s+(\d{1,2}) (\w+) (\d{4})", re.MULTILINE)
_TOPIC_HEADER = re.compile(r"^\*\*Topic:\*\*\s+(.+)$", re.MULTILINE)


class Source(BaseModel):
    kind: Kind
    ref: str
    date: date | None
    title: str
    text: str


def parse_register(md: str) -> list[Source]:
    """One source per `| Dnn |` row; dated only when the row records a decision."""
    found = []
    for line in md.splitlines():
        match = _ROW.match(line)
        if not match:
            continue
        ref, rest = match.groups()
        cells = [c.strip() for c in rest.split("|")]
        decided = _DECIDED.search(rest)
        found.append(
            Source(
                kind="decision",
                ref=ref,
                date=date.fromisoformat(decided.group(1)) if decided else None,
                title=cells[0] if cells else ref,
                text=line,
            )
        )
    return found


def parse_adr_date(filename: str) -> date:
    stamp = filename[:6]
    return date(2000 + int(stamp[:2]), int(stamp[2:4]), int(stamp[4:6]))


def parse_transcript(path: Path) -> Source:
    text = path.read_text(encoding="utf-8")
    when = _DATE_HEADER.search(text)
    topic = _TOPIC_HEADER.search(text)
    day = None
    if when:
        d, month, year = when.groups()
        day = date(int(year), _MONTHS[month.lower()], int(d))
    return Source(
        kind="transcript",
        ref=str(path.relative_to(path.parents[2])),
        date=day,
        title=topic.group(1).strip() if topic else path.stem,
        text=text,
    )


def collect(
    repo: Path,
    public_repo: Path | None,
    issues: Iterable[dict],
    commits: Iterable[tuple[date, str]],
) -> list[Source]:
    found: list[Source] = []
    register = repo / "docs/design/07-open-decisions-register.md"
    if register.exists():
        found += parse_register(register.read_text(encoding="utf-8"))
    for adr in sorted((repo / "docs/adr").glob("[0-9]*.md")):
        text = adr.read_text(encoding="utf-8")
        found.append(
            Source(
                kind="adr",
                ref=adr.stem,
                date=parse_adr_date(adr.name),
                title=text.splitlines()[0].lstrip("# "),
                text=text,
            )
        )
    for doc in sorted((repo / "docs/design").glob("0[0-6]-*.md")):
        found.append(
            Source(
                kind="doc",
                ref=doc.stem,
                date=None,
                title=doc.stem,
                text=doc.read_text(encoding="utf-8"),
            )
        )
    for local in sorted((repo / "docs/issues").glob("[0-9][0-9][0-9].md")):
        text = local.read_text(encoding="utf-8")
        heading = next(
            (line.lstrip("# ") for line in text.splitlines() if line.startswith("# ")), local.stem
        )
        found.append(
            Source(
                kind="issue", ref=f"issue-{int(local.stem)}", date=None, title=heading, text=text
            )
        )
    for day, subject in commits:
        found.append(Source(kind="commit", ref=subject[:60], date=day, title=subject, text=subject))
    for issue in issues:
        created = datetime.fromisoformat(issue["createdAt"]).date()
        found.append(
            Source(
                kind="issue",
                ref=f"gh-{issue['number']}",
                date=created,
                title=issue["title"],
                text=issue.get("body", ""),
            )
        )
    if public_repo:
        for transcript in sorted((public_repo / "chapters").glob("ch*/conversations/*.md")):
            found.append(parse_transcript(transcript))
    return found


def git_commits(repo: Path) -> list[tuple[date, str]]:
    out = subprocess.run(  # noqa: S603
        ["git", "-C", str(repo), "log", "--format=%ad %s", "--date=short"],  # noqa: S607
        check=True,
        capture_output=True,
        text=True,
    ).stdout
    return [(date.fromisoformat(line[:10]), line[11:]) for line in out.splitlines() if line]


def github_issues(repo_url: str) -> list[dict]:
    slug = repo_url.removeprefix("https://github.com/")
    out = subprocess.run(  # noqa: S603
        ["gh", "issue", "list", "--repo", slug, "--state", "all", "--limit", "200",  # noqa: S607
         "--json", "number,title,body,createdAt"],
        check=True,
        capture_output=True,
        text=True,
    ).stdout  # fmt: skip
    return json.loads(out)


def _configure(parser) -> None:
    parser.add_argument("--repo", type=Path, default=Path.cwd())
    parser.add_argument("--public-repo", type=Path, default=None, help="default: SEED_PUBLIC_REPO")
    parser.add_argument("--github", default="https://github.com/sixeyed/claude-at-work-project")
    parser.add_argument("--out", type=Path, default=Path("build/seed/sources.jsonl"))


@command("sources", "collect the story's sources into a JSONL file")(_configure)
def run(args) -> int:
    import os

    public = args.public_repo or (
        Path(os.environ["SEED_PUBLIC_REPO"]) if os.environ.get("SEED_PUBLIC_REPO") else None
    )
    found = collect(args.repo, public, github_issues(args.github), git_commits(args.repo))
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text("".join(s.model_dump_json() + "\n" for s in found), encoding="utf-8")
    print(f"{len(found)} sources → {args.out}")  # noqa: T201
    return 0


def load_sources(path: Path) -> list[Source]:
    return [
        Source.model_validate_json(line)
        for line in path.read_text(encoding="utf-8").splitlines()
        if line
    ]
