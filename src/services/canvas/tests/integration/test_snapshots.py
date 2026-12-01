"""Folding the log into `document_state` (issue Req 10; plan decisions 11 to 13, Task 2).

The socket-level tests drive a served app; the concurrency ones call `canvas.updates`
directly on separate sessions, because the interleaving is the thing under test and no
client can be made to produce it on demand. `canvas.updates` and `canvas.crdt` are
imported inside the tests, so a missing module is that test's red and not the file's.

The shape of `LogRow` is the plan's gap: these tests read `row.seq` and `row.update`.
"""

from __future__ import annotations

import asyncio
import uuid
from typing import Any

import httpx
from sqlalchemy import text
from sqlalchemy.ext.asyncio import async_sessionmaker


def _update(key: str, value: Any = 1) -> bytes:
    from pycrdt import Doc, Map

    doc = Doc()
    shapes = doc.get("shapes", type=Map)
    before = doc.get_state()
    shapes[key] = value
    return doc.get_update(before)


def _held(state: bytes) -> dict[str, Any]:
    from pycrdt import Doc, Map

    doc = Doc()
    doc.apply_update(state)
    return dict(doc.get("shapes", type=Map).items())


async def _scalar(engine, sql: str, **params: Any) -> Any:
    async with engine.connect() as connection:
        return (await connection.execute(text(sql), params)).scalar_one_or_none()


async def _log_size(engine, design: str) -> int:
    return await _scalar(
        engine,
        "SELECT count(*) FROM document_updates WHERE document_id = :id",
        id=uuid.UUID(design),
    )


async def _state(engine, design: str) -> tuple[bytes | None, int | None]:
    async with engine.connect() as connection:
        row = (
            await connection.execute(
                text("SELECT yjs_state, update_seq FROM document_state WHERE document_id = :id"),
                {"id": uuid.UUID(design)},
            )
        ).first()
    return (bytes(row[0]), row[1]) if row else (None, None)


async def _updated_at(engine, design: str):
    return await _scalar(
        engine, "SELECT updated_at FROM documents WHERE id = :id", id=uuid.UUID(design)
    )


async def _insert_log(engine, design: str, *updates: bytes) -> None:
    async with engine.begin() as connection:
        for update in updates:
            await connection.execute(
                text('INSERT INTO document_updates (document_id, "update") VALUES (:id, :u)'),
                {"id": uuid.UUID(design), "u": update},
            )


async def _joined(yclient, url, headers, design):
    client = await yclient(url, headers)
    assert (await client.join(design))["ok"] is True
    await client.handshake(design)
    return client


# --- the count trigger -----------------------------------------------------------------


async def test_the_log_folds_at_the_threshold(serve_canvas, ada, make_design, yclient, engine):
    async with serve_canvas(canvas_snapshot_every_updates=3) as url:
        design = await make_design(url, ada)
        writer = await _joined(yclient, url, ada, design)

        for n in range(2):
            assert await writer.send(design, writer.edit(f"k{n}", n)) == {"ok": True}
        assert await _log_size(engine, design) == 2
        assert await _state(engine, design) == (None, None)

        assert await writer.send(design, writer.edit("k2", 2)) == {"ok": True}

    assert await _log_size(engine, design) == 0
    state, update_seq = await _state(engine, design)
    assert update_seq == 3
    assert _held(state) == {"k0": 0, "k1": 1, "k2": 2}


# --- the join trigger ---------------------------------------------------------------------


async def test_a_join_folds_a_log(canvas_url, ada, grace, make_design, yclient, engine):
    design = await make_design(canvas_url, ada)
    await _insert_log(engine, design, _update("a"), _update("b"))
    before = await _updated_at(engine, design)

    reader = await _joined(yclient, canvas_url, grace, design)

    assert await _log_size(engine, design) == 0
    state, update_seq = await _state(engine, design)
    assert _held(state) == {"a": 1, "b": 1}
    assert update_seq == 2
    assert await _updated_at(engine, design) > before
    assert reader.held() == {"a": 1, "b": 1}


async def test_a_join_with_no_log_changes_nothing(canvas_url, ada, make_design, yclient, engine):
    design = await make_design(canvas_url, ada)
    before = await _updated_at(engine, design)

    await _joined(yclient, canvas_url, ada, design)

    assert await _updated_at(engine, design) == before
    assert await _state(engine, design) == (None, None)


async def test_an_append_does_not_touch_updated_at(canvas_url, ada, make_design, yclient, engine):
    """The list moves on a fold, not on every update (issue, *Where the rules meet*)."""
    design = await make_design(canvas_url, ada)
    writer = await _joined(yclient, canvas_url, ada, design)
    before = await _updated_at(engine, design)

    for n in range(2):
        assert await writer.send(design, writer.edit(f"k{n}", n)) == {"ok": True}

    assert await _log_size(engine, design) == 2
    assert await _updated_at(engine, design) == before


# --- the fold and an append, and two folds ---------------------------------------------------


async def test_an_update_appended_during_a_fold_is_kept_for_the_next(
    canvas_url, ada, make_design, engine
):
    """A fold deletes exactly the rows it read. A delete-all build loses row 4; a build
    that takes `FOR UPDATE` makes the append's FK check wait, and fails on the timeout."""
    from canvas.crdt import fold
    from canvas.updates import append_update, fold_document, lock_and_read, write_fold

    design = uuid.UUID(await make_design(canvas_url, ada))
    sessions = async_sessionmaker(engine, expire_on_commit=False)
    for key in ("one", "two", "three"):
        async with sessions() as session:
            await append_update(session, design, _update(key))

    async with sessions() as folding:
        state, log = await lock_and_read(folding, design)
        assert len(log) == 3
        # The lock is held. A fourth append must still commit, within five seconds.
        async with sessions() as appending:
            await asyncio.wait_for(append_update(appending, design, _update("four")), 5)
        folded = fold(state, [row.update for row in log])
        await write_fold(folding, design, folded, [row.seq for row in log])
        await folding.commit()

    kept = await _log_size(engine, str(design))
    state_bytes, _ = await _state(engine, str(design))
    assert kept == 1
    assert _held(state_bytes) == {"one": 1, "two": 1, "three": 1}
    async with sessions() as later:
        assert await fold_document(later, design) is True
    state_bytes, _ = await _state(engine, str(design))
    assert _held(state_bytes) == {"one": 1, "two": 1, "three": 1, "four": 1}
    assert await _log_size(engine, str(design)) == 0


async def test_a_state_read_across_a_concurrent_fold_keeps_every_update(
    canvas_url, ada, make_design, engine
):
    """A fold that commits between the state read's statements must not drop what it folded.

    Wrong build: snapshot read first, log second, in separate statements — the snapshot
    predates the fold and the log has already lost the folded rows."""
    from canvas.crdt import fold
    from canvas.updates import append_update, load_state, lock_and_read, write_fold

    design = uuid.UUID(await make_design(canvas_url, ada))
    sessions = async_sessionmaker(engine, expire_on_commit=False)
    for key in ("a", "b", "c"):
        async with sessions() as session:
            await append_update(session, design, _update(key))

    async with sessions() as folding:
        # Hold the log, so a reader that has already read one table waits on the other.
        await folding.execute(text("LOCK TABLE document_updates IN ACCESS EXCLUSIVE MODE"))

        async def read():
            async with sessions() as reading:
                return await load_state(reading, design)

        reader = asyncio.create_task(read())
        await asyncio.sleep(1.0)
        assert not reader.done()  # the read is mid-way, held on the log

        state, log = await lock_and_read(folding, design)
        await write_fold(
            folding, design, fold(state, [r.update for r in log]), [r.seq for r in log]
        )
        await folding.commit()

    loaded_state, loaded_log = await asyncio.wait_for(reader, 5)
    assert _held(fold(loaded_state, loaded_log).state) == {"a": 1, "b": 1, "c": 1}


async def test_two_folds_at_once_fold_once(canvas_url, ada, make_design, engine):
    from canvas.updates import fold_document

    design = uuid.UUID(await make_design(canvas_url, ada))
    await _insert_log(engine, str(design), _update("a"), _update("b"), _update("c"))
    sessions = async_sessionmaker(engine, expire_on_commit=False)

    async def fold_once() -> bool:
        async with sessions() as session:
            return await fold_document(session, design)

    results = await asyncio.gather(fold_once(), fold_once())

    assert sorted(results) == [False, True]
    _, update_seq = await _state(engine, str(design))
    assert update_seq == 3
    assert await _log_size(engine, str(design)) == 0


async def test_folding_an_empty_log_writes_nothing(canvas_url, ada, make_design, engine):
    from canvas.updates import fold_document

    design = uuid.UUID(await make_design(canvas_url, ada))
    before = await _updated_at(engine, str(design))
    sessions = async_sessionmaker(engine, expire_on_commit=False)

    async with sessions() as session:
        assert await fold_document(session, design) is False

    assert await _state(engine, str(design)) == (None, None)
    assert await _updated_at(engine, str(design)) == before


# --- the list --------------------------------------------------------------------------------


async def test_a_fold_moves_the_design_up_the_list(canvas_url, ada, make_design, yclient, engine):
    first = await make_design(canvas_url, ada)
    second = await make_design(canvas_url, ada)

    async def listed() -> list[str]:
        async with httpx.AsyncClient(base_url=canvas_url, headers=ada) as rest:
            body = (await rest.get("/api/v1/documents")).json()
        return [item["id"] for item in body["items"]]

    assert (await listed())[:2] == [second, first]

    writer = await _joined(yclient, canvas_url, ada, first)
    assert await writer.send(first, writer.edit("shape", 1)) == {"ok": True}
    # Still below: an append alone does not move it.
    assert (await listed())[:2] == [second, first]
    await writer.close()
    await _joined(yclient, canvas_url, ada, first)  # this join finds a log and folds it

    assert (await listed())[:2] == [first, second]
