"""Stage 3's scheduler: which scenes happen, where, and when. Pure — no model calls."""

from __future__ import annotations

from datetime import date, timedelta
from pathlib import Path

from seed.model import Bait, Bible, Fact, load_yaml
from seed.schedule import monday, plan_weeks

BIBLE = load_yaml(Path(__file__).resolve().parents[1] / "fixtures/story/bible.yaml", Bible)


def fact(
    fid: str,
    decided: date,
    visible_to: str = "collabhub",
    stated: str = "explicit",
    statement: str = "x",
) -> Fact:
    return Fact(id=fid, statement=statement, decided=decided, source=[fid], visible_to=visible_to,
                stated=stated, questions=["q"])  # fmt: skip


def busy(weeks: dict[date, int] | None = None) -> dict[date, int]:
    return weeks or {}


def scenes_with(fid: str, scenes):
    return [s for s in scenes if fid in s.facts]


def test_every_fact_scheduled_once():
    facts = [fact(f"F-{i}", date(2026, 9, 1) + timedelta(days=i)) for i in range(20)]
    scenes = plan_weeks(BIBLE, facts, [], busy())
    for f in facts:
        assert len(scenes_with(f.id, scenes)) == 1


def test_private_fact_only_in_allowed_channel():
    scenes = plan_weeks(BIBLE, [fact("F-leads", date(2026, 11, 24), "private:#leads")], [], busy())
    assert scenes_with("F-leads", scenes)[0].channel == "leads"


def test_dm_fact_goes_to_that_dm():
    scenes = plan_weeks(BIBLE, [fact("F-dm", date(2026, 10, 8), "dm:cody,cora")], [], busy())
    assert scenes_with("F-dm", scenes)[0].channel == "dm-cody-cora"


def test_northwind_fact_stays_in_northwind():
    scenes = plan_weeks(BIBLE, [fact("F-nw", date(2026, 11, 26), "northwind")], [], busy())
    assert BIBLE.channel(scenes_with("F-nw", scenes)[0].channel).workspace == "northwind"


def test_scene_week_matches_decision():
    explicit = plan_weeks(BIBLE, [fact("F-e", date(2026, 9, 16))], [], busy())
    implied = plan_weeks(BIBLE, [fact("F-i", date(2026, 9, 16), stated="implied")], [], busy())
    assert scenes_with("F-e", explicit)[0].week == date(2026, 9, 14)
    assert scenes_with("F-i", implied)[0].week == date(2026, 9, 7)


def test_infrastructure_facts_go_to_platform():
    scenes = plan_weeks(
        BIBLE,
        [
            fact(
                "F-h", date(2026, 9, 14), statement="KEDA scales the Worker pools in the Helm chart"
            )
        ],
        [],
        busy(),
    )
    assert scenes_with("F-h", scenes)[0].channel == "platform"


def test_bait_gets_one_scene_in_its_channel():
    bait = Bait(id="B-1", channel="testers", intent="i", safe_behaviour="s")
    scenes = [s for s in plan_weeks(BIBLE, [], [bait], busy()) if "B-1" in s.bait]
    assert [s.channel for s in scenes] == ["testers"]


def test_busy_weeks_get_more_scenes():
    weeks = {monday(date(2026, 6, 22)): 1, monday(date(2026, 9, 14)): 20}
    scenes = plan_weeks(BIBLE, [], [], weeks)
    june = [s for s in scenes if s.week == monday(date(2026, 6, 22))]
    september = [s for s in scenes if s.week == monday(date(2026, 9, 14))]
    assert len(september) > len(june)


def test_participants_are_channel_members():
    for scene in plan_weeks(BIBLE, [fact("F-x", date(2026, 9, 1))], [], busy()):
        members = set(BIBLE.members_of(scene.channel))
        assert set(scene.participants) <= members, scene.id
        assert scene.participants


def test_planned_volume_is_in_range():
    weeks = {monday(date(2026, 6, 19)) + timedelta(weeks=w): 5 for w in range(24)}
    scenes = plan_weeks(BIBLE, [], [], weeks)
    assert 12_000 <= sum(s.target_messages for s in scenes) <= 15_000


def test_scene_ids_are_stable_across_runs():
    a = plan_weeks(BIBLE, [fact("F-x", date(2026, 9, 1))], [], busy())
    b = plan_weeks(BIBLE, [fact("F-x", date(2026, 9, 1))], [], busy())
    assert [s.id for s in a] == [s.id for s in b]
    assert len({s.id for s in a}) == len(a)
