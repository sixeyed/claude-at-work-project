/**
 * The demo cycle in the real `App` (gh-51 Req 10; plan Task 5, decisions 7, 27, 28, 29, 30): a
 * visitor holding a viewer session polls `GET /auth/config` every 60 s; a *different non-null*
 * `cycleId` drops the whole query cache, takes a bare viewer token, goes to `/` (`#general` of
 * CollabHub) and shows a notice until dismissed.
 *
 * As `App.demo.test.tsx`, each test imports a fresh `App` and with it a fresh session, and a
 * demo deploy is stubbed at the network edge (copied, not imported, from that file).
 *
 * **Clocks.** Only `setInterval` is faked (with its `clearInterval`): TanStack's
 * `refetchInterval` calls the global one when it is set up, so the poll is driven by
 * `advanceTimersByTimeAsync` inside `act`, while the session's timers and the network stay real.
 * The sidebar's own 30 s channel poll is a `refetchInterval` too, so it fires inside every
 * 60 s advance — which is why a test that needs the cache to stand holds the channel list
 * answer: stale data stays on screen under a held refetch, and only a reset clears it. Nothing
 * here uses `vi.waitFor` (it advances the fake clock on every retry) or Testing Library's
 * `waitFor` (its polling interval is the faked `setInterval`); `until` polls on the real
 * clock, and each negative is checked after a positive that proves it could have happened.
 *
 * Expected red, as the app runs today: no poll is ever made and no notice ever appears.
 */

import { act, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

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

const NOTICE = /The demo started again from the beginning\./
const DESIGN_ID = '0199a000-0000-7000-8000-0000000000d1'
const NORTHWIND_ID = 'workspace-northwind'

const PROFILE: Profile = {
  id: 'user-viewer',
  email: 'viewer@demo.invalid',
  displayName: 'Demo viewer',
  avatarAsset: null,
}
const WORKSPACES: Workspace[] = [
  { id: WORKSPACE_ID, name: 'CollabHub', role: 'viewer' },
  { id: NORTHWIND_ID, name: 'Northwind Studio', role: 'viewer' },
]

const random = aChannel({ id: 'channel-random', name: 'random' })
const general = aChannel({ id: 'channel-general', name: 'general' })

function tokenFor(workspaceId: string, roles: string[]): TokenPair {
  const payload = btoa(JSON.stringify({ wsp: workspaceId, roles }))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '')
  return { accessToken: `header.${payload}.signature`, tokenType: 'Bearer', expiresIn: 900 }
}

const viewerPair = (workspaceId: string) => tokenFor(workspaceId, ['viewer'])

/** The workspace a bearer token names, as the services read it. */
function workspaceOf(request: Request): string {
  const token = (request.headers.get('authorization') ?? '').replace('Bearer ', '')
  const payload = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')
  return (JSON.parse(atob(payload)) as { wsp: string }).wsp
}

type Channel = ReturnType<typeof aChannel>

interface DeployOptions {
  cycle?: string | null
  channels?: Channel[]
  /** Channel lists by the workspace the bearer token names, instead of `channels`. */
  byWorkspace?: Record<string, Channel[]>
  /** The workspace the first *bare* viewer request is answered with; later bare ones get CollabHub. */
  firstBare?: string
}

/** A demo deploy, stubbed. What it answers is read on every request, so a test can change it. */
function aDemoDeploy(options: DeployOptions = {}) {
  const state = {
    channels: options.channels ?? [random, general],
    hold: null as Promise<void> | null,
  }
  let bare = 0
  const known = () => [...state.channels, ...Object.values(options.byWorkspace ?? {}).flat()]

  auth.config({ demoMode: true, cycleId: options.cycle ?? null })
  auth.viewer((body) => {
    const first = body.workspaceId === undefined && ++bare === 1 ? options.firstBare : undefined
    return viewerPair(body.workspaceId ?? first ?? WORKSPACE_ID)
  })
  // What an app that still restores a session would ask: refused, so it lands on sign-in.
  auth.problem('post', '/api/v1/auth/refresh', 401, { title: 'Unauthorized' })
  auth.me(PROFILE)
  auth.workspaces(WORKSPACES)
  auth.preferences({})
  auth.members([aWorkspaceMember({ id: PROFILE.id, displayName: 'Demo viewer' })])
  messaging.get('/api/v1/channels', async ({ request }) => {
    if (state.hold) await state.hold
    const items = options.byWorkspace?.[workspaceOf(request)] ?? state.channels
    return { items, nextCursor: null }
  })
  messaging.get('/api/v1/channels/{channel_id}', ({ params }) => {
    const found = known().find((channel) => channel.id === params.channel_id)
    if (!found) throw new Error(`no such stubbed channel: ${params.channel_id}`)
    return found
  })
  messaging.get('/api/v1/channels/{channel_id}/messages', aMessagePage([]))
  messaging.get('/api/v1/channels/{channel_id}/members', { items: [], nextCursor: null })
  canvas.get('/api/v1/documents', aDesignPage([]))

  return {
    setCycle: (cycleId: string | null) => auth.config({ demoMode: true, cycleId }),
    setChannels: (channels: Channel[]) => {
      state.channels = channels
    },
    /** Every channel-list answer waits; the returned function lets them all go. */
    holdChannelList(): () => void {
      let release!: () => void
      state.hold = new Promise<void>((resolve) => {
        release = resolve
      })
      return () => {
        state.hold = null
        release()
      }
    },
  }
}

const hits = (pathname: string) => requests().filter((r) => r.url.pathname === pathname)
const configReads = () => hits('/api/v1/auth/config').length
const channelListReads = () => hits('/api/v1/channels').length
/** Viewer-token requests with no workspace named: `start()`'s, and a restart's. */
const bareViewerRequests = () =>
  hits('/api/v1/auth/viewer').filter((r) => Object.keys((r.body as object | undefined) ?? {}).length === 0)
    .length

// Real time passing: `setTimeout` is not faked here, so these never move the fake clock.
const pause = (ms: number) => new Promise<void>((resolve) => globalThis.setTimeout(resolve, ms))
const settle = () => pause(100)

async function until(check: () => boolean, what: string, ms = 4_000): Promise<void> {
  const deadline = Date.now() + ms
  while (!check()) {
    if (Date.now() > deadline) throw new Error(`never happened: ${what}`)
    await pause(10)
  }
}

const advance = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms))

/** Records whether `text` was ever on screen, so a flash that a final check would miss counts. */
function watchFor(text: string) {
  const present = () => document.body.textContent?.includes(text) ?? false
  let seen = present()
  const observer = new MutationObserver(() => {
    seen ||= present()
  })
  observer.observe(document.body, { childList: true, subtree: true, characterData: true })
  return { wasSeen: () => seen || present(), stop: () => observer.disconnect() }
}

let App: AppModule['App']

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] })
  vi.resetModules()
  const module: AppModule = await import('./App')
  App = module.App
})

afterEach(() => {
  vi.useRealTimers()
})

async function landOn(path: string, route: string) {
  const view = renderWithProviders(<App />, { route })
  await until(() => view.location().pathname === path, `the app lands on ${path}`)
  return view
}

const notice = () => screen.queryByText(NOTICE)

describe('the demo cycle', () => {
  it('the_poll_reads_config_every_60_seconds', async () => {
    aDemoDeploy({ cycle: 'c1' })
    await landOn(`/c/${general.id}`, '/')
    await until(() => !!screen.queryByRole('heading', { name: /general/ }), 'the channel header')
    await settle()
    const before = configReads()

    await advance(59_999)
    await settle()
    expect(configReads()).toBe(before)

    await advance(1)
    await until(() => configReads() === before + 1, 'a config read at 60 000 ms')
    await settle()
    expect(configReads()).toBe(before + 1)
  })

  it('a_new_cycle_drops_the_cache_goes_to_general_and_shows_the_notice', async () => {
    const oldRoom = aChannel({ id: 'channel-old-room', name: 'old-room' })
    const freshRoom = aChannel({ id: 'channel-fresh-room', name: 'fresh-room' })
    const deploy = aDemoDeploy({ cycle: 'c1', channels: [general, random, oldRoom] })
    const { location } = await landOn(`/c/${random.id}`, `/c/${random.id}`)
    await until(() => !!screen.queryByText('old-room'), 'the sidebar lists old-room')
    await settle()
    // Every channel-list answer from here on is held: what the sidebar shows while its list is
    // refetched is the only evidence of whether the cache was dropped.
    const release = deploy.holdChannelList()
    deploy.setChannels([general, random, freshRoom])
    deploy.setCycle('c2')

    await advance(60_000)

    await until(() => bareViewerRequests() === 2, 'a bare viewer token asked for')
    await until(() => !screen.queryByText('old-room'), 'the cached channel list dropped')
    await settle()
    // Without the cache dropped, `Home` reads the cached list and redirects at once, and the
    // sidebar keeps `old-room` while the new list is held.
    expect(location().pathname).toBe('/')
    expect(screen.queryByText('old-room')).not.toBeInTheDocument()
    expect(screen.queryByText('fresh-room')).not.toBeInTheDocument()

    release()
    await until(() => !!screen.queryByText('fresh-room'), 'the new list shown')
    await until(() => location().pathname === `/c/${general.id}`, 'general opened')
    expect(screen.getByRole('status')).toHaveTextContent(NOTICE)
    expect(screen.queryByText('old-room')).not.toBeInTheDocument()
  })

  it('an_unchanged_cycle_keeps_the_cache', async () => {
    const oldRoom = aChannel({ id: 'channel-old-room', name: 'old-room' })
    const deploy = aDemoDeploy({ cycle: 'c1', channels: [general, random, oldRoom] })
    const { location } = await landOn(`/c/${random.id}`, `/c/${random.id}`)
    await until(() => !!screen.queryByText('old-room'), 'the sidebar lists old-room')
    await settle()
    const release = deploy.holdChannelList()
    const polls = configReads()
    const lists = channelListReads()

    await advance(60_000)

    await until(() => configReads() > polls, 'the poll read the config')
    // The positive for the hold: the sidebar's own poll asked for its list and is waiting.
    await until(() => channelListReads() > lists, 'a held channel-list request arrived')
    await settle()
    // Stale data stays under a held refetch; a reset on every poll would have cleared it.
    expect(screen.queryByText('old-room')).toBeInTheDocument()
    expect(location().pathname).toBe(`/c/${random.id}`)
    expect(notice()).not.toBeInTheDocument()
    expect(bareViewerRequests()).toBe(1)
    release()
  })

  it('the_notice_stays_until_dismissed', async () => {
    const deploy = aDemoDeploy({ cycle: 'c1' })
    const { user } = await landOn(`/c/${general.id}`, '/')
    await until(() => !!screen.queryByRole('heading', { name: /general/ }), 'the channel header')
    await settle()
    deploy.setCycle('c2')
    await advance(60_000)
    await until(() => !!notice(), 'the notice')

    const polls = configReads()
    await advance(60_000)
    await until(() => configReads() > polls, 'another poll, still c2')
    await settle()
    expect(notice()).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Dismiss' }))
    await until(() => !notice(), 'the notice dismissed')

    const after = configReads()
    await advance(60_000)
    await until(() => configReads() > after, 'a poll after dismissing')
    await settle()
    expect(notice()).not.toBeInTheDocument()
  })

  it('a_first_load_during_a_reset_records_the_first_cycle_without_a_notice', async () => {
    const deploy = aDemoDeploy({ cycle: null })
    const { location } = await landOn(`/c/${general.id}`, '/')
    await until(() => !!screen.queryByRole('heading', { name: /general/ }), 'the channel header')
    await settle()
    const polls = configReads()
    deploy.setCycle('c1')

    await advance(60_000)

    await until(() => configReads() > polls, 'the poll read c1')
    await settle()
    expect(notice()).not.toBeInTheDocument()
    expect(location().pathname).toBe(`/c/${general.id}`)
    expect(bareViewerRequests()).toBe(1)

    // The positive: the first cycle was recorded, so a different one now is a restart.
    deploy.setCycle('c2')
    await advance(60_000)
    await until(() => !!notice(), 'the notice for c2')
  })

  it('a_null_cycle_changes_nothing', async () => {
    const deploy = aDemoDeploy({ cycle: 'c1' })
    const { location } = await landOn(`/c/${general.id}`, '/')
    await until(() => !!screen.queryByRole('heading', { name: /general/ }), 'the channel header')
    await settle()
    const first = configReads()
    deploy.setCycle(null)

    await advance(60_000)

    await until(() => configReads() > first, 'the poll read null')
    await settle()
    expect(notice()).not.toBeInTheDocument()
    expect(bareViewerRequests()).toBe(1)
    expect(location().pathname).toBe(`/c/${general.id}`)

    // The held cycle survived the null: c1 again is nothing, and c2 is a restart.
    const second = configReads()
    deploy.setCycle('c1')
    await advance(60_000)
    await until(() => configReads() > second, 'the poll read c1 again')
    await settle()
    expect(notice()).not.toBeInTheDocument()
    expect(bareViewerRequests()).toBe(1)

    deploy.setCycle('c2')
    await advance(60_000)
    await until(() => !!notice(), 'the notice for c2')
  })

  it('from_a_design_it_lands_on_general_with_the_notice_not_the_not_found_view', async () => {
    const deploy = aDemoDeploy({ cycle: 'c1' })
    canvas.get(
      '/api/v1/documents/{document_id}',
      aDesign({ id: DESIGN_ID, name: 'Service map', ownerId: PROFILE.id }),
    )
    const { location } = await landOn(`/d/${DESIGN_ID}`, `/d/${DESIGN_ID}`)
    await until(() => !!screen.queryByRole('heading', { name: 'Service map' }), 'the design')
    await settle()
    // The reset deleted it.
    canvas.problem('get', '/api/v1/documents/{document_id}', 404, {
      title: 'Not found',
      detail: 'No such design.',
    })
    const notFound = watchFor("This design doesn't exist")
    deploy.setCycle('c2')

    await advance(60_000)

    await until(() => location().pathname === `/c/${general.id}`, 'general opened')
    await until(() => !!notice(), 'the notice')
    await settle()
    expect(screen.queryByText(/This design doesn't exist/)).not.toBeInTheDocument()
    expect(notFound.wasSeen()).toBe(false)
    notFound.stop()
  })

  it('from_northwind_it_lands_on_collabhubs_general', async () => {
    const northwindGeneral = aChannel({ id: 'channel-nw-general', name: 'general' })
    const deploy = aDemoDeploy({
      cycle: 'c1',
      firstBare: NORTHWIND_ID,
      byWorkspace: { [NORTHWIND_ID]: [northwindGeneral], [WORKSPACE_ID]: [random, general] },
    })
    // The first bare token is Northwind's, so `/` opens Northwind's `general`.
    const { location } = await landOn(`/c/${northwindGeneral.id}`, '/')
    await settle()
    deploy.setCycle('c2')

    await advance(60_000)

    await until(() => location().pathname === `/c/${general.id}`, "CollabHub's general opened")
    await until(() => !!notice(), 'the notice')
  })

  it('demo_off_never_polls', async () => {
    // Passes at red — pins decision 27: an ordinary session never reads the config again.
    // It fails a build that polls in every mode.
    auth.me({ ...PROFILE, displayName: 'Ada Lovelace', email: 'ada@collabhub.example' })
    auth.workspaces(WORKSPACES)
    auth.preferences({})
    messaging.get('/api/v1/channels', { items: [random, general], nextCursor: null })
    messaging.get('/api/v1/mentions/count', { newCount: 0 })
    auth.refresh(tokenFor(WORKSPACE_ID, []))
    renderWithProviders(<App />, { route: '/' })
    await until(
      () => !!screen.queryByText('Pick a channel, or create one.'),
      'the ordinary home page',
    )
    await settle()
    const lists = channelListReads()

    await advance(120_000)

    // The positive: time moved, and the sidebar's own poll proves it.
    await until(() => channelListReads() > lists, 'the sidebar poll ran')
    await settle()
    expect(configReads()).toBe(1)
    expect(notice()).not.toBeInTheDocument()
  })
})
