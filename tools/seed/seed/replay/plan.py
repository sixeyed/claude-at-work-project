"""What the replay posts and when: the schedule of one cycle, as pure functions (D60).

Nothing here touches a store or a clock. A cycle's times are seconds from its start: messages
at the seed's order with each gap capped and scaled so the last lands at the end of the cycle;
designs started evenly across its first fifth; each reaction a little after its message.
"""

from __future__ import annotations

from dataclasses import dataclass
from itertools import pairwise
from typing import Protocol
from uuid import UUID

from seed import demo
from seed.load import loaded_members
from seed.model import Design, SeedMessage
from seed.package import Package

#: A gap between two messages is capped here before the scale, so nights and weekends shrink.
MAX_GAP = 7200.0
#: Designs start across this share of the cycle.
DESIGN_WINDOW = 0.2

_SHARE_SCENE = "design-share:"


class Uniform(Protocol):
    def uniform(self, a: float, b: float) -> float: ...


@dataclass(frozen=True)
class Timings:
    """The issue's numbers; a test scales them down to milliseconds."""

    reaction_delay: tuple[float, float] = (5.0, 90.0)
    shape_gap: tuple[float, float] = (2.0, 3.0)
    retry_delays: tuple[float, ...] = (2.0, 4.0, 8.0)
    end_pause: float = 60.0
    reset_retry: float = 30.0


@dataclass(frozen=True)
class Post:
    at: float  # seconds from the cycle's start
    message: SeedMessage


@dataclass(frozen=True)
class Reaction:
    delay: float  # seconds after its message was posted
    person: str
    emoji: str


@dataclass(frozen=True)
class Drawing:
    at: float
    design: Design
    gaps: tuple[float, ...]  # the wait before each shape


@dataclass(frozen=True)
class CyclePlan:
    posts: list[Post]
    drawings: list[Drawing]
    opening_ids: frozenset[UUID]


def replayed(pkg: Package, *, days: int) -> list[SeedMessage]:
    """Every message at or after the opening's cutoff, but design shares and their replies.

    The opening keeps what is *before* the same cutoff (`demo.cutoff`), so each message is in
    exactly one of the two. A reply to a share is a reply whatever its scene says.
    """
    end = demo.cutoff(pkg, days=days)
    if end is None:
        return []
    shares = {m.id for m in pkg.messages if m.scene.startswith(_SHARE_SCENE)}
    return [
        m
        for m in pkg.messages
        if m.created_at >= end
        and not m.scene.startswith(_SHARE_SCENE)
        and m.thread_root not in shares
    ]


def _ordered(messages: list[SeedMessage]) -> list[SeedMessage]:
    return sorted(messages, key=lambda m: (m.created_at, m.id))


def _capped_gaps(ordered: list[SeedMessage]) -> list[float]:
    return [
        min((b.created_at - a.created_at).total_seconds(), MAX_GAP) for a, b in pairwise(ordered)
    ]


def gap_scale(messages: list[SeedMessage], *, cycle: float) -> float:
    """The one factor every capped gap is multiplied by, so the last message is at `cycle`."""
    total = sum(_capped_gaps(_ordered(messages)))
    return cycle / total if total > 0 else 0.0


def post_times(messages: list[SeedMessage], *, cycle: float) -> list[Post]:
    """The messages in seed order, the first at 0 and the last at `cycle` seconds.

    Each gap is the seed's, capped at `MAX_GAP`, then scaled by `gap_scale`. With none or one
    message, or all at one instant, everything is at 0.
    """
    ordered = _ordered(messages)
    gaps = _capped_gaps(ordered)
    scale = cycle / sum(gaps) if sum(gaps) > 0 else 0.0
    posts: list[Post] = []
    at = 0.0
    for i, message in enumerate(ordered):
        if i:
            at += gaps[i - 1] * scale
        posts.append(Post(at=at, message=message))
    return posts


def design_times(
    designs: list[Design], *, cycle: float, rng: Uniform, timings: Timings = Timings()
) -> list[Drawing]:
    """Design i of n starts at (i + ½)/n of the first `DESIGN_WINDOW` of the cycle, in order.

    Each shape's gap is drawn from `timings.shape_gap`.
    """
    n = len(designs)
    return [
        Drawing(
            at=(i + 0.5) / n * DESIGN_WINDOW * cycle,
            design=design,
            gaps=tuple(rng.uniform(*timings.shape_gap) for _ in design.shapes),
        )
        for i, design in enumerate(designs)
    ]


def reactions_for(
    message: SeedMessage, rng: Uniform, timings: Timings = Timings()
) -> list[Reaction]:
    """One reaction per (person, emoji) pair the seed has, each a random while after the post."""
    return [
        Reaction(delay=rng.uniform(*timings.reaction_delay), person=person, emoji=emoji)
        for emoji, people in message.reactions.items()
        for person in people
    ]


def unpostable(pkg: Package, messages: list[SeedMessage]) -> list[SeedMessage]:
    """The messages Messaging will refuse, by its own visibility rule: posting needs the channel
    to be visible to the author.

    Refused: an author outside the channel's workspace, or in a channel that is not public
    without having been loaded as a member (`loaded_members`, so `factory-bot` posts in a
    public channel it never joined, as it can on a real deploy).
    """
    bible = pkg.bible
    refused: list[SeedMessage] = []
    for message in messages:
        channel = bible.channel(message.channel)
        person = bible.person(message.author)
        outside = channel.workspace not in person.workspaces
        hidden = channel.kind != "public" and message.author not in loaded_members(
            bible, channel.id
        )
        if outside or hidden:
            refused.append(message)
    return refused


def plan_cycle(
    pkg: Package, *, days: int, cycle: float, rng: Uniform, timings: Timings = Timings()
) -> CyclePlan:
    """Everything one cycle does: the posts, the drawings, and which ids the opening already holds."""
    return CyclePlan(
        posts=post_times(replayed(pkg, days=days), cycle=cycle),
        drawings=design_times(pkg.designs, cycle=cycle, rng=rng, timings=timings),
        opening_ids=frozenset(m.id for m in demo.opening(pkg, days=days).messages),
    )
