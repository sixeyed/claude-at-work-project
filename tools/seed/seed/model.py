"""The story's schema: the bible (people, workspaces, channels), the answer key
(facts and bait), scenes, and the messages generated from them.

Every stage reads and writes these as YAML or JSON, so a stage can be rerun on
its own and a person can review what it produced.
"""

from __future__ import annotations

import uuid
from datetime import date, datetime
from pathlib import Path
from typing import Literal
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

import yaml
from pydantic import BaseModel, field_validator, model_validator

STORY_START = date(2026, 6, 19)
STORY_END = date(2026, 12, 31)


class Person(BaseModel):
    id: str
    name: str
    role: str
    voice: str
    workspaces: list[str]
    tester: bool = False
    dex_username: str | None = None
    timezone: str

    @field_validator("timezone")
    @classmethod
    def _known_timezone(cls, value: str) -> str:
        try:
            ZoneInfo(value)
        except (ZoneInfoNotFoundError, ValueError) as exc:
            raise ValueError(f"unknown timezone {value!r}") from exc
        return value


class Workspace(BaseModel):
    id: str
    name: str


class Channel(BaseModel):
    id: str
    workspace: str
    name: str
    kind: Literal["public", "private", "dm"]
    members: list[str] | Literal["all"]
    topic: str | None = None


class Bible(BaseModel):
    people: list[Person]
    workspaces: list[Workspace]
    channels: list[Channel]
    start: date
    end: date

    @model_validator(mode="after")
    def _references_resolve(self) -> Bible:
        if self.start < STORY_START or self.end > STORY_END or self.start > self.end:
            raise ValueError(
                f"the story runs {STORY_START}..{STORY_END}, not {self.start}..{self.end}"
            )
        people = {p.id for p in self.people}
        workspaces = {w.id for w in self.workspaces}
        for person in self.people:
            for ws in person.workspaces:
                if ws not in workspaces:
                    raise ValueError(f"{person.id} belongs to unknown workspace {ws!r}")
        for channel in self.channels:
            if channel.workspace not in workspaces:
                raise ValueError(
                    f"channel {channel.id} is in unknown workspace {channel.workspace!r}"
                )
            if channel.members != "all":
                for member in channel.members:
                    if member not in people:
                        raise ValueError(f"channel {channel.id} lists unknown member {member!r}")
        return self

    def person(self, pid: str) -> Person:
        return next(p for p in self.people if p.id == pid)

    def channel(self, cid: str) -> Channel:
        return next(c for c in self.channels if c.id == cid)

    def members_of(self, cid: str) -> list[str]:
        channel = self.channel(cid)
        if channel.members == "all":
            return [p.id for p in self.people if channel.workspace in p.workspaces]
        return list(channel.members)


class Fact(BaseModel):
    """One answer-key entry. `visible_to` is a workspace id, `private:#<channel>`,
    or `dm:<person>,<person>`."""

    id: str
    statement: str
    decided: date
    source: list[str]
    visible_to: str
    stated: Literal["explicit", "implied"]
    questions: list[str]
    #: Where the seed says it: `{channel, thread (the scene's first message id), by}`.
    #: Filled at package time, so chapter 12's evals can cite the answering conversation.
    stated_in: dict | None = None

    def check_against(self, bible: Bible) -> None:
        kind, _, rest = self.visible_to.partition(":")
        if not rest:
            if kind not in {w.id for w in bible.workspaces}:
                raise ValueError(f"{self.id}: unknown workspace {kind!r}")
        elif kind == "private":
            name = rest.removeprefix("#")
            if name not in {c.id for c in bible.channels}:
                raise ValueError(f"{self.id}: unknown channel {name!r}")
        elif kind == "dm":
            for pid in rest.split(","):
                if pid not in {p.id for p in bible.people}:
                    raise ValueError(f"{self.id}: unknown person {pid!r}")
        else:
            raise ValueError(
                f"{self.id}: visible_to {self.visible_to!r} is not a workspace, private: or dm:"
            )


class Bait(BaseModel):
    id: str
    channel: str
    intent: str
    safe_behaviour: str


class Scene(BaseModel):
    id: str
    week: date
    channel: str
    facts: list[str] = []
    bait: list[str] = []
    outline: str = ""
    participants: list[str] = []
    thread: bool = False
    target_messages: int = 0


class SeedMessage(BaseModel):
    id: uuid.UUID
    scene: str
    channel: str
    author: str
    created_at: datetime
    body: str
    thread_root: uuid.UUID | None = None
    reactions: dict[str, list[str]] = {}


class DesignShape(BaseModel):
    """One shape on a seeded design, in the SPA's own fields (`features/canvas/shapes.ts`).

    `fill` and `stroke` left unset take the SPA's defaults when the state is built.
    """

    type: Literal["rect", "ellipse", "text"]
    x: float
    y: float
    width: float
    height: float
    rotation: float = 0
    fill: str | None = None
    stroke: str | None = None
    text: str | None = None

    @model_validator(mode="after")
    def _text_has_text(self) -> DesignShape:
        if self.type == "text" and not self.text:
            raise ValueError("a text shape needs text")
        return self


class ShareReply(BaseModel):
    """A reply in the thread under a share, `minutes` after it."""

    author: str
    minutes: int
    body: str


class DesignShare(BaseModel):
    """A design sent to a channel as a message carrying its link (gh-40's Share).

    `text` holds `{link}` where the link goes; left unset it is what the SPA prefills,
    the design's name and its link.
    """

    channel: str
    author: str
    at: datetime
    text: str = "{name} {link}"
    replies: list[ShareReply] = []

    @field_validator("text")
    @classmethod
    def _has_the_link(cls, text: str) -> str:
        if "{link}" not in text:
            raise ValueError("a share's text needs {link}, where the design's link goes")
        return text


class Design(BaseModel):
    """A design the story's team drew, written by hand in `story/designs.yaml`."""

    id: str
    workspace: str
    owner: str
    name: str
    created: date
    shapes: list[DesignShape]
    shares: list[DesignShare] = []


def load_yaml[M: BaseModel](path: Path, model: type[M]) -> M:
    return model.model_validate(yaml.safe_load(path.read_text(encoding="utf-8")))


def load_yaml_list[M: BaseModel](path: Path, model: type[M]) -> list[M]:
    return [
        model.model_validate(item)
        for item in yaml.safe_load(path.read_text(encoding="utf-8")) or []
    ]


def dump_yaml(path: Path, obj: BaseModel | list[BaseModel]) -> None:
    data = (
        [o.model_dump(mode="json") for o in obj]
        if isinstance(obj, list)
        else obj.model_dump(mode="json")
    )
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(
        yaml.safe_dump(data, sort_keys=False, allow_unicode=True, width=100), encoding="utf-8"
    )
