"""The Socket.IO ack helpers every real-time service shares (plan decision 16).

Moved from Messaging's `realtime.py` unchanged, so the bodies are asserted as they were:
a `ProblemException` becomes an error ack, anything else a 500-shaped one, and the token
comes from the `auth` payload before the query string.
"""

from __future__ import annotations

import pytest

from shared import ProblemException, problem_body
from shared.realtime import acked, handshake_token, ok_ack, problem_ack


def test_ok_without_data_is_just_ok() -> None:
    assert ok_ack() == {"ok": True}


def test_ok_with_data_carries_it() -> None:
    assert ok_ack({"role": "owner"}) == {"ok": True, "data": {"role": "owner"}}


def test_a_problem_becomes_an_error_ack() -> None:
    exc = ProblemException.not_found("No such design.")

    assert problem_ack(exc) == {"ok": False, "problem": problem_body(exc)}
    assert problem_ack(exc)["problem"]["status"] == 404
    assert problem_ack(exc)["problem"]["detail"] == "No such design."


async def test_a_handler_raising_a_problem_acks_it() -> None:
    @acked
    async def handler() -> dict:
        raise ProblemException(413, detail="That change is too large.")

    ack = await handler()

    assert ack["ok"] is False
    assert ack["problem"]["status"] == 413
    assert ack["problem"]["detail"] == "That change is too large."


async def test_a_handler_returning_normally_passes_its_ack_through() -> None:
    @acked
    async def handler(value: int) -> dict:
        return ok_ack(value)

    assert await handler(3) == {"ok": True, "data": 3}


async def test_anything_else_becomes_a_500_ack() -> None:
    @acked
    async def handler() -> dict:
        raise RuntimeError("secret internal text")

    ack = await handler()

    assert ack["ok"] is False
    assert ack["problem"]["status"] == 500
    assert "secret internal text" not in str(ack)


def test_the_wrapper_keeps_the_handlers_name() -> None:
    @acked
    async def join_document() -> dict:
        return ok_ack()

    assert join_document.__name__ == "join_document"


@pytest.mark.parametrize(
    ("environ", "auth", "expected"),
    [
        ({}, {"token": "from-auth"}, "from-auth"),
        ({"QUERY_STRING": "access_token=from-query"}, None, "from-query"),
        ({"QUERY_STRING": "access_token=from-query"}, {"token": "from-auth"}, "from-auth"),
        ({"QUERY_STRING": "access_token=from-query"}, {}, "from-query"),
        ({"QUERY_STRING": "other=1"}, None, None),
        ({}, None, None),
    ],
)
def test_the_token_comes_from_auth_then_the_query(environ, auth, expected) -> None:
    assert handshake_token(environ, auth) == expected
