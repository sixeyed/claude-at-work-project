"""Harness for the full-stack Gherkin suite.

These scenarios run against a Compose stack, not against containers they start
themselves. That is deliberate: it is the environment the feature is
demonstrated in, so "the scenarios pass" and "the demo works" are the same
fact, and iterating on a step does not cost a stack restart.

**But not the stack you demo on.** `reset_messaging` below truncates the
messaging tables between scenarios, because a scenario asserting "Ada's channel
list is empty" cannot pass with someone's real channels in the workspace. Run
against the ordinary stack that silently deletes hand-made data, which it did
once before this was fixed. So the suite requires the throwaway stack from
`docker-compose.test.yml`, which Compose gives its own volumes, and refuses to
run without it — see `stack_ready`.

**Sign-in happens once per user, into a context that stays alive.** The obvious
alternative — sign in once and reuse a saved Playwright `storage_state` — is
actively harmful here. The refresh token rotates on every use (Conventions
§5.1) and `App.tsx` spends it on every page load, and Auth *reuse-detects*: a
replayed token revokes the whole chain (`auth/sessions.py`). A cached
`storage_state` is therefore single-use, and the second scenario to load it
would sign the user out of every other context too. A live context rotates its
cookie in place and has no such problem.

Isolation between scenarios comes from truncating the messaging tables instead.
Auth's tables are left alone, because that is where the sessions live.

Everything here is synchronous. The root `pytest.ini` sets
`asyncio_mode = "auto"`, so an `async def` step would be collected as an
asyncio test and Playwright's sync API cannot be called from inside a running
event loop.
"""

from __future__ import annotations

import asyncio
import os
from collections.abc import Callable, Coroutine, Iterator
from concurrent.futures import ThreadPoolExecutor
from functools import partial
from typing import Any
from urllib.error import URLError
from urllib.request import urlopen

import asyncpg
import pytest
from playwright.sync_api import Browser, BrowserContext

from bdd.pages.chat_page import ChatPage
from bdd.pages.sign_in_page import SignInPage

ADA = "ada@collabhub.example"
GRACE = "grace@collabhub.example"
#: Used by `display_names.feature` alone, so that renaming him needs no undoing.
ALAN = "alan@collabhub.example"

#: The workspace both users work in. Each account also owns a personal one, and
#: two people in two personal workspaces cannot see each other's channels —
#: correct, and useless for a scenario about two people.
SHARED_WORKSPACE = os.environ.get("AUTH_DEMO_WORKSPACE_NAME", "CollabHub Demo")

#: Child tables first — `messages`, `channel_reads` and `channel_members` all
#: reference `channels`. `CASCADE` would clear `channel_reads` unlisted, but
#: naming every table means the next one without a foreign key is not silently
#: missed. `message_attachments` references `messages` and goes first for the
#: same reason. (Messaging's integration conftest leaves it out and relies on
#: `CASCADE`; here every name is spelled out.)
MESSAGING_TABLES = (
    "message_mentions, message_attachments, messages, channel_reads, channel_members, channels"
)

#: Asset's one table. Attachments are claimed in Asset and snapshotted in
#: Messaging, so a scenario that starts with empty messaging tables and a full
#: `assets` table would carry another scenario's uploads.
ASSET_TABLES = "assets"

#: Canvas's two tables, member rows first: `document_members` references `documents`.
#: A design Ada made in one scenario would otherwise head the list of the next.
CANVAS_TABLES = "document_members, documents"

#: Scenarios whose slice has not been built yet.
#:
#: The Gherkin for slices 2 to 6 was written and approved up front, all at once,
#: so the contract for a slice exists before anyone writes code against it. The
#: cost of that is a suite full of scenarios with no step definitions, which
#: would be red from the moment they landed and stay red for weeks — and a suite
#: that is expected to be red is one nobody reads. This tag is the answer: the
#: scenarios are merged, visible and skipped.
#:
#: **Each slice's first build step is to delete this tag from its own scenarios**
#: and watch them fail for the right reason. Nobody deletes it from anyone
#: else's — a slice that un-ignores the next slice's scenarios has only made the
#: suite red again, one slice earlier than before.
PENDING_TAG = "pending"


def pytest_bdd_apply_tag(tag: str, function: Callable[..., object]) -> object:
    """Turn `@pending` into a skip; leave every other tag to pytest-bdd.

    `pytest_bdd_apply_tag` is `firstresult=True`, so returning a value here
    short-circuits the default implementation — which applies a marker of the
    same name and lets the scenario run. Returning `None` for anything else
    hands `@bdd` and `@smoke` back to that default untouched.
    """
    if tag != PENDING_TAG:
        return None
    return pytest.mark.skip(
        reason=f"@{PENDING_TAG}: the slice that owns this scenario has not been built yet"
    )(function)


_UP = (
    "    KEEP_STACK=1 scripts/test.sh e2e\n\n"
    "which brings it up, runs this suite and leaves the stack running. By hand:\n\n"
    "    docker compose -f docker-compose.yml -f docker-compose.test.yml up -d --build --wait\n"
)

_STACK_HINT = (
    "The CollabHub *test* stack is not answering at {url}.\n\n"
    "This suite truncates the messaging tables before every scenario, so it runs\n"
    "against a throwaway stack rather than your development one — which can stay\n"
    "up alongside it, on its usual ports:\n\n" + _UP
)

_WRONG_STACK_HINT = (
    "The services answered, but nothing is listening on Postgres port {port}.\n\n"
    "That port belongs to the *test* stack. Something is serving CollabHub on the\n"
    "test HTTP ports without it — most likely a half-started stack. Bring it up\n"
    "properly rather than letting this suite truncate a database it has not\n"
    "confirmed is disposable:\n\n" + _UP
)


def _env(name: str, default: str) -> str:
    return os.environ.get(name, default)


@pytest.fixture(scope="session")
def base_url() -> str:
    """Where the SPA is served.

    The test stack's frontend container, not `npm run dev`. In dev, React's
    StrictMode double-invokes the effect that restores the session, which fires
    two `/auth/refresh` calls with one rotating cookie and trips reuse
    detection. The built bundle behind Nginx does not.
    """
    return _env("COLLABHUB_BASE_URL", f"http://localhost:{_env('BDD_FRONTEND_PORT', '5183')}")


@pytest.fixture(scope="session")
def bdd_postgres_port() -> str:
    """The host port the *test* stack publishes Postgres on.

    Not 5432, and none of the ports below are the development stack's either.
    That is the interlock: nothing here can tell two stacks apart by looking at
    `/health/ready`, because they are the same images — so the suite only ever
    addresses ports that exist while the test stack is up. Aimed at a machine
    running only the development stack, it fails to connect rather than
    truncating a database someone is using.
    """
    return _env("BDD_POSTGRES_PORT", "5442")


@pytest.fixture(scope="session")
def messaging_dsn(bdd_postgres_port: str) -> str:
    """Messaging's database, reached from the host rather than the network.

    Compose publishes Postgres on the host, so the suite connects to
    `localhost` while the services connect to `postgres`.
    """
    user = _env("POSTGRES_USER", "collabhub")
    password = _env("POSTGRES_PASSWORD", "collabhub")
    return f"postgresql://{user}:{password}@localhost:{bdd_postgres_port}/collabhub_messaging"


@pytest.fixture(scope="session")
def asset_dsn(bdd_postgres_port: str) -> str:
    """Asset's database, reached from the host as `messaging_dsn` reaches Messaging's."""
    user = _env("POSTGRES_USER", "collabhub")
    password = _env("POSTGRES_PASSWORD", "collabhub")
    return f"postgresql://{user}:{password}@localhost:{bdd_postgres_port}/collabhub_asset"


@pytest.fixture(scope="session")
def canvas_dsn(bdd_postgres_port: str) -> str:
    """Canvas's database, reached from the host as `asset_dsn` reaches Asset's."""
    user = _env("POSTGRES_USER", "collabhub")
    password = _env("POSTGRES_PASSWORD", "collabhub")
    return f"postgresql://{user}:{password}@localhost:{bdd_postgres_port}/collabhub_canvas"


def _reachable(url: str, timeout: float = 2.0) -> bool:
    try:
        # S310: the URL is built by this harness from its own port constants,
        # never from test data, and only ever addresses the local test stack.
        with urlopen(url, timeout=timeout) as response:  # noqa: S310
            return response.status < 500
    except (URLError, OSError):
        return False


@pytest.fixture(scope="session", autouse=True)
def stack_ready(base_url: str, messaging_dsn: str, bdd_postgres_port: str) -> None:
    """Fail with an instruction rather than a timeout when nothing is running.

    A readiness probe that times out tells you a browser could not reach a page.
    This tells you what to type.

    The database check is the important one, and it runs last on purpose: the
    services answering on their usual ports proves *a* stack is up, not that it
    is the disposable one. Postgres on the test port is what proves that, and
    failing here is what stops the suite truncating someone's demo data.
    """
    for url in (
        f"http://localhost:{_env('BDD_AUTH_PORT', '8011')}/health/ready",
        f"http://localhost:{_env('BDD_MESSAGING_PORT', '8012')}/health/ready",
        f"http://localhost:{_env('BDD_ASSET_PORT', '8014')}/health/ready",
        f"http://localhost:{_env('BDD_CANVAS_PORT', '8013')}/health/ready",
        base_url,
    ):
        if not _reachable(url):
            pytest.fail(_STACK_HINT.format(url=url), pytrace=False)

    try:
        _run_off_loop(partial(_ping, messaging_dsn))
    except OSError:
        pytest.fail(_WRONG_STACK_HINT.format(port=bdd_postgres_port), pytrace=False)


async def _ping(dsn: str) -> None:
    await (await asyncpg.connect(dsn)).close()


async def _truncate(dsn: str, tables: str = MESSAGING_TABLES) -> None:
    connection = await asyncpg.connect(dsn)
    try:
        await connection.execute(f"TRUNCATE {tables} RESTART IDENTITY CASCADE")
    finally:
        await connection.close()


def _run_off_loop(work: Callable[[], Coroutine[Any, Any, None]]) -> None:
    """Run one coroutine on a thread of its own.

    `asyncio_mode = "auto"` means pytest-asyncio may already have a loop running
    on this thread, and `asyncio.run` refuses to nest. Rather than make the whole
    harness async — which Playwright's sync API cannot be driven from — the async
    work gets its own thread and its own loop.

    Takes a zero-argument factory rather than a coroutine, because a coroutine
    created on this thread and awaited on another is a subtle way to bind work
    to the wrong loop. Call sites pass `partial(...)`.
    """
    with ThreadPoolExecutor(max_workers=1) as pool:
        pool.submit(lambda: asyncio.run(work())).result()


@pytest.fixture(autouse=True)
def reset_messaging(messaging_dsn: str, asset_dsn: str, canvas_dsn: str, stack_ready: None) -> None:
    """Empty the messaging tables, Asset's and Canvas's, before each scenario.

    Those three only. Truncating Auth would invalidate the sessions
    the long-lived browser contexts are holding, and every scenario after the
    first would find itself signed out.

    This is why the suite insists on the test stack: `stack_ready` has already
    proved the database on the other end of these DSNs is the disposable one.
    """
    _run_off_loop(partial(_truncate, messaging_dsn))
    _run_off_loop(partial(_truncate, asset_dsn, ASSET_TABLES))
    _run_off_loop(partial(_truncate, canvas_dsn, CANVAS_TABLES))


#: A 1024 by 768 tablet with a touchscreen and no hover — `has_touch` is what lets
#: Playwright's `Locator.tap()` run at all. Wide enough that the layout is the
#: desktop one (narrow screens are `PHONE`'s), so the one thing that differs from the
#: shared contexts is how a message's actions are reached.
TOUCH_TABLET: dict[str, Any] = {"viewport": {"width": 1024, "height": 768}, "has_touch": True}

#: A 390 by 844 phone: under 768px, so the sidebar is a drawer behind ☰ and a thread
#: covers the channel. `is_mobile` gives it the phone's viewport meta handling.
PHONE: dict[str, Any] = {
    "viewport": {"width": 390, "height": 844},
    "has_touch": True,
    "is_mobile": True,
}


def _signed_in_context(
    browser: Browser, base_url: str, email: str, **options: Any
) -> Iterator[BrowserContext]:
    """Sign `email` in, in a new browser context made with `options`."""
    context = browser.new_context(**options)
    page = context.new_page()

    sign_in = SignInPage(page, base_url)
    sign_in.sign_in(email)
    sign_in.use_workspace(SHARED_WORKSPACE)

    # Done once per user, not per scenario: the refresh cookie remembers the
    # workspace, so every later page load in this context comes back to it.
    page.close()
    yield context
    context.close()


@pytest.fixture(scope="session")
def ada_context(browser: Browser, base_url: str, stack_ready: None) -> Iterator[BrowserContext]:
    yield from _signed_in_context(browser, base_url, ADA)


@pytest.fixture(scope="session")
def grace_context(browser: Browser, base_url: str, stack_ready: None) -> Iterator[BrowserContext]:
    yield from _signed_in_context(browser, base_url, GRACE)


@pytest.fixture(scope="session")
def alan_context(browser: Browser, base_url: str, stack_ready: None) -> Iterator[BrowserContext]:
    yield from _signed_in_context(browser, base_url, ALAN)


def _restore(context: BrowserContext, page) -> None:
    """Undo anything a scenario did to the *context* rather than to the page.

    `set_offline` is context-wide and the contexts are session-scoped, so a
    scenario that fails between `go_offline()` and `go_online()` would leave
    that user offline for the rest of the run — and every later scenario would
    fail somewhere unrelated with no clue why. Teardown rather than an autouse
    fixture, because an autouse fixture requesting both contexts would sign both
    users in for every single-user scenario.
    """
    context.set_offline(False)
    page.close()


@pytest.fixture
def ada(ada_context: BrowserContext, base_url: str) -> Iterator[ChatPage]:
    page = ada_context.new_page()
    yield ChatPage(page, base_url)
    _restore(ada_context, page)


@pytest.fixture
def grace(grace_context: BrowserContext, base_url: str) -> Iterator[ChatPage]:
    page = grace_context.new_page()
    yield ChatPage(page, base_url)
    _restore(grace_context, page)


@pytest.fixture
def alan(alan_context: BrowserContext, base_url: str) -> Iterator[ChatPage]:
    page = alan_context.new_page()
    yield ChatPage(page, base_url)
    _restore(alan_context, page)


@pytest.fixture
def ada_own_context(browser: Browser, base_url: str, stack_ready: None) -> Iterator[BrowserContext]:
    """Ada, signed in to a browser no other scenario shares.

    For scenarios that change the session itself. Signing out revokes the
    refresh token the context holds, and switching workspace rewrites which
    workspace its cookie restores into — done in `ada_context`, either one
    would break every scenario that ran after it. A fresh sign-in starts a
    refresh chain of its own, so revoking it leaves the shared one alone.

    Function-scoped, and so a full trip through Dex per scenario. That is the
    price, and it is why only the session scenarios pay it.
    """
    yield from _signed_in_context(browser, base_url, ADA)


@pytest.fixture
def ada_touch_context(
    browser: Browser, base_url: str, stack_ready: None
) -> Iterator[BrowserContext]:
    """Ada, signed in on a touch tablet that only this scenario uses.

    Function-scoped, like `ada_own_context`, because the session contexts are
    shared: giving them a touchscreen or another viewport would change every
    journey in the suite. One more trip through Dex is the price, and one
    scenario pays it.
    """
    yield from _signed_in_context(browser, base_url, ADA, **TOUCH_TABLET)


@pytest.fixture
def ada_phone_context(
    browser: Browser, base_url: str, stack_ready: None
) -> Iterator[BrowserContext]:
    """Ada, signed in on a 390 by 844 phone that only this scenario uses.

    Function-scoped, as `ada_touch_context` is and for its reason: the session
    contexts are shared, and a phone viewport would change every journey.

    The sign-in leans on the drawer opening on arrival at `/`: `SignInPage` waits
    for `workspace-name` to be visible, opens the wordmark menu (`workspace-menu`)
    and clicks a `workspace-option`, and on a phone all three are in the drawer. A change to that rule has to teach
    `SignInPage` to open the drawer, or this fixture fails at sign-in.
    """
    yield from _signed_in_context(browser, base_url, ADA, **PHONE)


@pytest.fixture
def signed_out_context(browser: Browser, stack_ready: None) -> Iterator[BrowserContext]:
    """A browser that has never signed in: no cookie, no session to restore."""
    context = browser.new_context()
    yield context
    context.close()
