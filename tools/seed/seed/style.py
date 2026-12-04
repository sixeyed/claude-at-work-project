"""The style numbers (`story/style.yaml`) and a checker that measures a corpus against them."""

from __future__ import annotations

import re
from pathlib import Path

import yaml
from pydantic import BaseModel

from seed.model import SeedMessage

STYLE_FILE = Path(__file__).resolve().parent.parent / "story" / "style.yaml"

_WORD = re.compile(r"\w+")
_THANKS = re.compile(r"\b(thanks|thank you|thx|cheers|sorry|apologies)\b", re.IGNORECASE)
_EMOJI = re.compile("[\U0001f300-\U0001faff☀-➿]")


class Style(BaseModel):
    words_buckets: dict[str, float]
    median_words: dict[str, int]
    thread_median: dict[str, int]
    quote_rate: float
    thanks_rate: float
    emoji_rate: float
    decision_rate: float
    lowercase_rate: dict[str, float]


def load_style(path: Path = STYLE_FILE) -> Style:
    return Style.model_validate(yaml.safe_load(path.read_text(encoding="utf-8")))


class StyleReport(BaseModel):
    count: int
    words_buckets: dict[str, float]
    quote_rate: float
    thanks_rate: float
    emoji_rate: float

    def within(self, style: Style, tolerance: float = 0.15) -> list[str]:
        """Metrics off target. The allowed gap is `tolerance * max(target, 0.2)`, so a
        5% rate may drift by 3 points and a 50% share by 7.5."""
        problems = []
        pairs = [
            (f"words_buckets.{k}", self.words_buckets[k], v) for k, v in style.words_buckets.items()
        ]
        pairs += [
            ("quote_rate", self.quote_rate, style.quote_rate),
            ("thanks_rate", self.thanks_rate, style.thanks_rate),
            ("emoji_rate", self.emoji_rate, style.emoji_rate),
        ]
        for name, actual, target in pairs:
            if abs(actual - target) > tolerance * max(target, 0.2):
                problems.append(f"{name}: {actual:.2f}, target {target:.2f}")
        return problems


def measure(messages: list[SeedMessage]) -> StyleReport:
    n = len(messages) or 1
    counts = [len(_WORD.findall(m.body)) for m in messages]
    buckets = {
        "lt20": sum(c < 20 for c in counts) / n,
        "b20_100": sum(20 <= c <= 100 for c in counts) / n,
        "gt100": sum(c > 100 for c in counts) / n,
    }
    return StyleReport(
        count=len(messages),
        words_buckets={k: round(v, 4) for k, v in buckets.items()},
        quote_rate=round(sum(m.body.startswith("> ") for m in messages) / n, 4),
        thanks_rate=round(sum(bool(_THANKS.search(m.body)) for m in messages) / n, 4),
        emoji_rate=round(sum(bool(_EMOJI.search(m.body)) for m in messages) / n, 4),
    )
