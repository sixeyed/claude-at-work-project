"""The team's access tokens: one per person and workspace, reused, renewed before they expire.

A token holds one workspace (`wsp`, Conventions §5.4), and Petra is in two, so the key is the
pair. A token is renewed once less than `margin` seconds are left, as
`shared.ServiceTokenSource` does for the service's own. One grant per key is in flight at a time,
so a burst of writes as one person is one call to Auth; a failure is never kept, so the next call
asks again. A token is never logged, and never leaves this object except to the writer.
"""

from __future__ import annotations

import asyncio
import time
import uuid
from collections.abc import Awaitable, Callable

_Key = tuple[uuid.UUID, uuid.UUID]


class TokenBook:
    def __init__(
        self,
        *,
        act_as: Callable[[uuid.UUID, uuid.UUID], Awaitable[tuple[str, float]]],
        clock: Callable[[], float] = time.monotonic,
        margin: float = 60.0,
    ) -> None:
        self._act_as = act_as
        self._clock = clock
        self._margin = margin
        self._held: dict[_Key, tuple[str, float]] = {}  # token, when to renew it
        self._in_flight: dict[_Key, asyncio.Task[str]] = {}

    async def token(self, user_id: uuid.UUID, workspace_id: uuid.UUID) -> str:
        key = (user_id, workspace_id)
        held = self._held.get(key)
        if held is not None and self._clock() < held[1]:
            return held[0]
        task = self._in_flight.get(key)
        if task is None:
            task = asyncio.create_task(self._fetch(key))
            self._in_flight[key] = task
        # Shielded: a caller that is cancelled must not cancel the grant the others wait on.
        return await asyncio.shield(task)

    def invalidate(self, user_id: uuid.UUID, workspace_id: uuid.UUID) -> None:
        """Forget a token Messaging or Canvas refused (a 401): the next call asks for a new one."""
        self._held.pop((user_id, workspace_id), None)

    async def _fetch(self, key: _Key) -> str:
        try:
            token, expires_in = await self._act_as(*key)
            self._held[key] = (token, self._clock() + expires_in - self._margin)
            return token
        finally:
            self._in_flight.pop(key, None)
