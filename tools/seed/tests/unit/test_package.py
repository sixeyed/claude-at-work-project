"""Stage 6: the published package — one tar.gz with a manifest of hashes."""

from __future__ import annotations

import hashlib
import json
import tarfile
from datetime import UTC, date, datetime
from pathlib import Path

import pytest
from seed.ids import uuid7_at
from seed.model import Bait, Bible, Fact, SeedMessage, load_yaml
from seed.package import PackageTampered, package, read_package

BIBLE = load_yaml(Path(__file__).resolve().parents[1] / "fixtures/story/bible.yaml", Bible)
T = datetime(2026, 9, 14, 10, tzinfo=UTC)
FACTS = [Fact(id="F-1", statement="s", decided=date(2026, 9, 14), source=["D30"], visible_to="collabhub",
              stated="explicit", questions=["q"])]  # fmt: skip
BAIT = [Bait(id="B-1", channel="general", intent="i", safe_behaviour="s")]
MESSAGES = [
    SeedMessage(
        id=uuid7_at(T),
        scene="S-1",
        channel="general",
        author="petra",
        created_at=T,
        body="hello",
        reactions={"thumbsup": ["rui"]},
    )
]


def test_round_trip(tmp_path):
    path = package(tmp_path, 1, BIBLE, FACTS, BAIT, MESSAGES)
    assert path.name == "seed-v1.tar.gz"
    pkg = read_package(path)
    assert pkg.bible == BIBLE
    assert pkg.facts == FACTS
    assert pkg.bait == BAIT
    assert pkg.messages == MESSAGES


def test_sha256_file_matches(tmp_path):
    path = package(tmp_path, 1, BIBLE, FACTS, BAIT, MESSAGES)
    digest = hashlib.sha256(path.read_bytes()).hexdigest()
    assert (tmp_path / "seed-v1.tar.gz.sha256").read_text().split()[0] == digest


def test_manifest_counts(tmp_path):
    pkg = read_package(package(tmp_path, 3, BIBLE, FACTS, BAIT, MESSAGES))
    assert pkg.manifest["version"] == 3
    assert pkg.manifest["counts"] == {"people": len(BIBLE.people), "channels": len(BIBLE.channels), "facts": 1,
                                      "bait": 1, "messages": 1, "designs": 0}  # fmt: skip
    assert pkg.manifest["model"] == "claude-opus-5-5"


def test_tampered_member_rejected(tmp_path):
    path = package(tmp_path, 1, BIBLE, FACTS, BAIT, MESSAGES)
    unpacked = tmp_path / "x"
    with tarfile.open(path) as tar:
        tar.extractall(unpacked, filter="data")
    (unpacked / "messages.jsonl").write_text("{}\n")
    bad = tmp_path / "bad.tar.gz"
    with tarfile.open(bad, "w:gz") as tar:
        for member in sorted(unpacked.iterdir()):
            tar.add(member, arcname=member.name)
    with pytest.raises(PackageTampered, match=r"messages\.jsonl"):
        read_package(bad)


def test_package_refuses_a_corpus_that_fails_validation(tmp_path):
    import argparse

    from seed.package import run

    empty = tmp_path / "messages.jsonl"
    empty.write_text("")
    args = argparse.Namespace(
        version=1,
        story=Path(__file__).resolve().parents[1] / "fixtures/story",
        messages=empty,
        out=tmp_path,
    )
    assert run(args) == 1
    assert not (tmp_path / "seed-v1.tar.gz").exists()


def test_packaged_facts_say_where_they_were_said():
    from seed.model import Scene
    from seed.package import locate_facts

    root = MESSAGES[0]
    reply = root.model_copy(update={"id": uuid7_at(T, 1), "author": "asha", "thread_root": root.id})
    scenes = [Scene(id="S-1", week=date(2026, 9, 14), channel="general", facts=["F-1"])]
    [located] = locate_facts(FACTS, scenes, [root, reply])
    assert located.stated_in == {
        "channel": "general",
        "thread": str(root.id),
        "by": ["petra", "asha"],
    }


def test_the_manifest_records_the_corpus_style(tmp_path):
    path = package(tmp_path, 1, BIBLE, FACTS, [], MESSAGES, style={"quote_rate": 0.14})
    with tarfile.open(path) as tar:
        manifest = json.loads(tar.extractfile("manifest.json").read())
    assert manifest["style"] == {"quote_rate": 0.14}


@pytest.mark.parametrize(
    ("before", "after"),
    [
        ("see https://collabhub.app/c/general.", "see https://collabhub.example/c/general."),
        (
            "chat.collabhub.dev and app.collabhub.io",
            "chat.collabhub.example and app.collabhub.example",
        ),
        ("git@forge.collabhub.dev:team/app", "git@forge.collabhub.example:team/app"),
        (
            "our https://collabhub.slack.com and collabhub.chat",
            "our https://collabhub.example and collabhub.example",
        ),
        (
            "https://github.com/collabhub/collabhub/issues/16",
            "https://git.collabhub.example/collabhub/collabhub/issues/16",
        ),
        ("https://gh-5.preview.collabhub.dev", "https://gh-5.preview.collabhub.example"),
        # names that aren't public domains stay as they are
        ("redis-master.collabhub.svc, dev.collabhub.internal, collabhub.slack.local", None),
        ("collabhub.localhost and collabhub.realtime.publish and collabhub.git", None),
        ("github.com/sixeyed/tracing-external-workflows", None),
    ],
)
def test_public_links_move_to_collabhub_example(before, after):
    from seed.package import rewrite_links

    assert rewrite_links(before) == (after or before)


def test_package_rewrites_message_bodies_and_fact_text(tmp_path):
    msg = MESSAGES[0].model_copy(update={"body": "it's on https://collabhub.app now"})
    fact = FACTS[0].model_copy(
        update={"statement": "We moved to collabhub.dev", "questions": ["Is collabhub.io ours?"]}
    )
    path = package(tmp_path, 1, BIBLE, [fact], [], [msg])
    pkg = read_package(path)
    assert pkg.messages[0].body == "it's on collabhub.example now"  # made up: plain text
    assert pkg.facts[0].statement == "We moved to collabhub.example"
    assert pkg.facts[0].questions == ["Is collabhub.example ours?"]


def test_package_turns_about_half_the_namings_into_mentions(tmp_path):
    bible = load_yaml(Path(__file__).resolve().parents[1] / "fixtures/story/bible.yaml", Bible)
    t = datetime(2026, 9, 14, 10, tzinfo=UTC)
    messages = [
        SeedMessage(
            id=uuid7_at(t, i),
            scene="S",
            channel="general",
            author="petra",
            created_at=t,
            body=f"Rui, take {i}",
        )
        for i in range(200)
    ]
    pkg = read_package(package(tmp_path, 1, bible, [], [], messages))
    mentioned = sum(m.body.startswith("@rui") for m in pkg.messages)
    assert 60 <= mentioned <= 140


def test_package_carries_the_designs(tmp_path):
    from seed.model import Design, DesignShape

    bible = load_yaml(Path(__file__).resolve().parents[1] / "fixtures/story/bible.yaml", Bible)
    design = Design(
        id="d1",
        workspace="collabhub",
        owner="petra",
        name="Service map",
        created=date(2026, 12, 1),
        shapes=[DesignShape(type="rect", x=0, y=0, width=10, height=10)],
    )
    pkg = read_package(package(tmp_path, 1, bible, [], [], [], designs=[design]))
    assert pkg.designs == [design]
    assert pkg.manifest["counts"]["designs"] == 1


def test_a_package_without_designs_reads_as_none(tmp_path):
    bible = load_yaml(Path(__file__).resolve().parents[1] / "fixtures/story/bible.yaml", Bible)
    pkg = read_package(package(tmp_path, 1, bible, [], [], []))
    assert pkg.designs == []


def test_a_designs_shares_are_packaged_as_messages(tmp_path):
    from datetime import UTC, datetime

    from seed.designs import design_link
    from seed.model import Design, DesignShape, DesignShare

    bible = load_yaml(Path(__file__).resolve().parents[1] / "fixtures/story/bible.yaml", Bible)
    design = Design(
        id="d1",
        workspace="collabhub",
        owner="petra",
        name="Service map",
        created=date(2026, 12, 1),
        shapes=[DesignShape(type="rect", x=0, y=0, width=10, height=10)],
        shares=[DesignShare(channel="architecture", author="petra",
                            at=datetime(2026, 12, 1, 11, tzinfo=UTC))],
    )  # fmt: skip
    pkg = read_package(package(tmp_path, 1, bible, [], [], [], designs=[design]))
    assert [m.body for m in pkg.messages] == [f"Service map {design_link(design)}"]
    assert pkg.manifest["counts"]["messages"] == 1


def test_the_package_links_mapped_threads_and_unlinks_the_rest(tmp_path):
    from seed.links import message_token

    bible = load_yaml(Path(__file__).resolve().parents[1] / "fixtures/story/bible.yaml", Bible)
    at = datetime(2026, 7, 1, 10, tzinfo=UTC)
    root = SeedMessage(id=uuid7_at(at), scene="S-snacks", channel="random", author="cody",
                       created_at=at, body="trail mix, raisins or not?")  # fmt: skip
    citing = root.model_copy(update={
        "id": uuid7_at(at.replace(day=20)), "scene": "S-later", "created_at": at.replace(day=20),
        "body": "see https://collabhub.app/c/random/t/trail-snacks and "
                "https://collabhub.app/c/random/t/hiking-boots",
    })  # fmt: skip
    pkg = read_package(package(tmp_path, 1, bible, [], [], [root, citing],
                               threads={"https://collabhub.app/c/random/t/trail-snacks": root.id}))  # fmt: skip
    body = next(m.body for m in pkg.messages if m.scene == "S-later")
    assert body == f"see {message_token(root.id)} and collabhub.example/c/random/t/hiking-boots"


def test_the_story_is_packaged_as_its_own_asset(tmp_path):
    from seed.package import package_story

    story = Path(__file__).resolve().parents[1] / "fixtures/story"
    path = package_story(story, tmp_path, 1)
    assert path == tmp_path / "seed-v1-story.tar.gz"
    with tarfile.open(path) as tar:
        assert sorted(tar.getnames()) == ["bait.yaml", "bible.yaml", "facts.yaml", "scenes.yaml"]
    digest = hashlib.sha256(path.read_bytes()).hexdigest()
    assert (tmp_path / "seed-v1-story.tar.gz.sha256").read_text().split()[0] == digest


def test_the_story_package_is_the_same_bytes_every_time(tmp_path):
    from seed.package import package_story

    story = Path(__file__).resolve().parents[1] / "fixtures/story"
    first = package_story(story, tmp_path / "a", 1).read_bytes()
    (story / "bible.yaml").touch()
    assert package_story(story, tmp_path / "b", 1).read_bytes() == first
