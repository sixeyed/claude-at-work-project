/**
 * The sidebar's search box: what Enter does, what the box shows per route, and
 * that submitting the same query again refetches it.
 *
 * `SearchBox` is rendered on its own, matching every route (`path: '*'`), with
 * `SearchPage` beside it only where a test needs results. It reads the location
 * itself, so a test moves it between routes by navigating.
 *
 * It also turns the filter syntax (`from:@name`, `in:#channel`, …) into URL
 * parameters (register D52). Names are resolved against the directory and the
 * channel list, which the box reads from the cache the sidebar fills: a name that
 * the cache can't resolve is looked for once more, after one refetch of both,
 * before it is left in the words (decision 29). The tests that pin that replace
 * the default stubs with per-call ones, and count calls from `requests()`.
 */

import type { QueryClient } from '@tanstack/react-query'
import { act, screen, within } from '@testing-library/react'
import { http } from 'msw'
import { useNavigate } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { AUTH_URL, auth, messaging, requests, server } from '../../test/api'
import {
  aChannel,
  aMessage,
  aMessagePage,
  aWorkspaceMember,
  WORKSPACE_ID,
} from '../../test/factories'
import { renderWithProviders } from '../../test/render'
import { channelKeys } from '../channels/useChannels'
import { directoryKeys } from '../channels/useWorkspaceMembers'
import { SearchBox } from './SearchBox'
import { SearchPage } from './SearchPage'

const box = () => screen.getByRole('searchbox', { name: 'Search messages' })

const GRACE = 'user-grace'
const LINUS = 'user-linus'
const GENERAL = aChannel({ id: 'channel-general', name: 'general' })
const LAUNCH = aChannel({ id: 'channel-launch', name: 'launch' })
const DM_WITH_GRACE = aChannel({
  id: 'channel-dm-grace',
  kind: 'dm',
  name: 'dm:user-ada:user-grace',
  dmPartnerId: GRACE,
})
const GRACE_HOPPER = aWorkspaceMember({ id: GRACE, displayName: 'Grace Hopper' })
const LINUS_TORVALDS = aWorkspaceMember({ id: LINUS, displayName: 'Linus' })

function GoTo({ to }: { to: string }) {
  const navigate = useNavigate()
  return <button onClick={() => navigate(to)}>{`go ${to}`}</button>
}

function deferred<T = void>() {
  let release!: (value: T) => void
  const promise = new Promise<T>((resolve) => {
    release = resolve
  })
  return { promise, release }
}

const sleep = (ms: number) => act(() => new Promise<void>((resolve) => setTimeout(resolve, ms)))

const paramsOf = (search: string) => new URLSearchParams(search)

const searchRequests = () => requests().filter((r) => r.url.pathname === '/api/v1/search/messages')
const membersRequests = (workspaceId?: string) =>
  requests().filter((r) =>
    new RegExp(`^/api/v1/workspaces/${workspaceId ?? '[^/]+'}/members$`).test(r.url.pathname),
  )
const channelRequests = () => requests().filter((r) => r.url.pathname === '/api/v1/channels')

/** The box now reads both lookups: an unstubbed request fails the test. */
beforeEach(() => {
  messaging.get('/api/v1/channels', { items: [GENERAL, DM_WITH_GRACE], nextCursor: null })
  auth.members([GRACE_HOPPER])
})

/** Wait until the directory and the channel list are in the cache, as the sidebar leaves them. */
async function cacheHolds(queryClient: QueryClient, workspaceId: string = WORKSPACE_ID) {
  await vi.waitFor(() => {
    expect(queryClient.getQueryData(directoryKeys.members(workspaceId))).toBeDefined()
    expect(queryClient.getQueryData(channelKeys.list(workspaceId))).toBeDefined()
  })
}

describe('SearchBox', () => {
  it.each(['/', '/c/channel-general'])('submits the trimmed text to /search from %s', async (route) => {
    const { user, location } = renderWithProviders(
      <SearchBox accessToken="token" workspaceId={WORKSPACE_ID} />,
      { route, path: '*' },
    )

    await user.type(box(), '  zeppelin  {Enter}')

    expect(location().pathname).toBe('/search')
    expect(new URLSearchParams(location().search).get('q')).toBe('zeppelin')
  })

  it('submits nothing for a blank box, and does once there is text', async () => {
    const { user, location } = renderWithProviders(
      <SearchBox accessToken="token" workspaceId={WORKSPACE_ID} />,
      { route: '/', path: '*' },
    )

    await user.type(box(), '   {Enter}')
    expect(location().pathname).toBe('/')
    expect(location().search).toBe('')

    // The same Enter, with text, is what navigates: the silence above was the
    // blank rule, not a box that never submits.
    await user.clear(box())
    await user.type(box(), 'x{Enter}')
    expect(location().pathname).toBe('/search')
    expect(location().search).toBe('?q=x')
  })

  it('takes at most 200 characters', async () => {
    const { user } = renderWithProviders(
      <SearchBox accessToken="token" workspaceId={WORKSPACE_ID} />,
      { route: '/', path: '*' },
    )

    await user.type(box(), 'a'.repeat(201))

    expect(box()).toHaveValue('a'.repeat(200))
  })

  it('shows the query on /search and nothing elsewhere', async () => {
    const { user } = renderWithProviders(
      <>
        <GoTo to="/c/channel-general?q=zeppelin" />
        <SearchBox accessToken="token" workspaceId={WORKSPACE_ID} />
      </>,
      { route: '/search?q=zeppelin', path: '*' },
    )
    expect(box()).toHaveValue('zeppelin')

    // The destination carries the same `q`: only the route decides what the box shows.
    await user.click(screen.getByRole('button', { name: 'go /c/channel-general?q=zeppelin' }))

    expect(box()).toHaveValue('')
  })

  it('refetches when the same query is submitted again', async () => {
    messaging.get('/api/v1/channels', {
      items: [aChannel({ id: 'channel-general', name: 'general' })],
      nextCursor: null,
    })
    auth.members([aWorkspaceMember({ id: 'user-ada' })])
    messaging.get('/api/v1/search/messages', () =>
      aMessagePage([aMessage({ channelId: 'channel-general', authorId: 'user-ada', body: 'a hit' })]),
    )
    const { user, location } = renderWithProviders(
      <>
        <SearchBox accessToken="token" workspaceId={WORKSPACE_ID} />
        <SearchPage accessToken="token" workspaceId={WORKSPACE_ID} />
      </>,
      { route: '/search?q=x', path: '/search' },
    )
    await screen.findByText('a hit')
    expect(searchRequests()).toHaveLength(1)

    await user.type(box(), '{Enter}')

    await vi.waitFor(() => expect(searchRequests()).toHaveLength(2))
    // The same URL: no second history entry, and the box still says `x`.
    expect(location().search).toBe('?q=x')
    expect(box()).toHaveValue('x')
  })

  it('sits inside a named search landmark', () => {
    renderWithProviders(<SearchBox accessToken="token" workspaceId={WORKSPACE_ID} />, {
      route: '/',
      path: '*',
    })

    const landmark = screen.getByRole('search', { name: 'Search messages' })

    expect(within(landmark).getByRole('searchbox', { name: 'Search messages' })).toBe(box())
  })
})

describe('SearchBox filters', () => {
  const render = (route = '/') =>
    renderWithProviders(<SearchBox accessToken="token" workspaceId={WORKSPACE_ID} />, {
      route,
      path: '*',
    })

  it('turns recognised filters into URL parameters and the rest into q', async () => {
    const { user, location } = render()

    await user.type(box(), 'standup from:@"Grace Hopper" in:#general{Enter}')

    await vi.waitFor(() => expect(location().pathname).toBe('/search'))
    const params = paramsOf(location().search)
    expect(params.get('q')).toBe('standup')
    expect(params.getAll('from')).toEqual([GRACE])
    expect(params.getAll('in')).toEqual([GENERAL.id])
  })

  it('keeps an unknown name in the words beside one it resolves', async () => {
    const { user, location } = render()

    await user.type(box(), 'from:@gracy from:@"Grace Hopper" standup{Enter}')

    await vi.waitFor(() => expect(location().pathname).toBe('/search'))
    const params = paramsOf(location().search)
    expect(params.getAll('from')).toEqual([GRACE])
    expect(params.get('q')).toBe('from:@gracy standup')
  })

  it('submits filters with no words', async () => {
    const { user, location } = render()

    await user.type(box(), 'from:@"Grace Hopper"{Enter}')

    await vi.waitFor(() => expect(location().pathname).toBe('/search'))
    expect(location().search).toBe(`?from=${GRACE}`)
  })

  it('on /search keeps the filters already applied and adds the new ones', async () => {
    const onSearch = render(`/search?q=x&from=${GRACE}`)

    await onSearch.user.clear(box())
    await onSearch.user.type(box(), 'y in:#general{Enter}')

    await vi.waitFor(() => expect(paramsOf(onSearch.location().search).get('q')).toBe('y'))
    expect(paramsOf(onSearch.location().search).getAll('from')).toEqual([GRACE])
    expect(paramsOf(onSearch.location().search).getAll('in')).toEqual([GENERAL.id])
    onSearch.unmount()

    // The positive half: the same text from another route starts fresh.
    const elsewhere = render('/')
    await elsewhere.user.type(box(), 'y in:#general{Enter}')

    await vi.waitFor(() => expect(elsewhere.location().pathname).toBe('/search'))
    expect(paramsOf(elsewhere.location().search).getAll('in')).toEqual([GENERAL.id])
    expect(paramsOf(elsewhere.location().search).has('from')).toBe(false)
  })

  it('a blank box on /search with filters searches the filters alone', async () => {
    const withFilters = render(`/search?q=x&from=${GRACE}`)

    await withFilters.user.clear(box())
    await withFilters.user.type(box(), '{Enter}')

    await vi.waitFor(() => expect(withFilters.location().search).toBe(`?from=${GRACE}`))
    withFilters.unmount()

    // Without filters a blank box is still a blank box: nothing is submitted.
    const without = render('/search?q=x')
    await without.user.clear(box())
    await without.user.type(box(), '{Enter}')
    await sleep(30)
    expect(without.location().search).toBe('?q=x')
  })

  it('resubmitting a filtered search refetches without a new history entry', async () => {
    messaging.get('/api/v1/search/messages', () =>
      aMessagePage([aMessage({ channelId: GENERAL.id, authorId: GRACE, body: 'a hit' })]),
    )
    const route = `/search?q=x&from=${GRACE}`
    const { user, location } = renderWithProviders(
      <>
        <SearchBox accessToken="token" workspaceId={WORKSPACE_ID} />
        <SearchPage accessToken="token" workspaceId={WORKSPACE_ID} />
      </>,
      { route, path: '/search' },
    )
    await screen.findByText('a hit')
    expect(searchRequests()).toHaveLength(1)

    await user.type(box(), '{Enter}')

    await vi.waitFor(() => expect(searchRequests()).toHaveLength(2))
    expect(location().search).toBe(`?q=x&from=${GRACE}`)
    expect(box()).toHaveValue('x')

    // Typing the filter that is already applied is the same search: the same
    // address, so a refetch and no new history entry. A build that compares the
    // words alone (`x from:@"Grace Hopper"` is not `x`) navigates here instead.
    await user.type(box(), ' from:@"Grace Hopper"{Enter}')

    await vi.waitFor(() => expect(searchRequests()).toHaveLength(3))
    expect(location().search).toBe(`?q=x&from=${GRACE}`)
  })
})

describe('SearchBox resolving against a directory or list that is pending or stale', () => {
  it('waits for a directory still loading before it resolves a name', async () => {
    const gate = deferred<void>()
    auth.membersBy((_workspace, call) => (call === 1 ? gate.promise.then(() => [GRACE_HOPPER]) : [GRACE_HOPPER]))
    const { user, location } = renderWithProviders(
      <SearchBox accessToken="token" workspaceId={WORKSPACE_ID} />,
      { route: '/', path: '*' },
    )

    await user.type(box(), 'from:@"Grace Hopper" standup{Enter}')

    // Not yet: an empty cache must not be read as "no such person".
    expect(location().pathname).toBe('/')
    await vi.waitFor(() => expect(membersRequests()).toHaveLength(1))
    await sleep(30)
    expect(location().pathname).toBe('/')

    gate.release()

    await vi.waitFor(() => expect(location().search).toBe(`?q=standup&from=${GRACE}`))
  })

  it('a second Enter during the wait adds one history entry, not two', async () => {
    const gate = deferred<void>()
    auth.membersBy((_workspace, call) => (call === 1 ? gate.promise.then(() => [GRACE_HOPPER]) : [GRACE_HOPPER]))
    function Back() {
      const navigate = useNavigate()
      return <button onClick={() => navigate(-1)}>back</button>
    }
    const { user, location } = renderWithProviders(
      <>
        <Back />
        <SearchBox accessToken="token" workspaceId={WORKSPACE_ID} />
      </>,
      { route: '/', path: '*' },
    )

    await user.type(box(), 'from:@"Grace Hopper" standup{Enter}')
    await user.type(box(), '{Enter}') // joins the same wait: the box was not remounted
    await vi.waitFor(() => expect(membersRequests()).toHaveLength(1))
    gate.release()
    await vi.waitFor(() => expect(location().search).toBe(`?q=standup&from=${GRACE}`))
    await sleep(30)

    // One entry was added, so one Back returns to where the search began.
    await user.click(screen.getByRole('button', { name: 'back' }))
    expect(location().pathname).toBe('/')
  })

  it('refetches once for a name it does not know, and finds someone who joined since', async () => {
    auth.membersBy((_workspace, call) => (call === 1 ? [GRACE_HOPPER] : [GRACE_HOPPER, LINUS_TORVALDS]))
    const { user, location, queryClient } = renderWithProviders(
      <SearchBox accessToken="token" workspaceId={WORKSPACE_ID} />,
      { route: '/', path: '*' },
    )
    await cacheHolds(queryClient)

    // A name the cache holds asks for nothing.
    await user.type(box(), 'from:@"Grace Hopper"{Enter}')
    await vi.waitFor(() => expect(paramsOf(location().search).getAll('from')).toEqual([GRACE]))
    await sleep(30)
    expect(membersRequests()).toHaveLength(1)

    // A newcomer is not in the cache: one refetch finds them.
    await user.type(box(), 'from:@Linus{Enter}')
    await vi.waitFor(() =>
      expect(paramsOf(location().search).getAll('from').sort()).toEqual([GRACE, LINUS]),
    )
    expect(membersRequests()).toHaveLength(2)

    // No one of that name after the refetch either: left in the words, and one refetch only.
    await user.type(box(), 'from:@nobody{Enter}')
    await vi.waitFor(() => expect(paramsOf(location().search).get('q')).toBe('from:@nobody'))
    expect(membersRequests()).toHaveLength(3)
  })

  it('refetches the channel list for a channel created since it loaded', async () => {
    let calls = 0
    messaging.get('/api/v1/channels', () => {
      calls += 1
      return { items: calls === 1 ? [GENERAL] : [GENERAL, LAUNCH], nextCursor: null }
    })
    const { user, location, queryClient } = renderWithProviders(
      <SearchBox accessToken="token" workspaceId={WORKSPACE_ID} />,
      { route: '/', path: '*' },
    )
    await cacheHolds(queryClient)
    expect(channelRequests()).toHaveLength(1)

    await user.type(box(), 'in:#launch{Enter}')

    await vi.waitFor(() => expect(paramsOf(location().search).getAll('in')).toEqual([LAUNCH.id]))
    expect(channelRequests()).toHaveLength(2)
  })

  it('still searches the words when the refetch fails', async () => {
    const { user, location, queryClient } = renderWithProviders(
      <SearchBox accessToken="token" workspaceId={WORKSPACE_ID} />,
      { route: '/', path: '*' },
    )
    await cacheHolds(queryClient)
    let refetches = 0
    server.use(
      http.get(`${AUTH_URL}/api/v1/workspaces/:workspaceId/members`, () => {
        refetches += 1
        return Response.json(
          { status: 500, title: 'Internal Server Error' },
          { status: 500, headers: { 'Content-Type': 'application/problem+json' } },
        )
      }),
    )

    await user.type(box(), 'from:@Linus standup{Enter}')

    await vi.waitFor(() => expect(location().pathname).toBe('/search'))
    expect(refetches).toBe(1)
    expect(paramsOf(location().search).get('q')).toBe('from:@Linus standup')
    expect(paramsOf(location().search).has('from')).toBe(false)
  })

  it('a submit waiting when the workspace changes goes nowhere', async () => {
    const gate = deferred<void>()
    auth.membersBy((workspaceId, call) =>
      workspaceId === 'workspace-a' && call === 1
        ? gate.promise.then(() => [GRACE_HOPPER])
        : [GRACE_HOPPER],
    )
    const view = renderWithProviders(<SearchBox accessToken="token-a" workspaceId="workspace-a" />, {
      route: '/',
      path: '*',
    })

    await view.user.type(box(), 'from:@Linus{Enter}')
    expect(view.location().pathname).toBe('/')
    view.rerender(<SearchBox accessToken="token-b" workspaceId="workspace-b" />)

    gate.release()
    // Anchored on A's directory having been asked for; the short sleep carries the answer.
    await vi.waitFor(() => expect(membersRequests('workspace-a').length).toBeGreaterThan(0))
    await sleep(20)

    expect(view.location().pathname).toBe('/')

    // The positive half: B's box submits, so the silence above was the dropped submit.
    await view.user.clear(box())
    await view.user.type(box(), 'zeppelin{Enter}')
    await vi.waitFor(() => expect(view.location().pathname).toBe('/search'))
    expect(view.location().search).toBe('?q=zeppelin')
  })
})
