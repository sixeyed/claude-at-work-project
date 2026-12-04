/**
 * Links through the real `App`.
 *
 * 1. A message link opened signed out (gh-19 *Paths*): sign-in remembers the whole
 *    route — path **and** query — so the reader lands on the message afterwards.
 *    **Green by design.** `App.tsx` already keeps `pathname + search`; this guards it.
 *    The wrong build it fails drops `location.search`, which would send a reply link
 *    back to the channel with neither its thread nor its message.
 * 2. A design link in a message (gh-40 Req 9, D49): clicking it opens the design in place
 *    through `App`'s routes, and one to a design this workspace lacks opens the not-found
 *    view with no name. Arranged as `App.designs.test.tsx` does: a returning user, Canvas
 *    answering per workspace from the token's `wsp` claim, the Mentions page as the place
 *    the link sits.
 */

import { screen } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { Profile, TokenPair, Workspace } from './lib/auth/api'
import { auth, canvas, CANVAS_URL, messaging, server as mswServer } from './test/api'
import {
  aChannel,
  aDesign,
  aDesignPage,
  aMention,
  aMentionPage,
  aWorkspaceMember,
  WORKSPACE_ID,
} from './test/factories'
import { renderWithProviders } from './test/render'

const RETURN_KEY = 'collabhub.returnTo'
const CHANNEL = '0199a000-0000-7000-8000-00000000c001'
const ROOT = '0199a000-0000-7000-8000-000000000b01'
const REPLY = '0199a000-0000-7000-8000-000000000a01'

type AppModule = typeof import('./App')
type SocketHelpers = typeof import('./test/socket')
let App: AppModule['App']
let sockets: SocketHelpers

beforeEach(async () => {
  // A fresh App, and with it a fresh session store: both are module state.
  vi.resetModules()
  ;({ App } = await import('./App'))
  // The first instance, as `App.designs.test.tsx` keeps it: the mocked `connectCanvas` stays
  // bound to the `./socket` module imported first.
  sockets ??= await import('./test/socket')
  window.sessionStorage.clear()
})

afterEach(() => {
  sockets.resetSockets()
  vi.unstubAllGlobals()
})

describe('signing in on the way to a message link', () => {
  it('a signed-out visit to a reply link is remembered with its query', async () => {
    // No session to restore: the refresh answers 401, as for a first visit.
    auth.problem('post', '/api/v1/auth/refresh', 401, { title: 'Unauthorized' })
    const assign = vi.fn()
    vi.stubGlobal('location', { ...window.location, assign })
    const { user, location } = renderWithProviders(<App />, {
      route: `/c/${CHANNEL}?thread=${ROOT}&message=${REPLY}`,
    })

    await user.click(await screen.findByRole('button', { name: 'Sign in' }))

    await vi.waitFor(() => expect(assign).toHaveBeenCalled())
    expect(location().pathname).toBe('/sign-in')
    expect(window.sessionStorage.getItem(RETURN_KEY)).toBe(
      `/c/${CHANNEL}?thread=${ROOT}&message=${REPLY}`,
    )
  })
})

const AWAY = '0199a000-0000-7000-8000-0000000000f1'
const A = '0199a000-0000-7000-8000-0000000000a1'
const ADA = 'user-ada'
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

type Design = ReturnType<typeof aDesign>

/** A returning user in the home workspace, one mention holding `body`, and Canvas per workspace. */
function arrange(body: string, lists: Record<string, Design[]>) {
  auth.refresh(pair(WORKSPACE_ID))
  auth.me(PROFILE)
  auth.workspaces(WORKSPACES)
  auth.preferences({})
  auth.members([aWorkspaceMember({ id: ADA, displayName: 'Ada Lovelace' })])
  messaging.get('/api/v1/channels', {
    items: [aChannel({ id: CHANNEL, name: 'general' })],
    nextCursor: null,
  })
  messaging.get(
    '/api/v1/mentions',
    aMentionPage([aMention({ messageId: REPLY, channelId: CHANNEL, authorId: ADA, body })]),
  )
  messaging.noContent('post', '/api/v1/mentions/{message_id}/seen')
  canvas.get('/api/v1/documents', ({ request }) => aDesignPage(lists[workspaceOf(request)] ?? []))
  // A raw handler: the detail is a 404 for a design the token's workspace lacks.
  mswServer.use(
    http.get(`${CANVAS_URL}/api/v1/documents/:id`, ({ request, params }) => {
      const found = (lists[workspaceOf(request)] ?? []).find((d) => d.id === String(params.id))
      return found
        ? HttpResponse.json(found)
        : HttpResponse.json(
            { status: 404, title: 'Not Found', detail: 'No such design.' },
            { status: 404, headers: { 'Content-Type': 'application/problem+json' } },
          )
    }),
  )
}

describe('a design link in a message', () => {
  it('a design link in a message opens the design in place', async () => {
    const url = `${window.location.origin}/d/${A}`
    arrange(`have a look ${url}`, { [WORKSPACE_ID]: [aDesign({ id: A, name: 'Homepage', ownerId: ADA })] })
    const { user, location } = renderWithProviders(<App />, { route: '/mentions' })

    await user.click(await screen.findByRole('link', { name: url }))

    // Only the router moves the MemoryRouter: a plain `<a>` click in jsdom leaves it where it was.
    expect(await screen.findByRole('heading', { name: 'Homepage' })).toBeInTheDocument()
    expect(location().pathname).toBe(`/d/${A}`)
  })

  it('a link to a design the workspace lacks opens the not-found view, with no name', async () => {
    const url = `${window.location.origin}/d/${A}`
    // The design exists, but in the other workspace: this token's answer is a 404.
    arrange(`secret ${url}`, { [AWAY]: [aDesign({ id: A, name: 'Secret plans', ownerId: ADA })] })
    const { user, location } = renderWithProviders(<App />, { route: '/mentions' })

    await user.click(await screen.findByRole('link', { name: url }))

    expect(await screen.findByText(NOT_FOUND)).toBeInTheDocument()
    expect(location().pathname).toBe(`/d/${A}`)
    expect(document.body).not.toHaveTextContent('Secret plans')
  })
})
