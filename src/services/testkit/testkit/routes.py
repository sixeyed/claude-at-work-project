"""Finding every user write route of an app — the read-only rule's route walk.

A viewer is refused every write by one dependency (`require_writer`, issue Req 6), so the
check that keeps the rule from being forgotten is a walk: list the routes that take a user
principal and write, call each as a viewer, and expect the refusal. This module is the
listing half; each service's `test_read_only.py` is the calling half.

`user_writes` reads the dependency tree FastAPI already built, so a route is found whatever
helper wraps its `RequireUser` — and a route that gains no `require_user` at all is not a
user route, so it is not walked (a `require_service` route is internal and never is).
"""

from __future__ import annotations

import re
import uuid
from typing import TYPE_CHECKING

from fastapi.routing import APIRoute, iter_route_contexts

if TYPE_CHECKING:
    from fastapi import FastAPI
    from fastapi.dependencies.models import Dependant

#: The shared viewer's fixed id (plan decision 10), as a literal so a test doesn't import
#: the constant it is checking.
VIEWER_USER_ID = uuid.UUID("00000000-0000-7000-8000-00000000d3e0")

_READS = frozenset({"GET", "HEAD", "OPTIONS"})
_PARAMETER = re.compile(r"\{([^}:]+)(?::[^}]*)?\}")


def _holds_a_user_dependency(dependant: Dependant) -> bool:
    # Imported here: `shared` must not load before pytest-cov starts (see `tokens.py`).
    from shared.security import RequireUser

    return any(
        isinstance(sub.call, RequireUser) or _holds_a_user_dependency(sub)
        for sub in dependant.dependencies
    )


def user_writes(app: FastAPI) -> list[tuple[str, str]]:
    """`(METHOD, path)` for every non-read method of every route that requires a user."""
    found: list[tuple[str, str]] = []
    # FastAPI keeps an included router as one lazy entry in `app.routes`; `iter_route_contexts`
    # flattens it and gives each route's effective path and methods.
    for context in iter_route_contexts(app.routes):
        route = context.original_route
        if not isinstance(route, APIRoute) or not _holds_a_user_dependency(route.dependant):
            continue
        found.extend((method, context.path) for method in sorted(context.methods - _READS))
    return found


def concrete(path: str) -> str:
    """Fill a route's path parameters: `{emoji}` is `thumbsup`, any other is a fresh uuid7."""
    from shared import uuid7

    def fill(match: re.Match[str]) -> str:
        return "thumbsup" if match.group(1) == "emoji" else str(uuid7())

    return _PARAMETER.sub(fill, path) if "{" in path else path


__all__ = ["VIEWER_USER_ID", "concrete", "user_writes"]
