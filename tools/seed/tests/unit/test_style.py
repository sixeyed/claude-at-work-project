"""Measuring a corpus against the style numbers from the Rust snapshots."""

from __future__ import annotations

import uuid
from datetime import UTC, datetime

from seed.model import SeedMessage
from seed.style import Style, load_style, measure

T = datetime(2026, 9, 14, tzinfo=UTC)


def msg(body: str, author: str = "cody", channel: str = "general") -> SeedMessage:
    return SeedMessage(
        id=uuid.uuid4(), scene="S", channel=channel, author=author, created_at=T, body=body
    )


def words(n: int) -> str:
    return " ".join(["word"] * n)


def test_measure_word_buckets():
    corpus = [msg(words(5))] * 5 + [msg(words(50))] * 3 + [msg(words(150))] * 2
    report = measure(corpus)
    assert report.words_buckets == {"lt20": 0.5, "b20_100": 0.3, "gt100": 0.2}


def test_quote_detected_by_leading_gt():
    report = measure(
        [msg("> earlier line\nmy reply"), msg("no quote"), msg("also none"), msg("none")]
    )
    assert report.quote_rate == 0.25


def test_thanks_and_emoji_rates():
    report = measure([msg("thanks, that fixed it"), msg("👍"), msg("plain"), msg("plain")])
    assert report.thanks_rate == 0.25
    assert report.emoji_rate == 0.25


def test_within_flags_out_of_range():
    style = load_style()
    corpus = [msg(words(5))] * 9 + [msg(words(50))]
    assert "words_buckets.lt20" in " ".join(measure(corpus).within(style))


def test_committed_style_matches_the_design_numbers():
    style = load_style()
    assert isinstance(style, Style)
    assert style.words_buckets == {"lt20": 0.50, "b20_100": 0.35, "gt100": 0.15}
    assert style.quote_rate == 0.33
    assert style.thread_median == {"design": 18, "review": 7, "chat": 5}
