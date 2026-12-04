"""Stage 5: the generated corpus is checked against the answer key, the bible and the style."""

from __future__ import annotations

from datetime import UTC, date, datetime, timedelta
from pathlib import Path

import pytest
from seed.ids import uuid7_at
from seed.model import Bible, Fact, Scene, SeedMessage, load_yaml
from seed.style import load_style
from seed.validate import validate

BIBLE = load_yaml(Path(__file__).resolve().parents[1] / "fixtures/story/bible.yaml", Bible)
T = datetime(2026, 9, 14, 10, tzinfo=UTC)
WORDS = ["short", "a slightly longer message with a few more words in it to vary things", "ok"]


def fact(fid: str, visible_to: str = "collabhub") -> Fact:
    return Fact(id=fid, statement="WebSocket only.", decided=date(2026, 9, 14), source=["D30"],
                visible_to=visible_to, stated="implied", questions=["q"])  # fmt: skip


def corpus(channel: str = "general", authors=("petra", "rui"), facts=("F-1",), n: int = 40):
    scene = Scene(
        id="S-1",
        week=date(2026, 9, 14),
        channel=channel,
        facts=list(facts),
        participants=list(authors),
    )
    msgs = [
        SeedMessage(
            id=uuid7_at(T + timedelta(minutes=i)),
            scene="S-1",
            channel=channel,
            author=authors[i % len(authors)],
            created_at=T + timedelta(minutes=i),
            body=WORDS[i % 3],
        )
        for i in range(n)
    ]
    return [scene], msgs


def run(scenes, msgs, facts=None, forbidden=frozenset()):
    return validate(BIBLE, facts if facts is not None else [fact("F-1")], [], scenes, msgs, load_style(),
                    forbidden_names=set(forbidden), count_range=None, style_check=False)  # fmt: skip


def test_clean_corpus_passes():
    assert run(*corpus()) == []


def test_missing_fact_fails():
    scenes, msgs = corpus(facts=())
    problems = run(scenes, msgs)
    assert any("F-1" in p and "no scene" in p for p in problems)


def test_fact_scene_with_no_messages_fails():
    scenes, _ = corpus()
    assert any("F-1" in p for p in run(scenes, []))


def test_private_fact_in_public_channel_fails():
    scenes, msgs = corpus(channel="general")
    problems = run(scenes, msgs, facts=[fact("F-1", "private:#leads")])
    assert any("F-1" in p and "general" in p for p in problems)


def test_non_member_author_fails():
    scenes, msgs = corpus(channel="leads", authors=("petra", "cody"))
    assert any("cody" in p and "leads" in p for p in run(scenes, msgs))


def test_forbidden_name_fails():
    scenes, msgs = corpus()
    msgs[3] = msgs[3].model_copy(update={"body": "as Zorblax said in the forum"})
    assert any("Zorblax" in p for p in run(scenes, msgs, forbidden={"zorblax"}))


def test_mention_of_someone_outside_the_cast_fails():
    scenes, msgs = corpus()
    msgs[5] = msgs[5].model_copy(update={"body": "@mallory can you look?"})
    assert any("@mallory" in p for p in run(scenes, msgs))


def test_count_out_of_range_fails():
    scenes, msgs = corpus()
    problems = validate(BIBLE, [fact("F-1")], [], scenes, msgs, load_style(), forbidden_names=set(),
                        count_range=(12_000, 15_000), style_check=False)  # fmt: skip
    assert any("12000" in p for p in problems)


def test_unknown_reaction_emoji_fails():
    scenes, msgs = corpus()
    msgs[2] = msgs[2].model_copy(update={"reactions": {"👍": ["rui"]}})
    assert any("👍" in p for p in run(scenes, msgs))


def test_implied_facts_are_judged_too():
    prompts = []

    def judge(system, user, schema):
        prompts.append(system + user)
        return {"states_it": False}

    scenes, msgs = corpus()
    problems = validate(BIBLE, [fact("F-1")], [], scenes, msgs, load_style(), forbidden_names=set(),
                        count_range=None, style_check=False, judge=judge)  # fmt: skip
    assert any("F-1" in p for p in problems)
    assert "argue" in prompts[0].lower()


def test_a_forbidden_name_that_is_an_english_word_is_dropped():
    from seed.validate import usable_forbidden

    assert usable_forbidden({"zorblax", "page", "User", "brown"}, {"page", "user", "brown"}) == {
        "zorblax"
    }


@pytest.mark.parametrize(
    "body",
    [
        "bumped `@tiptap/core` to 3.0",
        "```css\n@import 'tailwindcss';\n@theme { }\n```",
        "@here the deploy is out",
        "#415 @tiptap/* 2.14 → 3.0",
    ],
)
def test_code_packages_and_here_are_not_mentions(body):
    scenes, msgs = corpus()
    msgs[5] = msgs[5].model_copy(update={"body": body})
    assert not any("mentions" in p for p in run(scenes, msgs))


@pytest.mark.parametrize(
    "body", ["@mentions now notify you", "rerun @presence on that sha", "who gets @mentioned?"]
)
def test_feature_words_and_test_tags_are_not_people(body):
    scenes, msgs = corpus()
    msgs[5] = msgs[5].model_copy(update={"body": body})
    assert not any("mentions @" in p for p in run(scenes, msgs))


def test_package_counts_up_to_18k_and_leaves_style_to_the_manifest():
    from seed.validate import COUNT_RANGE

    assert COUNT_RANGE == (12000, 18000)
