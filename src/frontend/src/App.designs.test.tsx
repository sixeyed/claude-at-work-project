/**
 * Designs through the real `App` (issue Req 3, 5, 6, 9 and its Paths table; plan
 * Decisions 19, 20 and Task 4).
 *
 * As in `App.settings.test.tsx`, each test imports a fresh `App`, and with it a fresh
 * session store and chat store; the Auth stubs decide what `restore()` finds. The
 * Canvas stubs read `server`, so a test changes what "the server says" between
 * visits by assigning to it — and answer per workspace, from the `wsp` claim of the
 * token the request carries, so a read made under the wrong token gets the wrong
 * workspace's answer.
 */

import { act, screen, waitFor } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { Profile, TokenPair, Workspace } from './lib/auth/api'
import { auth, canvas, CANVAS_URL, messaging, requests, server as mswServer } from './test/api'
import {
  aChannel,
  aDesign,
  aDesignPage,
  aWorkspaceMember,
  WORKSPACE_ID,
} from './test/factories'
import { setPageAttention } from './test/page'
import { renderWithProviders } from './test/render'

type SessionModule = typeof import('./lib/auth/session')
type AppModule = typeof import('./App')
type Design = ReturnType<typeof aDesign>

const AWAY = '0199a000-0000-7000-8000-0000000000f1'
const A = '0199a000-0000-7000-8000-0000000000a1'
const B = '0199a000-0000-7000-8000-0000000000a2'
const AWAY_DESIGN = '0199a000-0000-7000-8000-0000000000a3'
const ADA = 'user-ada'
const RETURN_KEY = 'collabhub.returnTo'
const VERIFIER_KEY = 'collabhub.pkceVerifier'
const NOT_FOUND = "This design doesn't exist, or you can't see it"

const PROFILE: Profile = {
  id: ADA,
  email: 'ada@collabhub.example',
  displayName: 'Ada Lovelace',
  avatarAsset: null,
}
const WORKSPACES: Workspace[] = [
  { id: WORKSPACE_ID, name: 'Home', role: 'owner' },
  { id: AWAY, name: 'Away', role: 'member' },
]

function tokenFor(workspaceId: string): string {
  const payload = btoa(JSON.stringify({ wsp: workspaceId }))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '')
  return `header.${payload}.signature`
}
const pair = (workspaceId: string): TokenPair => ({
  accessToken: tokenFor(workspaceId),
  tokenType: 'Bearer',
  expiresIn: 900,
})

/** The workspace a request's token is for: the claim the real service reads. */
function workspaceOf(request: Request): string {
  const token = (request.headers.get('authorization') ?? '').replace('Bearer ', '')
  const payload = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')
  return (JSON.parse(atob(payload)) as { wsp: string }).wsp
}

/** The `wsp` claim of a token, as `tokenFor` makes it. */
function workspaceOfToken(token: string): string {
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

type SocketHelpers = typeof import('./test/socket')

let App: AppModule['App']
let session: SessionModule
/** Imported after `App`, so it is the instance the mocked `connectCanvas` records into. */
let sockets: SocketHelpers

/** What Canvas currently holds, read by the stubs on every request. */
const canvasState = {
  /** Each workspace's designs, newest first, as the list serves them. */
  lists: {} as Record<string, Design[]>,
  /** Held reads of one design's detail, by id. */
  holdDetail: {} as Record<string, Promise<unknown> | undefined>,
  /** Detail GETs, as `workspace:id`. */
  detailGets: [] as string[],
}

beforeEach(async () => {
  vi.resetModules()
  window.sessionStorage.clear()
  canvasState.lists = {}
  canvasState.holdDetail = {}
  canvasState.detailGets = []
  ;({ App } = await import('./App'))
  session = await import('./lib/auth/session')
  // Keep the first instance: the mock factory in test/setup.ts is not re-run by resetModules, so
  // the mocked `connectCanvas` stays bound to the `./socket` instance imported first.
  sockets ??= await import('./test/socket')
})

afterEach(() => {
  sockets.resetSockets()
  vi.unstubAllGlobals()
  window.sessionStorage.clear()
})

function aReturningUser() {
  auth.refresh(pair(WORKSPACE_ID))
  auth.me(PROFILE)
  auth.workspaces(WORKSPACES)
  auth.preferences({})
  auth.members([aWorkspaceMember({ id: ADA, displayName: 'Ada Lovelace' })])
  messaging.get('/api/v1/channels', { items: [aChannel({ name: 'general' })], nextCursor: null })
  auth.switchWorkspace(pair(AWAY))
}

function aFirstVisit() {
  auth.problem('post', '/api/v1/auth/refresh', 401, { title: 'Unauthorized' })
}

/** Canvas answers the list per workspace, and each design's detail from the same lists. */
function canvasServes() {
  canvas.get('/api/v1/documents', ({ request }) =>
    aDesignPage(canvasState.lists[workspaceOf(request)] ?? []),
  )
  // A raw handler: the detail answers 404 for a design the token's workspace lacks, and
  // can be held, which the typed stub (a success body only) cannot do.
  mswServer.use(
    http.get(`${CANVAS_URL}/api/v1/documents/:id`, async ({ request, params }) => {
      const id = String(params.id)
      const workspace = workspaceOf(request)
      canvasState.detailGets.push(`${workspace}:${id}`)
      await canvasState.holdDetail[id]
      const found = (canvasState.lists[workspace] ?? []).find((d) => d.id === id)
      if (!found) {
        return HttpResponse.json(
          { status: 404, title: 'Not Found', detail: 'No such design.' },
          { status: 404, headers: { 'Content-Type': 'application/problem+json' } },
        )
      }
      return HttpResponse.json(found)
    }),
  )
}

const detailGetsFor = (id: string) => canvasState.detailGets.filter((g) => g.endsWith(`:${id}`))
const listGets = () =>
  requests().filter((r) => r.method === 'GET' && r.url.pathname === '/api/v1/documents')
const designsLink = () => screen.getByRole('link', { name: 'Designs' })
const rowFor = (id: string) =>
  screen.queryAllByRole('link').find((link) => link.getAttribute('href') === `/d/${id}`)
const settle = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 25)))

describe('reaching Designs from the shell', () => {
  it('Designs sits below Search and above the Channels heading, and opens the list', async () => {
    aReturningUser()
    canvasServes()
    const { user, location } = renderWithProviders(<App />, { route: '/' })
    await screen.findByText('Pick a channel, or create one.')

    // gh-34 Req 1: Mentions, Search, Designs, then the Channels heading.
    const follows = (before: HTMLElement, after: HTMLElement) =>
      Boolean(before.compareDocumentPosition(after) & Node.DOCUMENT_POSITION_FOLLOWING)
    const search = screen.getByRole('link', { name: 'Search' })
    expect(follows(search, designsLink())).toBe(true)
    expect(follows(designsLink(), screen.getByRole('heading', { name: 'Channels' }))).toBe(true)
    // …and not the other way round: the heading is not above Designs.
    expect(follows(screen.getByRole('heading', { name: 'Channels' }), designsLink())).toBe(false)

    await user.click(designsLink())

    expect(await screen.findByRole('heading', { name: 'Designs' })).toBeInTheDocument()
    expect(location().pathname).toBe('/d')
    // Still the shell: Sign out is in the sidebar.
    expect(screen.getByRole('button', { name: 'Sign out' })).toBeInTheDocument()
  })

  it('opens a design from the list inside the shell', async () => {
    aReturningUser()
    canvasState.lists[WORKSPACE_ID] = [aDesign({ id: A, name: 'Homepage', ownerId: ADA })]
    canvasServes()
    const { user, location } = renderWithProviders(<App />, { route: '/d' })

    await user.click(await screen.findByRole('link', { name: /Homepage/ }))

    expect(await screen.findByRole('heading', { name: 'Homepage' })).toBeInTheDocument()
    expect(location().pathname).toBe(`/d/${A}`)
    expect(screen.getByRole('button', { name: 'Sign out' })).toBeInTheDocument()
  })
})

describe('refetching', () => {
  it('the list is refetched on return and shows a design made meanwhile', async () => {
    aReturningUser()
    canvasState.lists[WORKSPACE_ID] = [aDesign({ id: A, name: 'Homepage', ownerId: ADA })]
    canvasServes()
    const { user, location } = renderWithProviders(<App />, { route: '/d' })
    await user.click(await screen.findByRole('link', { name: /Homepage/ }))
    await screen.findByRole('heading', { name: 'Homepage' })
    const before = listGets().length
    // Someone else makes a design while this one is open.
    canvasState.lists[WORKSPACE_ID] = [
      aDesign({ id: B, name: 'Brand new', ownerId: ADA }),
      ...canvasState.lists[WORKSPACE_ID],
    ]

    await user.click(designsLink())

    await waitFor(() => expect(rowFor(B)).toBeDefined())
    expect(location().pathname).toBe('/d')
    expect(listGets()).toHaveLength(before + 1)
    expect(screen.getAllByRole('link').filter((l) => l.getAttribute('href')?.startsWith('/d/'))[0]).toBe(
      rowFor(B),
    )
  })

  it.each([
    ['the list', '/d', 'link'],
    ['the open design', `/d/${A}`, 'heading'],
  ] as const)('%s refetches when the tab becomes visible', async (_, route, role) => {
    aReturningUser()
    canvasState.lists[WORKSPACE_ID] = [aDesign({ id: A, name: 'Homepage', ownerId: ADA })]
    canvasServes()
    renderWithProviders(<App />, { route })
    await screen.findByRole(role, { name: /Homepage/ })
    const listBefore = listGets().length
    const detailBefore = detailGetsFor(A).length

    setPageAttention({ visible: false, focused: false })
    // A rename made meanwhile, by someone else.
    canvasState.lists[WORKSPACE_ID] = [aDesign({ id: A, name: 'Landing', ownerId: ADA })]
    expect(screen.queryByRole(role, { name: /Landing/ })).not.toBeInTheDocument()
    setPageAttention({ visible: true, focused: true })

    expect(await screen.findByRole(role, { name: /Landing/ })).toBeInTheDocument()
    if (route === '/d') expect(listGets().length).toBeGreaterThan(listBefore)
    else expect(detailGetsFor(A).length).toBeGreaterThan(detailBefore)
  })
})

describe('a workspace switch', () => {
  it('on a design goes to the new workspace’s list, never to not-found', async () => {
    aReturningUser()
    canvasState.lists[WORKSPACE_ID] = [aDesign({ id: A, name: 'Homepage', ownerId: ADA })]
    // Away has no design A: a build that fetches it under the new token gets a 404.
    canvasState.lists[AWAY] = [aDesign({ id: AWAY_DESIGN, name: 'Away design', ownerId: ADA })]
    canvasServes()
    const { location } = renderWithProviders(<App />, { route: `/d/${A}` })
    await screen.findByRole('heading', { name: 'Homepage' })
    expect(detailGetsFor(A)).toHaveLength(1)

    await act(() => session.changeWorkspace(AWAY))

    await waitFor(() => expect(location().pathname).toBe('/d'))
    // The anchor: Away's list is showing, so anything the old design could do has happened.
    expect(await screen.findByRole('link', { name: /Away design/ })).toBeInTheDocument()
    expect(screen.queryByText(NOT_FOUND)).not.toBeInTheDocument()
    await settle()
    expect(screen.queryByText(NOT_FOUND)).not.toBeInTheDocument()
    expect(detailGetsFor(A)).toHaveLength(1)
  })

  it('on the list shows nothing from the old workspace', async () => {
    aReturningUser()
    canvasState.lists[WORKSPACE_ID] = [aDesign({ id: A, name: 'Homepage', ownerId: ADA })]
    const away = deferred<Design[]>()
    let awayReads = 0
    canvasServes()
    // Away's list is held; Home's is served as above.
    canvas.get('/api/v1/documents', async ({ request }) => {
      if (workspaceOf(request) === AWAY) {
        awayReads += 1
        return aDesignPage(await away.promise)
      }
      return aDesignPage(canvasState.lists[WORKSPACE_ID])
    })
    renderWithProviders(<App />, { route: '/d' })
    await screen.findByRole('link', { name: /Homepage/ })

    await act(() => session.changeWorkspace(AWAY))
    await waitFor(() => expect(awayReads).toBe(1))

    expect(screen.queryByRole('link', { name: /Homepage/ })).not.toBeInTheDocument()

    await act(async () =>
      away.release([aDesign({ id: AWAY_DESIGN, name: 'Away design', ownerId: ADA })]),
    )

    expect(await screen.findByRole('link', { name: /Away design/ })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /Homepage/ })).not.toBeInTheDocument()
  })
})

describe('the canvas socket', () => {
  /** An open design A, signed in at Home, with the canvas socket connected and joined. */
  async function openDesign() {
    aReturningUser()
    canvasState.lists[WORKSPACE_ID] = [aDesign({ id: A, name: 'Homepage', ownerId: ADA })]
    canvasState.lists[AWAY] = [aDesign({ id: AWAY_DESIGN, name: 'Away design', ownerId: ADA })]
    canvasServes()
    const view = renderWithProviders(<App />, { route: `/d/${A}` })
    await screen.findByRole('heading', { name: 'Homepage' })
    const socket = sockets.latestCanvasSocket()
    socket.onEmit('join_document', () => ({ ok: true, data: { role: 'owner' } }))
    socket.onEmit('sync_step1', () => ({ ok: true }))
    await act(async () => {
      socket.serverConnect()
      await Promise.resolve()
    })
    return { ...view, socket }
  }

  it('opening a design opens one, with the session’s token', async () => {
    const { socket } = await openDesign()

    expect(sockets.openedCanvasSockets()).toHaveLength(1)
    expect(workspaceOfToken(socket.accessToken)).toBe(WORKSPACE_ID)
    expect(socket.closed).toBe(false)
  })

  it('leaving for the list emits leave_document and closes it', async () => {
    const { user, socket, location } = await openDesign()

    await user.click(designsLink())

    expect(location().pathname).toBe('/d')
    // The anchor: the list is showing, so the design view has gone.
    expect(await screen.findByRole('link', { name: /Homepage/ })).toBeInTheDocument()
    expect(socket.emitted.filter((e) => e.event === 'leave_document')).toEqual([
      { event: 'leave_document', args: [A] },
    ])
    expect(socket.closed).toBe(true)
    expect(sockets.openedCanvasSockets()).toHaveLength(1)
  })

  it('a workspace switch closes it and opens none for the new token', async () => {
    const { socket, location } = await openDesign()

    await act(() => session.changeWorkspace(AWAY))

    await waitFor(() => expect(location().pathname).toBe('/d'))
    // The anchor: Away's list is showing, so the old design's effects have all run.
    expect(await screen.findByRole('link', { name: /Away design/ })).toBeInTheDocument()
    await settle()
    expect(socket.closed).toBe(true)
    expect(sockets.openedCanvasSockets()).toHaveLength(1)
  })
})

describe('signing in on the way to a design', () => {
  it('a signed-out deep link to a design is remembered', async () => {
    aFirstVisit()
    const assign = vi.fn()
    vi.stubGlobal('location', { ...window.location, assign })
    const { user, location } = renderWithProviders(<App />, { route: `/d/${A}` })

    await user.click(await screen.findByRole('button', { name: 'Sign in' }))

    await vi.waitFor(() => expect(assign).toHaveBeenCalled())
    expect(location().pathname).toBe('/sign-in')
    expect(window.sessionStorage.getItem(RETURN_KEY)).toBe(`/d/${A}`)
  })

  it('a signed-out deep link returns to the design from the callback', async () => {
    aFirstVisit()
    auth.exchange(pair(WORKSPACE_ID))
    auth.me(PROFILE)
    auth.workspaces(WORKSPACES)
    auth.preferences({})
    auth.members([aWorkspaceMember({ id: ADA, displayName: 'Ada Lovelace' })])
    messaging.get('/api/v1/channels', { items: [], nextCursor: null })
    canvasState.lists[WORKSPACE_ID] = [aDesign({ id: A, name: 'Homepage', ownerId: ADA })]
    canvasServes()
    window.sessionStorage.setItem(VERIFIER_KEY, 'the-verifier')
    window.sessionStorage.setItem(RETURN_KEY, `/d/${A}`)

    const { location } = renderWithProviders(<App />, { route: '/auth/callback?code=the-code' })

    expect(await screen.findByRole('heading', { name: 'Homepage' })).toBeInTheDocument()
    expect(location().pathname).toBe(`/d/${A}`)
    expect(window.sessionStorage.getItem(RETURN_KEY)).toBeNull()
  })
})

describe('a rename and the page that made it', () => {
  it('in flight lands on its own design and nowhere else', async () => {
    aReturningUser()
    canvasState.lists[WORKSPACE_ID] = [
      aDesign({ id: A, name: 'Alpha', ownerId: ADA }),
      aDesign({ id: B, name: 'Bravo', ownerId: ADA }),
    ]
    canvasServes()
    const held = deferred<Design>()
    canvas.patch('/api/v1/documents/{document_id}', () => held.promise)
    const { user, location } = renderWithProviders(<App />, { route: `/d/${A}` })
    await user.click(await screen.findByRole('button', { name: 'Alpha' }))
    const input = await screen.findByRole('textbox', { name: 'Design name' })
    await user.clear(input)
    await user.type(input, 'Renamed{Enter}')
    await waitFor(() => expect(requests().some((r) => r.method === 'PATCH')).toBe(true))

    // Leave for B while the PATCH for A is in flight.
    await user.click(designsLink())
    await waitFor(() => expect(rowFor(B)).toBeDefined())
    await user.click(rowFor(B)!)
    await screen.findByRole('heading', { name: 'Bravo' })
    expect(location().pathname).toBe(`/d/${B}`)

    canvasState.lists[WORKSPACE_ID] = [
      aDesign({ id: A, name: 'Renamed', ownerId: ADA }),
      aDesign({ id: B, name: 'Bravo', ownerId: ADA }),
    ]
    await act(async () => held.release(aDesign({ id: A, name: 'Renamed', ownerId: ADA })))
    await settle()

    // B is untouched, and nothing was reported on it.
    expect(screen.getByRole('heading', { name: 'Bravo' })).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(location().pathname).toBe(`/d/${B}`)

    // Back to A with its read held: the new name is already there, from the cache.
    const hold = deferred()
    canvasState.holdDetail[A] = hold.promise
    await user.click(designsLink())
    await waitFor(() => expect(rowFor(A)).toBeDefined())
    await user.click(rowFor(A)!)

    expect(await screen.findByRole('heading', { name: 'Renamed' })).toBeInTheDocument()
    expect(location().pathname).toBe(`/d/${A}`)
    hold.release()
  })
})
