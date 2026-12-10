"""What the replay posts: bodies, links, the thread root and the id map (gh-52, plan Task 3,
decisions 5, 34, 38).

Every test needs `seed.replay.text`, imported at the top, so the red for the file is
`ModuleNotFoundError: No module named 'seed.replay'`.
"""

from __future__ import annotations

import uuid
from datetime import UTC, datetime, timedelta
from pathlib import Path

from seed.ids import uuid7_at
from seed.load import _ids
from seed.mentions import tokenise
from seed.model import Bible, SeedMessage, load_yaml
from seed.package import Package
from seed.replay.plan import CyclePlan
from seed.replay.text import body_for, initial_map, thread_root_for

BIBLE = load_yaml(Path(__file__).resolve().parents[1] / "fixtures/story/bible.yaml", Bible)
IDS = _ids(BIBLE)
F = datetime(2026, 9, 14, 10, tzinfo=UTC)
ORIGIN = "https://demo.example"


def msg(minutes: int, channel: str = "general", body: str = "x", root=None, author="petra"):
    when = F + timedelta(minutes=minutes)
    return SeedMessage(id=uuid7_at(when), scene="S", channel=channel, author=author,
                       created_at=when, body=body, thread_root=root)  # fmt: skip


def package_of(*messages: SeedMessage) -> Package:
    return Package(manifest={}, bible=BIBLE, facts=[], bait=[], messages=list(messages), designs=[])


def test_origin_is_this_deploys() -> None:
    post = msg(0, body="see {{origin}}/d/x and {{origin}}/d/y")

    body = body_for(post, origin=ORIGIN, pkg=package_of(post), mapped={})

    assert body == "see https://demo.example/d/x and https://demo.example/d/y"


def test_a_link_to_a_mapped_message_is_its_url_with_the_mapped_id() -> None:
    in_opening = msg(1, channel="architecture")
    replayed = msg(2, channel="architecture")
    new_id = uuid.uuid4()
    post = msg(3, body=f"a {{{{message:{in_opening.id}}}}} and b {{{{message:{replayed.id}}}}}")
    pkg = package_of(in_opening, replayed, post)
    architecture = IDS.channels["architecture"]

    body = body_for(
        post, origin=ORIGIN, pkg=pkg, mapped={in_opening.id: in_opening.id, replayed.id: new_id}
    )

    assert body == (
        f"a {ORIGIN}/c/{architecture}?message={in_opening.id}"
        f" and b {ORIGIN}/c/{architecture}?message={new_id}"
    )
    # Never the seed id of the replayed target: the server's own id is the one that exists.
    assert str(replayed.id) not in body


def test_a_link_to_an_unmapped_message_names_the_targets_channel() -> None:
    in_architecture = msg(1, channel="architecture")
    in_northwind = msg(2, channel="nw-canvas")  # id `nw-canvas`, name `collabhub-canvas`
    in_dm = msg(3, channel="dm-petra-rui")
    post = msg(
        4,
        channel="general",
        body=f"{{{{message:{in_architecture.id}}}}} / {{{{message:{in_northwind.id}}}}}"
        f" / {{{{message:{in_dm.id}}}}}",
    )
    pkg = package_of(in_architecture, in_northwind, in_dm, post)

    body = body_for(post, origin=ORIGIN, pkg=pkg, mapped={})

    # The target's channel, by name: not the message's own (`#general`), not an id.
    assert body == "#architecture / #collabhub-canvas / a direct message"


def test_mentions_are_tokenised_as_the_loader_does() -> None:
    raw = "@ada can you look? `@ada` stays in code, and @nobody is no one"
    post = msg(0, body=raw)

    body = body_for(post, origin=ORIGIN, pkg=package_of(post), mapped={})

    assert body == tokenise(raw, IDS.users)
    assert body.startswith(f"<@{IDS.users['ada']}> can you look?")
    assert "`@ada`" in body  # in code: left as text
    assert "@nobody" in body


def test_a_reply_goes_under_its_mapped_root_or_top_level() -> None:
    opening_root = msg(0, channel="architecture")
    replayed_root = msg(1, channel="architecture")
    skipped_root = msg(2, channel="architecture")
    top = msg(3)
    new_id = uuid.uuid4()
    mapped = {opening_root.id: opening_root.id, replayed_root.id: new_id}

    def reply_to(root):
        return msg(10, channel="architecture", root=root.id)

    assert thread_root_for(reply_to(opening_root), mapped) == opening_root.id
    assert (
        thread_root_for(reply_to(replayed_root), mapped) == new_id
    )  # the server's id, not the seed's
    assert thread_root_for(reply_to(skipped_root), mapped) is None  # not mapped: top level
    assert thread_root_for(top, mapped) is None


def test_the_map_starts_with_the_opening_mapped_to_itself() -> None:
    opening_ids = frozenset({uuid.uuid4(), uuid.uuid4()})
    replayed = uuid.uuid4()
    plan = CyclePlan(posts=[], drawings=[], opening_ids=opening_ids)

    mapped = initial_map(plan)

    assert set(mapped) == set(opening_ids)
    assert all(key == value for key, value in mapped.items())
    assert replayed not in mapped
