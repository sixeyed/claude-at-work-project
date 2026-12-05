/**
 * The app in demo mode (gh-50 Req 10, 11; plan Task 5, decisions 19, 23, 23a): the journey a
 * visitor takes, through the real `App` — config first, a viewer token instead of a session,
 * `#general`, the banner, and no sign-in page at any point.
 *
 * As `App.test.tsx`, each test imports a fresh `App` and with it a fresh session. Every demo
 * test also stubs `/auth/refresh` as a 401, so an app that still restores a session ends on
 * `/sign-in` and fails an *assertion*, not MSW's unhandled-request error; and each ends by
 * checking that no refresh was ever sent. `Sign in` is watched for the whole test, not only
 * looked for at the end: a page that flashed it and moved on would pass a final check.
 */

import { screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { Profile, TokenPair, Workspace } from './lib/auth/api'
import { auth, canvas, messaging, requests } from './test/api'
import {
  aChannel,
  aDesign,
  aDesignPage,
  aMessagePage,
  aWorkspaceMember,
  WORKSPACE_ID,
} from './test/factories'
import { renderWithProviders } from './test/render'

type AppModule = typeof import('./App')

const BANNER = 'A read-only demo of CollabHub.'
const DESIGN_ID = '0199a000-0000-7000-8000-0000000000d1'

const PROFILE: Profile = {
  id: 'user-viewer',
  email: 'viewer@demo.invalid',
  displayName: 'Demo viewer',
  avatarAsset: null,
}
const WORKSPACES: Workspace[] = [
  { id: WORKSPACE_ID, name: 'CollabHub', role: 'viewer' },
  { id: 'workspace-northwind', name: 'Northwind Studio', role: 'viewer' },
]

const random = aChannel({ id: 'channel-random', name: 'random' })
const general = aChannel({ id: 'channel-general', name: 'general' })

/** A viewer's token: the claims the SPA reads, `roles` among them. */
function viewerPair(workspaceId: string): TokenPair {
  const payload = btoa(JSON.stringify({ wsp: workspaceId, roles: ['viewer'] }))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '')
  return { accessToken: `header.${payload}.signature`, tokenType: 'Bearer', expiresIn: 900 }
}

function aDemoDeploy() {
  auth.config({ demoMode: true, cycleId: null })
  auth.viewer((body) => viewerPair(body.workspaceId ?? WORKSPACE_ID))
  // What an app that still restores a session would ask: refused, so it lands on sign-in.
  auth.problem('post', '/api/v1/auth/refresh', 401, { title: 'Unauthorized' })
  auth.me(PROFILE)
  auth.workspaces(WORKSPACES)
  auth.preferences({})
  auth.members([aWorkspaceMember({ id: PROFILE.id, displayName: 'Demo viewer' })])
  const channels = [random, general]
  messaging.get('/api/v1/channels', { items: channels, nextCursor: null })
  messaging.get('/api/v1/channels/{channel_id}', ({ params }) => {
    const found = channels.find((channel) => channel.id === params.channel_id)
    if (!found) throw new Error(`no such stubbed channel: ${params.channel_id}`)
    return found
  })
  messaging.get('/api/v1/channels/{channel_id}/messages', aMessagePage([]))
  messaging.get('/api/v1/channels/{channel_id}/members', { items: [], nextCursor: null })
  canvas.get('/api/v1/documents', aDesignPage([]))
}

/** Records whether a `Sign in` button was ever on screen. Call `.stop()` when done. */
function watchForSignIn() {
  const present = () =>
    [...document.querySelectorAll('button')].some((b) => b.textContent?.trim() === 'Sign in')
  let seen = present()
  const observer = new MutationObserver(() => {
    seen ||= present()
  })
  observer.observe(document.body, { childList: true, subtree: true, characterData: true })
  return {
    wasSeen: () => seen || present(),
    stop: () => observer.disconnect(),
  }
}

const refreshes = () => requests().filter((r) => r.url.pathname === '/api/v1/auth/refresh')

let App: AppModule['App']

beforeEach(async () => {
  vi.resetModules()
  const module: AppModule = await import('./App')
  App = module.App
})

async function landOn(path: string, route: string) {
  const watch = watchForSignIn()
  const view = renderWithProviders(<App />, { route })
  await vi.waitFor(() => expect(view.location().pathname).toBe(path))
  return { ...view, watch }
}

describe('the app in demo mode', () => {
  it('a first load of root lands in general', async () => {
    aDemoDeploy()

    const { watch } = await landOn(`/c/${general.id}`, '/')

    expect(await screen.findByRole('heading', { name: /general/ })).toBeInTheDocument()
    expect(watch.wasSeen()).toBe(false)
    expect(screen.queryByRole('button', { name: 'Sign in' })).not.toBeInTheDocument()
    expect(refreshes()).toHaveLength(0)
    watch.stop()
  })

  it('sign-in typed in demo mode sends to root', async () => {
    aDemoDeploy()

    const { watch } = await landOn(`/c/${general.id}`, '/sign-in')

    expect(watch.wasSeen()).toBe(false)
    expect(refreshes()).toHaveLength(0)
    watch.stop()
  })

  it('a channel deep link opens that channel', async () => {
    aDemoDeploy()

    const { location, watch } = await landOn(`/c/${random.id}`, `/c/${random.id}`)

    expect(await screen.findByRole('heading', { name: /random/ })).toBeInTheDocument()
    expect(location().pathname).toBe(`/c/${random.id}`)
    expect(watch.wasSeen()).toBe(false)
    expect(refreshes()).toHaveLength(0)
    watch.stop()
  })

  it('a private channel deep link is the not-found view', async () => {
    aDemoDeploy()
    messaging.problem('get', '/api/v1/channels/{channel_id}', 404, {
      title: 'Not found',
      detail: 'No such channel.',
    })

    const { location, watch } = await landOn('/c/channel-leads', '/c/channel-leads')

    expect(await screen.findByRole('alert')).toHaveTextContent('No such channel.')
    expect(location().pathname).toBe('/c/channel-leads')
    expect(watch.wasSeen()).toBe(false)
    expect(refreshes()).toHaveLength(0)
    watch.stop()
  })

  it('a design deep link opens the design', async () => {
    aDemoDeploy()
    canvas.get(
      '/api/v1/documents/{document_id}',
      aDesign({ id: DESIGN_ID, name: 'Service map', ownerId: PROFILE.id }),
    )

    const { watch } = await landOn(`/d/${DESIGN_ID}`, `/d/${DESIGN_ID}`)

    expect(await screen.findByRole('heading', { name: 'Service map' })).toBeInTheDocument()
    expect(watch.wasSeen()).toBe(false)
    expect(refreshes()).toHaveLength(0)
    watch.stop()
  })

  it.each([
    ['a channel', `/c/${general.id}`],
    ['the designs page', '/d'],
    ['search', '/search'],
  ])('the banner is on every screen: %s', async (_name, route) => {
    aDemoDeploy()

    const { watch } = await landOn(route, route)

    expect(await screen.findByText(BANNER)).toBeInTheDocument()
    expect(watch.wasSeen()).toBe(false)
    watch.stop()
  })

  it.each(['/settings', '/mentions'])('%s sends to root', async (route) => {
    aDemoDeploy()

    const { location, watch } = await landOn(`/c/${general.id}`, route)

    expect(location().pathname).not.toBe(route)
    expect(screen.queryByRole('link', { name: /^Mentions/ })).not.toBeInTheDocument()
    expect(watch.wasSeen()).toBe(false)
    expect(refreshes()).toHaveLength(0)
    watch.stop()
  })

  it('callback in demo mode sends to root', async () => {
    // Decision 23a: a code-less callback must not sign the viewer out, nor show sign-in.
    aDemoDeploy()

    const { watch } = await landOn(`/c/${general.id}`, '/auth/callback')

    // Still the viewer's session: the banner is up and there is no composer.
    expect(await screen.findByText(BANNER)).toBeInTheDocument()
    expect(await screen.findByRole('heading', { name: /general/ })).toBeInTheDocument()
    expect(screen.queryByRole('textbox', { name: 'Message #general' })).not.toBeInTheDocument()
    expect(watch.wasSeen()).toBe(false)
    expect(refreshes()).toHaveLength(0)
    watch.stop()
  })

  it('demo off: root is Pick a channel, and there is no banner', async () => {
    // The positive: everything above is what demo mode changes. The default config says off.
    auth.me({ ...PROFILE, displayName: 'Ada Lovelace', email: 'ada@collabhub.example' })
    auth.workspaces(WORKSPACES)
    auth.preferences({})
    messaging.get('/api/v1/channels', { items: [random, general], nextCursor: null })
    // A refresh token here is an ordinary session's: its token carries no `viewer` role.
    auth.refresh({
      accessToken: `header.${btoa(JSON.stringify({ wsp: WORKSPACE_ID }))
        .replace(/\+/g, '-')
        .replace(/\//g, '_')
        .replace(/=+$/, '')}.signature`,
      tokenType: 'Bearer',
      expiresIn: 900,
    })

    const { location } = renderWithProviders(<App />, { route: '/' })

    expect(await screen.findByText('Pick a channel, or create one.')).toBeInTheDocument()
    expect(location().pathname).toBe('/')
    expect(screen.queryByText(BANNER)).not.toBeInTheDocument()
    expect(requests().filter((r) => r.url.pathname === '/api/v1/auth/viewer')).toHaveLength(0)
  })
})
