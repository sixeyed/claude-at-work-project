"""The four design routes against real Postgres (issue gh-12, Req 1 to 3 and 6 to 8).

What the name rule *is* lives in `tests/unit/test_rules.py`; each route's use of it
is shown once here. Rows are read back through the test's own engine, so what a
response says is checked against what is stored.
"""

from __future__ import annotations

import asyncio
import uuid
from datetime import UTC, datetime, timedelta
from typing import Any

import httpx
import pytest
from sqlalchemy import text

from shared import encode_cursor, uuid7

PROBLEM = "application/problem+json"
NOT_FOUND = "No such design."
BLANK = "A design needs a name."
TOO_LONG = "A design name can be at most 100 characters."

Headers = dict[str, str]


async def create(client: httpx.AsyncClient, headers: Headers) -> dict[str, Any]:
    response = await client.post("/api/v1/documents", headers=headers)
    assert response.status_code == 201, response.text
    return response.json()


async def rename(
    client: httpx.AsyncClient, headers: Headers, document_id: str, name: str
) -> httpx.Response:
    return await client.patch(
        f"/api/v1/documents/{document_id}", json={"name": name}, headers=headers
    )


async def stored(engine, document_id: str) -> dict[str, Any]:
    async with engine.connect() as connection:
        row = (
            (
                await connection.execute(
                    text(
                        "SELECT name, owner_id, workspace_id, visibility, updated_at, version"
                        " FROM documents WHERE id = :id AND deleted_at IS NULL"
                    ),
                    {"id": uuid.UUID(document_id)},
                )
            )
            .mappings()
            .one()
        )
    return dict(row)


def when(response: dict[str, Any]) -> datetime:
    return datetime.fromisoformat(response["updatedAt"])


# --- create -----------------------------------------------------------------


async def test_create_makes_an_untitled_design_owned_by_the_caller(client, ada, tokens, engine):
    response = await client.post("/api/v1/documents", headers=ada)

    assert response.status_code == 201
    body = response.json()
    assert body["name"] == "Untitled design"
    assert body["ownerId"] == str(tokens.ADA)
    assert body["myRole"] == "owner"
    row = await stored(engine, body["id"])
    assert row["workspace_id"] == tokens.WORKSPACE
    assert row["owner_id"] == tokens.ADA
    assert row["visibility"] == "workspace"
    async with engine.connect() as connection:
        members = (
            await connection.execute(
                text("SELECT document_id, user_id, role FROM document_members")
            )
        ).all()
    assert [(str(m.document_id), m.user_id, m.role) for m in members] == [
        (body["id"], tokens.ADA, "owner")
    ]


async def test_two_creates_make_two_designs(client, ada):
    first, second = await create(client, ada), await create(client, ada)

    assert first["id"] != second["id"]
    assert first["name"] == second["name"] == "Untitled design"


# --- the list ---------------------------------------------------------------


async def test_the_list_is_newest_first_and_only_this_workspace(
    client, ada, grace, other_workspace
):
    first = await create(client, ada)
    second = await create(client, grace)
    elsewhere = await create(client, other_workspace)

    mine = await client.get("/api/v1/documents", headers=ada)
    theirs = await client.get("/api/v1/documents", headers=other_workspace)

    assert mine.status_code == 200
    assert [d["id"] for d in mine.json()["items"]] == [second["id"], first["id"]]
    assert [d["id"] for d in theirs.json()["items"]] == [elsewhere["id"]]


async def test_an_empty_workspace_lists_nothing(client, ada):
    response = await client.get("/api/v1/documents", headers=ada)

    assert response.status_code == 200
    assert response.json() == {"items": [], "nextCursor": None}


async def test_the_cursor_walks_tied_updated_at_without_skipping_or_repeating(
    client, ada, set_updated_at
):
    base = datetime(2026, 10, 1, 12, 0, tzinfo=UTC)
    designs = [await create(client, ada) for _ in range(5)]
    # Oldest, three tied, newest: with limit 2 the tie straddles both page boundaries.
    stamps = [
        base - timedelta(hours=1),
        base,
        base,
        base,
        base + timedelta(hours=1),
    ]
    for design, stamp in zip(designs, stamps, strict=True):
        await set_updated_at(design["id"], stamp)

    everything = (await client.get("/api/v1/documents", headers=ada)).json()["items"]
    assert len({d["updatedAt"] for d in everything[1:4]}) == 1, "the middle three must tie"
    expected = [d["id"] for d in sorted(everything, key=lambda d: (when(d), d["id"]), reverse=True)]
    assert [d["id"] for d in everything] == expected

    walked: list[str] = []
    cursor = None
    pages = 0
    while True:
        params: dict[str, Any] = {"limit": 2}
        if cursor:
            params["cursor"] = cursor
        page = (await client.get("/api/v1/documents", params=params, headers=ada)).json()
        walked += [d["id"] for d in page["items"]]
        pages += 1
        cursor = page["nextCursor"]
        if cursor is None:
            break

    assert pages == 3
    assert walked == expected
    assert sorted(walked) == sorted(d["id"] for d in designs)


async def test_a_cursor_of_the_wrong_shape_is_400(client, ada):
    response = await client.get(
        "/api/v1/documents", params={"cursor": encode_cursor(str(uuid7()))}, headers=ada
    )

    assert response.status_code == 400
    assert response.headers["content-type"].startswith(PROBLEM)
    assert "cursor" in response.json()["errors"]


# --- opening ----------------------------------------------------------------


async def test_any_member_opens_any_design(client, ada, grace, tokens):
    design = await create(client, ada)

    response = await client.get(f"/api/v1/documents/{design['id']}", headers=grace)

    assert response.status_code == 200
    body = response.json()
    assert body["ownerId"] == str(tokens.ADA)
    assert body["myRole"] == "editor"


async def test_missing_and_other_workspace_are_the_same_404(client, ada, other_workspace):
    design = await create(client, ada)
    own = await client.get(f"/api/v1/documents/{design['id']}", headers=ada)
    assert own.status_code == 200

    refusals = [
        await client.get(f"/api/v1/documents/{design['id']}", headers=other_workspace),
        await client.get(f"/api/v1/documents/{uuid7()}", headers=ada),
        await client.get("/api/v1/documents/not-a-uuid", headers=ada),
    ]

    bodies = []
    for refused in refusals:
        assert refused.status_code == 404
        assert refused.headers["content-type"].startswith(PROBLEM)
        body = refused.json()
        assert body["detail"] == NOT_FOUND
        bodies.append({k: v for k, v in body.items() if k not in ("instance", "traceId")})
    assert bodies[0] == bodies[1] == bodies[2]


# --- renaming ---------------------------------------------------------------


async def test_a_rename_in_another_workspace_is_404_and_changes_nothing(
    client, ada, other_workspace, engine
):
    design = await create(client, ada)
    before = await stored(engine, design["id"])

    refused = await rename(client, other_workspace, design["id"], "Hijacked")

    assert refused.status_code == 404
    assert refused.json()["detail"] == NOT_FOUND
    assert await stored(engine, design["id"]) == before
    allowed = await rename(client, ada, design["id"], "Mine")
    assert allowed.status_code == 200


async def test_renaming_a_missing_or_malformed_id_is_the_same_404(client, ada):
    own = await create(client, ada)
    assert (await rename(client, ada, own["id"], "Fine")).status_code == 200

    for missing in (str(uuid7()), "not-a-uuid"):
        refused = await rename(client, ada, missing, "Valid name")
        assert refused.status_code == 404
        assert refused.headers["content-type"].startswith(PROBLEM)
        assert refused.json()["detail"] == NOT_FOUND


async def test_any_member_renames_and_it_moves_to_the_top(client, ada, grace, tokens):
    a, _b, _c = [await create(client, ada) for _ in range(3)]

    response = await rename(client, grace, a["id"], "Homepage")

    assert response.status_code == 200
    body = response.json()
    assert body["name"] == "Homepage"
    assert when(body) > when(a)
    assert body["ownerId"] == str(tokens.ADA)
    listed = (await client.get("/api/v1/documents", headers=ada)).json()["items"]
    assert listed[0]["id"] == a["id"]
    assert listed[0]["name"] == "Homepage"


async def test_the_later_rename_stands_and_both_get_200(client, ada, grace, engine):
    first, second = await create(client, ada), await create(client, ada)

    from_ada = await rename(client, ada, first["id"], "Homepage")
    from_grace = await rename(client, grace, first["id"], "Landing")

    assert from_ada.status_code == from_grace.status_code == 200
    assert from_ada.json()["name"] == "Homepage"
    assert from_grace.json()["name"] == "Landing"
    row = await stored(engine, first["id"])
    assert row["name"] == "Landing"
    assert row["version"] == 2

    # The other order: the later writer is Ada, and her name is the one stored.
    await rename(client, grace, second["id"], "Landing")
    await rename(client, ada, second["id"], "Homepage")
    assert (await stored(engine, second["id"]))["name"] == "Homepage"


async def test_concurrent_renames_both_succeed_and_none_is_lost(client, ada, grace, engine):
    design = await create(client, ada)
    before = (await stored(engine, design["id"]))["version"]

    one, two = await asyncio.gather(
        rename(client, ada, design["id"], "Homepage"),
        rename(client, grace, design["id"], "Landing"),
    )

    assert one.status_code == two.status_code == 200
    row = await stored(engine, design["id"])
    assert row["name"] in {"Homepage", "Landing"}
    assert row["version"] == before + 2


@pytest.mark.parametrize(
    ("body", "message"),
    [
        pytest.param({"name": ""}, BLANK, id="empty"),
        pytest.param({"name": "   "}, BLANK, id="blank"),
        pytest.param({"name": "a" * 101}, TOO_LONG, id="101 code points"),
        pytest.param({"name": "😀" * 101}, TOO_LONG, id="101 emoji"),
        pytest.param({}, None, id="no name"),
    ],
)
async def test_a_refused_name_changes_nothing(client, ada, engine, body, message):
    design = await create(client, ada)
    before = await stored(engine, design["id"])

    refused = await client.patch(f"/api/v1/documents/{design['id']}", json=body, headers=ada)

    assert refused.status_code == 400
    assert refused.headers["content-type"].startswith(PROBLEM)
    errors = refused.json()["errors"]["name"]
    assert errors
    if message is not None:
        assert errors == [message]
    assert await stored(engine, design["id"]) == before
    # The neighbouring input, on the same design, is accepted.
    accepted = await rename(client, ada, design["id"], "a" * 100)
    assert accepted.status_code == 200
    assert accepted.json()["name"] == "a" * 100


async def test_a_name_is_stored_trimmed_with_inner_whitespace_kept(client, ada, engine):
    design = await create(client, ada)

    response = await rename(client, ada, design["id"], "  Home   page \t")

    assert response.status_code == 200
    assert response.json()["name"] == "Home   page"
    assert (await stored(engine, design["id"]))["name"] == "Home   page"
