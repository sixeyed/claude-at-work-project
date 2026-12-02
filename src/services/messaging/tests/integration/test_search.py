"""`GET /api/v1/search/messages` against real Elasticsearch and Postgres (doc 02 §3.1.6).

ADR 260914: **the index is a candidate list, Postgres decides what is shown.**
Elasticsearch returns ids filtered to the caller's workspace and visible
channels; the rows are hydrated from Postgres, which drops anything deleted or
no longer visible and supplies the current body.

The index is seeded with the Worker's own mapping and handlers, through
`testkit.search` — Messaging never imports the Worker (register D34). Seeding
directly, rather than by running a consumer, is what lets a test build an index
that lags the database, which is the case hydration exists for.
"""

from __future__ import annotations

import uuid

import pytest

from shared import encode_cursor
from testkit.search import MessagesIndex

SEARCH = "/api/v1/search/messages"


@pytest.fixture
async def index(elasticsearch) -> MessagesIndex:
    messages = MessagesIndex(elasticsearch)
    await messages.create()
    return messages


@pytest.fixture
async def client(client_for, elasticsearch_url):
    """Messaging pointed at the real Elasticsearch — only these tests start it."""
    async with client_for(elasticsearch_url=elasticsearch_url) as c:
        yield c


async def make_channel(client, headers, name="general", **body):
    response = await client.post("/api/v1/channels", json={"name": name, **body}, headers=headers)
    assert response.status_code == 201, response.text
    return response.json()


async def send(client, headers, channel_id, body):
    response = await client.post(
        f"/api/v1/channels/{channel_id}/messages", json={"body": body}, headers=headers
    )
    assert response.status_code == 201, response.text
    return response.json()


async def search(client, headers, q, **params):
    return await client.get(SEARCH, params={"q": q, **params}, headers=headers)


async def found(client, headers, q, **params) -> list[str]:
    response = await search(client, headers, q, **params)
    assert response.status_code == 200, response.text
    return [m["body"] for m in response.json()["items"]]


async def found_with(client, headers, params: dict) -> list[str]:
    """Bodies for a search made of exactly `params`.

    `from` and `in` are Python keywords, so the parameters travel as a dict; a list
    value goes out as repeated keys. Unlike `found`, no `q` is added — a filter-only
    search is the point.
    """
    response = await client.get(SEARCH, params=params, headers=headers)
    assert response.status_code == 200, response.text
    return [m["body"] for m in response.json()["items"]]


async def page_with(client, headers, params: dict) -> dict:
    """One whole page (`items` and `nextCursor`) of a search made of exactly `params`."""
    response = await client.get(SEARCH, params=params, headers=headers)
    assert response.status_code == 200, response.text
    return response.json()


async def put(client, index, tokens, headers, channel_id, body, at=None):
    """Send a message and index it, as created at `at` (ISO 8601) when given.

    The index's `createdAt` is what the date filters read. Postgres keeps the real
    send time, so a test seeds dates by overriding it in the document it indexes —
    and sends in the order of the dates, so ids and dates agree.
    """
    sent = await send(client, headers, channel_id, body)
    await index.index({**sent, "createdAt": at} if at else sent, workspace_id=tokens.WORKSPACE)
    return sent


def at(hour: int, day: int = 1) -> str:
    return f"2026-11-{day:02d}T{hour:02d}:00:00+00:00"


# --- candidates, hydrated ------------------------------------------------------


async def test_a_match_comes_back_as_the_message_itself(client, ada, tokens, index):
    channel = await make_channel(client, ada)
    deploy = await send(client, ada, channel["id"], "deploy the api at noon")
    lunch = await send(client, ada, channel["id"], "lunch plans")
    for message in (deploy, lunch):
        await index.index(message, workspace_id=tokens.WORKSPACE)

    response = await search(client, ada, "deploy")

    assert response.status_code == 200
    single = await client.get(f"/api/v1/messages/{deploy['id']}", headers=ada)
    assert response.json() == {"items": [single.json()], "nextCursor": None}


async def test_the_body_shown_is_postgres_not_the_index(client, ada, tokens, index):
    """The index lags: the edit below was never re-indexed."""
    channel = await make_channel(client, ada)
    sent = await send(client, ada, channel["id"], "retro on thursday")
    await index.index(sent, workspace_id=tokens.WORKSPACE)
    await client.patch(
        f"/api/v1/messages/{sent['id']}",
        json={"body": "retro moved to friday", "version": sent["version"]},
        headers=ada,
    )

    [item] = (await search(client, ada, "thursday")).json()["items"]

    assert item["body"] == "retro moved to friday"
    assert item["editedAt"] is not None


async def test_results_are_newest_first_and_page_by_cursor(client, ada, tokens, index):
    channel = await make_channel(client, ada)
    for body in ("standup one", "standup two", "standup three"):
        await index.index(
            await send(client, ada, channel["id"], body), workspace_id=tokens.WORKSPACE
        )

    first = (await search(client, ada, "standup", limit=2)).json()
    second = (await search(client, ada, "standup", limit=2, cursor=first["nextCursor"])).json()

    assert [m["body"] for m in first["items"]] == ["standup three", "standup two"]
    assert [m["body"] for m in second["items"]] == ["standup one"]
    assert second["nextCursor"] is None


# --- who may see what ------------------------------------------------------------


async def test_a_private_channel_you_are_not_in_is_excluded(client, ada, grace, tokens, index):
    # Grace must see *some* channel, or search returns before it filters anything
    # and this test would pass with no channel filter at all.
    await make_channel(client, ada, "general")
    private = await make_channel(client, ada, "leadership", kind="private")
    await index.index(
        await send(client, ada, private["id"], "the reorg roadmap"), workspace_id=tokens.WORKSPACE
    )

    assert await found(client, grace, "roadmap") == []
    assert await found(client, ada, "roadmap") == ["the reorg roadmap"]


async def test_another_workspaces_messages_are_excluded(client, ada, tokens, index):
    alan = tokens.header(
        user_id=uuid.uuid4(), workspace_id=tokens.OTHER_WORKSPACE, name="Alan Turing"
    )
    ours = await make_channel(client, ada, "finance")
    theirs = await make_channel(client, alan, "finance")
    await index.index(
        await send(client, ada, ours["id"], "quarterly numbers are in"),
        workspace_id=tokens.WORKSPACE,
    )
    await index.index(
        await send(client, alan, theirs["id"], "quarterly numbers look odd"),
        workspace_id=tokens.OTHER_WORKSPACE,
    )

    assert await found(client, ada, "quarterly") == ["quarterly numbers are in"]
    assert await found(client, alan, "quarterly") == ["quarterly numbers look odd"]


async def test_a_dm_is_searchable_by_its_members_only(client, ada, grace, tokens, index):
    """R11: a direct message's text reaches its two members and no one else in the workspace.

    Alan can see a public channel, so his search runs its channel filter rather than returning
    early; Ada finding her own message and Grace finding it too show the DM is searchable at all.
    """
    alan = tokens.header(user_id=uuid.uuid4(), name="Alan Turing", email="alan@collabhub.example")
    await make_channel(client, ada, "general")
    opened = await client.post(
        "/api/v1/channels/dm", json={"userId": str(tokens.GRACE)}, headers=ada
    )
    assert opened.status_code == 200, opened.text
    sent = await send(client, ada, opened.json()["id"], "the launch date is the 14th")
    await index.index(sent, workspace_id=tokens.WORKSPACE)

    assert await found(client, grace, "launch") == ["the launch date is the 14th"]
    assert await found(client, ada, "launch") == ["the launch date is the 14th"]
    assert await found(client, alan, "launch") == []


# --- deleted messages ------------------------------------------------------------


async def test_a_message_deleted_after_it_was_indexed_is_not_returned(client, ada, tokens, index):
    """Hydration, not the index, keeps a deleted message's text out of results."""
    channel = await make_channel(client, ada)
    sent = await send(client, ada, channel["id"], "the wifi password is hunter2")
    await index.index(sent, workspace_id=tokens.WORKSPACE)
    await client.delete(f"/api/v1/messages/{sent['id']}", headers=ada)

    assert await found(client, ada, "password") == []


# --- threads ---------------------------------------------------------------------


async def reply(client, headers, channel_id, root_id, body):
    response = await client.post(
        f"/api/v1/channels/{channel_id}/messages",
        json={"body": body, "threadRootId": root_id},
        headers=headers,
    )
    assert response.status_code == 201, response.text
    return response.json()


async def test_a_reply_is_not_a_result_but_its_root_is(client, ada, tokens, index):
    """R12: the index still holds the reply; hydration drops it. Roots still match."""
    channel = await make_channel(client, ada)
    root = await send(client, ada, channel["id"], "who handles the zebrafish deploy")
    answer = await reply(
        client, ada, channel["id"], root["id"], "narwhal owns the zebrafish deploy"
    )
    await index.index(root, workspace_id=tokens.WORKSPACE)
    await index.index(answer, workspace_id=tokens.WORKSPACE)

    assert await found(client, ada, "narwhal") == []
    assert await found(client, ada, "who handles") == ["who handles the zebrafish deploy"]


async def test_a_search_result_carries_its_summary(client, ada, tokens, index):
    """Decision 27: a zero summary on a result would overwrite "2 replies" in the SPA."""
    channel = await make_channel(client, ada)
    root = await send(client, ada, channel["id"], "pelican rota for the week")
    await reply(client, ada, channel["id"], root["id"], "one")
    await reply(client, ada, channel["id"], root["id"], "two")
    await index.index(root, workspace_id=tokens.WORKSPACE)

    [item] = (await search(client, ada, "pelican")).json()["items"]

    assert item["replyCount"] == 2


# --- failures and limits --------------------------------------------------------


async def test_before_anything_is_indexed_search_is_empty_not_an_error(client, ada, elasticsearch):
    """No `messages` alias yet — the Worker has never run."""
    await make_channel(client, ada)

    response = await search(client, ada, "anything")

    assert response.status_code == 200
    assert response.json() == {"items": [], "nextCursor": None}


async def test_elasticsearch_being_down_is_a_503(client_for, ada):
    async with client_for(elasticsearch_url="http://127.0.0.1:1") as client:
        # A visible channel, or the search never reaches Elasticsearch at all.
        await make_channel(client, ada)
        response = await search(client, ada, "anything")

    assert response.status_code == 503
    assert response.headers["content-type"] == "application/problem+json"
    assert response.json()["type"] == "https://collabhub.example/problems/service-unavailable"


async def test_a_blank_query_is_a_400(client, ada, index):
    response = await search(client, ada, "   ")

    assert response.status_code == 400
    assert "q" in response.json()["errors"]


@pytest.mark.parametrize(
    "cursor",
    [
        pytest.param(encode_cursor(str(uuid.uuid4()), "extra"), id="two-parts"),
        pytest.param(encode_cursor("not-a-uuid"), id="not-a-uuid"),
    ],
)
async def test_a_cursor_that_decodes_but_is_not_ours_is_a_400(client, ada, tokens, index, cursor):
    """The same 400, with the same field error, as a cursor that is not base64 at all.

    A part that is not a UUID is handed to Elasticsearch as `search_after`,
    which sorts it against the ids as a string and answers — a page from
    nowhere in particular rather than an error.
    """
    channel = await make_channel(client, ada)
    await index.index(
        await send(client, ada, channel["id"], "standup notes"), workspace_id=tokens.WORKSPACE
    )

    response = await search(client, ada, "standup", cursor=cursor)

    assert response.status_code == 400
    assert response.json().get("errors", {}).get("cursor") == ["Malformed cursor"]


# --- filters: from, in, after, before (issue gh-18) --------------------------------

NO_WORDS = "Enter something to search for, or a filter."


async def test_from_keeps_one_authors_messages_and_several_mean_any(
    client, ada, grace, tokens, index
):
    channel = await make_channel(client, ada)
    await put(client, index, tokens, ada, channel["id"], "standup from ada")
    await put(client, index, tokens, grace, channel["id"], "standup from grace")

    only_grace = await found_with(client, ada, {"q": "standup", "from": str(tokens.GRACE)})
    either = await found_with(
        client, ada, {"q": "standup", "from": [str(tokens.ADA), str(tokens.GRACE)]}
    )

    assert only_grace == ["standup from grace"]
    assert either == ["standup from grace", "standup from ada"]


async def test_from_takes_any_user_id_and_checks_no_membership(client, ada, grace, tokens, index):
    """A user who left is just an id: Messaging holds no workspace membership to check."""
    channel = await make_channel(client, ada)
    await put(client, index, tokens, grace, channel["id"], "standup from grace")

    stranger = await found_with(client, ada, {"q": "standup", "from": str(uuid.uuid4())})
    beside = await found_with(
        client, ada, {"q": "standup", "from": [str(uuid.uuid4()), str(tokens.GRACE)]}
    )

    assert stranger == []
    assert beside == ["standup from grace"]


async def test_in_keeps_one_channel_and_several_mean_any(client, ada, tokens, index):
    a, b, c = [await make_channel(client, ada, name) for name in ("alpha", "bravo", "charlie")]
    for channel, body in ((a, "standup alpha"), (b, "standup bravo"), (c, "standup charlie")):
        await put(client, index, tokens, ada, channel["id"], body)

    one = await found_with(client, ada, {"q": "standup", "in": a["id"]})
    two = await found_with(client, ada, {"q": "standup", "in": [a["id"], b["id"]]})

    assert one == ["standup alpha"]
    assert two == ["standup bravo", "standup alpha"]


async def test_an_in_with_nothing_visible_never_asks_elasticsearch(client_for, ada):
    """`in` ∩ visible empty → an empty page without a question to Elasticsearch.

    Elasticsearch is unreachable here, so any request to it is a 503. The positive
    half: the same client with `in` naming Ada's own channel does ask, and gets the 503.
    """
    async with client_for(elasticsearch_url="http://127.0.0.1:1") as client:
        mine = await make_channel(client, ada)

        nowhere = await client.get(
            SEARCH, params={"q": "anything", "in": str(uuid.uuid4())}, headers=ada
        )
        asked = await client.get(SEARCH, params={"q": "anything", "in": mine["id"]}, headers=ada)

    assert nowhere.status_code == 200, nowhere.text
    assert nowhere.json() == {"items": [], "nextCursor": None}
    assert asked.status_code == 503


async def test_from_in_and_after_together_need_all_three(client, ada, grace, tokens, index):
    """Each extra message is let through by dropping exactly one filter."""
    a = await make_channel(client, ada, "alpha")
    b = await make_channel(client, ada, "bravo")
    await put(client, index, tokens, grace, a["id"], "grace too early", at=at(8))
    await put(client, index, tokens, ada, a["id"], "ada right place", at=at(10))
    await put(client, index, tokens, grace, b["id"], "grace elsewhere", at=at(10))
    await put(client, index, tokens, grace, a["id"], "the target", at=at(10))
    everything = {"from": str(tokens.GRACE), "in": a["id"], "after": at(9)}

    assert await found_with(client, ada, everything) == ["the target"]
    for dropped, let_in in (
        ("from", "ada right place"),
        ("in", "grace elsewhere"),
        ("after", "grace too early"),
    ):
        params = {k: v for k, v in everything.items() if k != dropped}
        assert let_in in await found_with(client, ada, params), dropped


async def test_an_in_channel_you_cannot_see_is_an_empty_page(client, ada, grace, tokens, index):
    """The same JSON as a visible channel with no hits: search never confirms it exists."""
    general = await make_channel(client, ada, "general")
    quiet = await make_channel(client, ada, "quiet")
    private = await make_channel(client, ada, "leadership", kind="private")
    await put(client, index, tokens, ada, general["id"], "roadmap in general")
    await put(client, index, tokens, ada, private["id"], "roadmap in leadership")

    # Not short-circuited: Grace sees `general`, so her search does reach the filters.
    assert await found(client, grace, "roadmap") == ["roadmap in general"]
    blocked = await client.get(SEARCH, params={"q": "roadmap", "in": private["id"]}, headers=grace)
    no_hits = await client.get(SEARCH, params={"q": "roadmap", "in": quiet["id"]}, headers=grace)

    assert blocked.status_code == 200
    assert blocked.json() == {"items": [], "nextCursor": None}
    assert blocked.json() == no_hits.json()
    # And it is there for a member.
    assert await found_with(client, ada, {"q": "roadmap", "in": private["id"]}) == [
        "roadmap in leadership"
    ]


async def test_a_dm_can_be_an_in_filter(client, ada, grace, tokens, index):
    alan = tokens.header(user_id=uuid.uuid4(), name="Alan Turing", email="alan@collabhub.example")
    general = await make_channel(client, ada, "general")
    opened = await client.post(
        "/api/v1/channels/dm", json={"userId": str(tokens.GRACE)}, headers=ada
    )
    assert opened.status_code == 200, opened.text
    dm = opened.json()["id"]
    await put(client, index, tokens, ada, dm, "launch notes in the dm")
    await put(client, index, tokens, ada, general["id"], "launch notes in the open")

    params = {"q": "launch", "in": dm}

    assert await found_with(client, ada, params) == ["launch notes in the dm"]
    assert await found_with(client, grace, params) == ["launch notes in the dm"]
    # Alan sees `general`, so he reaches the filter; the DM is not his.
    assert await found(client, alan, "launch") == ["launch notes in the open"]
    assert await found_with(client, alan, params) == []


async def test_after_is_inclusive_and_before_exclusive(client, ada, tokens, index):
    channel = await make_channel(client, ada)
    for hour in (9, 10, 11):
        await put(client, index, tokens, ada, channel["id"], f"at {hour}", at=at(hour))

    assert await found_with(client, ada, {"after": at(10)}) == ["at 11", "at 10"]
    assert await found_with(client, ada, {"before": at(10)}) == ["at 9"]
    assert await found_with(client, ada, {"after": at(9), "before": at(11)}) == ["at 10", "at 9"]
    # An offset is honoured: 11:00+01:00 is 10:00Z, so 10:00Z itself is kept.
    assert await found_with(client, ada, {"after": "2026-11-01T11:00:00+01:00"}) == [
        "at 11",
        "at 10",
    ]


async def test_filters_without_words_return_visible_top_level_messages_newest_first(
    client, ada, grace, tokens, index
):
    general = await make_channel(client, ada, "general")
    theirs = await make_channel(client, grace, "grace-private", kind="private")
    root = await put(client, index, tokens, ada, general["id"], "a root by ada")
    await put(client, index, tokens, grace, general["id"], "first from grace")
    await put(client, index, tokens, grace, general["id"], "second from grace")
    answer = await reply(client, grace, general["id"], root["id"], "a reply from grace")
    await index.index(answer, workspace_id=tokens.WORKSPACE)
    gone = await put(client, index, tokens, grace, general["id"], "deleted from grace")
    assert (await client.delete(f"/api/v1/messages/{gone['id']}", headers=grace)).status_code == 200
    await put(client, index, tokens, grace, theirs["id"], "private from grace")

    assert await found_with(client, ada, {"from": str(tokens.GRACE)}) == [
        "second from grace",
        "first from grace",
    ]


@pytest.mark.parametrize(
    "params",
    [pytest.param({}, id="no-q"), pytest.param({"q": ""}, id="blank-q")],
)
async def test_q_may_be_absent_or_blank_with_a_filter(client, ada, grace, tokens, index, params):
    channel = await make_channel(client, ada)
    await put(client, index, tokens, grace, channel["id"], "grace says hi")

    assert await found_with(client, ada, {**params, "from": str(tokens.GRACE)}) == ["grace says hi"]


@pytest.mark.parametrize(
    "params",
    [pytest.param({}, id="no-q"), pytest.param({"q": "  "}, id="blank-q")],
)
async def test_no_words_and_no_filter_is_a_400(client, ada, index, params):
    await make_channel(client, ada)

    response = await client.get(SEARCH, params=params, headers=ada)

    assert response.status_code == 400
    assert response.json()["errors"]["q"] == [NO_WORDS]
    assert response.json()["detail"] == NO_WORDS


@pytest.mark.parametrize(
    ("params", "field", "message"),
    [
        pytest.param(
            {"from": [str(uuid.uuid4()) for _ in range(11)]},
            "from",
            "At most 10 people.",
            id="eleven-from",
        ),
        pytest.param(
            {"in": [str(uuid.uuid4()) for _ in range(11)]},
            "in",
            "At most 10 channels.",
            id="eleven-in",
        ),
        pytest.param({"from": "grace"}, "from", "Not a user id.", id="from-not-a-uuid"),
        pytest.param({"in": "x"}, "in", "Not a channel id.", id="in-not-a-uuid"),
        pytest.param(
            {"after": "2026-11-01"},
            "after",
            "Use an ISO 8601 timestamp with an offset.",
            id="after-no-time",
        ),
        pytest.param(
            {"before": "soon"},
            "before",
            "Use an ISO 8601 timestamp with an offset.",
            id="before-not-a-date",
        ),
        pytest.param(
            {"after": "2026-11-01T10:00:00Z", "before": "2026-11-01T10:00:00Z"},
            "before",
            "Must be later than after.",
            id="after-equals-before",
        ),
    ],
)
async def test_a_filter_that_is_not_valid_is_a_400_on_its_field(
    client, ada, index, params, field, message
):
    # A visible channel, so nothing returns early before the filters are read.
    await make_channel(client, ada)

    response = await client.get(SEARCH, params={"q": "standup", **params}, headers=ada)

    assert response.status_code == 400, response.text
    assert response.headers["content-type"] == "application/problem+json"
    assert response.json()["errors"] == {field: [message]}
    assert response.json()["detail"] == message


async def test_ten_of_each_filter_is_accepted(client, ada, grace, tokens, index):
    """The boundary's positive half, beside the 400 above — green by design at red."""
    channel = await make_channel(client, ada)
    await put(client, index, tokens, grace, channel["id"], "standup from grace")
    params = {
        "q": "standup",
        "from": [str(tokens.GRACE)] + [str(uuid.uuid4()) for _ in range(9)],
        "in": [channel["id"]] + [str(uuid.uuid4()) for _ in range(9)],
    }

    assert await found_with(client, ada, params) == ["standup from grace"]


async def test_paging_a_date_range_without_words(client, ada, tokens, index):
    channel = await make_channel(client, ada)
    sent = {}
    for body, when in (
        ("before the range", at(8, 1)),
        ("first in range", at(9, 2)),
        ("second in range", at(10, 2)),
        ("third in range", at(11, 2)),
        ("after the range", at(9, 5)),
    ):
        sent[body] = await put(client, index, tokens, ada, channel["id"], body, at=when)
    window = {"after": at(0, 2), "before": at(0, 3)}

    first = await page_with(client, ada, {**window, "limit": 2})
    second = await page_with(client, ada, {**window, "limit": 2, "cursor": first["nextCursor"]})

    assert [m["body"] for m in first["items"]] == ["third in range", "second in range"]
    assert first["nextCursor"] is not None
    assert [m["body"] for m in second["items"]] == ["first in range"]
    assert second["nextCursor"] is None


async def test_a_filtered_page_can_be_short_and_still_have_more(client, ada, grace, tokens, index):
    """Hydration drops the deleted newest; only `nextCursor: null` means the end."""
    channel = await make_channel(client, ada)
    await put(client, index, tokens, grace, channel["id"], "grace one")
    await put(client, index, tokens, grace, channel["id"], "grace two")
    newest = await put(client, index, tokens, grace, channel["id"], "grace three")
    await client.delete(f"/api/v1/messages/{newest['id']}", headers=grace)
    params = {"from": str(tokens.GRACE), "limit": 2}

    first = await page_with(client, ada, params)
    second = await page_with(client, ada, {**params, "cursor": first["nextCursor"]})

    assert [m["body"] for m in first["items"]] == ["grace two"]
    assert first["nextCursor"] is not None
    assert [m["body"] for m in second["items"]] == ["grace one"]
    assert second["nextCursor"] is None


async def test_leaving_a_private_channel_drops_it_from_an_in_search(
    client, ada, grace, tokens, index
):
    general = await make_channel(client, ada, "general")
    private = await make_channel(client, ada, "leadership", kind="private")
    await put(client, index, tokens, ada, general["id"], "roadmap in general")
    await put(client, index, tokens, ada, private["id"], "roadmap in leadership")
    added = await client.post(
        f"/api/v1/channels/{private['id']}/members", json={"userId": str(tokens.GRACE)}, headers=ada
    )
    assert added.status_code == 201, added.text
    params = {"q": "roadmap", "in": private["id"]}

    assert await found_with(client, grace, params) == ["roadmap in leadership"]
    removed = await client.delete(
        f"/api/v1/channels/{private['id']}/members/{tokens.GRACE}", headers=ada
    )
    assert removed.status_code == 204

    assert await found_with(client, grace, params) == []
    # Grace still searches: general is hers, so the empty page above is the filter, not no access.
    assert await found(client, grace, "roadmap") == ["roadmap in general"]


async def test_a_cursor_reused_with_other_filters_pages_the_new_results(
    client, ada, grace, tokens, index
):
    """Decision 4: no check ties a cursor to its filters; it is just an id to resume after."""
    channel = await make_channel(client, ada)
    await put(client, index, tokens, ada, channel["id"], "standup ada one")
    await put(client, index, tokens, grace, channel["id"], "standup grace one")
    await put(client, index, tokens, ada, channel["id"], "standup ada two")
    await put(client, index, tokens, grace, channel["id"], "standup grace two")

    first = (await search(client, ada, "standup", limit=2)).json()
    assert [m["body"] for m in first["items"]] == ["standup grace two", "standup ada two"]

    reused = await client.get(
        SEARCH,
        params={"q": "standup", "from": str(tokens.GRACE), "cursor": first["nextCursor"]},
        headers=ada,
    )

    assert reused.status_code == 200, reused.text
    assert [m["body"] for m in reused.json()["items"]] == ["standup grace one"]
