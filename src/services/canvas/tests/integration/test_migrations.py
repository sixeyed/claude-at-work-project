"""The schema's own rules, proven against the migrated database."""

from __future__ import annotations

import uuid

import pytest
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError

INSERT = (
    "INSERT INTO documents (id, workspace_id, name, owner_id, visibility)"
    " VALUES (:id, :workspace, 'x', :owner, :visibility)"
)


async def _insert(engine, visibility: str) -> None:
    async with engine.begin() as connection:
        await connection.execute(
            text(INSERT),
            {
                "id": uuid.uuid4(),
                "workspace": uuid.uuid4(),
                "owner": uuid.uuid4(),
                "visibility": visibility,
            },
        )


async def test_visibility_is_private_or_workspace(engine):
    await _insert(engine, "private")
    await _insert(engine, "workspace")

    with pytest.raises(IntegrityError, match="ck_documents_visibility"):
        await _insert(engine, "link")
