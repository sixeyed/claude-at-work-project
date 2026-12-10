"""The team's tokens: reused, renewed before they expire, one grant at a time (gh-52, plan Task 3,
decision 31).

`act_as` is a recorder returning `(token, seconds_valid)`; `clock` is a float the test moves. A
token fetched at 0 s with 900 s to live is renewed from 840 s (60 s margin), as
`shared.ServiceTokenSource` does. Every test needs `seed.replay.tokens`, imported at the top, so
the red for the file is `ModuleNotFoundError: No module named 'seed.replay'`.
"""

from __future__ import annotations

import asyncio
import uuid

import pytest
from seed.replay.tokens import TokenBook

PETRA, RUI = uuid.uuid4(), uuid.uuid4()
W1, W2 = uuid.uuid4(), uuid.uuid4()


class Grants:
    """A recording `act_as`: the nth grant is `t<n>`, valid 900 s; `hold` makes it wait."""

    def __init__(self) -> None:
        self.calls: list[tuple[uuid.UUID, uuid.UUID]] = []
        self.hold: asyncio.Event | None = None
        self.fail = 0

    async def __call__(self, user: uuid.UUID, workspace: uuid.UUID) -> tuple[str, float]:
        self.calls.append((user, workspace))
        n = len(self.calls)
        if self.hold is not None:
            await self.hold.wait()
        if self.fail:
            self.fail -= 1
            raise RuntimeError("auth is down")
        return f"t{n}", 900.0


class Clock:
    def __init__(self) -> None:
        self.now = 0.0

    def __call__(self) -> float:
        return self.now


def book(grants: Grants, clock: Clock) -> TokenBook:
    return TokenBook(act_as=grants, clock=clock, margin=60.0)


async def test_a_token_is_reused_until_60_seconds_before_it_expires() -> None:
    grants, clock = Grants(), Clock()
    tokens = book(grants, clock)

    first = await tokens.token(PETRA, W1)
    clock.now = 839.9
    still = await tokens.token(PETRA, W1)
    assert (first, still, len(grants.calls)) == ("t1", "t1", 1)

    clock.now = 840.0
    renewed = await tokens.token(PETRA, W1)
    assert (renewed, len(grants.calls)) == ("t2", 2)
    # The renewal is itself good for 900 s from when it was made.
    clock.now = 840.0 + 839.9
    assert await tokens.token(PETRA, W1) == "t2"


async def test_each_person_and_workspace_has_its_own_token() -> None:
    grants, clock = Grants(), Clock()
    tokens = book(grants, clock)

    got = [
        await tokens.token(PETRA, W1),
        await tokens.token(PETRA, W2),  # the same person in another workspace
        await tokens.token(RUI, W1),  # another person in the same workspace
    ]

    assert got == ["t1", "t2", "t3"]
    assert grants.calls == [(PETRA, W1), (PETRA, W2), (RUI, W1)]
    # The positive for the key: asking again for any of them is a cache hit.
    assert await tokens.token(PETRA, W2) == "t2"
    assert len(grants.calls) == 3


async def test_two_callers_at_once_make_one_call() -> None:
    grants, clock = Grants(), Clock()
    tokens = book(grants, clock)
    grants.hold = asyncio.Event()

    first = asyncio.create_task(tokens.token(PETRA, W1))
    await asyncio.sleep(0)
    second = asyncio.create_task(tokens.token(PETRA, W1))  # arrives while the first is in flight
    other = asyncio.create_task(tokens.token(RUI, W1))  # a different key is not made to wait
    await asyncio.sleep(0.01)
    grants.hold.set()
    results = await asyncio.gather(first, second, other)

    assert results[0] == results[1]
    assert sorted(grants.calls) == sorted([(PETRA, W1), (RUI, W1)])  # one per key, not three
    assert results[2] != results[0]


async def test_a_failure_is_not_kept_and_the_next_call_tries_again() -> None:
    grants, clock = Grants(), Clock()
    tokens = book(grants, clock)
    grants.fail = 1

    with pytest.raises(RuntimeError, match="auth is down"):
        await tokens.token(PETRA, W1)
    retried = await tokens.token(PETRA, W1)

    assert retried == "t2"
    assert len(grants.calls) == 2
    assert await tokens.token(PETRA, W1) == "t2"  # and the success is kept
    assert len(grants.calls) == 2


async def test_invalidate_forces_a_renewal() -> None:
    grants, clock = Grants(), Clock()
    tokens = book(grants, clock)
    await tokens.token(PETRA, W1)
    await tokens.token(RUI, W1)

    tokens.invalidate(PETRA, W1)

    assert await tokens.token(PETRA, W1) == "t3"  # renewed, though nothing has aged
    assert await tokens.token(RUI, W1) == "t2"  # the other key is untouched
    assert len(grants.calls) == 3
