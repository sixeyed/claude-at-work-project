"""Stage 6: the published package, `seed-v<N>.tar.gz`, and its `.sha256` — and the story it
was generated from, `seed-v<N>-story.tar.gz`, a release asset of its own.

The package is what readers download (a GitHub Release asset), so the loader
needs nothing from the generator: the bible, the answer key, the bait and the
messages, plus `manifest.json` with a sha256 for each member. `read_package`
refuses a member whose hash doesn't match.
"""

from __future__ import annotations

import gzip
import hashlib
import io
import json
import re
import tarfile
import uuid
from dataclasses import dataclass, field
from datetime import UTC, datetime
from pathlib import Path

from pydantic import TypeAdapter

from seed.cli import command
from seed.designs import check_designs, share_messages
from seed.links import ThreadLink, fix_links, resolve_threads
from seed.llm import MODEL
from seed.mentions import name_mentions
from seed.model import Bait, Bible, Design, Fact, SeedMessage, load_yaml, load_yaml_list

_FACTS = TypeAdapter(list[Fact])
_BAIT = TypeAdapter(list[Bait])
_DESIGNS = TypeAdapter(list[Design])


class PackageTampered(ValueError):  # noqa: N818 — what a reader sees when a download is corrupt
    """A member's sha256 doesn't match the manifest."""


@dataclass
class Package:
    manifest: dict
    bible: Bible
    facts: list[Fact]
    bait: list[Bait]
    messages: list[SeedMessage]
    designs: list[Design] = field(default_factory=list)


def _sha(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


# The story's public addresses are real domains other people own (collabhub.app, .dev, .io,
# a GitHub user called collabhub), so every one moves to the reserved `.example` (RFC 2606).
# Cluster and code names (.svc, .internal, .local, .localhost, module paths) stay.
_GITHUB = re.compile(r"github\.com/collabhub/")
_DOMAIN = re.compile(
    r"(?<![\w.-])((?:[a-z0-9-]+\.)*)collabhub\.(?:slack\.com|app|chat|dev|io|slack)(?![\w-])(?!\.[a-z])",
    re.IGNORECASE,
)


def rewrite_links(text: str) -> str:
    return _DOMAIN.sub(
        r"\1collabhub.example", _GITHUB.sub("git.collabhub.example/collabhub/", text)
    )


def locate_facts(facts: list[Fact], scenes, messages: list[SeedMessage]) -> list[Fact]:
    """Each fact with `stated_in`: its scene's channel, the scene's first message, and who spoke."""
    by_scene: dict[str, list[SeedMessage]] = {}
    for m in sorted(messages, key=lambda m: m.id):
        by_scene.setdefault(m.scene, []).append(m)
    scene_of = {fid: sc for sc in scenes for fid in sc.facts}
    located = []
    for fact in facts:
        said = by_scene.get(scene_of[fact.id].id, []) if fact.id in scene_of else []
        where = (
            {
                "channel": said[0].channel,
                "thread": str(said[0].id),
                "by": list(dict.fromkeys(m.author for m in said)),
            }
            if said
            else None
        )
        located.append(fact.model_copy(update={"stated_in": where}))
    return located


def package(
    out: Path,
    version: int,
    bible: Bible,
    facts: list[Fact],
    bait: list[Bait],
    messages: list[SeedMessage],
    style: dict | None = None,
    designs: list[Design] | None = None,
    threads: dict[str, uuid.UUID] | None = None,
) -> Path:
    designs = designs or []
    threads = threads or {}
    messages = [
        name_mentions(
            m.model_copy(update={"body": rewrite_links(fix_links(m.body, threads))}), bible
        )
        for m in messages
    ]
    # Shares are hand-written, @handles included, so they skip the generated text's rewrites.
    messages += [msg for d in designs for msg in share_messages(d)]
    facts = [
        f.model_copy(
            update={
                "statement": rewrite_links(f.statement),
                "questions": [rewrite_links(q) for q in f.questions],
            }
        )
        for f in facts
    ]
    members = {
        "bible.json": bible.model_dump_json(indent=2).encode(),
        "facts.json": _FACTS.dump_json(facts, indent=2),
        "bait.json": _BAIT.dump_json(bait, indent=2),
        "messages.jsonl": "".join(m.model_dump_json() + "\n" for m in messages).encode(),
        "designs.json": _DESIGNS.dump_json(designs, indent=2),
    }
    manifest = {
        "version": version,
        "generatedAt": datetime.now(UTC).isoformat(timespec="seconds"),
        "model": MODEL,
        "counts": {
            "people": len(bible.people),
            "channels": len(bible.channels),
            "facts": len(facts),
            "bait": len(bait),
            "messages": len(messages),
            "designs": len(designs),
        },
        "style": style or {},
        "sha256": {name: _sha(data) for name, data in members.items()},
    }
    members["manifest.json"] = json.dumps(manifest, indent=2).encode()
    out.mkdir(parents=True, exist_ok=True)
    return _archive(out / f"seed-v{version}.tar.gz", members)


def _archive(path: Path, members: dict[str, bytes]) -> Path:
    """A .tar.gz of `members` and its `.sha256`, the same bytes for the same members:
    no timestamps or owners in the tar entries or the gzip header."""
    buffer = io.BytesIO()
    with (
        gzip.GzipFile(fileobj=buffer, mode="wb", mtime=0) as gz,
        tarfile.open(fileobj=gz, mode="w") as tar,
    ):
        for name, data in members.items():
            info = tarfile.TarInfo(name)
            info.size = len(data)
            tar.addfile(info, io.BytesIO(data))
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(buffer.getvalue())
    (path.parent / f"{path.name}.sha256").write_text(
        f"{_sha(path.read_bytes())}  {path.name}\n", encoding="utf-8"
    )
    return path


#: Read from the repo, not the story asset: the generator and the validator both need it.
_IN_REPO = {"style.yaml"}


def package_story(story: Path, out: Path, version: int) -> Path:
    """`seed-v<N>-story.tar.gz`: the reviewed story files the messages were generated from —
    the cast, the answer key, the bait, the scenes, the designs and the thread links. A
    release asset like the messages, never committed; unpack it into `tools/seed/story/`
    to regenerate."""
    files = sorted(f for f in story.glob("*.yaml") if f.name not in _IN_REPO)
    return _archive(out / f"seed-v{version}-story.tar.gz", {f.name: f.read_bytes() for f in files})


def read_package(path: Path) -> Package:
    with tarfile.open(path, "r:gz") as tar:
        data = {m.name: tar.extractfile(m).read() for m in tar.getmembers() if m.isfile()}
    manifest = json.loads(data["manifest.json"])
    for name, expected in manifest["sha256"].items():
        if _sha(data.get(name, b"")) != expected:
            raise PackageTampered(f"{name} does not match the manifest's sha256")
    return Package(
        manifest=manifest,
        bible=Bible.model_validate_json(data["bible.json"]),
        facts=_FACTS.validate_json(data["facts.json"]),
        bait=_BAIT.validate_json(data["bait.json"]),
        messages=[
            SeedMessage.model_validate_json(line)
            for line in data["messages.jsonl"].splitlines()
            if line
        ],
        designs=_DESIGNS.validate_json(data["designs.json"]) if "designs.json" in data else [],
    )


def _configure(parser) -> None:
    parser.add_argument("--version", type=int, required=True)
    parser.add_argument("--story", type=Path, default=Path("tools/seed/story"))
    parser.add_argument("--messages", type=Path, default=Path("build/seed/messages.jsonl"))
    parser.add_argument("--out", type=Path, default=Path("build/seed"))


@command("package", "stage 6: build seed-v<N>.tar.gz and its sha256")(_configure)
def run(args) -> int:
    messages = [
        SeedMessage.model_validate_json(line)
        for line in args.messages.read_text(encoding="utf-8").splitlines()
        if line
    ]
    from seed.model import Scene
    from seed.style import load_style, measure
    from seed.validate import validate

    bible = load_yaml(args.story / "bible.yaml", Bible)
    facts = load_yaml_list(args.story / "facts.yaml", Fact)
    bait = load_yaml_list(args.story / "bait.yaml", Bait)
    problems = validate(
        bible,
        facts,
        bait,
        load_yaml_list(args.story / "scenes.yaml", Scene),
        messages,
        load_style(),
        forbidden_names=set(),
        style_check=False,  # measured and recorded in the manifest instead (author's ruling, 1 Dec)
    )
    if problems:
        print(f"refusing to package: {len(problems)} validation problems; run `seed validate`")  # noqa: T201
        return 1
    scenes = load_yaml_list(args.story / "scenes.yaml", Scene)
    designs = load_yaml_list(args.story / "designs.yaml", Design)
    check_designs(designs, bible)
    threads = resolve_threads(
        load_yaml_list(args.story / "thread_links.yaml", ThreadLink), messages
    )
    path = package(
        args.out,
        args.version,
        bible,
        locate_facts(facts, scenes, messages),
        bait,
        messages,
        style=measure(messages).model_dump(),
        designs=designs,
        threads=threads,
    )
    story = package_story(args.story, args.out, args.version)
    for built in (path, story):
        print(f"{built} ({built.stat().st_size // 1024} KB)")  # noqa: T201
    return 0
