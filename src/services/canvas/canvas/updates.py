"""The update log and the snapshot, in Canvas's own database (design doc 03 §4).

`append_update` is the durable half of "append, commit, relay, then ack": it commits
before it returns, and the socket acks only after. `fold_document` is the other: it
takes the log into `document_state` under a row lock, deleting exactly the rows it read.
"""

from __future__ import annotations

import uuid
from dataclasses import dataclass

from sqlalchemy import delete, func, select, update
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from canvas.crdt import Folded, fold
from canvas.models import Document, DocumentState, DocumentUpdate


@dataclass(frozen=True)
class LogRow:
    seq: int
    update: bytes


async def append_update(session: AsyncSession, document_id: uuid.UUID, update: bytes) -> int:
    """Store one update and commit; the row's `seq`.

    `seq` comes from one identity for every design, so two pods appending to the same
    design never race for a number. A gap or an out-of-order commit is harmless: Yjs
    updates commute.
    """
    result = await session.execute(
        insert(DocumentUpdate)
        .values(document_id=document_id, update=update)
        .returning(DocumentUpdate.seq)
    )
    seq = result.scalar_one()
    await session.commit()
    return seq


async def log_size(session: AsyncSession, document_id: uuid.UUID) -> int:
    result = await session.execute(
        select(func.count())
        .select_from(DocumentUpdate)
        .where(DocumentUpdate.document_id == document_id)
    )
    return result.scalar_one()


async def load_state(
    session: AsyncSession, document_id: uuid.UUID
) -> tuple[bytes | None, list[bytes]]:
    """The snapshot (or `None`) and the log on top of it, in `seq` order.

    The log is read first, on purpose. These are two READ COMMITTED statements, and a
    fold on another pod can commit between them. Log first, a fold that lands in the gap
    has already put its rows into the snapshot read next; a row seen in both is applied
    twice, which Yjs ignores. Snapshot first, the fold's rows would be in neither.
    """
    log = await _log(session, document_id)
    state = await _snapshot(session, document_id)
    return state, [row.update for row in log]


async def _snapshot(session: AsyncSession, document_id: uuid.UUID) -> bytes | None:
    result = await session.execute(
        select(DocumentState.yjs_state).where(DocumentState.document_id == document_id)
    )
    state = result.scalar_one_or_none()
    return None if state is None else bytes(state)


async def _log(session: AsyncSession, document_id: uuid.UUID) -> list[LogRow]:
    result = await session.execute(
        select(DocumentUpdate.seq, DocumentUpdate.update)
        .where(DocumentUpdate.document_id == document_id)
        .order_by(DocumentUpdate.seq)
    )
    return [LogRow(seq=seq, update=bytes(update)) for seq, update in result]


async def lock_and_read(
    session: AsyncSession, document_id: uuid.UUID
) -> tuple[bytes | None, list[LogRow]]:
    """Take the design's fold lock, then read the snapshot and the log. No commit.

    The lock is `FOR NO KEY UPDATE` on the live `documents` row — never plain
    `FOR UPDATE`. An append's foreign-key check takes `FOR KEY SHARE` on that row,
    which `FOR UPDATE` blocks and `FOR NO KEY UPDATE` does not. So folds serialize with
    each other (and with a rename's `UPDATE`), while appends never wait for a fold:
    `FOR UPDATE` would hold every sender's ack behind any fold of that design.

    The log is read *after* the lock is won, in a later statement, so a fold that waited
    sees the log its predecessor left — empty, if the predecessor took it all.
    """
    await session.execute(
        select(Document.id)
        .where(Document.id == document_id, Document.deleted_at.is_(None))
        .with_for_update(key_share=True)
    )
    state = await _snapshot(session, document_id)
    log = await _log(session, document_id)
    return state, log


async def write_fold(
    session: AsyncSession, document_id: uuid.UUID, folded: Folded, seqs: list[int]
) -> None:
    """Upsert the snapshot, delete exactly the rows folded into it, move the design up.

    Deletes `seqs` and not "everything for this design": an update appended while the
    fold ran is not in `folded`, and must stay in the log for the next one. No commit —
    the caller holds the lock until it does.

    `clock_timestamp()` rather than `now()`: `now()` is the start of the transaction, so
    a fold that waited on the lock could stamp earlier than the one before it.
    """
    stmt = insert(DocumentState).values(
        document_id=document_id,
        yjs_state=folded.state,
        state_vector=folded.state_vector,
        snapshot_at=func.clock_timestamp(),
        update_seq=len(seqs),
    )
    await session.execute(
        stmt.on_conflict_do_update(
            index_elements=[DocumentState.document_id],
            set_={
                "yjs_state": stmt.excluded.yjs_state,
                "state_vector": stmt.excluded.state_vector,
                "snapshot_at": stmt.excluded.snapshot_at,
                "update_seq": DocumentState.update_seq + len(seqs),
            },
        )
    )
    await session.execute(
        delete(DocumentUpdate).where(
            DocumentUpdate.document_id == document_id, DocumentUpdate.seq.in_(seqs)
        )
    )
    await session.execute(
        update(Document)
        .where(Document.id == document_id)
        .values(updated_at=func.clock_timestamp())
        .execution_options(synchronize_session=False)
    )


async def fold_document(session: AsyncSession, document_id: uuid.UUID) -> bool:
    """Fold the log into the snapshot in one transaction; `False` if there was no log.

    An empty log writes nothing and moves nothing: a join to a design nobody has edited
    must not change its place in the list.
    """
    state, log = await lock_and_read(session, document_id)
    if not log:
        await session.rollback()
        return False
    folded = fold(state, [row.update for row in log])
    await write_fold(session, document_id, folded, [row.seq for row in log])
    await session.commit()
    return True
