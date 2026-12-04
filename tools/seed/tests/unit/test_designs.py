"""Seeded designs: the story's `designs.yaml`, its checks, and the Yjs state the loader writes."""

from __future__ import annotations

import uuid
from datetime import UTC, date, datetime
from pathlib import Path

import pytest
from pycrdt import Doc, Map
from seed.designs import (
    DESIGNS_FROM,
    ORIGIN,
    check_designs,
    design_id,
    design_link,
    design_state,
    shape_ids,
    share_messages,
)
from seed.model import (
    Bible,
    Design,
    DesignShape,
    DesignShare,
    ShareReply,
    load_yaml,
    load_yaml_list,
)

STORY = Path(__file__).resolve().parents[2] / "story"

#: The real story is a release asset (seed-vN-story.tar.gz), unpacked here only to generate.
needs_story = pytest.mark.skipif(
    not (STORY / "bible.yaml").exists(), reason="the story is not in the repo"
)
BIBLE = load_yaml(Path(__file__).resolve().parents[1] / "fixtures/story/bible.yaml", Bible)


def story_designs() -> list[Design]:
    return load_yaml_list(STORY / "designs.yaml", Design)


def a_design(**changes) -> Design:
    fields = {
        "id": "test-design",
        "workspace": "collabhub",
        "owner": "petra",
        "name": "Test",
        "created": date(2026, 12, 2),
        "shapes": [
            DesignShape(type="rect", x=10, y=20, width=100, height=50, fill="#fcc419"),
            DesignShape(type="text", x=15, y=30, width=90, height=20, text="Auth"),
        ],
    }
    return Design(**(fields | changes))


def shapes_of(state: bytes) -> dict[str, dict]:
    doc = Doc()
    doc.apply_update(state)
    return {k: dict(v) for k, v in doc.get("shapes", type=Map).items()}


@needs_story
def test_the_story_has_seven_designs():
    assert [d.name for d in story_designs()] == [
        "Service map",
        "Delivery pipeline",
        "Sidebar — Pop",
        "Phone layout",
        "Go-live checklist",
        "Cursor palette",
        "Canvas feedback",
    ]


@needs_story
def test_the_story_designs_pass_their_checks():
    check_designs(story_designs(), BIBLE)


@needs_story
def test_every_story_design_has_shapes():
    assert all(d.shapes for d in story_designs())


@needs_story
def test_the_cursor_palette_has_twelve_colours():
    palette = next(d for d in story_designs() if d.name == "Cursor palette")
    assert palette.workspace == "northwind"
    assert len({s.fill for s in palette.shapes if s.type == "ellipse"}) == 12


@needs_story
def test_no_story_design_mentions_the_confidential_client():
    for d in story_designs():
        words = [d.name, *(s.text or "" for s in d.shapes)]
        assert not any("orion" in w.lower() for w in words), d.name


def test_an_owner_outside_the_workspace_is_refused():
    with pytest.raises(ValueError, match="mira"):
        check_designs([a_design(owner="mira")], BIBLE)


def test_an_unknown_workspace_is_refused():
    with pytest.raises(ValueError, match="nowhere"):
        check_designs([a_design(workspace="nowhere")], BIBLE)


def test_a_design_from_before_designs_shipped_is_refused():
    assert date(2026, 11, 30) == DESIGNS_FROM
    with pytest.raises(ValueError, match="before"):
        check_designs([a_design(created=date(2026, 11, 29))], BIBLE)


def test_a_design_after_the_story_ends_is_refused():
    with pytest.raises(ValueError, match="after"):
        check_designs([a_design(created=date(2027, 1, 1))], BIBLE)


def test_two_designs_with_one_id_are_refused():
    with pytest.raises(ValueError, match="test-design"):
        check_designs([a_design(), a_design(name="Again")], BIBLE)


def test_a_text_shape_needs_text():
    with pytest.raises(ValueError, match="text"):
        DesignShape(type="text", x=0, y=0, width=10, height=10)


def test_an_unknown_shape_type_is_refused():
    with pytest.raises(ValueError, match="type"):
        DesignShape(type="star", x=0, y=0, width=10, height=10)


def test_the_state_holds_every_shape_with_the_spas_fields():
    design = a_design()
    shapes = shapes_of(design_state(design))
    ids = shape_ids(design)
    assert set(shapes) == set(ids)
    rect, text = shapes[ids[0]], shapes[ids[1]]
    assert rect == {
        "type": "rect", "x": 10, "y": 20, "width": 100, "height": 50,
        "rotation": 0, "fill": "#fcc419", "stroke": "#1e1e1e", "z": 0,
    }  # fmt: skip
    assert text["type"] == "text"
    assert text["text"] == "Auth"
    assert text["z"] == 1


def test_unset_colours_are_the_spas_defaults():
    plain = a_design(shapes=[
        DesignShape(type="ellipse", x=0, y=0, width=10, height=10),
        DesignShape(type="text", x=0, y=0, width=10, height=10, text="hi"),
    ])  # fmt: skip
    shapes = shapes_of(design_state(plain))
    ellipse, text = (shapes[i] for i in shape_ids(plain))
    assert (ellipse["fill"], ellipse["stroke"]) == ("#1971c2", "#1e1e1e")
    assert (text["fill"], text["stroke"]) == ("#1e1e1e", "#1e1e1e")


def test_shape_ids_are_uuids_and_stable():
    design = a_design()
    ids = shape_ids(design)
    assert ids == shape_ids(a_design())
    assert all(uuid.UUID(i).version == 7 for i in ids)
    assert len(set(ids)) == len(ids)


def test_the_state_is_the_same_every_time():
    assert design_state(a_design()) == design_state(a_design())


# --- shares: the messages that link to a design (gh-40) -----------------------------------

AT = datetime(2026, 12, 2, 11, 30, tzinfo=UTC)


def a_share(**changes) -> DesignShare:
    return DesignShare(**({"channel": "architecture", "author": "petra", "at": AT} | changes))


def test_a_design_link_is_its_address_in_the_spa_under_the_origin_placeholder():
    design = a_design()
    assert ORIGIN == "{{origin}}"
    assert design_link(design) == f"{{{{origin}}}}/d/{design_id(design)}"


def test_a_share_is_sent_as_the_spa_prefills_it_by_default():
    design = a_design(shares=[a_share()])
    (msg,) = share_messages(design)
    assert msg.body == f"Test {design_link(design)}"
    assert (msg.channel, msg.author, msg.created_at) == ("architecture", "petra", AT)
    assert msg.thread_root is None


def test_a_share_can_say_more_around_the_link():
    design = a_design(shares=[a_share(text="first cut, shout if I missed a store: {link}")])
    (msg,) = share_messages(design)
    assert msg.body == f"first cut, shout if I missed a store: {design_link(design)}"


def test_replies_thread_under_the_share_in_order():
    replies = [ShareReply(author="rui", minutes=12, body="why is Redis three boxes?"),
               ShareReply(author="petra", minutes=20, body="three instances, three jobs")]  # fmt: skip
    root, first, second = share_messages(a_design(shares=[a_share(replies=replies)]))
    assert first.thread_root == second.thread_root == root.id
    assert (first.author, first.body) == ("rui", "why is Redis three boxes?")
    assert first.created_at == datetime(2026, 12, 2, 11, 42, tzinfo=UTC)
    assert root.id < first.id < second.id


def test_share_message_ids_are_stable():
    design = a_design(shares=[a_share(replies=[ShareReply(author="rui", minutes=5, body="ok")])])
    assert [m.id for m in share_messages(design)] == [m.id for m in share_messages(design)]


def test_two_shares_of_one_design_get_different_ids():
    design = a_design(shares=[a_share(), a_share(channel="general")])
    first, second = share_messages(design)
    assert first.id != second.id


def test_a_share_without_the_link_is_refused():
    with pytest.raises(ValueError, match="link"):
        a_share(text="have a look at the service map")


def test_a_share_to_another_workspaces_channel_is_refused():
    with pytest.raises(ValueError, match="nw-canvas"):
        check_designs([a_design(shares=[a_share(channel="nw-canvas")])], BIBLE)


def test_a_share_from_someone_outside_the_channel_is_refused():
    with pytest.raises(ValueError, match="ada"):
        check_designs([a_design(shares=[a_share(author="ada")])], BIBLE)


def test_a_reply_from_someone_outside_the_channel_is_refused():
    reply = ShareReply(author="ada", minutes=5, body="nice")
    with pytest.raises(ValueError, match="ada"):
        check_designs([a_design(shares=[a_share(replies=[reply])])], BIBLE)


def test_a_share_before_the_design_was_made_is_refused():
    early = datetime(2026, 12, 2, 9, 0, tzinfo=UTC)  # the design is made at 10:00
    with pytest.raises(ValueError, match="before"):
        check_designs([a_design(shares=[a_share(at=early)])], BIBLE)


def test_a_share_after_the_story_ends_is_refused():
    late = datetime(2027, 1, 1, 9, 0, tzinfo=UTC)
    with pytest.raises(ValueError, match="after"):
        check_designs([a_design(shares=[a_share(at=late)])], BIBLE)


@needs_story
def test_every_story_design_is_shared():
    assert all(d.shares for d in story_designs())


@needs_story
def test_no_story_share_mentions_the_confidential_client():
    for d in story_designs():
        for msg in share_messages(d):
            assert "orion" not in msg.body.lower(), d.name
