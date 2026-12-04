"""Stage 2: the answer key — facts from the register and ADRs, enriched by Claude."""

from __future__ import annotations

import re
from datetime import date
from types import SimpleNamespace

import pytest
from seed.facts import merge_facts, propose_facts
from seed.llm import GenerationRefused, parse_response
from seed.model import Bible, Channel, Fact, Person, Workspace
from seed.sources import Source

BIBLE = Bible(
    people=[
        Person(
            id="asha", name="Asha", role="po", voice="v", workspaces=["collabhub"], timezone="UTC"
        )
    ],
    workspaces=[Workspace(id="collabhub", name="CollabHub")],
    channels=[
        Channel(id="general", workspace="collabhub", name="general", kind="public", members="all")
    ],
    start=date(2026, 6, 19),
    end=date(2026, 12, 31),
)


def decision(ref: str, day: date | None, title: str = "A question") -> Source:
    decided = f"🟢 **Decided ({day}):** Yes, do it." if day else "🔴 Open"
    return Source(
        kind="decision", ref=ref, date=day, title=title, text=f"| {ref} | {title} | {decided} | x |"
    )


def nothing(system: str, user: str, schema: dict) -> dict:
    return {"facts": []}


def test_every_dated_decision_becomes_a_fact():
    facts = propose_facts(
        [decision("D30", date(2026, 9, 14)), decision("D11", None)], BIBLE, nothing
    )
    assert [f.id for f in facts] == ["F-D30"]
    assert facts[0].decided == date(2026, 9, 14)
    assert facts[0].visible_to == "collabhub"
    assert "Yes, do it." in facts[0].statement


def test_adr_becomes_a_fact_dated_by_its_filename():
    adr = Source(
        kind="adr",
        ref="260914-websocket-only-socket-io",
        date=date(2026, 9, 14),
        title="WebSocket only",
        text="x",
    )
    facts = propose_facts([adr], BIBLE, nothing)
    assert [(f.id, f.decided) for f in facts] == [
        ("F-260914-websocket-only-socket-io", date(2026, 9, 14))
    ]


def test_explicit_share_is_one_in_six():
    sources = [decision(f"D{i}", date(2026, 9, 1)) for i in range(600)]
    explicit = sum(f.stated == "explicit" for f in propose_facts(sources, BIBLE, nothing))
    assert 80 <= explicit <= 120


def test_claude_adds_facts_from_other_sources():
    def one_more(system: str, user: str, schema: dict) -> dict:
        return {"facts": [{"ref": "gh-12", "statement": "Designs list newest first.", "decided": "2026-11-30",
                           "questions": ["How is the Designs list ordered?"]}]}  # fmt: skip

    issue = Source(kind="issue", ref="gh-12", date=date(2026, 11, 30), title="Designs", text="body")
    facts = propose_facts([issue], BIBLE, one_more)
    assert [(f.id, f.statement) for f in facts] == [("F-gh-12-1", "Designs list newest first.")]


def test_merge_keeps_hand_edits():
    mine = Fact(id="F-D30", statement="edited by hand", decided=date(2026, 9, 14), source=["D30"],
                visible_to="collabhub", stated="explicit", questions=["q"])  # fmt: skip
    regenerated = mine.model_copy(update={"statement": "regenerated"})
    proposed = [regenerated, regenerated.model_copy(update={"id": "F-D31"})]
    merged = merge_facts([mine], proposed)
    assert [(f.id, f.statement) for f in merged] == [
        ("F-D30", "edited by hand"),
        ("F-D31", "regenerated"),
    ]


def test_refusal_raises():
    refused = SimpleNamespace(
        stop_reason="refusal", content=[], stop_details=SimpleNamespace(category="cyber")
    )
    with pytest.raises(GenerationRefused):
        parse_response(refused)


def test_max_tokens_raises():
    cut = SimpleNamespace(
        stop_reason="max_tokens", content=[SimpleNamespace(type="text", text='{"facts": [')]
    )
    with pytest.raises(GenerationRefused, match="max_tokens"):
        parse_response(cut)


def test_parse_response_reads_the_json_text_block():
    ok = SimpleNamespace(stop_reason="end_turn", content=[SimpleNamespace(type="thinking", thinking=""),
                                                         SimpleNamespace(type="text", text='{"facts": []}')])  # fmt: skip
    assert parse_response(ok) == {"facts": []}


@pytest.mark.parametrize(
    "ref",
    [
        "Merge pull request 'feature/issue-5' (#2) from feature/issue-1",
        "ch01/conversations/architecture-session.md",
        'One "⋯" menu for message actions, at every width (gh-8) (#13',
    ],
)
def test_a_fact_id_is_safe_as_a_file_name_whatever_its_source_ref(ref):
    def one(system: str, user: str, schema: dict) -> dict:
        return {
            "facts": [{"ref": ref, "statement": "s", "decided": "2026-11-30", "questions": ["q"]}]
        }

    issue = Source(kind="commit", ref=ref, date=date(2026, 11, 30), title="t", text="body")
    (fact,) = propose_facts([issue], BIBLE, one)
    assert re.fullmatch(r"F-[a-z0-9-]{1,60}-1", fact.id), fact.id
    assert fact.source == [ref]
