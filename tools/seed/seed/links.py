"""Made-up thread links in the generated messages.

The model wrote links to threads that were never real — `https://collabhub.app/c/random/t/
trail-snacks` — most of them to threads from before the story starts. Where the story does
hold the thread, `story/thread_links.yaml` names it, and the link becomes a token the loader
turns into the SPA's own message link (`messageLink`, gh-19): `<origin>/c/<channel>?message=<id>`.
Every other made-up CollabHub link keeps its text but loses its scheme, so the SPA, which
links only `http(s)` URLs (gh-40), shows it as plain text rather than a link to nowhere.
"""

from __future__ import annotations

import re
import uuid
from itertools import pairwise

from pydantic import BaseModel

from seed.model import SeedMessage

#: A URL runs to the next whitespace, less trailing punctuation — the SPA's rule (gh-40 Req 8).
_URL = re.compile(r"https?://\S+")
_TRAILING = re.compile(r"[.,;:!?'\"`]+$")
#: The hosts the generated text made up for CollabHub itself.
_MADE_UP = re.compile(
    r"^https?://((?:[a-z0-9-]+\.)*collabhub\.(?:slack\.com|app|chat|dev|io|slack)(?![\w.-])"
    r"|github\.com/collabhub/)",
    re.IGNORECASE,
)
#: In a made-up path, the segment before the channel's name.
_CHANNEL_AFTER = {"c", "m", "t", "archives"}


class ThreadLink(BaseModel):
    """A made-up link, as the generated text has it, and the scene whose thread it means."""

    url: str
    thread: str


def message_token(message_id: uuid.UUID) -> str:
    """Stands for a message's link in the package; `seed load` makes it the SPA's link."""
    return f"{{{{message:{message_id}}}}}"


def _split(raw: str) -> tuple[str, str]:
    url = _TRAILING.sub("", raw)
    if url.endswith(")") and "(" not in url:
        url = url.rstrip(")")
    return url, raw[len(url) :]


def fix_links(body: str, threads: dict[str, uuid.UUID]) -> str:
    """Each mapped link as its thread's token; any other made-up link without its scheme."""

    def one(match: re.Match[str]) -> str:
        url, rest = _split(match.group(0))
        if url in threads:
            return message_token(threads[url]) + rest
        if _MADE_UP.match(url):
            return url.split("://", 1)[1] + rest
        return match.group(0)

    return _URL.sub(one, body)


def _channel_named(url: str) -> str | None:
    parts = url.split("://", 1)[1].split("/")[1:]
    for before, name in pairwise(parts):
        if before in _CHANNEL_AFTER:
            return name
    return None


def resolve_threads(links: list[ThreadLink], messages: list[SeedMessage]) -> dict[str, uuid.UUID]:
    """Each mapped link's thread root: its scene's first top-level message.

    Raises `ValueError` for a scene with no messages, a link no message uses, or a thread in
    another channel than the one the link names.
    """
    roots: dict[str, SeedMessage] = {}
    for m in sorted(messages, key=lambda m: m.id):
        if m.thread_root is None:
            roots.setdefault(m.scene, m)
    out: dict[str, uuid.UUID] = {}
    for link in links:
        root = roots.get(link.thread)
        if root is None:
            raise ValueError(f"thread link {link.url}: scene {link.thread} has no messages")
        if not any(link.url in m.body for m in messages):
            raise ValueError(f"no message links to {link.url}")
        named = _channel_named(link.url)
        if named != root.channel:
            raise ValueError(
                f"thread link {link.url} names #{named}, but {link.thread} is in #{root.channel}"
            )
        out[link.url] = root.id
    return out
