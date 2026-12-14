"""The standard smoke pack: what every deploy of CollabHub must do, seen from outside.

Run after any deploy with `scripts/smoke.sh`. It proves the routing, the identity flow,
the real-time path to Messaging's database and back, and object storage's own origin —
what a new environment most often gets wrong — and leaves a screenshot of each.
"""

from __future__ import annotations

import uuid
from collections.abc import Callable
from pathlib import Path

import pytest
from bdd.pages.chat_page import ChatPage
from playwright.sync_api import APIRequestContext, Browser, Page, expect

from smoke.fixtures import DEMO_SKIP_REASON, PNG, SHARED_WORKSPACE

Shot = Callable[[Page, str], Path]

READ_ONLY = "This demo is read-only."


def test_the_app_loads_without_errors(
    browser: Browser, origin: str, shot: Shot, demo_mode: bool
) -> None:
    if demo_mode:
        pytest.skip(DEMO_SKIP_REASON)
    context = browser.new_context()
    page = context.new_page()
    errors: list[str] = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    try:
        page.goto(origin)
        expect(page.get_by_test_id("sign-in")).to_be_visible()
        shot(page, "signed-out")
        assert errors == []
    finally:
        context.close()


def test_the_signing_keys_are_published(api: APIRequestContext) -> None:
    response = api.get("/.well-known/jwks.json")
    assert response.ok, response.status
    keys = response.json()["keys"]
    assert keys
    assert all(key["kty"] == "RSA" for key in keys)


def test_the_internal_api_is_not_routed(api: APIRequestContext) -> None:
    """D40: the Ingress's allow-list sends /api/v1/internal/ to the SPA, never a service."""
    response = api.get("/api/v1/internal/channels")
    content_type = response.headers.get("content-type", "")
    assert content_type.startswith("text/html"), content_type


def test_act_as_is_not_routed(api: APIRequestContext) -> None:
    """gh-52 Req 1, D40: the demo's `act-as` route issues user tokens to one service client, so
    it is the one internal route that must never be reachable from the origin. The Ingress sends
    it to the SPA, like the rest of /api/v1/internal/."""
    response = api.get("/api/v1/internal/demo/act-as")
    content_type = response.headers.get("content-type", "")
    assert content_type.startswith("text/html"), content_type


def test_the_demo_opens_as_the_viewer(
    browser: Browser, origin: str, shot: Shot, demo_mode: bool
) -> None:
    """Demo mode, Req 10 and 11: no sign-in anywhere, the banner, and `#general` open."""
    if not demo_mode:
        pytest.skip("not a demo deploy")
    context = browser.new_context(viewport={"width": 1280, "height": 800})
    page = context.new_page()
    errors: list[str] = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    try:
        chat = ChatPage(page, origin)
        chat.open()
        assert chat.demo_banner_visible()
        assert chat.channel_header_name() == "general"
        expect(page.get_by_test_id("sign-in")).to_have_count(0)
        shot(page, "demo-general")
        assert errors == []
    finally:
        context.close()


@pytest.mark.parametrize(
    ("viewport", "phone"),
    [({"width": 1280, "height": 800}, False), ({"width": 390, "height": 844}, True)],
    ids=["desktop", "phone"],
)
def test_the_demo_shows_the_last_message_in_full(
    browser: Browser,
    origin: str,
    shot: Shot,
    demo_mode: bool,
    viewport: dict[str, int],
    phone: bool,
) -> None:
    """The demo banner shares the main pane with the channel, so the channel must take only the
    height left under it: scrolled to its end, the message list ends inside the window."""
    if not demo_mode:
        pytest.skip("not a demo deploy")
    context = browser.new_context(viewport=viewport, has_touch=phone)
    page = context.new_page()
    try:
        chat = ChatPage(page, origin, touch=phone, phone=phone)
        chat.open()
        assert chat.demo_banner_visible()
        overhang = chat.message_list_overhang()
        shot(page, f"demo-last-message-{'phone' if phone else 'desktop'}")
        assert overhang == 0, f"the message list ends {overhang:.0f}px below the window"
    finally:
        context.close()


@pytest.mark.parametrize(
    ("viewport", "phone"),
    [({"width": 1280, "height": 800}, False), ({"width": 390, "height": 844}, True)],
    ids=["desktop", "phone"],
)
def test_the_demo_scrolls_no_further_than_its_messages(
    browser: Browser,
    origin: str,
    shot: Shot,
    demo_mode: bool,
    viewport: dict[str, int],
    phone: bool,
) -> None:
    """Only the message list scrolls: the main pane around it has nothing past the window. The
    demo's seeded channels have reactions, whose labels once stretched it to the history's length."""
    if not demo_mode:
        pytest.skip("not a demo deploy")
    context = browser.new_context(viewport=viewport, has_touch=phone)
    page = context.new_page()
    try:
        chat = ChatPage(page, origin, touch=phone, phone=phone)
        chat.open()
        overscroll = chat.main_pane_overscroll()
        shot(page, f"demo-overscroll-{'phone' if phone else 'desktop'}")
        assert overscroll == 0, f"the main pane scrolls {overscroll:.0f}px past the window"
    finally:
        context.close()


def test_a_viewer_cannot_post(api: APIRequestContext, demo_mode: bool, run_id: str) -> None:
    """Demo mode, Req 6: the viewer's token reads `#general` and its post is a 403."""
    if not demo_mode:
        pytest.skip("not a demo deploy")
    issued = api.post("/api/v1/auth/viewer", data={})
    assert issued.ok, issued.status
    headers = {"Authorization": f"Bearer {issued.json()['accessToken']}"}

    channels = api.get("/api/v1/channels?limit=200", headers=headers)
    assert channels.ok, channels.status
    general = next(c for c in channels.json()["items"] if c["name"] == "general")

    refused = api.post(
        f"/api/v1/channels/{general['id']}/messages",
        data={"body": f"{run_id} a viewer cannot post"},
        headers=headers,
    )
    assert refused.status == 403, refused.status
    assert refused.json()["detail"] == READ_ONLY


def test_a_demo_deploy_has_a_cycle(api: APIRequestContext, demo_mode: bool) -> None:
    """Demo reset, Req 8: a reset writes `demo:cycle` last, and the config route reads it."""
    if not demo_mode:
        pytest.skip("not a demo deploy")
    response = api.get("/api/v1/auth/config")
    assert response.ok, response.status
    cycle = response.json()["cycleId"]
    assert cycle is not None, "no cycle: the deploy was never reset, or R1 was unreachable"
    assert uuid.UUID(cycle).version == 7, cycle


def test_ada_signs_in_to_the_shared_workspace(ada: ChatPage, shot: Shot) -> None:
    assert ada.workspace_name() == SHARED_WORKSPACE
    shot(ada.page, "workspace")


def test_a_message_survives_a_reload(ada: ChatPage, run_id: str, shot: Shot) -> None:
    channel, text = f"{run_id}-chat", f"{run_id} hello from the smoke pack"
    ada.create_channel_and_wait(channel)
    ada.send_message_and_wait(text)

    ada.open()
    ada.open_channel(channel)
    assert ada.has_message(text)
    shot(ada.page, "after-reload")


def test_an_image_round_trips_through_object_storage(
    ada: ChatPage, run_id: str, shot: Shot
) -> None:
    channel, text = f"{run_id}-files", f"{run_id} an image"
    ada.create_channel_and_wait(channel)
    ada.attach_files([{"name": "smoke.png", "mimeType": "image/png", "buffer": PNG}])
    ada.send_message_and_wait(text)
    assert ada.has_inline_image(text, "smoke.png")
    shot(ada.page, "image")
