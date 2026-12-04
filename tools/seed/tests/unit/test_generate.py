"""Stage 4: one Batch request per scene, resumable, and the results turned into messages."""

# S311 waived: a seeded Random picks chat timing and is reproducible on purpose; nothing here is a secret.
# ruff: noqa: S311

from __future__ import annotations

import json
from datetime import date
from pathlib import Path
from random import Random
from types import SimpleNamespace

import pytest
from seed.generate import SceneGap, build_request, collect, submit, to_messages
from seed.model import Bible, Scene, load_yaml
from seed.style import load_style

BIBLE = load_yaml(Path(__file__).resolve().parents[1] / "fixtures/story/bible.yaml", Bible)
PEOPLE = {p.id: p for p in BIBLE.people}


def scene(sid: str = "S-1", thread: bool = True) -> Scene:
    return Scene(id=sid, week=date(2026, 9, 14), channel="architecture", participants=["petra", "rui", "asha"],
                 thread=thread, target_messages=4, outline="Rui doubts long-polling.")  # fmt: skip


class FakeBatches:
    def __init__(self):
        self.created = []

    def create(self, requests):
        self.created.append(requests)
        return SimpleNamespace(id="msgbatch_1")


def fake_client():
    return SimpleNamespace(messages=SimpleNamespace(batches=FakeBatches()))


def test_build_request_is_keyed_by_scene_and_names_the_participants():
    req = build_request(scene(), BIBLE, {}, {}, load_style(), [])
    assert req["custom_id"] == "S-1"
    prompt = req["params"]["messages"][0]["content"]
    assert "Rui Costa" in prompt
    assert "Rui doubts long-polling." in prompt
    assert req["params"]["model"] == "claude-opus-5-5"
    assert req["params"]["output_config"]["effort"] == "medium"


def test_resume_submits_only_missing(tmp_path):
    scenes = [scene(f"S-{i}") for i in range(5)]
    for i in range(3):
        (tmp_path / f"S-{i}.json").write_text("{}")
    client = fake_client()
    batch = submit(client, scenes, tmp_path, lambda s: {"custom_id": s.id, "params": {}})
    assert batch == "msgbatch_1"
    assert [r["custom_id"] for r in client.messages.batches.created[0]] == ["S-3", "S-4"]


def test_submit_with_nothing_missing_sends_no_batch(tmp_path):
    (tmp_path / "S-1.json").write_text("{}")
    client = fake_client()
    assert submit(client, [scene("S-1")], tmp_path, lambda s: {}) is None
    assert client.messages.batches.created == []


def result(author: str, body: str, in_thread: bool = True, reactions=()):
    return {"author": author, "body": body, "in_thread": in_thread,
            "reactions": [{"emoji": e, "by": by} for e, by in reactions]}  # fmt: skip


def test_thread_replies_point_at_root():
    got = {
        "messages": [
            result("petra", "proposal"),
            result("rui", "why not just…?"),
            result("asha", "decided"),
        ]
    }
    msgs = to_messages(scene(), got, BIBLE, Random(1))
    root = msgs[0]
    assert root.thread_root is None
    assert all(m.thread_root == root.id for m in msgs[1:])
    assert [m.id for m in msgs] == sorted(m.id for m in msgs)


def test_unknown_author_rejected():
    with pytest.raises(SceneGap, match="mallory"):
        to_messages(scene(), {"messages": [result("mallory", "hi")]}, BIBLE, Random(1))


def test_reactions_only_from_channel_members():
    got = {"messages": [result("petra", "ship it", reactions=[("👍", ["rui", "ada"])])]}
    assert to_messages(scene(), got, BIBLE, Random(1))[0].reactions == {"👍": ["rui"]}


def test_collect_writes_results_and_retries_errors_once(tmp_path):
    ok = SimpleNamespace(custom_id="S-1", result=SimpleNamespace(type="succeeded", message=SimpleNamespace(
        stop_reason="end_turn", content=[SimpleNamespace(type="text", text='{"messages": []}')])))  # fmt: skip
    bad = SimpleNamespace(custom_id="S-2", result=SimpleNamespace(type="errored"))
    worse = SimpleNamespace(custom_id="S-3", result=SimpleNamespace(type="expired"))
    client = SimpleNamespace(
        messages=SimpleNamespace(batches=SimpleNamespace(results=lambda bid: [ok, bad, worse]))
    )
    retried = []

    def retry(scene_id):
        retried.append(scene_id)
        if scene_id == "S-3":
            raise RuntimeError("still failing")
        return {"messages": []}

    collect(client, "msgbatch_1", tmp_path, retry)
    assert retried == ["S-2", "S-3"]
    assert json.loads((tmp_path / "S-1.json").read_text()) == {"messages": []}
    assert json.loads((tmp_path / "S-2.json").read_text()) == {"messages": []}
    assert "gap" in json.loads((tmp_path / "S-3.json").read_text())


def test_reaction_emoji_are_messagings_shortcodes():
    from seed.generate import SCHEMA

    from messaging.reactions import REACTION_EMOJI

    emoji = SCHEMA["properties"]["messages"]["items"]["properties"]["reactions"]["items"][
        "properties"
    ]["emoji"]
    assert emoji["enum"] == list(REACTION_EMOJI)


def test_a_repeated_reactor_counts_once():
    got = {
        "messages": [result("petra", "ship it", reactions=[("thumbsup", ["rui", "rui", "cora"])])]
    }
    assert to_messages(scene(), got, BIBLE, Random(1))[0].reactions == {"thumbsup": ["rui", "cora"]}


def test_a_gap_is_resubmitted(tmp_path):
    (tmp_path / "S-1.json").write_text('{"gap": "refused"}')
    client = fake_client()
    submit(client, [scene("S-1")], tmp_path, lambda s: {"custom_id": s.id, "params": {}})
    assert [r["custom_id"] for r in client.messages.batches.created[0]] == ["S-1"]


def test_submit_refuses_while_a_batch_is_pending(tmp_path):
    from seed.generate import BatchPending

    client = fake_client()
    submit(client, [scene("S-1")], tmp_path, lambda s: {"custom_id": s.id, "params": {}})
    with pytest.raises(BatchPending, match="msgbatch_1"):
        submit(client, [scene("S-1")], tmp_path, lambda s: {"custom_id": s.id, "params": {}})


def test_collect_clears_the_pending_marker(tmp_path):
    client = fake_client()
    submit(client, [scene("S-1")], tmp_path, lambda s: {"custom_id": s.id, "params": {}})
    client.messages.batches.results = lambda bid: []
    collect(client, "msgbatch_1", tmp_path, lambda sid: {})
    assert (
        submit(client, [scene("S-1")], tmp_path, lambda s: {"custom_id": s.id, "params": {}})
        == "msgbatch_1"
    )


def test_prompt_is_the_requests_user_message():
    from seed.generate import scene_prompt

    sc = scene()
    req = build_request(sc, BIBLE, {}, {}, load_style(), [])
    assert (
        scene_prompt(sc, BIBLE, {}, {}, load_style(), []) == req["params"]["messages"][0]["content"]
    )


def test_run_scenes_writes_only_missing_and_records_gaps(tmp_path):
    from seed.generate import run_scenes

    scenes = [scene(f"S-{i}") for i in range(4)]
    (tmp_path / "S-0.json").write_text('{"messages": []}')
    (tmp_path / "S-1.json").write_text('{"gap": "refused"}')
    calls: list[str] = []

    def complete(system: str, user: str, schema: dict) -> dict:
        calls.append(user)
        if user == "S-3":
            raise RuntimeError("overloaded")
        return {
            "messages": [{"author": "petra", "body": user, "in_thread": False, "reactions": []}]
        }

    done, gaps = run_scenes(scenes, tmp_path, lambda s: s.id, complete, workers=2)
    assert sorted(calls) == [
        "S-1",
        "S-2",
        "S-3",
        "S-3",
    ]  # S-0 kept; the gap redone; a failure retried once
    assert (done, gaps) == (2, 1)
    assert json.loads((tmp_path / "S-2.json").read_text())["messages"][0]["body"] == "S-2"
    assert "gap" in json.loads((tmp_path / "S-3.json").read_text())
