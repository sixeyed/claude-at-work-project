"""Seeded designs: the checks a hand-written design must pass, and the Yjs state Canvas stores.

A design's drawing is a Yjs document whose `shapes` map holds one map per shape, keyed by the
shape's id, with the fields the SPA writes (`features/canvas/shapes.ts`, `createShape`). The
state is built with `pycrdt`, the library Canvas folds updates with, and is the same bytes
every time: a fixed client id and stable shape ids, so a reload changes nothing a link or a
test could see.

A design's shares are messages carrying its link, `<origin>/d/<id>` as gh-40's Share sends it.
The origin is a deploy's, so the package holds `{{origin}}` and the loader fills it in.
"""

from __future__ import annotations

import uuid
from datetime import UTC, date, datetime, time, timedelta

from pycrdt import Doc, Map

from seed.ids import uuid7_at
from seed.model import Bible, Design, DesignShape, DesignShare, SeedMessage

#: Designs shipped in the story with gh-12, so nobody draws one before this.
DESIGNS_FROM = date(2026, 11, 30)

INK = "#1e1e1e"
BLUE = "#1971c2"
_CLIENT_ID = 1

#: Stands for the app's origin in a seeded message; `seed load` replaces it.
ORIGIN = "{{origin}}"


def check_designs(designs: list[Design], bible: Bible) -> None:
    """Raise `ValueError` naming the first design the story couldn't hold."""
    workspaces = {w.id for w in bible.workspaces}
    seen: set[str] = set()
    for d in designs:
        if d.id in seen:
            raise ValueError(f"design id {d.id} is used twice")
        seen.add(d.id)
        if d.workspace not in workspaces:
            raise ValueError(f"design {d.id}: no workspace {d.workspace}")
        owner = next((p for p in bible.people if p.id == d.owner), None)
        if owner is None or d.workspace not in owner.workspaces:
            raise ValueError(f"design {d.id}: {d.owner} is not in {d.workspace}")
        if d.created < DESIGNS_FROM:
            raise ValueError(f"design {d.id} is dated before designs shipped ({DESIGNS_FROM})")
        if d.created > bible.end:
            raise ValueError(f"design {d.id} is dated after the story ends ({bible.end})")
        for share in d.shares:
            _check_share(d, share, bible)


def _check_share(d: Design, share: DesignShare, bible: Bible) -> None:
    channel = next((c for c in bible.channels if c.id == share.channel), None)
    if channel is None or channel.workspace != d.workspace:
        raise ValueError(f"design {d.id}: {share.channel} is not a channel in {d.workspace}")
    members = (
        {p.id for p in bible.people if d.workspace in p.workspaces}
        if channel.members == "all"
        else set(channel.members)
    )
    for author in [share.author, *(r.author for r in share.replies)]:
        if author not in members:
            raise ValueError(f"design {d.id}: {author} is not in {share.channel}")
    if share.at < created_at(d):
        raise ValueError(f"design {d.id} is shared before it was made ({created_at(d)})")
    if share.at.date() > bible.end:
        raise ValueError(f"design {d.id} is shared after the story ends ({bible.end})")


def created_at(design: Design) -> datetime:
    return datetime.combine(design.created, time(10), tzinfo=UTC)


def design_id(design: Design) -> uuid.UUID:
    return uuid7_at(created_at(design), 0, key=f"design:{design.id}")


def shape_ids(design: Design) -> list[str]:
    at = created_at(design)
    return [str(uuid7_at(at, i, key=f"shape:{design.id}:{i}")) for i in range(len(design.shapes))]


def _shape_fields(z: int, s: DesignShape) -> dict:
    fields = {
        "type": s.type, "x": s.x, "y": s.y, "width": s.width, "height": s.height,
        "rotation": s.rotation,
        "fill": s.fill or (INK if s.type == "text" else BLUE),
        "stroke": s.stroke or INK,
        "z": z,
    }  # fmt: skip
    if s.type == "text":
        fields["text"] = s.text
    return fields


def design_state(design: Design) -> bytes:
    """The design's whole drawing as one Yjs update, `z` in the order the shapes are listed."""
    doc = Doc(client_id=_CLIENT_ID)
    shapes = doc.get("shapes", type=Map)
    with doc.transaction():
        for z, (sid, s) in enumerate(zip(shape_ids(design), design.shapes, strict=True)):
            shapes[sid] = Map(_shape_fields(z, s))
    return doc.get_update()


def shape_updates(design: Design) -> list[bytes]:
    """One Yjs update per shape, in order: the replay draws a design one shape at a time.

    Built on one `Doc` with `design_state`'s client id, shape ids and fields, so applying every
    update in order gives exactly the state the loader stores. Each update is what its own
    transaction added (the state-vector diff), so one update alone is not the whole drawing.
    """
    doc = Doc(client_id=_CLIENT_ID)
    shapes = doc.get("shapes", type=Map)
    updates: list[bytes] = []
    for z, (sid, s) in enumerate(zip(shape_ids(design), design.shapes, strict=True)):
        before = doc.get_state()
        with doc.transaction():
            shapes[sid] = Map(_shape_fields(z, s))
        updates.append(doc.get_update(before))
    return updates


def design_link(design: Design) -> str:
    return f"{ORIGIN}/d/{design_id(design)}"


def share_messages(design: Design) -> list[SeedMessage]:
    """Each share as a top-level message, its replies threaded under it."""
    out: list[SeedMessage] = []
    for n, share in enumerate(design.shares):
        body = share.text.replace("{name}", design.name).replace("{link}", design_link(design))
        root = SeedMessage(
            id=uuid7_at(share.at, 0, key=f"share:{design.id}:{n}"),
            scene=f"design-share:{design.id}",
            channel=share.channel,
            author=share.author,
            created_at=share.at,
            body=body,
        )
        out.append(root)
        for i, reply in enumerate(share.replies):
            at = share.at + timedelta(minutes=reply.minutes)
            out.append(
                SeedMessage(
                    id=uuid7_at(at, 0, key=f"share:{design.id}:{n}:{i}"),
                    scene=root.scene,
                    channel=share.channel,
                    author=reply.author,
                    created_at=at,
                    body=reply.body,
                    thread_root=root.id,
                )
            )
    return out
