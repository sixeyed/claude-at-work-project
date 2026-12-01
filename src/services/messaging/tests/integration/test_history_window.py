"""History around a message, and paging back towards the present (doc 02 §3.1.1, gh-19).

`?around=` answers a window centred on a message; `prevCursor` and
`?direction=newer` walk it forward to the present; `nextCursor` still walks
older. Thirty top-level messages `m01…m30`, posted in order, so a body names its
place and an expected window reads off the page.

Every test is real at red: today the route ignores `around` and `direction` and
answers the newest page.
"""

from __future__ import annotations

import pytest

from shared import encode_cursor, uuid7

TOTAL = 30


def name(i: int) -> str:
    return f"m{i:02d}"


async def make_channel(client, headers, channel_name="general", **body) -> dict:
    response = await client.post(
        "/api/v1/channels", json={"name": channel_name, **body}, headers=headers
    )
    assert response.status_code == 201, response.text
    return response.json()


async def post(client, headers, channel_id, body, **extra) -> dict:
    response = await client.post(
        f"/api/v1/channels/{channel_id}/messages", json={"body": body, **extra}, headers=headers
    )
    assert response.status_code == 201, response.text
    return response.json()


async def fill(client, headers, channel_id, count=TOTAL) -> dict[str, dict]:
    """`m01…m<count>` in order; returns them by body."""
    return {name(i): await post(client, headers, channel_id, name(i)) for i in range(1, count + 1)}


async def page(client, headers, channel_id, **params):
    return await client.get(
        f"/api/v1/channels/{channel_id}/messages", params=params, headers=headers
    )


async def ok(client, headers, channel_id, **params) -> dict:
    response = await page(client, headers, channel_id, **params)
    assert response.status_code == 200, response.text
    return response.json()


def bodies(body: dict) -> list[str]:
    return [m["body"] for m in body["items"]]


def run(first: int, last: int) -> list[str]:
    """`m<last>…m<first>` — newest first, as a page reads."""
    return [name(i) for i in range(last, first - 1, -1)]


@pytest.fixture
async def seeded(client, ada):
    channel = await make_channel(client, ada)
    return channel, await fill(client, ada, channel["id"])


async def test_around_centres_on_the_message(client, ada, seeded):
    """Breaks if `around` is ignored (the newest page) or the window isn't half older, anchor, half newer."""
    channel, m = seeded

    body = await ok(client, ada, channel["id"], around=m["m15"]["id"], limit=10)

    assert bodies(body) == run(10, 19)
    assert body["nextCursor"] is not None
    assert body["prevCursor"] is not None


async def test_around_the_oldest_has_nothing_older(client, ada, seeded):
    """The older side is short and is not filled from the newer one; the oldest end has no `nextCursor`."""
    channel, m = seeded

    body = await ok(client, ada, channel["id"], around=m["m01"]["id"], limit=10)

    assert bodies(body) == run(1, 5)
    assert body["nextCursor"] is None
    assert body["prevCursor"] is not None


async def test_around_the_newest_reaches_the_present(client, ada, seeded):
    """Both sides of the boundary with the test above: the present has no `prevCursor`, but older rows remain."""
    channel, m = seeded

    body = await ok(client, ada, channel["id"], around=m["m30"]["id"], limit=10)

    assert bodies(body) == run(25, 30)
    assert body["prevCursor"] is None
    assert body["nextCursor"] is not None


async def test_newer_pages_walk_from_a_window_to_the_present(client, ada, seeded):
    """Breaks if `direction=newer` skips or repeats a row, or a page isn't newest first."""
    channel, m = seeded
    window = await ok(client, ada, channel["id"], around=m["m05"]["id"], limit=4)
    assert bodies(window) == run(3, 6)

    collected = bodies(window)
    pages = []
    cursor = window["prevCursor"]
    for _ in range(20):
        assert cursor is not None
        newer = await ok(client, ada, channel["id"], cursor=cursor, direction="newer", limit=4)
        pages.append(newer)
        assert bodies(newer) == sorted(bodies(newer), reverse=True)
        collected = bodies(newer) + collected
        cursor = newer["prevCursor"]
        if cursor is None:
            break

    assert collected == run(3, 30)
    assert pages[-1]["prevCursor"] is None
    assert len(pages) == 6


async def test_older_pages_continue_below_a_window(client, ada, seeded):
    """The window's `nextCursor`, with no `direction`, pages older exactly as it always has."""
    channel, m = seeded
    window = await ok(client, ada, channel["id"], around=m["m05"]["id"], limit=4)

    older = await ok(client, ada, channel["id"], cursor=window["nextCursor"], limit=4)

    assert bodies(older) == ["m02", "m01"]
    assert older["nextCursor"] is None


async def test_an_older_page_points_back_to_the_page_before_it(client, ada, seeded):
    """Page 2's `prevCursor` leads back to exactly page 1 — the wire never lies about "newer rows exist"."""
    channel, _ = seeded
    first = await ok(client, ada, channel["id"], limit=10)
    second = await ok(client, ada, channel["id"], cursor=first["nextCursor"], limit=10)
    assert second["prevCursor"] is not None

    back = await ok(
        client, ada, channel["id"], cursor=second["prevCursor"], direction="newer", limit=10
    )

    assert [m["id"] for m in back["items"]] == [m["id"] for m in first["items"]]
    assert back["prevCursor"] is None


async def test_the_latest_page_has_a_null_prev_cursor(client, ada, seeded):
    """The key is present and null on a non-empty channel — "no rows newer" is an answer, not an absence."""
    channel, _ = seeded

    body = await ok(client, ada, channel["id"], limit=10)

    assert body["items"]
    assert "prevCursor" in body
    assert body["prevCursor"] is None


async def test_an_empty_older_page_points_back_at_its_cursor(client, ada, seeded):
    """Decision 11: a cursor at the oldest row has nothing below it; its `prevCursor` is the cursor itself."""
    channel, m = seeded
    cursor = encode_cursor(str(m["m01"]["id"]))

    body = await ok(client, ada, channel["id"], cursor=cursor)

    assert body["items"] == []
    assert body["nextCursor"] is None
    assert body["prevCursor"] == cursor
    forward = await ok(
        client, ada, channel["id"], cursor=body["prevCursor"], direction="newer", limit=2
    )
    assert bodies(forward) == ["m03", "m02"]


async def test_a_tombstone_is_in_a_window_and_can_anchor_one(client, ada, seeded):
    """Breaks if a deleted message is filtered out of a window or refused as an anchor (Req 8)."""
    channel, m = seeded
    deleted = await client.delete(f"/api/v1/messages/{m['m15']['id']}", headers=ada)
    assert deleted.status_code in (200, 204), deleted.text

    body = await ok(client, ada, channel["id"], around=m["m15"]["id"], limit=10)

    [row] = [x for x in body["items"] if x["id"] == m["m15"]["id"]]
    assert row["body"] == ""
    assert row["deletedAt"] is not None
    assert len(body["items"]) == 10


async def test_around_a_reply_is_404(client, ada, seeded):
    """A reply has no place in channel history, so it can't centre a window."""
    channel, m = seeded
    reply = await post(client, ada, channel["id"], "a reply", threadRootId=m["m10"]["id"])

    response = await page(client, ada, channel["id"], around=reply["id"])

    assert response.status_code == 404
    assert response.json()["detail"] == "No such message."


async def test_around_a_message_in_another_channel_is_404(client, ada, seeded):
    """Both channels are Ada's and visible: only the channel decides."""
    channel, _ = seeded
    other = await make_channel(client, ada, "random")
    elsewhere = await post(client, ada, other["id"], "over there")

    response = await page(client, ada, channel["id"], around=elsewhere["id"])

    assert response.status_code == 404
    assert response.json()["detail"] == "No such message."


async def test_around_a_message_you_cannot_see_answers_as_an_unknown_one(
    client, ada, grace, seeded
):
    """CH004: Ada's private-channel message, asked by Grace through a channel she sees, looks like an unknown id."""
    channel, _ = seeded
    private = await make_channel(client, ada, "leadership", kind="private")
    secret = await post(client, ada, private["id"], "reorg")

    hidden = await page(client, grace, channel["id"], around=secret["id"])
    unknown = await page(client, grace, channel["id"], around=str(uuid7()))

    assert hidden.status_code == 404
    assert hidden.status_code == unknown.status_code
    assert hidden.json()["detail"] == "No such message."
    # traceId is generated per request, so it is the one field that differs.
    without_trace = {k: v for k, v in hidden.json().items() if k != "traceId"}
    assert without_trace == {k: v for k, v in unknown.json().items() if k != "traceId"}


async def test_around_a_message_from_another_workspace_is_404(client, ada, tokens, seeded):
    """Tenancy: the anchor must be in the caller's own channel, whoever owns the id."""
    _, m = seeded
    elsewhere = tokens.header(workspace_id=tokens.OTHER_WORKSPACE)
    theirs = await make_channel(client, elsewhere, "general")

    response = await page(client, elsewhere, theirs["id"], around=m["m15"]["id"])

    assert response.status_code == 404
    assert response.json()["detail"] == "No such message."


async def test_an_invisible_channel_is_no_such_channel_before_the_anchor_is_looked_at(
    client, ada, grace
):
    """Guard order: the channel first. Ada, who can see it, gets the window — the positive half."""
    private = await make_channel(client, ada, "leadership", kind="private")
    secret = await post(client, ada, private["id"], "reorg")

    refused = await page(client, grace, private["id"], around=secret["id"])
    allowed = await ok(client, ada, private["id"], around=secret["id"])

    assert refused.status_code == 404
    assert refused.json()["detail"] == "No such channel."
    assert bodies(allowed) == ["reorg"]
    assert "prevCursor" in allowed


@pytest.mark.parametrize(
    ("params", "field"),
    [
        pytest.param({"around": "A", "cursor": "C"}, "around", id="around-with-cursor"),
        pytest.param({"around": "A", "direction": "newer"}, "direction", id="around-with-newer"),
        pytest.param({"direction": "newer"}, "direction", id="newer-without-cursor"),
        pytest.param({"direction": "sideways"}, None, id="unknown-direction"),
        pytest.param({"around": "not-a-uuid"}, None, id="malformed-around"),
    ],
)
async def test_parameters_that_do_not_combine_are_400(client, ada, seeded, params, field):
    """Breaks if a combination is silently ignored and the caller is served a page they didn't ask for."""
    channel, m = seeded
    resolved = {
        k: (m["m15"]["id"] if v == "A" else encode_cursor(str(m["m10"]["id"])) if v == "C" else v)
        for k, v in params.items()
    }

    response = await page(client, ada, channel["id"], **resolved)

    assert response.status_code == 400, response.text
    if field:
        assert response.json()["errors"][field]
