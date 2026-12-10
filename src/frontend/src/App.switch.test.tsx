/**
 * A workspace switch under a channel page, through the real `App` (gh-57 Req 1 to 8, its Paths
 * table and *Where the rules meet*; plan Task 2, decisions 6 to 12).
 *
 * The workspace behind a request is the one its bearer token names, so the stubs answer per
 * workspace: three workspaces, `Home` (A) with `x-files`, `general` and a DM, `Away` (B) with
 * `random` *before* `general`, and `Empty` (C) with no `general`. A channel read for an id the
 * bearer's workspace does not hold is a 404 "No such channel." **and is pushed onto `misses`**:
 * that is what tells "never fetched" from "fetched and hidden", and every landing test asserts
 * both it and a `MutationObserver` watch for the text, because a 404 that flashes between two
 * renders is gone by the time a final check looks.
 *
 * As `App.cycle.test.tsx`, each test imports a fresh `App` and session, and everything runs on
 * real clocks: waits poll on the real clock (`until`), and a negative is checked after a
 * positive that proves it could have happened. A switch is made through the wordmark menu where
 * the test is about the user, and through `session.changeWorkspace` where it is about a race.
 *
 * Expected red, as the app runs today: nothing navigates on a switch, so the address stays on
 * the old channel and `ChannelView` refetches it under the new token. The tests marked
 * *green by design* pin behaviour that already holds.
 */

import { act, screen, within } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { Profile, TokenPair, Workspace } from './lib/auth/api'
import { auth, AUTH_URL, MESSAGING_URL, messaging, Refused, requests, server } from './test/api'
import {
  aChannel,
  aMentionPage,
  aMessage,
  aMessagePage,
  aThreadPage,
  aWorkspaceMember,
  messageIdAt,
  WORKSPACE_ID,
} from './test/factories'
import { stubScrollIntoView } from './test/layout'
import { renderWithProviders } from './test/render'
import { setViewportWidth } from './test/viewport'

type AppModule = typeof import('./App')
type SessionModule = typeof import('./lib/auth/session')
type User = ReturnType<typeof renderWithProviders>['user']
type Scope = Pick<typeof screen, 'findByRole'>

vi.setConfig({ testTimeout: 20_000 })

const HOME = WORKSPACE_ID
const AWAY = '0199a000-0000-7000-8000-0000000000f1'
const EMPTY = '0199a000-0000-7000-8000-0000000000f2'
const X_FILES = '0199a000-0000-7000-8000-00000000c101'
const A_GENERAL = '0199a000-0000-7000-8000-00000000c102'
const A_DM = '0199a000-0000-7000-8000-00000000c103'
const B_RANDOM = '0199a000-0000-7000-8000-00000000c201'
const B_GENERAL = '0199a000-0000-7000-8000-00000000c202'
const C_NOTES = '0199a000-0000-7000-8000-00000000c301'
const ROOT = messageIdAt(1)
const ADA = 'user-ada'
const GRACE = 'user-grace'
const NOT_FOUND = 'No such channel.'
const THREAD = '/api/v1/messages/{message_id}/thread' as const

const PROFILE: Profile = {
  id: ADA,
  email: 'ada@collabhub.example',
  displayName: 'Ada Lovelace',
  avatarAsset: null,
}
const WORKSPACES: Workspace[] = [
  { id: HOME, name: 'Home', role: 'owner' },
  { id: AWAY, name: 'Away', role: 'member' },
  { id: EMPTY, name: 'Empty', role: 'member' },
]
const DEMO_WORKSPACES: Workspace[] = [
  { id: HOME, name: 'CollabHub', role: 'viewer' },
  { id: AWAY, name: 'Northwind Studio', role: 'viewer' },
]

const xFiles = aChannel({ id: X_FILES, name: 'x-files' })
const aGeneral = aChannel({ id: A_GENERAL, name: 'general' })
const aDm = aChannel({
  id: A_DM,
  name: `dm:${ADA}:${GRACE}`,
  kind: 'dm',
  dmPartnerId: GRACE,
})
// `random` first: a "first channel" build lands there, not on `general`.
const bRandom = aChannel({ id: B_RANDOM, name: 'random' })
const bGeneral = aChannel({ id: B_GENERAL, name: 'general' })
const cNotes = aChannel({ id: C_NOTES, name: 'notes' })

type Channel = ReturnType<typeof aChannel>

const root = aMessage({
  id: ROOT,
  channelId: X_FILES,
  authorId: GRACE,
  body: 'the kettle is on',
  replyCount: 1,
  lastReplyAt: '2026-09-15T10:00:00Z',
})
const reply = aMessage({
  channelId: X_FILES,
  threadRootId: ROOT,
  authorId: GRACE,
  body: 'boiling now',
})
const messagesOf: Record<string, ReturnType<typeof aMessage>[]> = {
  [X_FILES]: [root],
  [A_GENERAL]: [
    aMessage({ id: messageIdAt(2), channelId: A_GENERAL, authorId: GRACE, body: 'welcome home' }),
  ],
  [B_GENERAL]: [
    aMessage({ id: messageIdAt(3), channelId: B_GENERAL, authorId: GRACE, body: 'welcome to Away' }),
  ],
}

function tokenFor(workspaceId: string, roles: string[] = []): string {
  const payload = btoa(JSON.stringify({ wsp: workspaceId, roles }))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '')
  return `header.${payload}.signature`
}
const pair = (workspaceId: string, roles: string[] = []): TokenPair => ({
  accessToken: tokenFor(workspaceId, roles),
  tokenType: 'Bearer',
  expiresIn: 900,
})

/** The workspace a bearer token names, as the services read it. */
function workspaceOf(request: Request): string {
  const token = (request.headers.get('authorization') ?? '').replace('Bearer ', '')
  const payload = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')
  return (JSON.parse(atob(payload)) as { wsp: string }).wsp
}

function deferred<T = void>() {
  let release!: (value: T) => void
  const promise = new Promise<T>((resolve) => {
    release = resolve
  })
  return { promise, release }
}

const problem = (status: number, body: { title: string; detail?: string }) =>
  HttpResponse.json(
    { status, ...body },
    { status, headers: { 'Content-Type': 'application/problem+json' } },
  )

// Real time passing: nothing here fakes a clock.
const pause = (ms: number) => new Promise<void>((resolve) => globalThis.setTimeout(resolve, ms))
const settle = () => pause(150)

async function until(check: () => boolean, what: string, ms = 4_000): Promise<void> {
  const deadline = Date.now() + ms
  while (!check()) {
    if (Date.now() > deadline) throw new Error(`never happened: ${what}`)
    await pause(10)
  }
}

const watchers: { stop: () => void }[] = []

/** Records whether `present()` was ever true, so a flash that a final check would miss counts. */
function watch(present: () => boolean) {
  let seen = present()
  const observer = new MutationObserver(() => {
    seen ||= present()
  })
  observer.observe(document.body, {
    childList: true,
    subtree: true,
    characterData: true,
    attributes: true,
  })
  const watcher = { wasSeen: () => seen || present(), stop: () => observer.disconnect() }
  watchers.push(watcher)
  return watcher
}
const watchForText = (text: string) => watch(() => document.body.textContent?.includes(text) ?? false)

let App: AppModule['App']
let session: SessionModule

beforeEach(async () => {
  vi.resetModules()
  window.sessionStorage.clear()
  ;({ App } = await import('./App'))
  session = await import('./lib/auth/session')
})

afterEach(() => {
  for (const watcher of watchers.splice(0)) watcher.stop()
  window.sessionStorage.clear()
})

/** What the messaging stubs hold, and what a test can change in the middle of it. */
function aWorld(lists: Record<string, Channel[]>) {
  const misses: { workspace: string; id: string }[] = []
  const reads: Record<string, number> = {}
  const holds = new Map<string, Promise<void>>()
  const failing = new Set<string>()

  server.use(
    http.get(`${MESSAGING_URL}/api/v1/channels`, async ({ request }) => {
      const workspace = workspaceOf(request)
      reads[workspace] = (reads[workspace] ?? 0) + 1
      await holds.get(workspace)
      if (failing.has(workspace)) return problem(500, { title: 'Internal error' })
      return HttpResponse.json({ items: lists[workspace] ?? [], nextCursor: null })
    }),
    // Raw, because the typed stub cannot answer a problem: a channel the bearer's workspace
    // does not hold is a 404, and is counted.
    http.get(`${MESSAGING_URL}/api/v1/channels/:channel_id`, ({ request, params }) => {
      const workspace = workspaceOf(request)
      const id = String(params.channel_id)
      const found = (lists[workspace] ?? []).find((channel) => channel.id === id)
      if (found) return HttpResponse.json(found)
      misses.push({ workspace, id })
      return problem(404, { title: 'Not found', detail: NOT_FOUND })
    }),
  )
  messaging.get('/api/v1/channels/{channel_id}/messages', ({ params }) =>
    aMessagePage(messagesOf[params.channel_id] ?? []),
  )
  messaging.get('/api/v1/channels/{channel_id}/members', { items: [], nextCursor: null })
  messaging.get(THREAD, () => aThreadPage(root, [reply]))
  messaging.get('/api/v1/mentions', aMentionPage([]))
  messaging.get('/api/v1/search/messages', { items: [], nextCursor: null })

  return {
    misses,
    /** Channel-list requests answered or held for a workspace. */
    listReads: (workspace: string) => reads[workspace] ?? 0,
    /** Every channel-list answer for `workspace` waits; the returned function lets them go. */
    holdList(workspace: string): () => void {
      const gate = deferred()
      holds.set(workspace, gate.promise)
      return () => {
        holds.delete(workspace)
        gate.release()
      }
    },
    failList: (workspace: string) => failing.add(workspace),
  }
}

const LISTS = {
  [HOME]: [xFiles, aGeneral, aDm],
  [AWAY]: [bRandom, bGeneral],
  [EMPTY]: [cNotes],
}

/** A signed-in Ada in three workspaces; switching answers with a token for the one asked for. */
function anOrdinaryDeploy() {
  const world = aWorld(LISTS)
  auth.refresh(pair(HOME))
  auth.me(PROFILE)
  auth.workspaces(WORKSPACES)
  auth.preferences({})
  auth.members([
    aWorkspaceMember({ id: ADA, displayName: 'Ada Lovelace' }),
    aWorkspaceMember({ id: GRACE, displayName: 'Grace Hopper' }),
  ])
  server.use(
    http.post(`${AUTH_URL}/api/v1/auth/switch-workspace`, async ({ request }) => {
      const body = (await request.json()) as { workspaceId: string }
      return HttpResponse.json(pair(body.workspaceId))
    }),
  )
  return world
}

/** The demo: a viewer in CollabHub (A) who can switch to Northwind (B); no refresh cookie. */
function aDemoDeploy(options: { refuseAwayOnce?: boolean } = {}) {
  const world = aWorld(LISTS)
  let refusals = options.refuseAwayOnce ? 1 : 0
  auth.config({ demoMode: true, cycleId: null })
  auth.viewer((body) => {
    if (body.workspaceId === AWAY && refusals > 0) {
      refusals -= 1
      return new Refused(403, { title: 'Forbidden' })
    }
    return pair(body.workspaceId ?? HOME, ['viewer'])
  })
  auth.problem('post', '/api/v1/auth/refresh', 401, { title: 'Unauthorized' })
  auth.me({ ...PROFILE, id: 'user-viewer', displayName: 'Demo viewer' })
  auth.workspaces(DEMO_WORKSPACES)
  auth.preferences({})
  auth.members([aWorkspaceMember({ id: 'user-viewer', displayName: 'Demo viewer' })])
  return world
}

/** Open the workspace menu where it is named `from` and pick `to`. */
async function chooseWorkspace(user: User, from: string, to: string, scope: Scope = screen) {
  await user.click(await scope.findByRole('button', { name: from }))
  await user.click(await scope.findByRole('menuitemradio', { name: to }))
}

function renderApp(route: string, width = 1024) {
  setViewportWidth(width)
  return renderWithProviders(<App />, { route })
}

const viewPath = (id: string) => `/c/${id}`
const drawer = () => screen.queryByRole('dialog', { name: 'Sidebar' })
const heading = (name: string | RegExp) => screen.queryByRole('heading', { name })
const messagesRead = (id: string) =>
  requests().filter((r) => r.url.pathname === `/api/v1/channels/${id}/messages`).length

/** The positive for "this channel was on screen before the switch". */
async function channelOpened(name: RegExp) {
  await screen.findByRole('heading', { name })
}

describe('a switch on a channel page', () => {
  it('a switch on a channel lands in the new workspace’s general', async () => {
    const world = anOrdinaryDeploy()
    const { user, location, visited } = renderApp(viewPath(X_FILES))
    await channelOpened(/x-files/)
    const notFound = watchForText(NOT_FOUND)

    await chooseWorkspace(user, 'Home', 'Away')

    await until(() => location().pathname === viewPath(B_GENERAL), `lands on ${viewPath(B_GENERAL)}`)
    expect(await screen.findByText('welcome to Away')).toBeInTheDocument()
    await settle()
    expect(location().search).toBe('')
    expect(world.misses).toEqual([])
    expect(notFound.wasSeen()).toBe(false)
    // One replace, straight from the channel left to the landing: not through `/` (decision 7).
    expect(visited()).toEqual([viewPath(X_FILES), viewPath(B_GENERAL)])
  })

  it('a switch to a workspace with no general lands on Pick a channel', async () => {
    const world = anOrdinaryDeploy()
    const { user, location } = renderApp(viewPath(X_FILES))
    await channelOpened(/x-files/)
    const notFound = watchForText(NOT_FOUND)

    await chooseWorkspace(user, 'Home', 'Empty')

    await until(() => location().pathname === '/', 'lands on /')
    expect(await screen.findByText('Pick a channel, or create one.')).toBeInTheDocument()
    await settle()
    expect(world.misses).toEqual([])
    expect(notFound.wasSeen()).toBe(false)
  })

  it('at phone width, no general: the drawer opens on Pick a channel', async () => {
    anOrdinaryDeploy()
    const { user, location } = renderApp(viewPath(X_FILES), 390)
    await channelOpened(/x-files/)
    await user.click(await screen.findByRole('button', { name: 'Open sidebar' }))
    const dialog = await screen.findByRole('dialog', { name: 'Sidebar' })

    await chooseWorkspace(user, 'Home', 'Empty', within(dialog))

    await until(() => location().pathname === '/', 'lands on /')
    expect(await screen.findByRole('dialog', { name: 'Sidebar' })).toBeInTheDocument()
    expect(screen.getByText('Pick a channel, or create one.')).toBeInTheDocument()
  })

  it('at phone width, a general: the drawer stays closed', async () => {
    anOrdinaryDeploy()
    const { user, location, visited } = renderApp(viewPath(X_FILES), 390)
    await channelOpened(/x-files/)
    await user.click(await screen.findByRole('button', { name: 'Open sidebar' }))
    const dialog = await screen.findByRole('dialog', { name: 'Sidebar' })

    await chooseWorkspace(user, 'Home', 'Away', within(dialog))
    // The menu closes the drawer itself, in the click; from here a drawer that appears is the
    // landing's doing. Without this precondition the watch below would prove nothing.
    expect(drawer()).not.toBeInTheDocument()
    const reopened = watch(() => drawer() !== null)

    await until(() => location().pathname === viewPath(B_GENERAL), `lands on ${viewPath(B_GENERAL)}`)
    expect(await screen.findByText('welcome to Away')).toBeInTheDocument()
    await settle()
    expect(drawer()).not.toBeInTheDocument()
    expect(reopened.wasSeen()).toBe(false)
    expect(visited()).not.toContain('/')
  })

  it.each([
    ['thread', `?thread=${ROOT}`],
    ['message', `?message=${ROOT}`],
  ])('a %s anchor is dropped', async (kind, query) => {
    anOrdinaryDeploy()
    // A message link scrolls its row into view, which jsdom cannot.
    stubScrollIntoView()
    const { user, location } = renderApp(`${viewPath(X_FILES)}${query}`)
    await channelOpened(/x-files/)
    if (kind === 'thread') {
      // The positive: the thread really is open before the switch.
      await screen.findByRole('complementary', { name: 'Thread' })
    }
    expect(location().search).toBe(query)

    await chooseWorkspace(user, 'Home', 'Away')

    await until(() => location().pathname === viewPath(B_GENERAL), `lands on ${viewPath(B_GENERAL)}`)
    await settle()
    expect(location().search).toBe('')
    expect(screen.queryByRole('complementary', { name: 'Thread' })).not.toBeInTheDocument()
  })

  it('a DM is left like any channel', async () => {
    anOrdinaryDeploy()
    const { user, location } = renderApp(viewPath(A_DM))
    // The DM is on screen once its history has been asked for.
    await until(() => messagesRead(A_DM) > 0, 'the DM opened')

    await chooseWorkspace(user, 'Home', 'Away')

    await until(() => location().pathname === viewPath(B_GENERAL), `lands on ${viewPath(B_GENERAL)}`)
    expect(await screen.findByText('welcome to Away')).toBeInTheDocument()
  })

  it('the old channel is never fetched, even while the new list loads', async () => {
    const world = anOrdinaryDeploy()
    const { user, location } = renderApp(viewPath(X_FILES))
    await channelOpened(/x-files/)
    const release = world.holdList(AWAY)
    const notFound = watchForText(NOT_FOUND)

    await chooseWorkspace(user, 'Home', 'Away')
    await screen.findByRole('button', { name: 'Away' })
    // The positive for the hold: B's list was asked for and is waiting.
    await until(() => world.listReads(AWAY) > 0, 'the new list was asked for')
    await settle()

    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(heading(/x-files/)).not.toBeInTheDocument()
    expect(screen.queryByText(/Pick a channel/)).not.toBeInTheDocument()
    expect(world.misses).toEqual([])
    expect(location().pathname).toBe(viewPath(X_FILES))

    release()
    await until(() => location().pathname === viewPath(B_GENERAL), `lands on ${viewPath(B_GENERAL)}`)
    await settle()
    expect(world.misses).toEqual([])
    expect(notFound.wasSeen()).toBe(false)
  })
})

describe('other pages', () => {
  // Green at red, by design: nothing moves them today. It fails a build that lands from any page.
  it.each(['/', '/mentions', '/search', '/settings'])('%s stays put', async (path) => {
    anOrdinaryDeploy()
    const { user, location, visited } = renderApp(path)
    // Where it is on screen before the switch: the sidebar, which lists A's channels.
    await screen.findByRole('link', { name: 'x-files' })

    await chooseWorkspace(user, 'Home', 'Away')

    // The positive: the switch happened — B's list is in the sidebar and A's is gone.
    expect(await screen.findByRole('link', { name: 'random' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Away' })).toBeInTheDocument()
    await settle()
    expect(location().pathname).toBe(path)
    expect(visited()).toEqual([path])
  })
})

describe('a refused switch', () => {
  // Green at red, by design: it fails a build that moves the address before the sign-out.
  it('signs out from where the user was', async () => {
    anOrdinaryDeploy()
    auth.problem('post', '/api/v1/auth/switch-workspace', 404, {
      title: 'Not found',
      detail: 'No such workspace.',
    })
    const { user, location } = renderApp(viewPath(X_FILES))
    await channelOpened(/x-files/)

    await chooseWorkspace(user, 'Home', 'Away')

    await until(() => location().pathname === '/sign-in', 'sent to sign-in')
    expect((location().state as { from?: string } | null)?.from).toBe(viewPath(X_FILES))
  })

  it('in demo keeps the channel, and the next switch lands', async () => {
    const world = aDemoDeploy({ refuseAwayOnce: true })
    const { user, location, visited } = renderApp('/')
    await until(() => location().pathname === viewPath(A_GENERAL), 'the viewer opened general')
    await screen.findByText('welcome home')
    const before = visited()
    const awayRequests = () =>
      requests().filter(
        (r) =>
          r.url.pathname === '/api/v1/auth/viewer' &&
          (r.body as { workspaceId?: string } | undefined)?.workspaceId === AWAY,
      )

    await chooseWorkspace(user, 'CollabHub', 'Northwind Studio')

    await until(() => awayRequests().length === 1, 'the refused request was made')
    await settle()
    expect(visited()).toEqual(before)
    expect(location().pathname).toBe(viewPath(A_GENERAL))
    expect(heading(/general/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'CollabHub' })).toBeInTheDocument()

    await chooseWorkspace(user, 'CollabHub', 'Northwind Studio')

    await until(() => location().pathname === viewPath(B_GENERAL), `lands on ${viewPath(B_GENERAL)}`)
    expect(await screen.findByText('welcome to Away')).toBeInTheDocument()
    expect(world.misses).toEqual([])
  })
})

describe('any change of workspace counts', () => {
  it('the demo viewer’s switch lands in Northwind’s general', async () => {
    const world = aDemoDeploy()
    const { user, location } = renderApp('/')
    await until(() => location().pathname === viewPath(A_GENERAL), 'the viewer opened general')
    await screen.findByText('welcome home')
    const notFound = watchForText(NOT_FOUND)

    await chooseWorkspace(user, 'CollabHub', 'Northwind Studio')

    await until(() => location().pathname === viewPath(B_GENERAL), `lands on ${viewPath(B_GENERAL)}`)
    expect(await screen.findByText('welcome to Away')).toBeInTheDocument()
    await settle()
    expect(world.misses).toEqual([])
    expect(notFound.wasSeen()).toBe(false)
  })

  it('a renewal that comes back in another workspace lands too', async () => {
    const world = anOrdinaryDeploy()
    const { location } = renderApp(viewPath(X_FILES))
    await channelOpened(/x-files/)
    const notFound = watchForText(NOT_FOUND)
    // Another tab switched; the rotated cookie this tab renews with is Away's.
    auth.refresh(pair(AWAY))

    await act(() => session.restore())

    await until(() => location().pathname === viewPath(B_GENERAL), `lands on ${viewPath(B_GENERAL)}`)
    expect(await screen.findByText('welcome to Away')).toBeInTheDocument()
    await settle()
    expect(world.misses).toEqual([])
    expect(notFound.wasSeen()).toBe(false)
  })

  it('a switch during a renewal lands once, when the switch is adopted', async () => {
    const world = anOrdinaryDeploy()
    const { user, location, visited } = renderApp(viewPath(X_FILES))
    await channelOpened(/x-files/)
    // Installed after the start, so what is held is the renewal's request.
    const gate = deferred()
    let refreshes = 0
    server.use(
      http.post(`${AUTH_URL}/api/v1/auth/refresh`, async () => {
        refreshes += 1
        await gate.promise
        return HttpResponse.json(pair(HOME))
      }),
    )
    act(() => {
      void session.restore()
    })
    await until(() => refreshes === 1, 'the renewal is in flight')

    // The switch waits its turn behind the renewal.
    await chooseWorkspace(user, 'Home', 'Away')
    await settle()
    expect(location().pathname).toBe(viewPath(X_FILES))
    gate.release()

    await until(() => location().pathname === viewPath(B_GENERAL), `lands on ${viewPath(B_GENERAL)}`)
    await settle()
    // The renewal's adopt kept the workspace and so moved nothing: a build that lands on any
    // adopt would have visited A's general first.
    expect(visited()).toEqual([viewPath(X_FILES), viewPath(B_GENERAL)])
    expect(world.misses).toEqual([])
  })
})

describe('two switches in quick succession', () => {
  it('land in the last: empty, then general', async () => {
    const world = anOrdinaryDeploy()
    const { location, visited } = renderApp(viewPath(X_FILES))
    await channelOpened(/x-files/)
    const releaseEmpty = world.holdList(EMPTY)

    await act(() => session.changeWorkspace(EMPTY))
    // The positive for the hold: Empty's list was asked for and is waiting.
    await until(() => world.listReads(EMPTY) > 0, "Empty's list was asked for")
    await act(() => session.changeWorkspace(AWAY))

    await until(() => location().pathname === viewPath(B_GENERAL), `lands on ${viewPath(B_GENERAL)}`)
    releaseEmpty()
    await settle()
    expect(location().pathname).toBe(viewPath(B_GENERAL))
    expect(visited()).not.toContain('/')
    expect(world.misses).toEqual([])
  })

  it('land in the last: general, then empty', async () => {
    const world = anOrdinaryDeploy()
    const { location, visited } = renderApp(viewPath(X_FILES))
    await channelOpened(/x-files/)
    const releaseAway = world.holdList(AWAY)

    await act(() => session.changeWorkspace(AWAY))
    await until(() => world.listReads(AWAY) > 0, "Away's list was asked for")
    await act(() => session.changeWorkspace(EMPTY))

    await until(() => location().pathname === '/', 'lands on /')
    releaseAway()
    await settle()
    expect(location().pathname).toBe('/')
    expect(visited()).not.toContain(viewPath(B_GENERAL))
    expect(world.misses).toEqual([])
  })

  it('away and back before the list loads lands in the first workspace’s general', async () => {
    const world = anOrdinaryDeploy()
    const { location } = renderApp(viewPath(X_FILES))
    await channelOpened(/x-files/)
    const releaseAway = world.holdList(AWAY)

    await act(() => session.changeWorkspace(AWAY))
    await until(() => world.listReads(AWAY) > 0, "Away's list was asked for")
    await act(() => session.changeWorkspace(HOME))

    // Two changes happened under the address: it is left, not simply reopened (decision 9).
    await until(() => location().pathname === viewPath(A_GENERAL), `lands on ${viewPath(A_GENERAL)}`)
    releaseAway()
    await settle()
    expect(location().pathname).toBe(viewPath(A_GENERAL))
    expect(await screen.findByText('welcome home')).toBeInTheDocument()
    expect(world.misses).toEqual([])
  })
})

describe('history and failure', () => {
  it('Back after a landing goes to the page before the channel', async () => {
    anOrdinaryDeploy()
    const { user, location, back } = renderApp('/')
    // A push into the channel, so there is a page before it to go back to.
    await user.click(await screen.findByRole('link', { name: 'x-files' }))
    await channelOpened(/x-files/)
    expect(location().pathname).toBe(viewPath(X_FILES))

    await chooseWorkspace(user, 'Home', 'Away')
    await until(() => location().pathname === viewPath(B_GENERAL), `lands on ${viewPath(B_GENERAL)}`)
    await back()

    // The landing replaced the channel's entry: Back is `/`, not A's `x-files`.
    expect(location().pathname).toBe('/')
  })

  it('a list that fails lands on Pick a channel', async () => {
    const world = anOrdinaryDeploy()
    const { user, location } = renderApp(viewPath(X_FILES))
    await channelOpened(/x-files/)
    world.failList(AWAY)

    await chooseWorkspace(user, 'Home', 'Away')

    await until(() => location().pathname === '/', 'lands on /')
    expect(await screen.findByText('Pick a channel, or create one.')).toBeInTheDocument()
    expect(world.misses).toEqual([])
  })
})
