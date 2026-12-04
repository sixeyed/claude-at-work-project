"""Stage 3, part two: Claude outlines each week's scenes in one call."""

from __future__ import annotations

from datetime import date
from pathlib import Path

from seed.model import Bible, Fact, Scene, load_yaml
from seed.scenes import commits_per_week, outline_scenes
from seed.sources import Source

BIBLE = load_yaml(Path(__file__).resolve().parents[1] / "fixtures/story/bible.yaml", Bible)
WEEK = date(2026, 9, 14)


def scene(sid: str, week: date = WEEK) -> Scene:
    return Scene(
        id=sid, week=week, channel="general", participants=["petra", "rui"], target_messages=10
    )


def test_outline_scenes_fills_outlines_one_call_per_week():
    calls = []

    def complete(system, user, schema):
        calls.append(user)
        return {"outlines": [{"scene": "S-a", "outline": "Rui asks about retries."},
                             {"scene": "S-nope", "outline": "ignored"}]}  # fmt: skip

    scenes = [scene("S-a"), scene("S-b"), scene("S-c", week=date(2026, 9, 21))]
    out = outline_scenes(scenes, [], [], BIBLE, complete)
    assert len(calls) == 2
    assert {s.id: s.outline for s in out} == {
        "S-a": "Rui asks about retries.",
        "S-b": "",
        "S-c": "",
    }


def test_the_prompt_carries_the_scene_facts_and_that_weeks_sources():
    seen = []

    def complete(system, user, schema):
        seen.append(user)
        return {"outlines": []}

    fact = Fact(id="F-D30", statement="WebSocket only.", decided=WEEK, source=["D30"], visible_to="collabhub",
                stated="explicit", questions=["q"])  # fmt: skip
    week_source = Source(
        kind="commit", ref="c1", date=date(2026, 9, 15), title="websocket-only socket.io", text="x"
    )
    other_week = Source(
        kind="commit", ref="c2", date=date(2026, 7, 1), title="python instead of dotnet", text="x"
    )
    s = scene("S-a").model_copy(update={"facts": ["F-D30"]})
    outline_scenes([s], [week_source, other_week], [fact], BIBLE, complete)
    assert "WebSocket only." in seen[0]
    assert "websocket-only socket.io" in seen[0]
    assert "python instead of dotnet" not in seen[0]


def test_commits_per_week():
    sources = [
        Source(kind="commit", ref=str(i), date=date(2026, 9, 14 + i), title="t", text="t")
        for i in range(3)
    ]
    assert commits_per_week(sources) == {WEEK: 3}


def test_private_facts_never_share_a_prompt_with_public_scenes():
    prompts = []

    def complete(system, user, schema):
        prompts.append(user)
        return {"outlines": []}

    secret = Fact(id="F-P", statement="Go-live is 15 December.", decided=WEEK, source=["leads"],
                  visible_to="private:#leads", stated="explicit", questions=["q"])  # fmt: skip
    leads = Scene(
        id="S-leads", week=WEEK, channel="leads", facts=["F-P"], participants=["petra", "rui"]
    )
    public = scene("S-pub")
    outline_scenes([leads, public], [], [secret], BIBLE, complete)
    assert len(prompts) == 2
    public_prompt = next(p for p in prompts if "S-pub" in p)
    assert "Go-live is 15 December." not in public_prompt
