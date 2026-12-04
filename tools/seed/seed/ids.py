"""UUID v7 made from a row's own timestamp.

`shared.uuid7()` stamps the current time. Seeded rows are backdated, and their
ids must still sort in the order of their `created_at`, because history pages
and the search cursor key on the id (Conventions §3). So the timestamp is the
row's, and `seq` orders rows that share a millisecond.
"""

from __future__ import annotations

import hashlib
import secrets
import uuid
from datetime import datetime

_SEQ_BITS = 12
_RAND_B_BITS = 62


def uuid7_at(ts: datetime, seq: int = 0, key: str | None = None) -> uuid.UUID:
    """A UUID v7 (RFC 9562) for `ts`, with `seq` in `rand_a` to order rows within one ms.

    With `key`, `rand_b` comes from a hash of it, so the same key always gives the
    same id: a reload then keeps the channel and workspace ids the search index holds.
    """
    if not 0 <= seq < 1 << _SEQ_BITS:
        raise ValueError(f"seq must be 0..{(1 << _SEQ_BITS) - 1}, got {seq}")
    ms = int(ts.timestamp() * 1000)
    value = (ms & ((1 << 48) - 1)) << 80
    value |= 0x7 << 76
    value |= seq << 64
    value |= 0b10 << 62
    if key is None:
        value |= secrets.randbits(_RAND_B_BITS)
    else:
        value |= int.from_bytes(hashlib.sha256(key.encode()).digest()[:8]) & (
            (1 << _RAND_B_BITS) - 1
        )
    return uuid.UUID(int=value)
