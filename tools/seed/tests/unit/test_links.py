"""Made-up thread links: real links where the story has the thread, plain text elsewhere."""

from __future__ import annotations

import uuid
from datetime import UTC, datetime
from pathlib import Path

import pytest
from seed.ids import uuid7_at
from seed.links import ThreadLink, fix_links, message_token, resolve_threads
from seed.model import SeedMessage, load_yaml_list

STORY = Path(__file__).resolve().parents[2] / "story"

#: The real story is a release asset (seed-vN-story.tar.gz), unpacked here only to generate.
needs_story = pytest.mark.skipif(
    not (STORY / "bible.yaml").exists(), reason="the story is not in the repo"
)
ROOT = uuid.UUID("01990000-0000-7000-8000-000000000001")
MAPPED = "https://collabhub.app/c/random/t/trail-snacks"


def test_a_message_token_names_the_message():
    assert message_token(ROOT) == f"{{{{message:{ROOT}}}}}"


def test_a_mapped_link_becomes_the_threads_token():
    body = f"there was a thread on this: {MAPPED}"
    assert fix_links(body, {MAPPED: ROOT}) == f"there was a thread on this: {message_token(ROOT)}"


def test_punctuation_after_a_mapped_link_stays_as_text():
    body = f"see {MAPPED}. it got heated"
    assert fix_links(body, {MAPPED: ROOT}) == f"see {message_token(ROOT)}. it got heated"


def test_a_mapped_link_with_a_fragment_is_not_the_same_link():
    body = f"see {MAPPED}#raisins"
    assert fix_links(body, {MAPPED: ROOT}) == "see collabhub.app/c/random/t/trail-snacks#raisins"


@pytest.mark.parametrize(
    ("link", "text"),
    [
        ("https://collabhub.app/c/frontend/t/unread-badge-state",
         "collabhub.app/c/frontend/t/unread-badge-state"),
        ("https://app.collabhub.io/c/incidents/t/ws-reconnect-noise-aug",
         "app.collabhub.io/c/incidents/t/ws-reconnect-noise-aug"),
        ("https://collabhub.slack.com/archives/delivery/p1749561200",
         "collabhub.slack.com/archives/delivery/p1749561200"),
        ("https://github.com/collabhub/collabhub/issues/188",
         "github.com/collabhub/collabhub/issues/188"),
        ("http://collabhub.dev/t/testing/canvas-sync-flake",
         "collabhub.dev/t/testing/canvas-sync-flake"),
    ],
)  # fmt: skip
def test_an_unmapped_made_up_link_keeps_its_text_but_not_its_scheme(link, text):
    assert fix_links(f"see {link} for that", {}) == f"see {text} for that"


@pytest.mark.parametrize(
    "body",
    [
        "docs: https://playwright.dev/python/docs/library",
        "it runs on `http://localhost:8080`, not 5173",
        "the bucket is at http://garage:3900",
    ],
)
def test_a_link_to_anywhere_else_is_left_alone(body):
    assert fix_links(body, {}) == body


def thread(scene: str, minutes: int, root: SeedMessage | None = None) -> SeedMessage:
    at = datetime(2026, 7, 1, 10, minutes, tzinfo=UTC)
    return SeedMessage(id=uuid7_at(at, 0, key=f"{scene}:{minutes}"), scene=scene,
                       channel="random", author="cody", created_at=at, body="trail mix",
                       thread_root=root.id if root else None)  # fmt: skip


def test_a_link_resolves_to_its_scenes_first_top_level_message():
    root = thread("S-snacks", 0)
    reply = thread("S-snacks", 5, root=root)
    citing = thread("S-later", 30).model_copy(update={"body": f"see {MAPPED}"})
    links = [ThreadLink(url=MAPPED, thread="S-snacks")]
    assert resolve_threads(links, [reply, root, citing]) == {MAPPED: root.id}


def test_a_link_to_a_scene_with_no_messages_is_refused():
    citing = thread("S-later", 30).model_copy(update={"body": f"see {MAPPED}"})
    with pytest.raises(ValueError, match="S-nowhere"):
        resolve_threads([ThreadLink(url=MAPPED, thread="S-nowhere")], [citing])


def test_a_link_no_message_uses_is_refused():
    root = thread("S-snacks", 0)
    with pytest.raises(ValueError, match="trail-snacks"):
        resolve_threads([ThreadLink(url=MAPPED, thread="S-snacks")], [root])


def test_a_link_to_a_thread_in_another_channel_is_refused():
    root = thread("S-snacks", 0).model_copy(update={"channel": "general"})
    citing = thread("S-later", 30).model_copy(update={"body": f"see {MAPPED}"})
    with pytest.raises(ValueError, match="random"):
        resolve_threads([ThreadLink(url=MAPPED, thread="S-snacks")], [root, citing])


@needs_story
def test_the_story_maps_two_dozen_links_or_so():
    links = load_yaml_list(STORY / "thread_links.yaml", ThreadLink)
    assert 20 <= len(links) <= 30
    assert len({link.url for link in links}) == len(links)
