"""The chat shell, as the scenarios talk about it.

Every selector in the suite lives in a page object; no step definition contains
one. That is the rule that keeps browser tests from rotting — when a component
is restructured, one file changes rather than twenty.

Selectors are `data-testid` only. Text and CSS classes are things a designer
should be free to change without breaking a test about channels.

Only what a kept journey uses is here. The suite is key journeys only (register
D32), so a method nothing calls is deleted with the scenario that used it.

**A question about the screen is answered by a retrying expectation**, not by
reading the DOM once. `count()` and `inner_text()` report whatever is there at
the instant they run, and in an app that renders from a cache which a socket
event, a refetch or an ack can change a moment later, that instant is a race.
The `has_*` and `is_*` methods wrap Playwright's `expect`, which polls until the
condition holds or its timeout runs out, and return whether it held — so the
steps still read `assert ada.has_tombstone()`. The plain readers
(`channel_names`, `message_bodies`, `count_of`) are kept for failure messages.
"""

from __future__ import annotations

import re
import time
from collections.abc import Callable
from pathlib import Path

from playwright.sync_api import BrowserContext, Locator, Page, expect
from playwright.sync_api import TimeoutError as PlaywrightTimeoutError

#: How long `appears_once` keeps checking the count after it first reads 1.
#: The sender's own broadcast lands after her ack, and a blind append turns
#: one row into two only when it does — so a count taken the instant the
#: confirmed row appears proves nothing about duplicates.
_ONCE_HOLD_MS = 1_500
_ONCE_POLL_MS = 100


def _holds(check: Callable[[], None]) -> bool:
    """Whether a retrying expectation passed within its timeout."""
    try:
        check()
    except AssertionError:
        return False
    return True


#: Evaluated in the page for the "⋯" button: its own opacity times every
#: ancestor's. Playwright treats an `opacity-0` element as visible, so without
#: this a button that only appears on hover would pass on a device with no hover.
_EFFECTIVELY_OPAQUE = """(el) => {
  let opacity = 1
  for (let node = el; node; node = node.parentElement) {
    opacity *= parseFloat(getComputedStyle(node).opacity)
  }
  return opacity === 1
}"""

#: Evaluated in the page for the open menu: its four corners, inset 2px, each hit
#: a node inside the menu. A menu clipped by the scrolling list, off the edge of
#: the viewport (`elementFromPoint` answers null there) or covered by something
#: else fails — which is what "fully visible" means in a real browser.
_CORNERS_HIT_THE_MENU = """(menu) => {
  const r = menu.getBoundingClientRect()
  const corners = [
    [r.left + 2, r.top + 2], [r.right - 2, r.top + 2],
    [r.left + 2, r.bottom - 2], [r.right - 2, r.bottom - 2],
  ]
  return corners.every(([x, y]) => {
    const hit = document.elementFromPoint(x, y)
    return hit !== null && menu.contains(hit)
  })
}"""


#: Evaluated in the page: what scrolls sideways. The document if its scroll width
#: exceeds its width, and every element whose computed `overflow-x` is `auto` or
#: `scroll` with content wider than its box. (An `overflow-y-auto` scroller
#: computes `overflow-x: auto`, so `<main>` and the message list are checked, not
#: only the page.) Each is described by tag and `data-testid`.
_SIDEWAYS_SCROLLERS = """() => {
  const out = []
  const describe = (el) =>
    el.tagName.toLowerCase() + (el.dataset && el.dataset.testid ? `[${el.dataset.testid}]` : '')
  const doc = document.documentElement
  if (doc.scrollWidth > doc.clientWidth) out.push('document')
  for (const el of document.querySelectorAll('*')) {
    const overflowX = getComputedStyle(el).overflowX
    if ((overflowX === 'auto' || overflowX === 'scroll') && el.scrollWidth > el.clientWidth + 1) {
      out.push(describe(el))
    }
  }
  return out
}"""

#: The viewport Req 6 names.
_NARROWEST = {"width": 360, "height": 740}


class ChatPage:
    def __init__(self, page: Page, base_url: str, touch: bool = False, phone: bool = False) -> None:
        self.page = page
        self.base_url = base_url
        #: True for a context made with `has_touch`: presses are taps, because
        #: `Locator.tap()` throws without it and a touchscreen has no click.
        self.touch = touch
        #: True for a context under 768px wide, where the sidebar is a drawer behind
        #: ☰: whatever needs the sidebar opens it first.
        self.phone = phone
        #: The message list's `scrollTop` when the last thread was opened, so
        #: `is_where_left` can say whether Back returned to it.
        self._left_at: float | None = None

    def _press(self, locator: Locator) -> None:
        """Tap on a touch device, click on any other."""
        if self.touch:
            locator.tap()
        else:
            locator.click()

    def _ensure_drawer_open(self) -> None:
        """On a phone, open the sidebar drawer if it is not showing. Elsewhere, nothing.

        A navigation made from the drawer closes it, so every step that needs the
        sidebar asks for it again rather than assuming the last one left it open.
        """
        if not self.phone:
            return
        sidebar = self.page.get_by_test_id("sidebar")
        if not sidebar.is_visible():
            self._press(self.page.get_by_test_id("drawer-open"))
            expect(sidebar).to_be_visible()

    def _open_actions(self, item: Locator) -> Locator:
        """Open a message's "⋯" menu and return the menu, shown in full.

        Everything a message offers is behind this button, at every width, so
        every action starts here. Three things are proved on the way, because a
        real browser is the only place they can be: the button is *really*
        visible before anything hovers (opacity, not just layout), the press
        opens a menu, and that menu is whole — each corner answers to the menu
        itself and not to the list that scrolls under it.
        """
        button = item.get_by_test_id("message-actions")
        expect(button).to_be_visible()
        self.page.wait_for_function(
            _EFFECTIVELY_OPAQUE, arg=button.element_handle(), timeout=10_000
        )
        self._press(button)
        menu = self.page.get_by_test_id("message-actions-menu")
        expect(menu).to_be_visible()
        self.page.wait_for_function(
            _CORNERS_HIT_THE_MENU, arg=menu.element_handle(), timeout=10_000
        )
        return menu

    # --- navigation -------------------------------------------------------

    def open(self) -> None:
        """Load the app fresh, as someone arriving would.

        `networkidle` matters here: the session restores from the refresh cookie
        and *then* fetches channels, so a test that looked immediately after
        load would race the list it is about to assert on.
        """
        self.page.goto(self.base_url)
        self.page.wait_for_load_state("networkidle")

    # --- designs ----------------------------------------------------------

    def _go_to_designs(self) -> None:
        """Click Designs in the sidebar and wait for the page."""
        self._ensure_drawer_open()
        self._press(self.page.get_by_test_id("designs-link"))
        expect(self.page.get_by_test_id("designs-page")).to_be_visible()

    def create_design(self) -> None:
        """From the Designs page, press New design and wait to be on the new design."""
        self._go_to_designs()
        self._press(self.page.get_by_test_id("new-design"))
        expect(self.page.get_by_test_id("design-view")).to_be_visible()

    def rename_design(self, name: str) -> None:
        """Click the title, type a name and press Enter; wait for the input to close.

        The input closes only when the server's answer has arrived, so afterwards the
        title is the saved name, not the optimistic one.
        """
        self._press(self.page.get_by_test_id("design-title"))
        field = self.page.get_by_test_id("design-title-input")
        expect(field).to_be_visible()
        field.fill(name)
        field.press("Enter")
        expect(field).to_have_count(0)

    def open_design_from_list(self, name: str) -> None:
        """Open a design from the Designs page by its name, and wait for it."""
        self._go_to_designs()
        row = self.page.locator(f'[data-testid="design-row"][data-design-name="{name}"]').first
        self._press(row)
        expect(self.page.get_by_test_id("design-view")).to_be_visible()

    def has_design_title(self, name: str) -> bool:
        """Whether the open design is titled `name`, waiting for it to be."""
        return _holds(lambda: expect(self.page.get_by_test_id("design-title")).to_have_text(name))

    # --- canvas -----------------------------------------------------------

    def _layer_row(self, label: str) -> Locator:
        """The layers-panel row whose whole label is `label` ("Rectangle", not "Text: Rectangle")."""
        return self.page.get_by_test_id("layer-row").filter(
            has_text=re.compile(rf"^\s*{re.escape(label)}\s*$")
        )

    def wait_for_canvas_joined(self, timeout: int = 30_000) -> None:
        """Wait until the server has acknowledged the join of the design in the address bar.

        Not merely "the socket is up": the server enters its rooms before it acknowledges,
        so drawing before this can send into a room nobody has joined. The SPA reports the
        join once the ack lands, and clears it on a disconnect.
        """
        expect(self.page.get_by_test_id("canvas-status")).to_have_attribute(
            "data-joined-document", self.current_channel_id(), timeout=timeout
        )

    def wait_for_canvas_disconnected(self, timeout: int = 60_000) -> None:
        """Wait until the SPA reports that its canvas socket has gone down.

        Generous for the reason `wait_for_disconnected` gives: a silently dead transport
        is only noticed when the heartbeat goes missing (the test stack sets it to 2 s).
        """
        expect(self.page.get_by_test_id("canvas-status")).to_have_attribute(
            "data-status", "disconnected", timeout=timeout
        )

    def has_canvas_offline_banner(self) -> bool:
        return _holds(lambda: expect(self.page.get_by_test_id("canvas-offline")).to_be_visible())

    def draw_shape(self, kind: str) -> None:
        """Pick a tool and drag on the stage, then wait for the new row in the layers panel.

        `kind` is `rect` or `ellipse`. Real mouse events, moved in steps so Konva sees a
        drag and not a jump; the stage is not a page object's selector problem to solve
        twice, so the offsets are from its own top-left corner.
        """
        rows = self.page.get_by_test_id("layer-row")
        before = rows.count()
        self._press(self.page.get_by_test_id(f"tool-{kind}"))
        stage = self.page.get_by_test_id("canvas-stage")
        expect(stage).to_be_visible()
        box = stage.bounding_box()
        assert box is not None, "the canvas stage has no box"
        self.page.mouse.move(box["x"] + 100, box["y"] + 100)
        self.page.mouse.down()
        self.page.mouse.move(box["x"] + 260, box["y"] + 200, steps=10)
        self.page.mouse.up()
        expect(rows).to_have_count(before + 1)

    def has_layer(self, label: str) -> bool:
        return _holds(lambda: expect(self._layer_row(label).first).to_be_visible())

    def fill_layer(self, label: str, hex_colour: str) -> None:
        """Select a shape from its row, and pick a colour from the palette that appears."""
        self._press(self._layer_row(label).first)
        swatch = self.page.locator(f'[data-testid="fill-swatch"][data-fill="{hex_colour}"]')
        self._press(swatch)

    def has_layer_fill(self, label: str, hex_colour: str) -> bool:
        return _holds(
            lambda: expect(
                self._layer_row(label).first.get_by_test_id("layer-swatch")
            ).to_have_attribute("data-fill", hex_colour)
        )

    # --- presence ---------------------------------------------------------

    def go_to_designs(self) -> None:
        """Leave the open design for the Designs page: the SPA sends `leave_document`."""
        self._go_to_designs()

    def point_at_canvas(self) -> None:
        """Move the real pointer over the stage: a jump in, then a move in steps, so the
        throttle's leading and trailing sends both happen."""
        stage = self.page.get_by_test_id("canvas-stage")
        expect(stage).to_be_visible()
        box = stage.bounding_box()
        assert box is not None, "the canvas stage has no box"
        self.page.mouse.move(box["x"] + 50, box["y"] + 50)
        self.page.mouse.move(box["x"] + 150, box["y"] + 120, steps=10)

    def select_layer(self, label: str) -> None:
        """Select a shape from its layers-panel row."""
        self._press(self._layer_row(label).first)

    def has_remote_cursor(self, name: str) -> bool:
        """Whether another connection's cursor is drawn, its tag reading exactly `name`."""
        cursor = self.page.get_by_test_id("remote-cursor").filter(
            has_text=re.compile(rf"^\s*{re.escape(name)}\s*$")
        )
        return _holds(lambda: expect(cursor.first).to_be_visible())

    def _selection_chip(self, label: str, name: str) -> Locator:
        """The chip for `name` on the row labelled `label`, found by the row's shape id."""
        shape_id = self._layer_row(label).first.get_attribute("data-shape-id")
        return self.page.locator(
            f'[data-testid="selection-chip"][data-shape-id="{shape_id}"][title="{name}"]'
        )

    def has_selection_chip(self, label: str, name: str) -> bool:
        return _holds(lambda: expect(self._selection_chip(label, name).first).to_be_visible())

    def _avatar(self, name: str) -> Locator:
        return self.page.get_by_test_id("design-presence").locator(
            f'[data-testid="presence-avatar"][title="{name}"]'
        )

    def has_presence_avatar(self, name: str) -> bool:
        return _holds(lambda: expect(self._avatar(name).first).to_be_visible())

    def lacks_presence_of(self, label: str, name: str) -> bool:
        """Whether `name` is gone from the header and from the row labelled `label`.

        Waits the default `expect` timeout, well under the 30 s client timeout, so only a
        `peer_left` can satisfy it.
        """
        return _holds(
            lambda: (
                expect(self._avatar(name)).to_have_count(0),
                expect(self._selection_chip(label, name)).to_have_count(0),
            )
        )

    # --- panels -----------------------------------------------------------

    def drag_sidebar_edge(self, dx: int) -> None:
        """Press on the sidebar's resize handle, move `dx` pixels to the right in steps, release.

        Steps, not one jump: the panel follows `pointermove`, and a single move can
        outrun a browser that has not yet captured the pointer.
        """
        handle = self.page.get_by_test_id("sidebar-resize")
        box = handle.bounding_box()
        assert box is not None, "the sidebar has no resize handle to drag"
        x = box["x"] + box["width"] / 2
        y = box["y"] + box["height"] / 2
        self.page.mouse.move(x, y)
        self.page.mouse.down()
        self.page.mouse.move(x + dx, y, steps=8)
        self.page.mouse.up()

    def sidebar_width(self) -> float:
        """The sidebar's width now, for a failure message."""
        box = self.page.get_by_test_id("sidebar").bounding_box()
        return box["width"] if box else 0.0

    def has_sidebar_width(self, px: int, tolerance: int = 2) -> bool:
        """Whether the sidebar is `px` wide, within `tolerance`, once the layout settles.

        A retrying wait rather than a read: the grid takes the width on the commit
        after the release, and a reload restores it a moment after the first paint.
        """
        try:
            self.page.wait_for_function(
                "([id, px, tol]) => {"
                " const el = document.querySelector(`[data-testid='${id}']`);"
                " return !!el && el.getBoundingClientRect().width > 0 &&"
                " Math.abs(el.getBoundingClientRect().width - px) <= tol; }",
                arg=["sidebar", px, tolerance],
                timeout=10_000,
            )
        except PlaywrightTimeoutError:
            return False
        return True

    def hide_sidebar(self) -> None:
        """Press Hide sidebar and wait until the sidebar is gone and Show is there."""
        self._press(self.page.get_by_test_id("sidebar-hide"))
        expect(self.page.get_by_test_id("sidebar-show")).to_be_visible()

    def show_sidebar(self) -> None:
        """Press Show sidebar and wait until the sidebar is back."""
        self._press(self.page.get_by_test_id("sidebar-show"))
        expect(self.page.get_by_test_id("sidebar")).to_be_visible()

    def sidebar_is_hidden(self) -> bool:
        """Whether the sidebar is out of sight and Show sidebar is offered in its place."""
        return _holds(
            lambda: (
                expect(self.page.get_by_test_id("sidebar")).to_be_hidden(),
                expect(self.page.get_by_test_id("sidebar-show")).to_be_visible(),
            )
        )

    # --- session ----------------------------------------------------------

    def sign_out(self) -> None:
        """Sign out, and wait until the app has let go of the session.

        Waiting on the sign-in page rather than on the click: the SPA shows it
        only after `/auth/logout` has answered, so a reload straight after this
        cannot race the revocation and spend a cookie the server was about to
        clear.
        """
        self.page.get_by_test_id("sign-out").click()
        expect(self.page.get_by_test_id("sign-in")).to_be_visible()

    def switch_workspace(self, name: str) -> None:
        """Move to another workspace and wait until the shell says so.

        Double quotes in the attribute selector, because a personal workspace is
        called "ada's Workspace" and a single quote would end the value.
        """
        # The options are in a menu the wordmark opens (gh-34 Req 2).
        self._press(self.page.get_by_test_id("workspace-menu"))
        self.page.locator(f'[data-testid="workspace-option"][data-workspace-name="{name}"]').click()
        expect(self.page.get_by_test_id("workspace-name")).to_have_text(name)

    def is_asking_to_pick_a_channel(self) -> bool:
        """Whether the app is on `/` saying "Pick a channel", with no channel error anywhere.

        All three, waited for together: a page that kept the old channel's address shows
        `channel-error` and a path of `/c/…`, and a page that only passed through `/` would
        not still be on it once the others hold.
        """
        return _holds(
            lambda: (
                expect(self.page.get_by_test_id("no-channel-selected")).to_be_visible(),
                expect(self.page.get_by_test_id("channel-error")).to_have_count(0),
                expect(self.page).to_have_url(re.compile(r"^[^/]*//[^/]+/?(\?.*)?$")),
            )
        )

    # --- settings ---------------------------------------------------------

    def open_settings(self) -> None:
        """Click your name in the sidebar and wait until the Settings page is up."""
        self._ensure_drawer_open()
        self.page.get_by_test_id("current-user").click()
        expect(self.page.get_by_test_id("settings-page")).to_be_visible()

    def change_display_name(self, name: str) -> None:
        """Type a new display name on Settings, save it, and wait for "Saved".

        The field appears once this visit's read of the profile has landed, so
        waiting for it is waiting for the real name. A name the account already
        holds leaves Save disabled (unchanged), so there is nothing to click and
        nothing to wait for: that is what keeps a rerun against a kept stack, where
        Alan already has the name, passing.
        """
        field = self.page.get_by_test_id("settings-display-name-input")
        expect(field).to_be_visible()
        if field.input_value() == name:
            return
        field.fill(name)
        save = self.page.get_by_test_id("settings-display-name-save")
        expect(save).to_be_enabled()
        save.click()
        expect(self.page.get_by_test_id("settings-saved")).to_be_visible()

    def has_current_user(self, name: str) -> bool:
        """Whether the sidebar names the signed-in user `name`, waiting for it to."""
        return _holds(lambda: expect(self.page.get_by_test_id("current-user")).to_have_text(name))

    # --- reading ----------------------------------------------------------

    def workspace_name(self) -> str:
        return self.page.get_by_test_id("workspace-name").inner_text()

    def channel_names(self) -> list[str]:
        """Every channel in the sidebar, in the order it is displayed.

        A single read, for failure messages — assert with `has_channel` and
        `lacks_channel`, which wait.
        """
        self._settle()
        items = self.page.get_by_test_id("channel-list-item")
        return [
            (items.nth(i).get_attribute("data-channel-name") or "").strip()
            for i in range(items.count())
        ]

    def has_channel(self, name: str) -> bool:
        """Whether a channel is in the sidebar, waiting for it to arrive."""
        self._settle()
        return _holds(lambda: expect(self._channel_item(name)).to_have_count(1))

    def lacks_channel(self, name: str) -> bool:
        """Whether a channel is *not* in the sidebar, once the list has loaded.

        Settling first is what stops this passing vacuously: a list still
        loading has no channels in it at all.
        """
        self._settle()
        return _holds(lambda: expect(self._channel_item(name)).to_have_count(0))

    def open_channel(self, name: str) -> None:
        """Click a channel in the sidebar and wait until it is the open one.

        On a phone the channel is picked from the drawer, and the navigation must
        close it: the drawer hidden is part of arriving.
        """
        self._settle()
        if self.phone:
            self._ensure_drawer_open()
            self._press(self._channel_item(name))
        else:
            self._channel_item(name).click()
        expect(
            self.page.locator(f"[data-testid='channel-view'][data-channel-name='{name}']")
        ).to_be_visible()
        if self.phone:
            expect(self.page.get_by_test_id("sidebar")).to_be_hidden()

    def current_channel_id(self) -> str:
        """The id out of the address bar.

        A URL is not a selector, but it is still the page object's business: a
        step should be able to say "the link to that channel" without knowing
        that channels live at `/c/{id}`.
        """
        return self.page.url.rstrip("/").rsplit("/", 1)[-1]

    def open_channel_by_id(self, channel_id: str) -> None:
        """Follow a link straight to a channel, as someone sent it would."""
        self.page.goto(f"{self.base_url}/c/{channel_id}")
        self.page.wait_for_load_state("networkidle")

    def open_channel_name(self) -> str:
        return self.page.get_by_test_id("channel-header-name").inner_text().lstrip("# ").strip()

    def channel_header_name(self) -> str:
        """The open channel's name, once its header is on screen (a retrying wait, then a read).

        `open_channel_name` reads at once, which is right after the page is known to be
        showing a channel; this is for a page that has just loaded and is still getting there.
        """
        header = self.page.get_by_test_id("channel-header-name")
        expect(header).to_be_visible()
        return header.inner_text().lstrip("# ").strip()

    def demo_banner_visible(self) -> bool:
        """Whether the read-only demo's banner is on screen, waiting for it (gh-50 Req 11)."""
        return _holds(lambda: expect(self.page.get_by_test_id("demo-banner")).to_be_visible())

    def message_list_overhang(self) -> float:
        """How far, in px, the message list's bottom edge reaches past the window's, with the
        list scrolled to its end — 0 when the last message can be read in full.

        A layout that sizes the channel page to its parent's height while something else
        shares that parent pushes the list's end below the window, where no scroll reaches.
        """
        self._settle_messages()
        return self.page.get_by_test_id("message-list").evaluate(
            """(el) => {
              el.scrollTop = el.scrollHeight
              return Math.max(0, el.getBoundingClientRect().bottom - window.innerHeight)
            }"""
        )

    def main_pane_overscroll(self) -> float:
        """How far, in px, the main pane itself scrolls — 0 when only the message list does.

        Anything absolutely positioned inside the list (a reaction's screen-reader label) whose
        containing block is outside the list escapes its clipping, and stretches the main pane
        to the length of the whole history: scrolling it shows empty space past the end.
        """
        self._settle_messages()
        return self.page.locator("main").evaluate("(el) => el.scrollHeight - el.clientHeight")

    def channel_error(self) -> str:
        """What the open channel is complaining about."""
        error = self.page.get_by_test_id("channel-error")
        error.wait_for(state="visible", timeout=10_000)
        return error.inner_text()

    def has_unread_badge(self, name: str, count: int) -> bool:
        """Whether a channel's sidebar badge shows `count`, waiting for it to.

        Read from `data-count`, the number as displayed, so the assertion does
        not depend on how the pill is laid out.
        """
        self._settle()
        return _holds(lambda: expect(self._badge(name)).to_have_attribute("data-count", str(count)))

    def lacks_unread_badge(self, name: str) -> bool:
        """Whether a channel shows no badge, once its item is on screen.

        The item is the anchor: the badge renders in the same render as the
        item, so a list still loading cannot pass this by having nothing in it.
        """
        self._settle()
        if not _holds(lambda: expect(self._channel_item(name)).to_be_visible()):
            return False
        return _holds(lambda: expect(self._badge(name)).to_have_count(0))

    def _badge(self, name: str) -> Locator:
        return self._channel_item(name).get_by_test_id("channel-unread-badge")

    def _channel_item(self, name: str) -> Locator:
        return self.page.locator(f"[data-testid='channel-list-item'][data-channel-name='{name}']")

    def _settle(self) -> None:
        """Wait for the channel list to finish its first load.

        The sidebar renders a loading state before either a list or an empty
        message, and reading through it would return an empty list that looks
        exactly like "no channels".
        """
        self.page.get_by_test_id("channel-list-loading").wait_for(state="detached", timeout=10_000)

    # --- mentions ---------------------------------------------------------

    def mention(self, person: str, channel: str, text: str) -> None:
        """Open `channel`, pick `person` with the `@` picker, say `text`, and wait for the server.

        Types `@` and the first two letters of the name, waits for the option **named**
        for the person (a list that is still loading cannot be picked from), picks it
        with Enter, then types the rest and sends. The confirmed row is the end: the
        optimistic one is on screen before anything has left the browser.
        """
        self.open_channel(channel)
        box = self.page.get_by_test_id("message-composer-input")
        box.click()
        box.press_sequentially("@" + person[:2])
        option = self.page.locator(f"[data-testid='mention-option'][data-user-name='{person}']")
        expect(option).to_be_visible()
        box.press("Enter")
        box.press_sequentially(text)
        self.page.get_by_test_id("message-composer-send").click()
        expect(self._confirmed(text).first).to_be_visible()
        expect(self._pending(text)).to_have_count(0)

    def has_mention_badge(self, name: str, count: int) -> bool:
        """Whether a channel's `@N` pill shows `count`, waiting for it to — read from `data-count`."""
        self._settle()
        return _holds(
            lambda: expect(self._mention_badge(name)).to_have_attribute("data-count", str(count))
        )

    def lacks_mention_badge(self, name: str) -> bool:
        """Whether a channel shows no `@N` pill, once its item is on screen (the anchor)."""
        self._settle()
        if not _holds(lambda: expect(self._channel_item(name)).to_be_visible()):
            return False
        return _holds(lambda: expect(self._mention_badge(name)).to_have_count(0))

    def _mention_badge(self, name: str) -> Locator:
        return self._channel_item(name).get_by_test_id("channel-mention-badge")

    def mentions_total(self, count: int) -> bool:
        """Whether the Mentions entry's total is `count`, waiting for it to be."""
        return _holds(
            lambda: expect(self.page.get_by_test_id("mentions-count")).to_have_attribute(
                "data-count", str(count)
            )
        )

    def lacks_new_mentions(self) -> bool:
        """Whether the Mentions entry shows no total — **after** the count has loaded.

        `mentions-link` carries `data-count` only once `GET /mentions/count` has answered
        (`0` included), so waiting for `"0"` cannot pass on the first paint, before anything
        has been asked.
        """
        link = self.page.get_by_test_id("mentions-link")
        if not _holds(lambda: expect(link).to_have_attribute("data-count", "0")):
            return False
        return _holds(lambda: expect(self.page.get_by_test_id("mentions-count")).to_have_count(0))

    def open_mentions(self) -> None:
        self._ensure_drawer_open()
        self.page.get_by_test_id("mentions-link").click()
        self.page.wait_for_url(re.compile(r"/mentions$"))

    def follow_mention(self, text: str) -> None:
        self._mention_entry(text).click()

    def has_seen_mention(self, text: str) -> bool:
        """Whether the list shows the mention, and not as new: `data-new` is `false`."""
        entry = self._mention_entry(text)
        if not _holds(lambda: expect(entry).to_be_visible()):
            return False
        return _holds(lambda: expect(entry).to_have_attribute("data-new", "false"))

    def _mention_entry(self, text: str) -> Locator:
        return self.page.get_by_test_id("mention-entry").filter(has_text=text).first

    # --- creating ---------------------------------------------------------

    def create_channel(self, name: str, kind: str = "public") -> None:
        self._ensure_drawer_open()
        # The form is in a dialog behind the + beside CHANNELS (gh-34 Req 5).
        self._press(self.page.get_by_test_id("create-channel-open"))
        self.page.get_by_test_id("create-channel-kind").select_option(kind)
        self.page.get_by_test_id("create-channel-name").fill(name)
        self.page.get_by_test_id("create-channel-submit").click()

    def create_channel_and_wait(self, name: str) -> None:
        """Create a channel and wait until the app has navigated into it.

        The view **named** after the channel, not any `channel-view`: when
        several channels are created in a row the previous one is still open, so
        waiting on any view passes at once.
        """
        self.create_channel(name)
        expect(self._view_of(name)).to_be_visible()

    def create_private_channel_and_wait(self, name: str) -> None:
        self.create_channel(name, kind="private")
        expect(self._view_of(name)).to_be_visible()

    def _view_of(self, name: str) -> Locator:
        return self.page.locator(f"[data-testid='channel-view'][data-channel-name='{name}']")

    # --- messages ---------------------------------------------------------

    def send_message(self, text: str) -> None:
        """Fill and send.

        The composer is disabled until the socket is up, and `fill` waits for an
        editable element, so this also absorbs the connection race that would
        otherwise need a wait in every sending step.
        """
        self.page.get_by_test_id("message-composer-input").fill(text)
        self.page.get_by_test_id("message-composer-send").click()

    def send_message_and_wait(self, text: str) -> None:
        """Send, and wait until the server has the message — not just the screen.

        The optimistic row is on screen the moment the button is clicked, so
        waiting for the text alone passes before anything has left the browser,
        and a send the server refused would pass too. `MessageItem` marks the
        optimistic row `data-pending="true"` until the ack replaces it, so this
        waits for a confirmed row and then for the optimistic one to be gone:
        a send that settles leaves nothing pending behind.

        `.first` on the confirmed row, because a duplicate is `appears_once`'s
        failure to report, not a strict-mode error here.
        """
        self.send_message(text)
        expect(self._confirmed(text).first).to_be_visible()
        expect(self._pending(text)).to_have_count(0)

    def draft(self) -> str:
        return self.page.get_by_test_id("message-composer-input").input_value()

    def message_bodies(self) -> list[str]:
        """Every message body on screen — a single read, for failure messages."""
        self._settle_messages()
        bodies = self.page.get_by_test_id("message-body")
        return [(bodies.nth(i).inner_text() or "").strip() for i in range(bodies.count())]

    def has_message(self, text: str) -> bool:
        self._settle_messages()
        return _holds(lambda: expect(self._message(text).first).to_be_visible())

    def author_of(self, text: str) -> str:
        """Whatever the author label says right now — for failure messages."""
        return self._item_for(text).get_by_test_id("message-author").inner_text().strip()

    def has_author(self, text: str, name: str) -> bool:
        """Whether a message is shown as written by `name`, waiting for it.

        The label is resolved from the workspace directory, which loads on its
        own schedule; until it does the row shows a shortened id. A single read
        would race that load.
        """
        author = self._item_for(text).get_by_test_id("message-author")
        return _holds(lambda: expect(author).to_have_text(name))

    def edit_message(self, old: str, new: str) -> None:
        """Rewrite a message and wait until the new text is on screen.

        Waiting on the text rather than on the request means the step covers the
        cache write too: an edit the server accepted but the SPA never applied
        would leave the old words showing, and that is worth failing for.
        """
        self._press(self._open_actions(self._item_for(old)).get_by_test_id("message-edit"))
        editor = self.page.get_by_test_id("message-editor-input")
        editor.fill(new)
        self.page.get_by_test_id("message-editor-save").click()
        expect(self._message(new)).to_be_visible()

    def delete_message(self, text: str) -> None:
        self._press(self._open_actions(self._item_for(text)).get_by_test_id("message-delete"))
        expect(self.page.get_by_test_id("message-deleted").first).to_be_visible()

    def has_edited_marker(self, text: str) -> bool:
        marker = self._item_for(text).get_by_test_id("message-edited")
        return _holds(lambda: expect(marker).to_be_visible())

    def has_tombstone(self) -> bool:
        self._settle_messages()
        return _holds(
            lambda: expect(self.page.get_by_test_id("message-deleted").first).to_be_visible()
        )

    def _message(self, text: str) -> Locator:
        return self.page.get_by_test_id("message-body").filter(has_text=text)

    def _item_for(self, text: str) -> Locator:
        return self.page.get_by_test_id("message-item").filter(has_text=text).first

    def _confirmed(self, text: str) -> Locator:
        return self.page.locator("[data-testid='message-item'][data-pending='false']").filter(
            has=self._message(text)
        )

    def _pending(self, text: str) -> Locator:
        return self.page.locator("[data-testid='message-item'][data-pending='true']").filter(
            has=self._message(text)
        )

    def _settle_messages(self) -> None:
        """Wait for the history's first load, as `_settle` does for the sidebar.

        Reading through the loading state returns an empty list that looks
        exactly like "no messages".
        """
        self.page.get_by_test_id("message-list-loading").wait_for(state="detached", timeout=10_000)

    # --- reactions --------------------------------------------------------

    def react_to(self, text: str, emoji: str) -> None:
        """Open a message's "⋯" menu, choose React, then an emoji, waiting for the chip.

        "⋯" opens the actions at every width, so there is no hover here: a touch
        screen has none, and this is the path it takes.

        Waiting on the chip rather than on the request covers the cache write
        too: a reaction the server accepted and the SPA never applied would
        leave nothing on screen, and that is worth failing for.
        """
        menu = self._open_actions(self._item_for(text))
        self._press(menu.get_by_test_id("reaction-picker"))
        self._press(self.page.locator(f"[data-testid='reaction-option'][data-emoji='{emoji}']"))
        expect(self._chip(text, emoji)).to_be_visible()

    def has_reaction_count(self, text: str, emoji: str, count: int) -> bool:
        """Whether a message shows `count` of one emoji, waiting for it to get there.

        The count is read from an attribute rather than the chip's text, so the
        assertion does not depend on how the number is rendered beside the
        glyph.
        """
        self._settle_messages()
        return _holds(
            lambda: expect(self._chip(text, emoji)).to_have_attribute("data-count", str(count))
        )

    def _chip(self, text: str, emoji: str) -> Locator:
        return self._item_for(text).locator(f"[data-testid='reaction-chip'][data-emoji='{emoji}']")

    # --- threads ----------------------------------------------------------

    def reply_in_thread(self, body: str, reply: str) -> None:
        """Open the thread on a channel message, reply, and wait for the server's copy.

        The confirmed row *inside the panel*: the optimistic reply is on screen
        the moment the button is clicked, so waiting on the text alone passes
        before anything has left the browser. `data-pending='false'` is the ack
        or the echo replacing the `temp:` row.

        "⋯" opens the actions at every width, so it is opened first, never hovered.
        """
        menu = self._open_actions(self._channel_item_for(body))
        # Where the list is as the thread opens, for `is_where_left`: on a phone the
        # thread covers it, and Back has to bring it back to exactly here.
        self._left_at = self.page.get_by_test_id("message-list").evaluate("(el) => el.scrollTop")
        self._press(menu.get_by_test_id("thread-open"))
        self.page.get_by_test_id("thread-composer-input").fill(reply)
        self.page.get_by_test_id("thread-composer-send").click()
        panel = self.page.get_by_test_id("thread-panel")
        confirmed = panel.locator("[data-testid='message-item'][data-pending='false']").filter(
            has_text=reply
        )
        expect(confirmed.first).to_be_visible()

    def has_reply_count(self, body: str, count: int) -> bool:
        """Whether a channel message shows `count` replies, waiting for it to get there.

        Read from `data-reply-count` on the summary inside the channel's own
        list: the open panel's root carries the same text, and has no summary.
        """
        self._settle_messages()
        summary = self._channel_item_for(body).get_by_test_id("thread-summary")
        return _holds(lambda: expect(summary).to_have_attribute("data-reply-count", str(count)))

    def open_thread(self, body: str) -> None:
        """Open a thread from the root's reply summary, as someone who didn't write it would."""
        self._channel_item_for(body).get_by_test_id("thread-summary").click()
        expect(self.page.get_by_test_id("thread-panel")).to_be_visible()

    def go_back(self) -> None:
        """Press the browser's Back, and wait for the thread it closes to be gone."""
        self.page.go_back()
        expect(self.page.get_by_test_id("thread-panel")).to_have_count(0)

    def is_where_left(self, name: str) -> bool:
        """Whether the named channel's list is back at the scroll position it was left at.

        First proves the arrangement could tell the readings apart: a position at
        the top is where a scroller that lost its box comes back, and one at the
        bottom is where a remounted list starts, so a position at neither is the
        only one that shows Back kept it. Then waits for the position, within 2px.
        """
        left = self._left_at
        if left is None:
            raise AssertionError("no thread was opened, so there is no position to return to")
        scroller = self.page.locator(
            f"[data-testid='channel-view'][data-channel-name='{name}']"
        ).get_by_test_id("message-list")
        expect(scroller).to_be_visible()
        room = scroller.evaluate("(el) => el.scrollHeight - el.clientHeight")
        if not 100 <= left <= room - 100:
            raise AssertionError(
                f"the arrangement did not separate the readings: left at {left}, "
                f"of {room} the list can scroll"
            )
        try:
            self.page.wait_for_function(
                "([el, left]) => Math.abs(el.scrollTop - left) <= 2",
                arg=[scroller.element_handle(), left],
                timeout=10_000,
            )
        except PlaywrightTimeoutError:
            return False
        return True

    def thread_has_message(self, text: str) -> bool:
        """Whether the open panel shows a message — fetched from the server on open."""
        panel = self.page.get_by_test_id("thread-panel")
        message = panel.get_by_test_id("message-body").filter(has_text=text)
        return _holds(lambda: expect(message.first).to_be_visible())

    def _channel_item_for(self, text: str) -> Locator:
        """A message in the channel's list, never the panel's copy of the root."""
        return (
            self.page.get_by_test_id("message-list")
            .get_by_test_id("message-item")
            .filter(has_text=text)
            .first
        )

    # --- live delivery ----------------------------------------------------

    def wait_for_message(self, text: str, timeout: int = 10_000) -> None:
        """Wait for a message to appear on a page nobody navigated.

        This is what "without reloading" means as an assertion: the page object
        never calls `goto` or `reload`, so the only thing that could have put
        the text there is an inbound event.

        `.first` for the same reason `send_message_and_wait` needs it: a
        sender's own window briefly holds the optimistic row and the confirmed
        one at once.
        """
        expect(self._message(text).first).to_be_visible(timeout=timeout)

    def wait_for_tombstone(self, timeout: int = 10_000) -> None:
        expect(self.page.get_by_test_id("message-deleted").first).to_be_visible(timeout=timeout)

    def count_of(self, text: str) -> int:
        """How many times a message is on screen — a single read, for failure messages."""
        self._settle_messages()
        return self._message(text).count()

    def appears_once(self, text: str) -> bool:
        """Whether a message is on screen exactly once, and stays that way.

        The sender receives her own broadcast — there is no `sid` to skip it by,
        because the REST write is not a socket — so "exactly once" is the
        assertion that a blind append would fail. But the broadcast lands
        *after* the ack, so a count taken as soon as the confirmed row shows is
        1 whether or not the bug is there.

        So: wait for the confirmed row, wait for the count to be 1, then keep
        checking for a short window in which the broadcast has had time to land.
        That window is the one fixed interval in this file, and it is bounded
        by a claim — "it does not become 2" — rather than by a guess at how
        long something takes to appear.
        """
        self._settle_messages()
        expect(self._confirmed(text).first).to_be_visible()
        messages = self._message(text)
        if not _holds(lambda: expect(messages).to_have_count(1)):
            return False
        for _ in range(_ONCE_HOLD_MS // _ONCE_POLL_MS):
            self.page.wait_for_timeout(_ONCE_POLL_MS)
            if messages.count() != 1:
                return False
        return True

    def is_absent(self, text: str) -> bool:
        """Whether a message is *not* on screen, waiting for it to go.

        Used after the change that removes it has already been seen to land —
        an edit's new words, a tombstone — so what is being waited out is the
        old row lingering, and a retrying count of zero says so without a fixed
        pause.
        """
        self._settle_messages()
        return _holds(lambda: expect(self._message(text)).to_have_count(0))

    def wait_for_channel_joined(self, timeout: int = 30_000) -> None:
        """Wait until the server has put this connection in the open channel's room.

        Not merely "the socket is up". The server enters a room only after it
        has checked the channel is visible, and anything broadcast before that
        never reaches this connection — so waiting on `connected` let a scenario
        send into a room its reader had not entered yet, and fail now and then.
        The SPA reports the join once the server acknowledges it.

        Generous, because a reconnect goes through Socket.IO's backoff, and a
        flaky assertion here would be blamed on the feature rather than on the
        wait.
        """
        expect(self.page.get_by_test_id("connection-status")).to_have_attribute(
            "data-joined-channel", self.current_channel_id(), timeout=timeout
        )

    def wait_for_disconnected(self, timeout: int = 60_000) -> None:
        """Wait until the SPA reports that its socket has gone down.

        Without this a "connection drops" scenario proves nothing about
        recovery: if the socket stayed up through the outage, the message would
        simply arrive live and the scenario would pass for the wrong reason.

        Generous, because a silently dead transport is only noticed when the
        server's heartbeat goes missing — python-socketio's defaults allow up to
        25s between pings and 20s more for the answer.
        """
        expect(self.page.get_by_test_id("connection-status")).to_have_attribute(
            "data-status", "disconnected", timeout=timeout
        )

    def go_offline(self) -> None:
        """Cut this user's network.

        Context-wide, not page-wide — which is why the fixtures restore it on
        teardown. A scenario that failed while offline would otherwise take
        every later one with it.
        """
        self.page.context.set_offline(True)

    def go_online(self) -> None:
        self.page.context.set_offline(False)

    # --- search -----------------------------------------------------------

    def search(self, query: str) -> None:
        """Search from the box on `/search`, waiting for an answer.

        The sidebar has a Search row, not a box (gh-34 Req 4): the row goes to
        `/search`, where the box is focused on arrival. Indexing is asynchronous
        and has no stated lag (D29), so the first search can land before the
        Worker has indexed the message. A resubmit refetches (the box's own
        rule), so the retry is inside the act — no `Then` performs an action.
        Gives up after ten seconds, leaving whatever the page shows for the
        `Then` to fail on.
        """
        # The row is in the sidebar, so the phone's drawer is opened for it; following it
        # closes the drawer, and the box is on the page, so the retry needs no drawer —
        # an open drawer would make `<main>` inert.
        self._ensure_drawer_open()
        self._press(self.page.get_by_test_id("search-link"))
        box = self.page.get_by_test_id("search-box")
        expect(box).to_be_focused()
        box.fill(query)
        box.press("Enter")
        results = self.page.get_by_test_id("search-result")
        empty = self.page.get_by_test_id("search-empty")
        deadline = time.monotonic() + 10
        while time.monotonic() < deadline:
            expect(results.or_(empty).first).to_be_visible()
            if results.count() > 0:
                return
            box.press("Enter")
            self.page.wait_for_timeout(500)

    def has_search_result(self, body: str) -> bool:
        """Whether a result row shows `body`, waiting for it."""
        return _holds(lambda: expect(self._result(body)).to_be_visible())

    def has_search_filter(self, label: str) -> bool:
        """Whether the results page shows a filter chip with exactly this label, waiting for it."""
        chip = self.page.get_by_test_id("search-filter").and_(
            self.page.locator(f'[data-filter-label="{label}"]')
        )
        return _holds(lambda: expect(chip).to_be_visible())

    def lacks_search_result(self, body: str) -> bool:
        """Whether no result row shows `body`.

        Asked after the positive `Then` has seen the page's results, so the absence
        is what the filters did and not a page still loading or an index still behind.
        """
        rows = self.page.get_by_test_id("search-result").filter(has_text=body)
        return _holds(lambda: expect(rows).to_have_count(0))

    def open_search_result(self, body: str) -> None:
        self._result(body).click()

    def has_highlighted(self, body: str) -> bool:
        """Whether the message is highlighted — it holds for two seconds only."""
        highlighted = self.page.locator(
            "[data-testid='message-item'][data-highlighted='true']"
        ).filter(has_text=body)
        return _holds(lambda: expect(highlighted).to_be_visible())

    def _result(self, body: str) -> Locator:
        return self.page.get_by_test_id("search-result").filter(has_text=body).first

    # --- message links ----------------------------------------------------

    def copy_link_to(self, body: str) -> str:
        """Choose Copy link on a message and return what the clipboard now holds.

        The browser is the only place the clipboard is real, so the page is granted
        read and write for this origin and the text is read back from
        `navigator.clipboard`. "Link copied" is waited for first: it shows once the
        write resolved, so the read cannot race it.
        """
        self.page.context.grant_permissions(
            ["clipboard-read", "clipboard-write"], origin=self.base_url
        )
        item = self._item_for(body)
        self._press(self._open_actions(item).get_by_test_id("message-copy-link"))
        expect(item.get_by_test_id("link-copied")).to_be_visible()
        return self.page.evaluate("() => navigator.clipboard.readText()")

    def open_link(self, url: str) -> None:
        """Load a copied link fresh, as someone it was sent to would."""
        self.page.goto(url)
        self.page.wait_for_load_state("networkidle")

    def can_jump_to_latest(self) -> bool:
        """Whether the list offers Jump to latest, waiting for it: only a window short of the present does."""
        return _holds(lambda: expect(self.page.get_by_test_id("jump-to-latest")).to_be_visible())

    def jump_to_latest(self) -> None:
        """Press Jump to latest, and wait until the list is back at the present (the button goes)."""
        button = self.page.get_by_test_id("jump-to-latest")
        self._press(button)
        expect(button).to_have_count(0)

    # --- sharing a design -------------------------------------------------

    def share_design_to(self, name: str) -> None:
        """From the open design: press Share, choose the channel `name`, press Send.

        Waits for the notice, which shows only once the server has confirmed the
        message, so what follows reads a message the server holds.
        """
        self._press(self.page.get_by_test_id("design-share"))
        self._press(self.page.locator(f'[data-testid="share-channel"][data-channel-name="{name}"]'))
        self._press(self.page.get_by_test_id("share-send"))
        expect(self.page.get_by_test_id("share-notice")).to_be_visible()

    def has_share_notice(self, text: str) -> bool:
        """Whether the design says it was shared, with exactly `text`, waiting for it."""
        return _holds(lambda: expect(self.page.get_by_test_id("share-notice")).to_have_text(text))

    def open_link_in(self, body: str) -> None:
        """Mark the page, then press the link inside the message whose text holds `body`.

        The marker lives on `window`, so a full page load would wipe it:
        `stayed_in_page` is how the scenario proves the link opened in place.
        """
        self.page.evaluate("() => { window.__noReload = true }")
        self._press(self._item_for(body).get_by_test_id("message-text-link"))

    def stayed_in_page(self) -> bool:
        """Whether the page is the one `open_link_in` marked: it was never reloaded."""
        return bool(self.page.evaluate("() => window.__noReload === true"))

    # --- attachments ------------------------------------------------------

    def attach_files(self, files: list[dict[str, object]]) -> None:
        """Pick files through the composer's file input, and wait until each is uploaded.

        `files` are Playwright payloads — `{name, mimeType, buffer}` — so nothing
        touches the disk. Ready means every chip says so: Send stays off until
        then, and a step that sent early would be testing the disabled button.
        The count is checked as well, so zero chips (an input that took nothing)
        cannot pass as "all of them ready".
        """
        self.page.get_by_test_id("attach-files").set_input_files(files)
        chips = self.page.get_by_test_id("attachment-chip")
        expect(chips).to_have_count(len(files))
        expect(
            self.page.locator("[data-testid='attachment-chip']:not([data-status='ready'])")
        ).to_have_count(0, timeout=30_000)

    def has_inline_image(self, text: str, file_name: str) -> bool:
        """Whether a message shows an attachment as an image that really loaded.

        `naturalWidth > 0` is what separates a picture from a broken-image icon:
        the element is visible either way, and a URL Garage refused would still
        leave an `<img>` in the page. The wait is Playwright's own polling
        `wait_for_function`, because there is no retrying `expect` for a
        property being greater than zero.
        """
        self._settle_messages()
        image = self._attachment("message-attachment-image", text, file_name)
        if not _holds(lambda: expect(image).to_be_visible()):
            return False
        try:
            self.page.wait_for_function(
                "(el) => el.complete && el.naturalWidth > 0",
                arg=image.element_handle(),
                timeout=15_000,
            )
        except PlaywrightTimeoutError:
            return False
        return True

    def has_file_chip(self, text: str, file_name: str) -> bool:
        """Whether a message shows an attachment as a file chip with a download control."""
        self._settle_messages()
        chip = self._attachment("message-attachment-file", text, file_name)
        return _holds(lambda: expect(chip).to_be_visible()) and _holds(
            lambda: expect(chip.get_by_test_id("message-attachment-download")).to_be_visible()
        )

    def download_attachment(self, text: str, file_name: str) -> bytes:
        """Click a file chip's download and return the bytes the browser received."""
        chip = self._attachment("message-attachment-file", text, file_name)
        with self.page.expect_download() as download:
            chip.get_by_test_id("message-attachment-download").click()
        return Path(download.value.path()).read_bytes()

    def _attachment(self, testid: str, text: str, file_name: str) -> Locator:
        return self._item_for(text).locator(
            f"[data-testid='{testid}'][data-file-name='{file_name}']"
        )

    # --- membership -------------------------------------------------------

    def add_member(self, display_name: str) -> None:
        """Add someone to the open channel, by the name the panel shows.

        Selected by label rather than by value: the value is a user id the
        scenario has no way to know, and the name is what a person would click.
        """
        self.page.get_by_test_id("member-add-select").select_option(label=display_name)
        self.page.get_by_test_id("member-add-submit").click()
        expect(
            self.page.locator(f"[data-testid='member-item'][data-member-name='{display_name}']")
        ).to_be_visible()

    def remove_member(self, display_name: str) -> None:
        self.page.locator(
            f"[data-testid='member-remove'][data-member-name='{display_name}']"
        ).click()
        expect(
            self.page.locator(f"[data-testid='member-item'][data-member-name='{display_name}']")
        ).to_have_count(0)

    # --- direct messages --------------------------------------------------

    def start_dm(self, name: str) -> None:
        """Pick someone from the sidebar's **+** and wait until their DM is the open view.

        The view **named** after the person, and then the room join: the DM's first
        message is what lists it in the other sidebar, and a send before the server
        has put this connection in the room would race its own arrangement.
        """
        self._ensure_drawer_open()
        self.page.get_by_test_id("dm-new").click()
        self.page.locator(f"[data-testid='dm-pick'][data-member-name='{name}']").click()
        expect(self._view_of(name)).to_be_visible()
        self.wait_for_channel_joined()

    def open_dm(self, name: str) -> None:
        """Click a person's row under *Direct messages* and wait for their view."""
        self._settle()
        self._dm_item(name).click()
        expect(self._view_of(name)).to_be_visible()

    def has_dm_unread_badge(self, name: str, count: int) -> bool:
        """Whether a DM's row shows `count` unread, waiting for the row and the badge.

        Settled first, so a list still loading cannot stand in for "no row"; the retrying
        expectation then covers the row arriving by `channel_added` on a page nobody reloaded.
        """
        self._settle()
        badge = self._dm_item(name).get_by_test_id("channel-unread-badge")
        return _holds(lambda: expect(badge).to_have_attribute("data-count", str(count)))

    def _dm_item(self, name: str) -> Locator:
        return self.page.locator(f"[data-testid='dm-list-item'][data-dm-name='{name}']")

    # --- sideways scrolling -----------------------------------------------

    def sideways_scrollers(self) -> list[str]:
        """What on the current screen scrolls sideways; `[]` when nothing does."""
        return self.page.evaluate(_SIDEWAYS_SCROLLERS)

    def sideways_tour_at_360(
        self,
        signed_out: BrowserContext,
        thread_root: str = "lunch at noon?",
        dm_partner: str = "grace",
    ) -> dict[str, list[str]]:
        """Visit every screen Req 6 names at 360 by 740, keeping what scrolls sideways.

        Run after the scroll-position check, so it cannot disturb it: it opens a
        thread, a DM and Settings. The answer holds only the screens that scrolled,
        so `{}` is a pass. Whether each control can be *reached and used* is not
        checked here: only a person looking at 360px can say.

        Starts a DM with `dm_partner`, which writes to the server — harmless in a
        scenario that truncates messaging before it runs.
        """
        self.page.set_viewport_size(_NARROWEST)
        found: dict[str, list[str]] = {}

        def record(screen: str, scrollers: list[str]) -> None:
            if scrollers:
                found[screen] = scrollers

        record("channel", self.sideways_scrollers())

        self.open_thread(thread_root)
        record("thread", self.sideways_scrollers())
        self.go_back()

        # The drawer with the create-channel dialog filled (a long name, not submitted),
        # then the new-DM list open. The dialog is modal and Escape closes it alone —
        # the drawer stays open for `dm-new` (gh-34 Req 5, Where the rules meet).
        self._ensure_drawer_open()
        self._press(self.page.get_by_test_id("create-channel-open"))
        self.page.get_by_test_id("create-channel-name").fill("a-channel-with-a-very-long-name-xx")
        record("drawer", self.sideways_scrollers())
        self.page.keyboard.press("Escape")
        expect(self.page.get_by_test_id("create-channel-name")).to_have_count(0)
        self._press(self.page.get_by_test_id("dm-new"))
        picks = self.page.get_by_test_id("dm-pick")
        expect(picks.first).to_be_visible()
        record("drawer", self.sideways_scrollers())

        self._press(self.page.locator(f"[data-testid='dm-pick'][data-member-name='{dm_partner}']"))
        expect(self._view_of(dm_partner)).to_be_visible()
        record("DM", self.sideways_scrollers())

        self.search("lunch")
        expect(self.page.get_by_test_id("search-result").first).to_be_visible()
        record("search", self.sideways_scrollers())

        self.open_settings()
        record("settings", self.sideways_scrollers())

        sign_in = signed_out.new_page()
        try:
            sign_in.set_viewport_size(_NARROWEST)
            sign_in.goto(f"{self.base_url}/sign-in")
            expect(sign_in.get_by_test_id("sign-in")).to_be_visible()
            record("sign-in", sign_in.evaluate(_SIDEWAYS_SCROLLERS))
        finally:
            sign_in.close()
        return found
