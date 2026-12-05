"""Mention endpoints (doc 02 §3.1.8): the list, the total, and a click.

**Always the caller's own.** The reader is the token's `sub` and the workspace its
`wsp` claim; nothing in a path or body names either (CH001). What a person may see is
`channels.visible_ids`' query, read at the time of the request, so a mention in a
channel they have lost is simply absent and comes back with access.

**A mention that is not the caller's is a 404**, and so is one in a channel they cannot
see: "No such mention." answers both, so an id cannot be probed.

Plain `require_user`: none of these is in Conventions §5.2's fail-closed set.
"""

from __future__ import annotations

import uuid
from typing import Annotated

import socketio
from fastapi import APIRouter, Depends, status
from sqlalchemy.ext.asyncio import AsyncSession

from messaging import mentions, realtime
from messaging.db import session as db_session
from messaging.schemas import MentionCountResponse, MentionListResponse, MentionResponse
from shared import (
    PageRequest,
    ProblemException,
    UserPrincipal,
    page_request_for,
    require_user,
    require_writer,
)

router = APIRouter(prefix="/api/v1/mentions", tags=["mentions"])

MentionsPage = Annotated[PageRequest, Depends(page_request_for(*mentions.MENTIONS_CURSOR))]


@router.get("", response_model=MentionListResponse)
async def list_mentions(
    page: MentionsPage,
    principal: UserPrincipal = Depends(require_user),
    session: AsyncSession = Depends(db_session),
) -> MentionListResponse:
    """The caller's mentions, newest message first, cursor-paginated.

    Seen ones are listed too, with `isNew: false` — "new" is a state of the mention,
    not a filter. `body` is the message's current text.
    """
    found = await mentions.page(
        session, workspace_id=principal.workspace_id, user_id=principal.user_id, page=page
    )
    return MentionListResponse(
        items=[
            MentionResponse(
                message_id=mention.message_id,
                channel_id=mention.channel_id,
                thread_root_id=mention.thread_root_id,
                author_id=message.author_id,
                body=message.body,
                created_at=message.created_at,
                edited_at=message.edited_at,
                is_new=mention.seen_at is None,
            )
            for mention, message in found.items
        ],
        next_cursor=found.next_cursor,
    )


@router.get("/count", response_model=MentionCountResponse)
async def count_new_mentions(
    principal: UserPrincipal = Depends(require_user),
    session: AsyncSession = Depends(db_session),
) -> MentionCountResponse:
    """How many of the caller's mentions are new, across every channel they can see.

    The sidebar's list is only its first page of channels, so a sum of their pills
    would not be the total.
    """
    return MentionCountResponse(
        new_count=await mentions.new_count(
            session, workspace_id=principal.workspace_id, user_id=principal.user_id
        )
    )


@router.post("/{message_id}/seen", status_code=status.HTTP_204_NO_CONTENT)
async def mark_mention_seen(
    message_id: uuid.UUID,
    principal: UserPrincipal = Depends(require_writer),
    session: AsyncSession = Depends(db_session),
    sio: socketio.AsyncServer | None = Depends(realtime.server),
) -> None:
    """The caller followed a mention: that one is seen.

    Idempotent — 204 for a mention already seen, so two tabs and a double click all
    succeed. Every tab of the caller is told after the commit, only if it changed.
    """
    seen = await mentions.seen_one(
        session,
        workspace_id=principal.workspace_id,
        user_id=principal.user_id,
        message_id=message_id,
    )
    if seen is None:
        raise ProblemException.not_found("No such mention.")

    channel_id, changed = seen
    await session.commit()
    if changed:
        await realtime.publish_mentions_changed(
            sio,
            workspace_id=principal.workspace_id,
            channel_id=channel_id,
            user_ids=[principal.user_id],
        )
