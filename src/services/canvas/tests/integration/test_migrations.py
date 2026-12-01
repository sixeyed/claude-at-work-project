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


LOG_INSERT = 'INSERT INTO document_updates (document_id, "update") VALUES (:id, :u)'


async def test_a_log_row_needs_its_design(engine):
    """The log references `documents` in the same database (plan, global constraints)."""
    with pytest.raises(IntegrityError, match="foreign key"):
        async with engine.begin() as connection:
            await connection.execute(text(LOG_INSERT), {"id": uuid.uuid4(), "u": b"x"})


async def test_seq_is_generated(engine):
    """One identity for every design (decision 11): inserts without a `seq` get increasing ones."""
    first, second = uuid.uuid4(), uuid.uuid4()
    async with engine.begin() as connection:
        for design in (first, second):
            await connection.execute(
                text(INSERT),
                {
                    "id": design,
                    "workspace": uuid.uuid4(),
                    "owner": uuid.uuid4(),
                    "visibility": "workspace",
                },
            )
        for design in (first, second, first):
            await connection.execute(text(LOG_INSERT), {"id": design, "u": b"x"})
        seqs = [
            row[0]
            for row in await connection.execute(
                text("SELECT seq FROM document_updates ORDER BY seq")
            )
        ]

    assert len(seqs) == 3
    assert seqs == sorted(set(seqs))


async def test_visibility_is_private_or_workspace(engine):
    await _insert(engine, "private")
    await _insert(engine, "workspace")

    with pytest.raises(IntegrityError, match="ck_documents_visibility"):
        await _insert(engine, "link")
