"""What the replay writes in a message: its body, its thread, and the cycle's id map (D60).

A message is posted by the server under an id of the server's own, so a later message that
refers to it — a reply's `threadRootId`, a `{{message:<id>}}` link — must use that id. The map
from a seed id to the server's holds the opening (which keeps its ids) and, as the cycle goes,
every message posted. A reference to one not in the map is a skip's or one not yet posted.
"""

from __future__ import annotations

import re
import uuid
from collections.abc import Mapping

from seed.designs import ORIGIN
from seed.load import _ids
from seed.mentions import tokenise
from seed.model import SeedMessage
from seed.package import Package
from seed.replay.plan import CyclePlan

_MESSAGE_TOKEN = re.compile(r"\{\{message:([0-9a-f-]{36})\}\}")


def initial_map(plan: CyclePlan) -> dict[uuid.UUID, uuid.UUID]:
    """The opening's messages, each mapped to itself: a reset keeps their ids."""
    return {i: i for i in plan.opening_ids}


def body_for(
    message: SeedMessage, *, origin: str, pkg: Package, mapped: Mapping[uuid.UUID, uuid.UUID]
) -> str:
    """The body to post: this deploy's origin, links, and mentions as the loader writes them.

    `{{origin}}` is `origin`. `{{message:<id>}}` is the SPA's message link,
    `<origin>/c/<channel>?message=<id>`, with the *server's* id for a target that has been
    posted; for one that has not (it comes later, or was skipped) the link would go nowhere, so
    it is the plain text of where the target lives — `#<channel name>`, or `a direct message`
    for a DM, whose stored name is a pair of ids no one reads. A posted message is never edited,
    so such a link stays text. Mentions are `seed.mentions.tokenise`, as the loader does.
    """
    ids = _ids(pkg.bible)
    base = origin.rstrip("/")
    by_id = {str(m.id): m for m in pkg.messages}

    def link(match: re.Match[str]) -> str:
        target = by_id.get(match.group(1))
        if target is None:
            return "another conversation"
        server_id = mapped.get(uuid.UUID(match.group(1)))
        if server_id is not None:
            return f"{base}/c/{ids.channels[target.channel]}?message={server_id}"
        channel = pkg.bible.channel(target.channel)
        return "a direct message" if channel.kind == "dm" else f"#{channel.name}"

    body = _MESSAGE_TOKEN.sub(link, message.body.replace(ORIGIN, base))
    return tokenise(body, ids.users)


def thread_root_for(
    message: SeedMessage, mapped: Mapping[uuid.UUID, uuid.UUID]
) -> uuid.UUID | None:
    """The server's id for the root this reply goes under; None for a top-level message, or for
    a reply whose root was skipped, which then goes in top level."""
    if message.thread_root is None:
        return None
    return mapped.get(message.thread_root)
