"""Demo mode (D58): the config the SPA reads first, and the viewer's token.

`DEMO_MODE` turns a deploy into a public read-only showcase. Nobody signs in: the SPA
asks `GET /auth/config`, and in demo mode takes a token for one shared `viewer`
identity from `POST /auth/viewer`. That route issues an access token and nothing else —
no refresh token, no cookie (D22 is untouched) — so a viewer session renews by asking
again.

The six sign-in routes answer 404 in this mode, through `not_in_demo`; a route-level
dependency is solved before any parameter, so even a malformed request to one is a 404.
"""

from __future__ import annotations

from fastapi import APIRouter, Depends, Request
from sqlalchemy.ext.asyncio import AsyncSession

from auth import identities
from auth.cycle import read_cycle
from auth.db import session as db_session
from auth.schemas import AuthConfigResponse, TokenResponse, ViewerTokenRequest
from auth.settings import Settings
from shared import ProblemException

router = APIRouter(prefix="/api/v1/auth", tags=["auth"])


def _settings(request: Request) -> Settings:
    return request.app.state.settings


def not_in_demo(request: Request) -> None:
    """Route dependency: the route does not exist while `DEMO_MODE` is on."""
    if _settings(request).demo_mode:
        raise ProblemException.not_found()


def only_in_demo(request: Request) -> None:
    """Route dependency: the route does not exist unless `DEMO_MODE` is on."""
    if not _settings(request).demo_mode:
        raise ProblemException.not_found()


@router.get("/config", response_model=AuthConfigResponse)
async def config(request: Request) -> AuthConfigResponse:
    """Public, in every mode: whether this deploy is a demo, and which cycle of it.

    R1 is read only in demo mode: an ordinary deploy never has the key and gains no
    read per page load.
    """
    demo_mode = _settings(request).demo_mode
    cycle_id = await read_cycle(request.app.state.cache) if demo_mode else None
    return AuthConfigResponse(demo_mode=demo_mode, cycle_id=cycle_id)


@router.post("/viewer", response_model=TokenResponse, dependencies=[Depends(only_in_demo)])
async def viewer(
    request: Request,
    body: ViewerTokenRequest | None = None,
    session: AsyncSession = Depends(db_session),
) -> TokenResponse:
    """A `viewer` access token for one workspace the viewer belongs to.

    The body is optional. A named workspace is trusted only after the viewer's
    membership in it is found, exactly as `/switch-workspace` treats its body; a bare
    request lands in `identities.viewer_membership`'s pick. Anything not found is the
    same 404, so a workspace that exists without the viewer is not told apart from one
    that does not.
    """
    user = await identities.find_user(session, identities.VIEWER_USER_ID)
    target = body.workspace_id if body else None

    if user is None:
        found = None
    elif target is not None:
        found = await identities.membership(session, user.id, target)
    else:
        found = identities.viewer_membership(await identities.memberships(session, user.id))

    if user is None or found is None:
        raise ProblemException.not_found("No such workspace.")

    token = request.app.state.token_issuer.access_token(
        user_id=user.id,
        display_name=user.display_name,
        email=user.email,
        workspace_id=found.workspace.id,
        roles=[identities.VIEWER],
    )
    return TokenResponse(access_token=token.value, expires_in=token.expires_in)
