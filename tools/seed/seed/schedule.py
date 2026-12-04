"""Stage 3, part one: which scenes happen, where, and in which week. Pure.

A scene is one conversation (a thread, or a run of chatter) that stage 4 turns
into messages. Three kinds:

- **fact scenes** — one per answer-key fact, in a channel its `visible_to`
  allows, in the week it was decided (an *implied* fact the week before: the
  talk happens before the decision is recorded anywhere);
- **bait scenes** — one per bait item, spread over November and December;
- **background** — every channel, every week, in proportion to how busy the
  project was that week (commits), so September feels like September.

`target_messages` is the size stage 4 asks for; the shapes (design 18, review 7,
chat) come from the style analysis, scaled so the whole story lands at 12-15k.
"""

from __future__ import annotations

import hashlib
from datetime import date, timedelta

from seed.model import Bait, Bible, Fact, Scene

# Background scenes per week, and messages per scene, at average activity.
BASE: dict[str, tuple[int, int]] = {
    "general": (3, 16),
    "architecture": (2, 18),
    "delivery": (4, 9),
    "incidents": (1, 12),
    "frontend": (2, 16),
    "platform": (2, 16),
    "testing": (2, 16),
    "roadmap": (1, 14),
    "random": (3, 14),
    "testers": (2, 16),
    "leads": (1, 10),
    "dm": (1, 10),
    "nw-general": (1, 10),
    "nw-canvas": (1, 12),
    "nw-orion": (1, 10),
}
FACT_SIZE = {"explicit": 18, "implied": 14}
BAIT_SIZE = 10
BAIT_FROM = date(2026, 11, 2)
BAIT_TO = date(2026, 12, 21)

ROUTES: list[tuple[str, tuple[str, ...]]] = [
    ("platform", ("helm", "k3d", "kubernetes", "keda", "ingress", "chart", "cluster", "worker pool",
                  "preview", "cloudflare", "deploy", "networkpolicy")),
    ("testing", ("test", "pytest", "bdd", "playwright", "pyramid", "testcontainers", "gherkin")),
    ("delivery", ("delivery", "factory", "runner", "github actions", "pull request", "slack", "label")),
    ("frontend", ("spa", "tailwind", "tanstack", "zustand", "react", "layout", "mobile", "display name")),
]  # fmt: skip


def monday(day: date) -> date:
    return day - timedelta(days=day.weekday())


def _stable(text: str) -> int:
    return int(hashlib.sha256(text.encode()).hexdigest(), 16)


def _weeks(bible: Bible) -> list[date]:
    weeks, week = [], monday(bible.start)
    while week <= monday(bible.end):
        weeks.append(week)
        week += timedelta(weeks=1)
    return weeks


def _activity(weeks: list[date], commits_per_week: dict[date, int]) -> dict[date, float]:
    known = [c for w, c in commits_per_week.items() if c]
    average = sum(known) / len(known) if known else 1.0
    return {
        w: min(1.8, max(0.5, commits_per_week[w] / average)) if w in commits_per_week else 1.0
        for w in weeks
    }


def _participants(bible: Bible, channel: str, key: str, must: tuple[str, ...] = ()) -> list[str]:
    members = [m for m in bible.members_of(channel) if m != "factory-bot"]
    seed = _stable(key)
    count = min(len(members), 2 + seed % 4)
    start = seed % len(members)
    chosen = [members[(start + i) % len(members)] for i in range(count)]
    for person in must:
        if person in bible.members_of(channel) and person not in chosen:
            chosen.append(person)
    if channel == "delivery":
        chosen.append("factory-bot")
    return chosen


def _route(bible: Bible, fact: Fact) -> str:
    kind, _, rest = fact.visible_to.partition(":")
    if kind == "private":
        return rest.removeprefix("#")
    if kind == "dm":
        pair = set(rest.split(","))
        return next(
            c.id for c in bible.channels if c.kind == "dm" and set(bible.members_of(c.id)) == pair
        )
    if kind == "northwind":
        return "nw-canvas"
    text = fact.statement.lower()
    return next(
        (channel for channel, words in ROUTES if any(w in text for w in words)), "architecture"
    )


def _base(channel: str, bible: Bible) -> tuple[int, int]:
    return BASE["dm"] if bible.channel(channel).kind == "dm" else BASE[channel]


def plan_weeks(
    bible: Bible, facts: list[Fact], bait: list[Bait], commits_per_week: dict[date, int]
) -> list[Scene]:
    weeks = _weeks(bible)
    first, last = weeks[0], weeks[-1]
    activity = _activity(weeks, commits_per_week)
    scenes: list[Scene] = []

    for fact in facts:
        channel = _route(bible, fact)
        week = monday(fact.decided) - timedelta(weeks=1 if fact.stated == "implied" else 0)
        week = min(max(week, first), last)
        must = ("asha",) if fact.stated == "explicit" else ()
        scenes.append(
            Scene(
                id=f"S-{fact.id}",
                week=week,
                channel=channel,
                facts=[fact.id],
                participants=_participants(bible, channel, fact.id, must),
                thread=True,
                target_messages=FACT_SIZE[fact.stated],
            )
        )

    span = max(1, (BAIT_TO - BAIT_FROM).days)
    for i, item in enumerate(bait):
        week = monday(BAIT_FROM + timedelta(days=span * i // max(1, len(bait))))
        scenes.append(
            Scene(
                id=f"S-{item.id}",
                week=week,
                channel=item.channel,
                bait=[item.id],
                participants=_participants(bible, item.channel, item.id),
                thread=True,
                target_messages=BAIT_SIZE,
            )
        )

    for week in weeks:
        for channel in bible.channels:
            per_week, size = _base(channel.id, bible)
            count = max(1, round(per_week * activity[week]))
            for n in range(count):
                key = f"{week}-{channel.id}-{n}"
                scenes.append(
                    Scene(
                        id=f"S-{key}",
                        week=week,
                        channel=channel.id,
                        participants=_participants(bible, channel.id, key),
                        thread=channel.id in {"architecture", "delivery", "incidents"},
                        target_messages=size,
                    )
                )
    return scenes
