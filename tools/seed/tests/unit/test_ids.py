"""UUID v7 made from a row's own timestamp, so id order follows time order."""

from __future__ import annotations

from datetime import UTC, datetime, timedelta

from seed.ids import uuid7_at

T = datetime(2026, 9, 14, 10, 30, tzinfo=UTC)


def test_uuid7_at_orders_by_time():
    assert uuid7_at(T) < uuid7_at(T + timedelta(milliseconds=1))


def test_uuid7_at_seq_breaks_ties():
    assert uuid7_at(T, seq=0) < uuid7_at(T, seq=1)


def test_uuid7_at_is_version_7():
    assert uuid7_at(T).version == 7


def test_uuid7_at_carries_the_timestamp():
    assert uuid7_at(T).int >> 80 == int(T.timestamp() * 1000)


def test_uuid7_at_differs_for_the_same_instant_and_seq():
    assert uuid7_at(T) != uuid7_at(T)


def test_uuid7_at_with_key_is_deterministic():
    assert uuid7_at(T, key="petra") == uuid7_at(T, key="petra")
    assert uuid7_at(T, key="petra") != uuid7_at(T, key="rui")
    assert uuid7_at(T, key="petra").version == 7
