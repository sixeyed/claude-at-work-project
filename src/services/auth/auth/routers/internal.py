"""Auth's internal routes — called only by another service, with a service token.

Guarded by `require_service(scope)` and never `require_user` (CH002/CH003): the audience
is `collabhub-internal`, so a user token cannot reach these. `/api/v1/internal/` is never
routed by the ingress (D40).

`POST /demo/act-as` (D60) is the one place a user's token is issued other than by signing
in: the demo replay posts as the seed's team through the services' own APIs, so it needs
their tokens. It is a recorded exception (Conventions §5.5) and is held in by four things:
it exists only in demo mode (404 otherwise, before the token or body is read), the caller
must hold `demo:act` (only the `demo` client does, and only in demo mode), it never issues
a token for the viewer, and what it issues is what sign-in would — 15 minutes, the
person's real role.
"""

from __future__ import annotations

import logging

from fastapi import APIRouter, Depends, Request
from sqlalchemy.ext.asyncio import AsyncSession

from auth import identities
from auth.db import session as db_session
from auth.routers.demo import only_in_demo
from auth.schemas import ActAsRequest, TokenResponse
from shared import ProblemException, ServicePrincipal, require_service

DEMO_ACT_SCOPE = "demo:act"

router = APIRouter(prefix="/api/v1/internal", tags=["internal"])
_log = logging.getLogger("collabhub.auth.demo")


@router.post(
    "/demo/act-as",
    response_model=TokenResponse,
    dependencies=[Depends(only_in_demo)],
)
async def act_as(
    request: Request,
    body: ActAsRequest,
    caller: ServicePrincipal = Depends(require_service(DEMO_ACT_SCOPE)),
    session: AsyncSession = Depends(db_session),
) -> TokenResponse:
    """An access token for one person in one workspace, as sign-in would mint it.

    The viewer, a non-member and an unknown or deleted user all answer the same 404, so
    the answer tells nothing apart.
    """
    user = await identities.find_user(session, body.user_id)
    found = None
    if user is not None:
        # conventions: ok — CH001: a service token has no `wsp`; the workspace is trusted
        # because the caller holds `demo:act` and the membership is looked up below.
        found = await identities.membership(session, user.id, body.workspace_id)
    allowed = identities.act_as_membership(user, found)
    if user is None or allowed is None:
        raise ProblemException.not_found("No such member.")

    token = request.app.state.token_issuer.access_token(
        user_id=user.id,
        display_name=user.display_name,
        email=user.email,
        workspace_id=allowed.workspace.id,
        roles=[allowed.role],
    )
    # User ids only (no PII), and never the token.
    _log.info(
        "act-as token issued",
        extra={
            "userId": str(user.id),
            "workspaceId": str(allowed.workspace.id),
            "client": caller.name,
        },
    )
    return TokenResponse(access_token=token.value, expires_in=token.expires_in)
