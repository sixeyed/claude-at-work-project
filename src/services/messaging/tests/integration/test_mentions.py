"""Mentions over REST (issue gh-29, doc 02 §3.1.8): rows, the three seen rules, access, the list.

A mention is a `<@userId>` token in a body; `mentions.sync` keeps a row per
(message, person) in step with the text on every write. Everything a reader sees
comes from three routes — `GET /mentions`, `GET /mentions/count` and the channel's
`mentionCount` — so each test drives the writes through the real routes and reads
the answer back the way the SPA does.

The broadcast is in `test_mentions_realtime.py`.
"""

from __future__ import annotations

import asyncio
import uuid

import pytest
from sqlalchemy import text

ALAN = uuid.uuid4()
STRANGER = uuid.uuid4()

TOO_MANY = "A message can mention at most 20 people."


def tok(user_id) -> str:
    return f"<@{user_id}>"


def crowd(count: int) -> str:
    return " ".join(tok(uuid.uuid4()) for _ in range(count))


@pytest.fixture
def alan(tokens) -> dict[str, str]:
    return tokens.header(user_id=ALAN, name="Alan Turing", email="alan@collabhub.example")


async def make_channel(client, headers, name="general", **body) -> dict:
    response = await client.post("/api/v1/channels", json={"name": name, **body}, headers=headers)
    assert response.status_code == 201, response.text
    return response.json()


async def add_member(client, headers, channel_id, user_id) -> None:
    response = await client.post(
        f"/api/v1/channels/{channel_id}/members", json={"userId": str(user_id)}, headers=headers
    )
    assert response.status_code == 201, response.text


async def remove_member(client, headers, channel_id, user_id) -> None:
    response = await client.delete(
        f"/api/v1/channels/{channel_id}/members/{user_id}", headers=headers
    )
    assert response.status_code == 204, response.text


async def send(client, headers, channel_id, body, **extra) -> dict:
    response = await client.post(
        f"/api/v1/channels/{channel_id}/messages", json={"body": body, **extra}, headers=headers
    )
    assert response.status_code == 201, response.text
    return response.json()


async def edit(client, headers, message, body):
    return await client.patch(
        f"/api/v1/messages/{message['id']}",
        json={"body": body, "version": message["version"]},
        headers=headers,
    )


async def edited(client, headers, message, body) -> dict:
    response = await edit(client, headers, message, body)
    assert response.status_code == 200, response.text
    return response.json()


async def mark(client, headers, channel_id, message_id) -> None:
    response = await client.post(
        f"/api/v1/channels/{channel_id}/read", json={"messageId": str(message_id)}, headers=headers
    )
    assert response.status_code == 204, response.text


async def listed(client, headers, query="") -> dict:
    response = await client.get(f"/api/v1/mentions{query}", headers=headers)
    assert response.status_code == 200, response.text
    return response.json()


async def entries(client, headers) -> dict[str, dict]:
    """The caller's whole list, by message id."""
    return {item["messageId"]: item for item in (await listed(client, headers))["items"]}


async def new_count(client, headers) -> int:
    response = await client.get("/api/v1/mentions/count", headers=headers)
    assert response.status_code == 200, response.text
    return response.json()["newCount"]


async def channel_count(client, headers, channel_id) -> int:
    response = await client.get(f"/api/v1/channels/{channel_id}", headers=headers)
    assert response.status_code == 200, response.text
    return response.json()["mentionCount"]


async def click(client, headers, message_id):
    return await client.post(f"/api/v1/mentions/{message_id}/seen", headers=headers)


# --- who a mention reaches (Req 3) -----------------------------------------------


async def test_a_mention_in_a_public_channel_reaches_grace(client, ada, grace, tokens):
    """One entry with every field, the total, and the channel's own pill."""
    channel = await make_channel(client, ada)
    sent = await send(client, ada, channel["id"], f"{tok(tokens.GRACE)} can you look?")

    items = (await listed(client, grace))["items"]

    assert len(items) == 1
    assert items[0] == {
        "messageId": sent["id"],
        "channelId": channel["id"],
        "threadRootId": None,
        "authorId": str(tokens.ADA),
        "body": f"{tok(tokens.GRACE)} can you look?",
        "createdAt": sent["createdAt"],
        "editedAt": None,
        "isNew": True,
    }
    assert await new_count(client, grace) == 1
    assert await channel_count(client, grace, channel["id"]) == 1
    assert await channel_count(client, ada, channel["id"]) == 0


async def test_mentioning_yourself_creates_nothing(client, ada, grace, tokens):
    """Ada's count is 0 and Grace's, from the same message, is 1 — so only the author rule stops it."""
    channel = await make_channel(client, ada)
    await send(client, ada, channel["id"], f"{tok(tokens.ADA)} {tok(tokens.GRACE)}")

    assert await new_count(client, grace) == 1
    assert await new_count(client, ada) == 0
    assert (await listed(client, ada))["items"] == []


async def test_a_non_member_of_a_private_channel_gets_nothing_and_the_text_is_kept(
    client, ada, grace, alan, tokens
):
    """Grace is added afterwards, so her channel is visible and only the membership rule stops her."""
    channel = await make_channel(client, ada, "launch-plans", kind="private")
    await add_member(client, ada, channel["id"], ALAN)

    sent = await send(client, ada, channel["id"], f"{tok(ALAN)} {tok(tokens.GRACE)} plans")

    assert await new_count(client, alan) == 1
    await add_member(client, ada, channel["id"], tokens.GRACE)
    assert await new_count(client, grace) == 0
    assert (await listed(client, grace))["items"] == []
    assert tok(tokens.GRACE) in sent["body"]


async def test_another_workspaces_token_sees_nothing(client, ada, grace, tokens):
    """A token for a stranger is kept without error; with another workspace's token it shows nothing."""
    channel = await make_channel(client, ada)
    await send(client, ada, channel["id"], f"{tok(STRANGER)} {tok(tokens.GRACE)}")
    stranger = tokens.header(user_id=STRANGER, workspace_id=tokens.OTHER_WORKSPACE)

    assert await new_count(client, grace) == 1
    assert await new_count(client, stranger) == 0
    assert (await listed(client, stranger))["items"] == []


async def test_a_mention_in_a_dm_counts(client, ada, grace, tokens):
    """*Paths*: a DM is a channel like any other for a mention."""
    dm = (
        await client.post("/api/v1/channels/dm", json={"userId": str(tokens.GRACE)}, headers=ada)
    ).json()
    await send(client, ada, dm["id"], f"{tok(tokens.GRACE)} lunch?")

    assert await new_count(client, grace) == 1
    assert await channel_count(client, grace, dm["id"]) == 1


# --- at most 20 (Req 4) -----------------------------------------------------------


async def test_twenty_one_people_are_refused_and_nothing_is_saved(client, ada):
    channel = await make_channel(client, ada)

    response = await client.post(
        f"/api/v1/channels/{channel['id']}/messages", json={"body": crowd(21)}, headers=ada
    )

    assert response.status_code == 400
    assert response.headers["content-type"] == "application/problem+json"
    assert response.json()["detail"] == TOO_MANY
    assert response.json()["errors"]["body"] == [TOO_MANY]
    history = await client.get(f"/api/v1/channels/{channel['id']}/messages", headers=ada)
    assert history.json()["items"] == []


async def test_twenty_people_are_accepted_and_grace_twice_counts_once(client, ada, grace, tokens):
    channel = await make_channel(client, ada)
    body = f"{crowd(19)} {tok(tokens.GRACE)} {tok(tokens.GRACE)} {tok(tokens.GRACE)}"

    sent = await send(client, ada, channel["id"], body)

    assert [i["messageId"] for i in (await listed(client, grace))["items"]] == [sent["id"]]
    assert await new_count(client, grace) == 1


async def test_an_edit_past_twenty_is_refused_and_keeps_the_old_mentions(
    client, ada, grace, tokens
):
    channel = await make_channel(client, ada)
    sent = await send(client, ada, channel["id"], f"{tok(tokens.GRACE)} hi")

    response = await edit(client, ada, sent, crowd(21))

    assert response.status_code == 400
    assert response.json()["detail"] == TOO_MANY
    assert response.json()["errors"]["body"] == [TOO_MANY]
    kept = (await client.get(f"/api/v1/messages/{sent['id']}", headers=ada)).json()
    assert (kept["body"], kept["version"]) == (sent["body"], sent["version"])
    assert (await entries(client, grace))[sent["id"]]["isNew"] is True


# --- an edit follows the text (Req 9) ---------------------------------------------


async def test_an_edit_that_removes_grace_removes_her_mention(client, ada, grace, tokens):
    channel = await make_channel(client, ada)
    sent = await send(client, ada, channel["id"], f"{tok(tokens.GRACE)} look")
    assert await new_count(client, grace) == 1

    await edited(client, ada, sent, "never mind")

    assert await new_count(client, grace) == 0
    assert (await listed(client, grace))["items"] == []
    assert await channel_count(client, grace, channel["id"]) == 0


async def test_an_edit_that_adds_grace_mentions_her_as_new(client, ada, grace, tokens):
    channel = await make_channel(client, ada)
    sent = await send(client, ada, channel["id"], "look")
    assert await new_count(client, grace) == 0

    await edited(client, ada, sent, f"{tok(tokens.GRACE)} look")

    assert (await entries(client, grace))[sent["id"]]["isNew"] is True
    assert await new_count(client, grace) == 1


async def test_a_mention_removed_and_added_back_is_new_again(client, ada, grace, tokens):
    """*Where the rules meet* #2: seen by a click, removed, added back — new, whatever it was."""
    channel = await make_channel(client, ada)
    sent = await send(client, ada, channel["id"], f"{tok(tokens.GRACE)} look")
    assert (await click(client, grace, sent["id"])).status_code == 204
    assert (await entries(client, grace))[sent["id"]]["isNew"] is False

    removed = await edited(client, ada, sent, "look")
    await edited(client, ada, removed, f"{tok(tokens.GRACE)} look again")

    assert (await entries(client, grace))[sent["id"]]["isNew"] is True
    assert await new_count(client, grace) == 1


async def test_an_edit_keeping_grace_keeps_her_seen_state(client, ada, grace, tokens):
    """Decision 14: the token is kept, so the row and its state are."""
    channel = await make_channel(client, ada)
    sent = await send(client, ada, channel["id"], f"{tok(tokens.GRACE)} look")
    assert (await click(client, grace, sent["id"])).status_code == 204

    await edited(client, ada, sent, f"{tok(tokens.GRACE)} look, please")

    assert (await entries(client, grace))[sent["id"]]["isNew"] is False
    assert await new_count(client, grace) == 0


async def test_an_edit_checks_who_can_see_the_channel_now(client, ada, grace, tokens):
    """Req 3 and Req 9, decision 31: judged at the edit, and a lost row does not come back."""
    channel = await make_channel(client, ada, "launch-plans", kind="private")
    sent = await send(client, ada, channel["id"], f"{tok(tokens.GRACE)} look")
    await add_member(client, ada, channel["id"], tokens.GRACE)
    assert await new_count(client, grace) == 0

    sent = await edited(client, ada, sent, f"{tok(tokens.GRACE)} look again")

    assert (await entries(client, grace))[sent["id"]]["isNew"] is True
    await remove_member(client, ada, channel["id"], tokens.GRACE)
    sent = await edited(client, ada, sent, f"{tok(tokens.GRACE)} look once more")
    await add_member(client, ada, channel["id"], tokens.GRACE)

    assert await new_count(client, grace) == 0
    assert (await listed(client, grace))["items"] == []


async def test_deleting_a_message_removes_every_mention(client, ada, grace, alan, tokens):
    channel = await make_channel(client, ada)
    sent = await send(client, ada, channel["id"], f"{tok(tokens.GRACE)} {tok(ALAN)} look")
    assert (await new_count(client, grace), await new_count(client, alan)) == (1, 1)

    response = await client.delete(f"/api/v1/messages/{sent['id']}", headers=ada)

    assert response.status_code == 200, response.text
    assert (await new_count(client, grace), await new_count(client, alan)) == (0, 0)
    assert (await listed(client, grace))["items"] == []
    assert (await listed(client, alan))["items"] == []


async def test_a_mention_row_goes_with_its_message(client, ada, grace, tokens, engine):
    """The cascade: removing the message row removes its mention rows."""
    channel = await make_channel(client, ada)
    sent = await send(client, ada, channel["id"], f"{tok(tokens.GRACE)} look")
    async with engine.begin() as connection:
        before = await connection.execute(text("SELECT count(*) FROM message_mentions"))
        assert before.scalar_one() == 1

        await connection.execute(
            text("DELETE FROM messages WHERE id = :id"), {"id": uuid.UUID(sent["id"])}
        )

        after = await connection.execute(text("SELECT count(*) FROM message_mentions"))
        assert after.scalar_one() == 0


# --- seen (Req 8) ------------------------------------------------------------------


async def test_reading_past_a_mention_marks_it_seen_and_keeps_it(client, ada, grace, tokens):
    channel = await make_channel(client, ada)
    sent = await send(client, ada, channel["id"], f"{tok(tokens.GRACE)} look")
    assert await new_count(client, grace) == 1

    await mark(client, grace, channel["id"], sent["id"])

    assert (await entries(client, grace))[sent["id"]]["isNew"] is False
    assert await new_count(client, grace) == 0
    assert await channel_count(client, grace, channel["id"]) == 0


async def test_the_marker_is_inclusive_and_an_older_read_leaves_it_new(client, ada, grace, tokens):
    channel = await make_channel(client, ada)
    m1 = await send(client, ada, channel["id"], "first")
    m2 = await send(client, ada, channel["id"], f"{tok(tokens.GRACE)} second")
    m3 = await send(client, ada, channel["id"], f"{tok(tokens.GRACE)} third")

    await mark(client, grace, channel["id"], m1["id"])
    assert await new_count(client, grace) == 2

    await mark(client, grace, channel["id"], m2["id"])
    found = await entries(client, grace)
    assert found[m2["id"]]["isNew"] is False
    assert found[m3["id"]]["isNew"] is True
    assert await new_count(client, grace) == 1


async def test_reading_the_channel_leaves_a_reply_mention_new(client, ada, grace, tokens):
    """*Where the rules meet* #1. The marker passes the reply, so only the thread rule keeps it."""
    channel = await make_channel(client, ada)
    root = await send(client, ada, channel["id"], "a root")
    reply = await send(
        client, ada, channel["id"], f"{tok(tokens.GRACE)} in the thread", threadRootId=root["id"]
    )
    top = await send(client, ada, channel["id"], f"{tok(tokens.GRACE)} at the top")
    assert top["id"] > reply["id"]

    await mark(client, grace, channel["id"], top["id"])

    found = await entries(client, grace)
    assert found[top["id"]]["isNew"] is False
    assert found[reply["id"]]["isNew"] is True
    assert found[reply["id"]]["threadRootId"] == root["id"]
    assert await new_count(client, grace) == 1


async def test_opening_the_thread_marks_only_its_replies_seen(client, ada, grace, tokens):
    channel = await make_channel(client, ada)
    r1 = await send(client, ada, channel["id"], f"{tok(tokens.GRACE)} root one")
    r2 = await send(client, ada, channel["id"], "root two")
    in_r1 = await send(client, ada, channel["id"], f"{tok(tokens.GRACE)} a", threadRootId=r1["id"])
    in_r2 = await send(client, ada, channel["id"], f"{tok(tokens.GRACE)} b", threadRootId=r2["id"])
    assert await new_count(client, grace) == 3

    response = await client.post(f"/api/v1/messages/{r1['id']}/thread/seen", headers=grace)

    assert response.status_code == 204
    found = await entries(client, grace)
    assert found[in_r1["id"]]["isNew"] is False
    assert found[in_r2["id"]]["isNew"] is True
    assert found[r1["id"]]["isNew"] is True
    assert await new_count(client, grace) == 2


async def test_opening_a_thread_by_a_reply_or_unseen_channel_is_404(client, ada, grace, tokens):
    channel = await make_channel(client, ada)
    root = await send(client, ada, channel["id"], "a root")
    reply = await send(client, ada, channel["id"], "a reply", threadRootId=root["id"])
    elsewhere = tokens.header(workspace_id=tokens.OTHER_WORKSPACE)

    by_reply = await client.post(f"/api/v1/messages/{reply['id']}/thread/seen", headers=grace)
    by_stranger = await client.post(f"/api/v1/messages/{root['id']}/thread/seen", headers=elsewhere)

    assert by_reply.status_code == 404
    assert by_reply.json()["detail"] == "No such thread."
    assert by_stranger.status_code == 404
    assert by_stranger.json()["detail"] == "No such channel."


async def test_clicking_a_mention_marks_that_one_seen(client, ada, grace, tokens):
    channel = await make_channel(client, ada)
    m1 = await send(client, ada, channel["id"], f"{tok(tokens.GRACE)} one")
    m2 = await send(client, ada, channel["id"], f"{tok(tokens.GRACE)} two")

    response = await click(client, grace, m1["id"])

    assert response.status_code == 204
    found = await entries(client, grace)
    assert (found[m1["id"]]["isNew"], found[m2["id"]]["isNew"]) == (False, True)
    assert await new_count(client, grace) == 1


async def test_clicking_someone_elses_mention_is_404(client, ada, grace, tokens):
    channel = await make_channel(client, ada)
    sent = await send(client, ada, channel["id"], f"{tok(tokens.GRACE)} look")

    theirs = await click(client, ada, sent["id"])
    own = await click(client, grace, sent["id"])

    assert theirs.status_code == 404
    assert theirs.json()["detail"] == "No such mention."
    assert own.status_code == 204
    assert (await click(client, grace, uuid.uuid4())).json()["detail"] == "No such mention."


async def test_clicking_twice_at_once_is_204_both(client, ada, grace, tokens):
    channel = await make_channel(client, ada)
    sent = await send(client, ada, channel["id"], f"{tok(tokens.GRACE)} look")

    first, second = await asyncio.gather(
        click(client, grace, sent["id"]), click(client, grace, sent["id"])
    )

    assert (first.status_code, second.status_code) == (204, 204)
    assert await new_count(client, grace) == 0


async def test_reading_history_and_the_thread_mark_nothing_seen(client, ada, grace, tokens):
    """Req 8's "nothing else": the positive is the click at the end, which does clear it."""
    channel = await make_channel(client, ada)
    root = await send(client, ada, channel["id"], f"{tok(tokens.GRACE)} root")
    reply = await send(
        client, ada, channel["id"], f"{tok(tokens.GRACE)} reply", threadRootId=root["id"]
    )

    history = await client.get(f"/api/v1/channels/{channel['id']}/messages", headers=grace)
    thread = await client.get(f"/api/v1/messages/{root['id']}/thread", headers=grace)
    one = await client.get(f"/api/v1/messages/{reply['id']}", headers=grace)

    assert (history.status_code, thread.status_code, one.status_code) == (200, 200, 200)
    assert await new_count(client, grace) == 2
    assert (await click(client, grace, reply["id"])).status_code == 204
    assert await new_count(client, grace) == 1


async def test_an_edit_added_mention_behind_the_marker_stays_new_until_the_next_read(
    client, ada, grace, tokens
):
    """Decision 15: the marker is past m1, an edit adds Grace, and only a later read clears it."""
    channel = await make_channel(client, ada)
    m1 = await send(client, ada, channel["id"], "first")
    await mark(client, grace, channel["id"], m1["id"])

    await edited(client, ada, m1, f"{tok(tokens.GRACE)} first, edited")

    assert (await entries(client, grace))[m1["id"]]["isNew"] is True
    assert await new_count(client, grace) == 1
    m2 = await send(client, ada, channel["id"], "second")
    await mark(client, grace, channel["id"], m2["id"])
    assert (await entries(client, grace))[m1["id"]]["isNew"] is False


# --- access (Req 11) ---------------------------------------------------------------


async def test_removed_from_a_private_channel_her_mentions_leave_and_come_back(
    client, ada, grace, tokens
):
    channel = await make_channel(client, ada, "launch-plans", kind="private")
    await add_member(client, ada, channel["id"], tokens.GRACE)
    seen = await send(client, ada, channel["id"], f"{tok(tokens.GRACE)} one")
    fresh = await send(client, ada, channel["id"], f"{tok(tokens.GRACE)} two")
    assert (await click(client, grace, seen["id"])).status_code == 204
    assert await new_count(client, grace) == 1

    await remove_member(client, ada, channel["id"], tokens.GRACE)

    assert (await listed(client, grace))["items"] == []
    assert await new_count(client, grace) == 0
    assert (await client.get("/api/v1/channels", headers=grace)).json()["items"] == []

    await add_member(client, ada, channel["id"], tokens.GRACE)

    found = await entries(client, grace)
    assert (found[seen["id"]]["isNew"], found[fresh["id"]]["isNew"]) == (False, True)
    assert await new_count(client, grace) == 1
    assert await channel_count(client, grace, channel["id"]) == 1


async def test_archiving_hides_the_channels_mentions(client, ada, grace, tokens):
    channel = await make_channel(client, ada)
    await send(client, ada, channel["id"], f"{tok(tokens.GRACE)} look")
    assert await new_count(client, grace) == 1

    response = await client.delete(f"/api/v1/channels/{channel['id']}", headers=ada)

    assert response.status_code == 200, response.text
    assert (await listed(client, grace))["items"] == []
    assert await new_count(client, grace) == 0


# --- the list (Req 7) --------------------------------------------------------------


async def test_the_list_is_newest_first_and_pages_by_cursor(client, ada, grace, tokens):
    channel = await make_channel(client, ada)
    m1, m2, m3 = [await send(client, ada, channel["id"], f"{tok(tokens.GRACE)} {n}") for n in "abc"]
    assert (await click(client, grace, m2["id"])).status_code == 204

    first = await listed(client, grace, "?limit=2")

    assert [i["messageId"] for i in first["items"]] == [m3["id"], m2["id"]]
    assert [i["isNew"] for i in first["items"]] == [True, False]
    assert first["nextCursor"] is not None
    second = await listed(client, grace, f"?limit=2&cursor={first['nextCursor']}")
    assert [i["messageId"] for i in second["items"]] == [m1["id"]]
    assert second["nextCursor"] is None


async def test_the_list_shows_the_current_body(client, ada, grace, tokens):
    channel = await make_channel(client, ada)
    sent = await send(client, ada, channel["id"], f"{tok(tokens.GRACE)} look")

    again = await edited(client, ada, sent, f"{tok(tokens.GRACE)} look, please")

    entry = (await entries(client, grace))[sent["id"]]
    assert entry["body"] == f"{tok(tokens.GRACE)} look, please"
    assert entry["editedAt"] == again["editedAt"]
    assert entry["editedAt"] is not None
