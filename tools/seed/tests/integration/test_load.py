"""The loader puts a package into each service's own database and indexes every message."""

from __future__ import annotations

from datetime import UTC, date, datetime, timedelta
from pathlib import Path

import pytest
from seed.ids import uuid7_at
from seed.load import Dsns, SeedAlreadyLoaded, load
from seed.model import Bible, SeedMessage, load_yaml
from seed.package import package, read_package
from sqlalchemy import text
from sqlalchemy.ext.asyncio import create_async_engine

BIBLE = load_yaml(Path(__file__).resolve().parents[1] / "fixtures/story/bible.yaml", Bible)
T = datetime(2026, 9, 14, 10, tzinfo=UTC)


def m(i: int, channel: str, author: str, body: str, root=None, reactions=None) -> SeedMessage:
    ts = T + timedelta(minutes=i)
    return SeedMessage(id=uuid7_at(ts), scene="S", channel=channel, author=author, created_at=ts, body=body,
                       thread_root=root, reactions=reactions or {})  # fmt: skip


@pytest.fixture
def pkg(tmp_path):
    root = m(0, "architecture", "petra", "Proposal: WebSocket only")
    messages = [
        root,
        m(1, "architecture", "rui", "why not just keep polling?", root=root.id),
        m(
            2,
            "architecture",
            "asha",
            "Decided: WebSocket only.",
            root=root.id,
            reactions={"thumbsup": ["rui", "petra"]},
        ),
        m(3, "general", "ada", "hi all"),
        m(4, "dm-cody-cora", "cody", "flaky again"),
    ]
    return read_package(package(tmp_path, 1, BIBLE, [], [], messages))


async def scalar(dsn: str, sql: str, **params):
    engine = create_async_engine(dsn)
    async with engine.connect() as conn:
        value = (await conn.execute(text(sql), params)).scalar()
    await engine.dispose()
    return value


async def test_load_writes_people_channels_messages(
    empty, pkg, auth_dsn, messaging_dsn, streams_url
):
    report = await load(pkg, Dsns(auth=auth_dsn, messaging=messaging_dsn), streams_url, force=False)
    assert report.messages == 5
    assert await scalar(auth_dsn, "select count(*) from users") == len(BIBLE.people)
    assert await scalar(auth_dsn, "select count(*) from workspaces") == 2
    assert await scalar(messaging_dsn, "select count(*) from channels") == len(BIBLE.channels)
    assert await scalar(messaging_dsn, "select count(*) from messages") == 5
    assert await scalar(messaging_dsn, "select count(*) from message_reactions") == 2


async def test_thread_reply_has_root(empty, pkg, auth_dsn, messaging_dsn, streams_url):
    await load(pkg, Dsns(auth=auth_dsn, messaging=messaging_dsn), streams_url, force=False)
    replies = await scalar(
        messaging_dsn,
        "select count(*) from messages where thread_root_id = :root",
        root=pkg.messages[0].id,
    )
    assert replies == 2


async def test_created_at_is_backdated(empty, pkg, auth_dsn, messaging_dsn, streams_url):
    await load(pkg, Dsns(auth=auth_dsn, messaging=messaging_dsn), streams_url, force=False)
    first = await scalar(messaging_dsn, "select min(created_at) from messages")
    assert first == T


async def test_index_jobs_published_once_per_message(
    empty, pkg, auth_dsn, messaging_dsn, streams_url, redis_streams
):
    await load(pkg, Dsns(auth=auth_dsn, messaging=messaging_dsn), streams_url, force=False)
    assert await redis_streams.xlen("jobs:index") == 5


async def test_nothing_after_until_is_written_or_indexed(
    empty, pkg, auth_dsn, messaging_dsn, streams_url, redis_streams
):
    # A minute apart from T: the root, a reply, a reacted-to reply, then two more. The cut
    # keeps the root and the first reply; the reactions go with the second.
    until = T + timedelta(minutes=1, seconds=30)
    dsns = Dsns(auth=auth_dsn, messaging=messaging_dsn)
    await load(pkg, dsns, streams_url, force=False, until=until)
    assert await scalar(messaging_dsn, "select count(*) from messages") == 2
    assert await scalar(messaging_dsn, "select max(created_at) from messages") < until
    assert await scalar(messaging_dsn, "select count(*) from message_reactions") == 0
    assert await redis_streams.xlen("jobs:index") == 2


async def test_tester_has_dex_email(empty, pkg, auth_dsn, messaging_dsn, streams_url):
    await load(pkg, Dsns(auth=auth_dsn, messaging=messaging_dsn), streams_url, force=False)
    assert (
        await scalar(
            auth_dsn, "select display_name from users where email = 'ada@collabhub.example'"
        )
        == "Ada Brennan"
    )


async def test_dm_channels_use_pair_names(empty, pkg, auth_dsn, messaging_dsn, streams_url):
    await load(pkg, Dsns(auth=auth_dsn, messaging=messaging_dsn), streams_url, force=False)
    dms = await scalar(
        messaging_dsn, "select count(*) from channels where kind = 'dm' and name like 'dm:%:%'"
    )
    assert dms == sum(c.kind == "dm" for c in BIBLE.channels)


async def test_testers_have_unread_messages(empty, pkg, auth_dsn, messaging_dsn, streams_url):
    await load(pkg, Dsns(auth=auth_dsn, messaging=messaging_dsn), streams_url, force=False)
    reads = await scalar(messaging_dsn, "select count(*) from channel_reads")
    assert reads > 0


async def test_second_load_refused(empty, pkg, auth_dsn, messaging_dsn, streams_url):
    dsns = Dsns(auth=auth_dsn, messaging=messaging_dsn)
    await load(pkg, dsns, streams_url, force=False)
    with pytest.raises(SeedAlreadyLoaded):
        await load(pkg, dsns, streams_url, force=False)


async def test_force_reloads_once(empty, pkg, auth_dsn, messaging_dsn, streams_url):
    dsns = Dsns(auth=auth_dsn, messaging=messaging_dsn)
    await load(pkg, dsns, streams_url, force=False)
    await load(pkg, dsns, streams_url, force=True)
    assert await scalar(messaging_dsn, "select count(*) from messages") == 5
    assert await scalar(auth_dsn, "select count(*) from users") == len(BIBLE.people)


async def test_story_dates_are_kept_for_members(empty, pkg, auth_dsn, messaging_dsn, streams_url):
    await load(pkg, Dsns(auth=auth_dsn, messaging=messaging_dsn), streams_url, force=False)
    joined = await scalar(auth_dsn, "select min(joined_at) from workspace_members")
    assert joined.date() == date(2026, 6, 19)


async def test_force_reload_keeps_the_same_ids(empty, pkg, auth_dsn, messaging_dsn, streams_url):
    """The search index keys on channel and workspace ids; a reload that changed them
    would orphan every indexed message (the Worker keeps version 0's document)."""
    dsns = Dsns(auth=auth_dsn, messaging=messaging_dsn)
    await load(pkg, dsns, streams_url, force=False)
    first = await scalar(
        messaging_dsn, "select string_agg(id::text, ',' order by id) from channels"
    )
    await load(pkg, dsns, streams_url, force=True)
    assert (
        await scalar(messaging_dsn, "select string_agg(id::text, ',' order by id) from channels")
        == first
    )


VIEWER = "00000000-0000-7000-8000-00000000d3e0"  # the shared demo viewer (gh-50, plan decision 10)


async def rows(dsn: str, sql: str, **params):
    engine = create_async_engine(dsn)
    async with engine.connect() as conn:
        found = (await conn.execute(text(sql), params)).all()
    await engine.dispose()
    return found


async def test_without_demo_no_viewer_then_with_demo_the_viewer(
    empty, pkg, auth_dsn, messaging_dsn, streams_url
):
    """Req 13: no viewer without `--demo`; with it one `Demo viewer` row that no Dex identity
    can sign in as: no `external_identities` row, and an address on the reserved `.invalid`
    TLD (plan decision 10), which no IdP can verify to link it by email. (The loader writes
    no identity for anyone — a tester's links on first sign-in — so the absence has no
    positive twin here; it fails a build that gives the viewer one.)"""
    dsns = Dsns(auth=auth_dsn, messaging=messaging_dsn)
    await load(pkg, dsns, streams_url, force=False)
    assert await scalar(auth_dsn, "select count(*) from users where id = :v", v=VIEWER) == 0
    assert (
        await scalar(auth_dsn, "select count(*) from workspace_members where role = 'viewer'") == 0
    )

    await load(pkg, dsns, streams_url, force=True, demo=True)

    assert await scalar(auth_dsn, "select count(*) from users where id = :v", v=VIEWER) == 1
    assert (
        await scalar(auth_dsn, "select display_name from users where id = :v", v=VIEWER)
        == "Demo viewer"
    )
    assert (
        await scalar(
            auth_dsn, "select count(*) from external_identities where user_id = :v", v=VIEWER
        )
        == 0
    )
    assert (
        await scalar(auth_dsn, "select email from users where id = :v", v=VIEWER)
        == "viewer@demo.invalid"
    )
    # The positive for the `.invalid` check: the testers' addresses are real ones.
    assert await scalar(auth_dsn, "select count(*) from users where email like '%.invalid'") == 1


async def test_the_viewer_is_a_viewer_in_every_workspace(
    empty, pkg, auth_dsn, messaging_dsn, streams_url
):
    await load(
        pkg, Dsns(auth=auth_dsn, messaging=messaging_dsn), streams_url, force=False, demo=True
    )

    found = await rows(
        auth_dsn,
        "select w.name, m.role from workspace_members m join workspaces w on w.id = m.workspace_id"
        " where m.user_id = :v order by w.name",
        v=VIEWER,
    )
    assert [tuple(r) for r in found] == [("CollabHub", "viewer"), ("Northwind Studio", "viewer")]
    assert len(found) == len(BIBLE.workspaces)


async def test_the_viewer_is_a_member_of_every_public_channel_and_nothing_else(
    empty, pkg, auth_dsn, messaging_dsn, streams_url
):
    await load(
        pkg, Dsns(auth=auth_dsn, messaging=messaging_dsn), streams_url, force=False, demo=True
    )

    memberships = await rows(
        messaging_dsn,
        "select c.name, c.kind, m.role from channel_members m join channels c on c.id = m.channel_id"
        " where m.user_id = :v",
        v=VIEWER,
    )
    public = await rows(messaging_dsn, "select id::text from channels where kind = 'public'")
    held = await rows(
        messaging_dsn, "select channel_id::text from channel_members where user_id = :v", v=VIEWER
    )

    assert len(memberships) == sum(c.kind == "public" for c in BIBLE.channels)
    assert {r.role for r in memberships} == {"member"}
    assert {r.kind for r in memberships} == {"public"}
    assert {r[0] for r in held} == {r[0] for r in public}
    names = {r.name for r in memberships}
    assert not names & {"leads", "client-orion"}
    assert not [name for name in names if name.startswith("dm")]


async def test_the_viewers_marker_is_each_public_channels_newest_top_level_message(
    empty, pkg, auth_dsn, messaging_dsn, streams_url
):
    """`architecture`'s newest message is a reply; the marker is the thread root, because
    unread counts top-level messages only (D8a). A public channel with no messages gets none,
    and neither does the DM that has messages."""
    await load(
        pkg, Dsns(auth=auth_dsn, messaging=messaging_dsn), streams_url, force=False, demo=True
    )
    root, reply = pkg.messages[0], pkg.messages[2]
    assert reply.thread_root == root.id
    assert reply.created_at > root.created_at

    async def marker(channel_of_message=None, channel_name: str | None = None):
        if channel_of_message is not None:
            channel = await scalar(
                messaging_dsn,
                "select channel_id::text from messages where id = :id",
                id=channel_of_message.id,
            )
        else:
            channel = await scalar(
                messaging_dsn, "select id::text from channels where name = :n", n=channel_name
            )
        return await scalar(
            messaging_dsn,
            "select last_read_id from channel_reads where user_id = :v and channel_id = :c",
            v=VIEWER,
            c=channel,
        )

    assert await marker(pkg.messages[1]) == root.id
    assert await marker(pkg.messages[3]) == pkg.messages[3].id  # `general`: "hi all"
    assert await marker(channel_name="random") is None  # public, no messages
    assert await marker(pkg.messages[4]) is None  # the DM that has messages
    assert (
        await scalar(
            messaging_dsn, "select count(*) from channel_reads where user_id = :v", v=VIEWER
        )
        == 2
    )


TOKEN = r"<@[0-9a-f-]{36}>"


@pytest.fixture
def mentions_pkg(tmp_path):
    root = m(0, "architecture", "petra", "Proposal: WebSocket only")
    messages = [
        root,
        m(1, "architecture", "rui", "@petra agreed", root=root.id),
        m(2, "general", "ada", "hi all"),
        m(3, "general", "rui", "@ada can you try the new build?"),
        m(4, "general", "asha", "note to self, @asha: write it up"),
    ]
    return read_package(package(tmp_path, 1, BIBLE, [], [], messages))


async def test_mentions_are_stored_as_tokens(
    empty, mentions_pkg, auth_dsn, messaging_dsn, streams_url
):
    await load(mentions_pkg, Dsns(auth=auth_dsn, messaging=messaging_dsn), streams_url, force=False)
    body = await scalar(messaging_dsn, "select body from messages where id = :id",
                        id=mentions_pkg.messages[3].id)  # fmt: skip
    assert body.startswith("<@")
    assert "@ada" not in body


async def test_a_mention_row_names_the_person_in_the_token(
    empty, mentions_pkg, auth_dsn, messaging_dsn, streams_url
):
    await load(mentions_pkg, Dsns(auth=auth_dsn, messaging=messaging_dsn), streams_url, force=False)
    matches = await scalar(
        messaging_dsn,
        "select count(*) from message_mentions mm join messages m on m.id = mm.message_id"
        " where mm.message_id = :id and m.body like '<@' || mm.user_id::text || '>%'",
        id=mentions_pkg.messages[3].id,
    )
    assert matches == 1


async def test_a_testers_unread_mention_is_new(
    empty, mentions_pkg, auth_dsn, messaging_dsn, streams_url
):
    await load(mentions_pkg, Dsns(auth=auth_dsn, messaging=messaging_dsn), streams_url, force=False)
    unseen = await scalar(
        messaging_dsn,
        "select count(*) from message_mentions where message_id = :id and seen_at is null",
        id=mentions_pkg.messages[3].id,
    )
    assert unseen == 1


async def test_a_teammates_mention_is_already_seen(
    empty, mentions_pkg, auth_dsn, messaging_dsn, streams_url
):
    await load(mentions_pkg, Dsns(auth=auth_dsn, messaging=messaging_dsn), streams_url, force=False)
    row = await scalar(
        messaging_dsn,
        "select count(*) from message_mentions where message_id = :id"
        " and seen_at is not null and thread_root_id = :root",
        id=mentions_pkg.messages[1].id,
        root=mentions_pkg.messages[0].id,
    )
    assert row == 1


async def test_mentioning_yourself_makes_no_row(
    empty, mentions_pkg, auth_dsn, messaging_dsn, streams_url
):
    await load(mentions_pkg, Dsns(auth=auth_dsn, messaging=messaging_dsn), streams_url, force=False)
    body = await scalar(messaging_dsn, "select body from messages where id = :id",
                        id=mentions_pkg.messages[4].id)  # fmt: skip
    rows = await scalar(messaging_dsn, "select count(*) from message_mentions where message_id = :id",
                        id=mentions_pkg.messages[4].id)  # fmt: skip
    assert "<@" in body
    assert rows == 0


@pytest.fixture
def designs_pkg(tmp_path):
    from seed.model import Design, DesignShape

    designs = [
        Design(id="service-map", workspace="collabhub", owner="petra", name="Service map",
               created=date(2026, 12, 1),
               shapes=[DesignShape(type="rect", x=10, y=10, width=120, height=60),
                       DesignShape(type="text", x=20, y=30, width=100, height=20, text="Auth")]),
        Design(id="cursor-palette", workspace="northwind", owner="mira", name="Cursor palette",
               created=date(2026, 12, 3),
               shapes=[DesignShape(type="ellipse", x=0, y=0, width=40, height=40, fill="#e03131")]),
    ]  # fmt: skip
    return read_package(package(tmp_path, 1, BIBLE, [], [], [m(0, "general", "ada", "hi")],
                                designs=designs))  # fmt: skip


def all_dsns(auth_dsn, messaging_dsn, canvas_dsn) -> Dsns:
    return Dsns(auth=auth_dsn, messaging=messaging_dsn, canvas=canvas_dsn)


async def test_load_writes_each_design_in_its_workspace(
    empty, designs_pkg, auth_dsn, messaging_dsn, canvas_dsn, streams_url
):
    report = await load(designs_pkg, all_dsns(auth_dsn, messaging_dsn, canvas_dsn), streams_url,
                        force=False)  # fmt: skip
    assert report.designs == 2
    workspace = await scalar(
        canvas_dsn, "select workspace_id::text from documents where name = 'Cursor palette'"
    )
    northwind = await scalar(
        auth_dsn, "select id::text from workspaces where name = 'Northwind Studio'"
    )
    owner = await scalar(
        canvas_dsn, "select owner_id::text from documents where name = 'Service map'"
    )
    petra = await scalar(auth_dsn, "select id::text from users where email like 'petra@%'")
    assert workspace == northwind
    assert owner == petra


async def test_a_design_is_dated_when_it_was_made(
    empty, designs_pkg, auth_dsn, messaging_dsn, canvas_dsn, streams_url
):
    await load(designs_pkg, all_dsns(auth_dsn, messaging_dsn, canvas_dsn), streams_url, force=False)
    made = await scalar(canvas_dsn, "select created_at from documents where name = 'Service map'")
    assert made.date() == date(2026, 12, 1)


async def test_a_designs_state_holds_its_shapes(
    empty, designs_pkg, auth_dsn, messaging_dsn, canvas_dsn, streams_url
):
    from pycrdt import Doc, Map

    await load(designs_pkg, all_dsns(auth_dsn, messaging_dsn, canvas_dsn), streams_url, force=False)
    state = await scalar(
        canvas_dsn,
        "select s.yjs_state from document_state s join documents d on d.id = s.document_id"
        " where d.name = 'Service map'",
    )
    doc = Doc()
    doc.apply_update(bytes(state))
    texts = [dict(v).get("text") for v in doc.get("shapes", type=Map).values()]
    assert sorted(t for t in texts if t) == ["Auth"]
    assert len(texts) == 2


async def test_a_reload_keeps_each_designs_id(
    empty, designs_pkg, auth_dsn, messaging_dsn, canvas_dsn, streams_url
):
    dsns = all_dsns(auth_dsn, messaging_dsn, canvas_dsn)
    await load(designs_pkg, dsns, streams_url, force=False)
    first = await scalar(canvas_dsn, "select id::text from documents where name = 'Service map'")
    await load(designs_pkg, dsns, streams_url, force=True)
    again = await scalar(canvas_dsn, "select id::text from documents where name = 'Service map'")
    count = await scalar(canvas_dsn, "select count(*) from documents")
    assert again == first
    assert count == 2


async def test_designs_without_a_canvas_database_are_refused(
    empty, designs_pkg, auth_dsn, messaging_dsn, streams_url
):
    with pytest.raises(ValueError, match="canvas"):
        await load(designs_pkg, Dsns(auth=auth_dsn, messaging=messaging_dsn), streams_url,
                   force=False)  # fmt: skip


@pytest.fixture
def shared_pkg(tmp_path):
    from seed.model import Design, DesignShape, DesignShare, ShareReply

    design = Design(id="service-map", workspace="collabhub", owner="petra", name="Service map",
                    created=date(2026, 12, 1),
                    shapes=[DesignShape(type="rect", x=10, y=10, width=120, height=60)],
                    shares=[DesignShare(channel="architecture", author="petra",
                                        at=datetime(2026, 12, 1, 11, tzinfo=UTC),
                                        replies=[ShareReply(author="rui", minutes=5, body="ok")])])  # fmt: skip
    return read_package(package(tmp_path, 1, BIBLE, [], [], [], designs=[design]))


async def test_a_design_link_is_loaded_under_the_given_origin(
    empty, shared_pkg, auth_dsn, messaging_dsn, canvas_dsn, streams_url
):
    await load(shared_pkg, all_dsns(auth_dsn, messaging_dsn, canvas_dsn), streams_url,
               force=False, origin="http://localhost:8080")  # fmt: skip
    design = await scalar(canvas_dsn, "select id::text from documents where name = 'Service map'")
    body = await scalar(messaging_dsn, "select body from messages where thread_root_id is null")
    assert body == f"Service map http://localhost:8080/d/{design}"


async def test_a_design_link_is_indexed_under_the_given_origin(
    empty, shared_pkg, auth_dsn, messaging_dsn, canvas_dsn, streams_url, redis_streams
):
    await load(shared_pkg, all_dsns(auth_dsn, messaging_dsn, canvas_dsn), streams_url,
               force=False, origin="https://preview.example.test")  # fmt: skip
    jobs = str(await redis_streams.xrange("jobs:index"))
    assert "https://preview.example.test/d/" in jobs
    assert "{{origin}}" not in jobs


async def test_design_links_without_an_origin_are_refused(
    empty, shared_pkg, auth_dsn, messaging_dsn, canvas_dsn, streams_url
):
    with pytest.raises(ValueError, match="origin"):
        await load(shared_pkg, all_dsns(auth_dsn, messaging_dsn, canvas_dsn), streams_url,
                   force=False)  # fmt: skip


@pytest.fixture
def linked_pkg(tmp_path):
    root = m(0, "random", "cody", "trail mix, raisins or not?")
    citing = m(
        30,
        "general",
        "tess",
        "there was a thread on this: https://collabhub.app/c/random/t/trail-snacks",
    )
    return read_package(package(tmp_path, 1, BIBLE, [], [], [root, citing],
                                threads={"https://collabhub.app/c/random/t/trail-snacks": root.id}))  # fmt: skip


async def test_a_thread_link_loads_as_the_spas_message_link(
    empty, linked_pkg, auth_dsn, messaging_dsn, streams_url, redis_streams
):
    await load(linked_pkg, Dsns(auth=auth_dsn, messaging=messaging_dsn), streams_url,
               force=False, origin="http://localhost:8080")  # fmt: skip
    root = linked_pkg.messages[0]
    channel = await scalar(messaging_dsn, "select channel_id::text from messages where id = :id",
                           id=root.id)  # fmt: skip
    body = await scalar(messaging_dsn, "select body from messages where body like 'there was%'")
    link = f"http://localhost:8080/c/{channel}?message={root.id}"
    assert body == f"there was a thread on this: {link}"
    assert link in str(await redis_streams.xrange("jobs:index"))


async def test_thread_links_without_an_origin_are_refused(
    empty, linked_pkg, auth_dsn, messaging_dsn, streams_url
):
    with pytest.raises(ValueError, match="origin"):
        await load(linked_pkg, Dsns(auth=auth_dsn, messaging=messaging_dsn), streams_url,
                   force=False)  # fmt: skip


# --- gh-51: `--force` leaves no stale search document, and nothing loads over a running seed ---


async def plant_stale_document(elasticsearch) -> None:
    """A document for a message that is in no package: what a `--force` reload used to leave."""
    from worker.index import ensure_messages_index

    await ensure_messages_index(elasticsearch)
    await elasticsearch.index(
        index="messages",
        id="stale",
        document={"messageId": "stale", "channelId": "c", "body": "stale"},
        refresh=True,
    )


async def stale_count(elasticsearch) -> int:
    return (await elasticsearch.count(index="messages"))["count"]


async def test_force_reload_leaves_no_stale_search_document(
    empty, pkg, auth_dsn, messaging_dsn, streams_url, elasticsearch, elasticsearch_url
):
    from worker.index import MESSAGES_MAPPINGS

    dsns = Dsns(auth=auth_dsn, messaging=messaging_dsn)
    await plant_stale_document(elasticsearch)

    await load(pkg, dsns, streams_url, force=False, elasticsearch_url=elasticsearch_url)
    # The positive: only `--force` clears search; a first load beside an index leaves it alone.
    assert await stale_count(elasticsearch) == 1

    await load(pkg, dsns, streams_url, force=True, elasticsearch_url=elasticsearch_url)

    assert await stale_count(elasticsearch) == 0
    assert set(await elasticsearch.indices.get_alias(name="messages")) == {"messages-v1"}
    mapping = (await elasticsearch.indices.get_mapping(index="messages-v1"))["messages-v1"]
    assert mapping["mappings"]["dynamic"] == "strict"
    assert mapping["mappings"]["properties"] == MESSAGES_MAPPINGS["properties"]


async def test_force_on_an_empty_stack_still_empties_search(
    empty, pkg, auth_dsn, messaging_dsn, streams_url, elasticsearch, elasticsearch_url
):
    """No users or messages, so the "already loaded" branch never runs; a stale index
    beside an empty database is still emptied by `--force` (plan decision 26)."""
    await plant_stale_document(elasticsearch)
    assert await scalar(auth_dsn, "select count(*) from users") == 0

    await load(
        pkg,
        Dsns(auth=auth_dsn, messaging=messaging_dsn),
        streams_url,
        force=True,
        elasticsearch_url=elasticsearch_url,
    )

    assert await stale_count(elasticsearch) == 0


async def test_load_force_without_an_elasticsearch_url_is_refused(
    empty, pkg, tmp_path, auth_dsn, messaging_dsn, streams_url, elasticsearch_url, elasticsearch,
    monkeypatch, capsys
):  # fmt: skip
    import asyncio

    from seed.cli import main

    await load(pkg, Dsns(auth=auth_dsn, messaging=messaging_dsn), streams_url, force=False)
    out = tmp_path / "again"
    out.mkdir()
    path = package(out, 1, BIBLE, [], [], pkg.messages)
    monkeypatch.setenv("AUTH_POSTGRES_DSN", auth_dsn)
    monkeypatch.setenv("MESSAGING_POSTGRES_DSN", messaging_dsn)
    monkeypatch.setenv("REDIS_STREAMS_URL", streams_url)
    monkeypatch.delenv("ELASTICSEARCH_URL", raising=False)

    refused = await asyncio.to_thread(main, ["load", str(path), "--force"])

    assert refused == 2
    assert "ELASTICSEARCH_URL" in capsys.readouterr().err
    assert await scalar(messaging_dsn, "select count(*) from messages") == 5

    # The positive: with the URL given, the same command runs.
    monkeypatch.setenv("ELASTICSEARCH_URL", elasticsearch_url)
    ran = await asyncio.to_thread(main, ["load", str(path), "--force"])
    assert ran == 0


async def test_a_held_lock_refuses_a_load_and_changes_nothing(
    empty, pkg, auth_dsn, messaging_dsn, streams_url, elasticsearch, elasticsearch_url
):
    from seed.stores import SeedInProgress

    dsns = Dsns(auth=auth_dsn, messaging=messaging_dsn)
    await load(pkg, dsns, streams_url, force=False, elasticsearch_url=elasticsearch_url)
    await plant_stale_document(elasticsearch)
    key = 1592593753  # 0x5EED0D59, written out
    holder = create_async_engine(auth_dsn)
    async with holder.connect() as conn:
        assert (await conn.execute(text("select pg_try_advisory_lock(:k)"), {"k": key})).scalar()

        with pytest.raises(SeedInProgress):
            await load(pkg, dsns, streams_url, force=True, elasticsearch_url=elasticsearch_url)

        assert await scalar(messaging_dsn, "select count(*) from messages") == 5
        assert await stale_count(elasticsearch) == 1
        await conn.execute(text("select pg_advisory_unlock(:k)"), {"k": key})
    await holder.dispose()

    # The positive: once released, the same call runs and clears search.
    await load(pkg, dsns, streams_url, force=True, elasticsearch_url=elasticsearch_url)
    assert await stale_count(elasticsearch) == 0
