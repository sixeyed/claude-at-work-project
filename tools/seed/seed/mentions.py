"""`@handle` in generated text, and the `<@userId>` token messaging stores for it (gh-29).

The generator writes mentions as a cast member's id after `@`, because that is how the team
talks. Since gh-29 messaging stores a mention as `<@` + the person's UUID + `>`, and only that
form shows as a pill, lands in the Mentions list and counts as new. The loader turns one into
the other. `validate` uses the same patterns, so what it checks is what the loader converts.
"""

from __future__ import annotations

import hashlib
import re
import uuid
from collections.abc import Mapping

from seed.model import Bible, SeedMessage

MENTION = re.compile(r"(?<![\w.])@([a-z][a-z0-9_-]+)(?![\w/-])", re.IGNORECASE)
CODE = re.compile(r"```.*?```|`[^`\n]*`", re.DOTALL)
# Not people: Slack's broadcasts, the feature being built, and a BDD tag the team reruns.
NOT_PEOPLE = {"here", "channel", "everyone", "mention", "mentions", "mentioned", "presence"}


def tokenise(body: str, users: Mapping[str, uuid.UUID]) -> str:
    """`body` with each `@handle` of a cast member, outside code, as messaging's token.

    Anything else that looks like a mention (a broadcast, an unknown name, an email address,
    a scoped package) stays as text.
    """

    def swap(match: re.Match[str]) -> str:
        person = users.get(match.group(1).lower())
        return f"<@{person}>" if person else match.group(0)

    out, last = [], 0
    for code in CODE.finditer(body):
        out.append(MENTION.sub(swap, body[last : code.start()]))
        out.append(code.group(0))
        last = code.end()
    out.append(MENTION.sub(swap, body[last:]))
    return "".join(out)


#: The share of teammate namings `name_mentions` turns into an `@handle` (the author's call:
#: half is enough for the Mentions list to have something in it, and still reads naturally).
MENTION_FRACTION = 0.5


def _picked(message_id: uuid.UUID, handle: str, fraction: float) -> bool:
    """A stable coin toss per message and person, so every `seed package` run agrees."""
    digest = hashlib.sha256(f"{message_id}:{handle}".encode()).digest()
    return int.from_bytes(digest[:8], "big") / 2**64 < fraction


def _reachable(message: SeedMessage, bible: Bible) -> dict[str, str]:
    """First name → handle, for the people this message's author could @mention there.

    Everyone in a private channel or DM's member list; anyone in the workspace for a public
    channel. Never the author.
    """
    channel = bible.channel(message.channel)
    if channel.kind == "public":
        people = [p for p in bible.people if channel.workspace in p.workspaces]
    else:
        members = set(bible.members_of(channel.id))
        people = [p for p in bible.people if p.id in members]
    return {
        p.name.split()[0]: p.id for p in people if p.id != message.author and p.id != "factory-bot"
    }


def name_mentions(
    message: SeedMessage, bible: Bible, *, fraction: float = MENTION_FRACTION
) -> SeedMessage:
    """`message` with the first naming of each teammate as `@handle`, for about `fraction` of them.

    A possessive ("Rui's"), a name in code, one that already has an `@`, and anyone the author
    couldn't mention in that channel stay as text.
    """
    names = _reachable(message, bible)
    if not names or fraction <= 0:
        return message
    pattern = re.compile(rf"(?<![\w@])({'|'.join(map(re.escape, names))})\b(?!['\u2019]s\b)")
    done = {h.lower() for h in MENTION.findall(CODE.sub(" ", message.body))}

    def swap(match: re.Match[str]) -> str:
        handle = names[match.group(1)]
        if handle in done:
            return match.group(0)
        done.add(handle)
        return f"@{handle}" if _picked(message.id, handle, fraction) else match.group(0)

    out, last = [], 0
    for code in CODE.finditer(message.body):
        out.append(pattern.sub(swap, message.body[last : code.start()]))
        out.append(code.group(0))
        last = code.end()
    out.append(pattern.sub(swap, message.body[last:]))
    body = "".join(out)
    return message if body == message.body else message.model_copy(update={"body": body})
