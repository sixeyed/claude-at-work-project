"""The Canvas rules — the design-name rule and the role a caller has on a design.

Pure functions over values already in hand (register D32): no session, no app.
"""

from __future__ import annotations

import uuid
from typing import Literal

#: What a new design is called until someone renames it.
UNTITLED = "Untitled design"

#: Counted in code points (Python `len`), not UTF-16 units or bytes: one emoji is one.
NAME_MAX = 100


class DesignNameError(ValueError):
    """A design name breaks the rule. `message` is what the caller is told."""

    def __init__(self, message: str) -> None:
        super().__init__(message)
        self.message = message


def clean_name(raw: str) -> str:
    """The name to store: trimmed, then 1 to `NAME_MAX` code points, or a refusal.

    Only the ends are trimmed; whitespace inside a name is the user's. The length
    is judged after trimming, so padding never costs a character.
    """
    name = raw.strip()
    if not name:
        raise DesignNameError("A design needs a name.")
    if len(name) > NAME_MAX:
        raise DesignNameError(f"A design name can be at most {NAME_MAX} characters.")
    return name


#: The largest Yjs update the socket accepts, in bytes: one binary megabyte. An update
#: of exactly this is accepted. The SPA's `canvasSync.ts` repeats the number as a
#: pre-check so it never sends what the socket would close on (plan decision 10).
MAX_UPDATE_BYTES = 1_048_576


def update_too_large(update: bytes) -> bool:
    return len(update) > MAX_UPDATE_BYTES


def should_fold(log_rows: int, every: int) -> bool:
    """Whether a log of `log_rows` has reached the fold threshold."""
    return log_rows >= every


def doc_room(document_id: uuid.UUID | str) -> str:
    """Where a design's updates are relayed (Conventions §6)."""
    return f"doc:{document_id}"


def presence_room(document_id: uuid.UUID | str) -> str:
    """Where a design's presence goes: `awareness_update`, `peer_joined` and `peer_left`."""
    return f"presence:{document_id}"


def role_for(owner_id: uuid.UUID, user_id: uuid.UUID) -> Literal["owner", "editor"]:
    """The caller's role on a design (register D49).

    Until sharing is built every design is workspace-visible and any member may
    open and rename it, which is doc 03's `editor`. Only the creator is `owner`.
    """
    return "owner" if owner_id == user_id else "editor"
