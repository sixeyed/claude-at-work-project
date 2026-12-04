/**
 * The results page at `/search?q=…`, through the boundary a user meets.
 *
 * `searchMessages`, `useSearch`, `useChannelNames` and `SearchResult` are not
 * imported here: each has its behaviour pinned below, by what the page shows and
 * which requests it makes. Real time throughout — fake timers would stall
 * TanStack's notifications, which are scheduled with `setTimeout`.
 *
 * A search request is answered by a stub that records the `Authorization` header
 * it saw and can be held back with a gate, so a test can look at the screen
 * between the request and its answer.
 */

import { onlineManager, type QueryClient } from '@tanstack/react-query'
import { act, screen, within } from '@testing-library/react'
import { http } from 'msw'
import { afterEach, describe, expect, it, vi } from 'vitest'

import type { Message } from '../../lib/api/messaging'
import { auth, MESSAGING_URL, messaging, requests, server } from '../../test/api'
import {
  aChannel,
  aMessage,
  aMessagePage,
  aWorkspaceMember,
  WORKSPACE_ID,
} from '../../test/factories'
import { setPageAttention } from '../../test/page'
import { createTestQueryClient, renderWithProviders } from '../../test/render'
import { SearchPage } from './SearchPage'

const ADA = 'user-ada'
const GENERAL = aChannel({ id: 'channel-general', name: 'general' })
const SEARCH = '/api/v1/search/messages'

const hit = (body: string, overrides: Partial<Message> = {}) =>
  aMessage({ channelId: GENERAL.id, authorId: ADA, body, ...overrides })

function deferred() {
  let release!: () => void
  const promise = new Promise<void>((resolve) => {
    release = resolve
  })
  return { promise, release }
}

const sleep = (ms: number) => act(() => new Promise<void>((resolve) => setTimeout(resolve, ms)))

const searchRequests = () => requests().filter((r) => r.url.pathname === SEARCH)
const detailRequests = (channelId: string) =>
  requests().filter((r) => r.url.pathname === `/api/v1/channels/${channelId}`)

/** The channel list, and a directory that knows Ada — the page's two side lookups. */
function stubSideLookups(channels = [GENERAL]) {
  messaging.get('/api/v1/channels', { items: channels, nextCursor: null })
  auth.members([aWorkspaceMember({ id: ADA, displayName: 'Ada Lovelace' })])
}

interface RenderOptions {
  route?: string
  queryClient?: QueryClient
}

function renderPage({ route = '/search?q=zeppelin', queryClient }: RenderOptions = {}) {
  return renderWithProviders(<SearchPage accessToken="token" workspaceId={WORKSPACE_ID} />, {
    route,
    path: '/search',
    queryClient,
  })
}

const rows = async () => within(await screen.findByRole('list', { name: 'Search results' })).getAllByRole('listitem')

afterEach(() => {
  onlineManager.setOnline(true)
})

describe('SearchPage', () => {
  it('lists results in the order served, newest first', async () => {
    stubSideLookups()
    const newer = hit('the newer hit', { createdAt: '2026-09-16T09:00:00Z' })
    const older = hit('the older hit', { createdAt: '2026-09-15T09:00:00Z' })
    messaging.get(SEARCH, aMessagePage([newer, older]))
    renderPage()

    const items = await rows()

    expect(items).toHaveLength(2)
    expect(items[0]).toHaveTextContent('the newer hit')
    expect(items[1]).toHaveTextContent('the older hit')
  })

  it('shows channel, author, date and time, and the body as plain text', async () => {
    stubSideLookups()
    const message = hit('<b>bold</b> words', { createdAt: '2026-09-15T09:30:00Z' })
    messaging.get(SEARCH, aMessagePage([message]))
    renderPage()

    const [row] = await rows()

    expect(within(row).getByText('#general')).toBeInTheDocument()
    expect(await within(row).findByText('Ada Lovelace')).toBeInTheDocument()
    const time = row.querySelector('time')
    expect(time).toHaveAttribute('datetime', '2026-09-15T09:30:00Z')
    expect(time).toHaveTextContent(/2026/)
    // Markup in a body is text: shown literally, with no element made from it.
    expect(within(row).getByText('<b>bold</b> words')).toBeInTheDocument()
    expect(row.querySelector('b')).toBeNull()
    expect(row.querySelector('mark')).toBeNull()
  })

  it('names a result in a direct message after the other person, with no #', async () => {
    const GRACE = 'user-grace'
    const dm = aChannel({
      id: 'channel-dm',
      kind: 'dm',
      name: `dm:${ADA}:${GRACE}`,
      dmPartnerId: GRACE,
    })
    messaging.get('/api/v1/channels', { items: [GENERAL, dm], nextCursor: null })
    auth.members([
      aWorkspaceMember({ id: ADA, displayName: 'Ada Lovelace' }),
      aWorkspaceMember({ id: GRACE, displayName: 'Grace Hopper' }),
    ])
    messaging.get(
      SEARCH,
      aMessagePage([
        hit('the launch date is the 14th', { channelId: dm.id }),
        hit('launch notes in the open'),
      ]),
    )
    renderPage({ route: '/search?q=launch' })

    const [inDm, inChannel] = await rows()

    expect(await within(inDm).findByText('Grace Hopper')).toBeInTheDocument()
    expect(within(inDm).queryByText(/#/)).not.toBeInTheDocument()
    expect(within(inDm).queryByText(/dm:/)).not.toBeInTheDocument()
    // A channel's result is as it was, so "no #" is the DM rule and not a change to all.
    expect(within(inChannel).getByText('#general')).toBeInTheDocument()
  })

  it('marks an edited result, and only that one', async () => {
    stubSideLookups()
    messaging.get(
      SEARCH,
      aMessagePage([hit('untouched'), hit('reworded', { editedAt: '2026-09-15T10:00:00Z' })]),
    )
    renderPage()

    const [first, second] = await rows()

    expect(within(second).getByText('(edited)')).toBeInTheDocument()
    expect(within(first).queryByText('(edited)')).not.toBeInTheDocument()
    expect(screen.getAllByText('(edited)')).toHaveLength(1)
  })

  it('names a channel outside the list from its detail, fetched once', async () => {
    stubSideLookups()
    const design = aChannel({ id: 'channel-design', name: 'design' })
    const gate = deferred()
    messaging.get('/api/v1/channels/{channel_id}', async () => {
      await gate.promise
      return design
    })
    messaging.get(
      SEARCH,
      aMessagePage([hit('one', { channelId: design.id }), hit('two', { channelId: design.id })]),
    )
    renderPage()

    await rows()
    await vi.waitFor(() => expect(detailRequests(design.id)).toHaveLength(1))
    // Held: both rows wait on the one fetch behind a placeholder.
    expect(screen.getAllByText('#…')).toHaveLength(2)

    gate.release()

    await vi.waitFor(() => expect(screen.getAllByText('#design')).toHaveLength(2))
    expect(detailRequests(design.id)).toHaveLength(1)
  })

  it('leaves the row as it is when the channel’s detail is a 404', async () => {
    stubSideLookups()
    messaging.problem('get', '/api/v1/channels/{channel_id}', 404, {
      title: 'Not Found',
      detail: 'Channel not found.',
    })
    messaging.get(
      SEARCH,
      aMessagePage([hit('in the list'), hit('out of reach', { channelId: 'channel-gone' })]),
    )
    renderPage()

    const [inList, outside] = await rows()
    await vi.waitFor(() => expect(detailRequests('channel-gone')).toHaveLength(1))
    await sleep(50)

    expect(within(outside).getByText('#…')).toBeInTheDocument()
    expect(within(inList).getByText('#general')).toBeInTheDocument()
  })

  it('does not fetch a detail for a channel in the list', async () => {
    stubSideLookups()
    // Stubbed, so a build that asks anyway is recorded rather than refused.
    messaging.get('/api/v1/channels/{channel_id}', GENERAL)
    messaging.get(SEARCH, aMessagePage([hit('in the list')]))
    renderPage()

    const [row] = await rows()
    await vi.waitFor(() => expect(within(row).getByText('#general')).toBeInTheDocument())
    await sleep(50)

    expect(detailRequests(GENERAL.id)).toHaveLength(0)
  })

  it('loads more after a short page until nextCursor is null', async () => {
    stubSideLookups()
    messaging.get(SEARCH, ({ request }) =>
      new URL(request.url).searchParams.get('cursor') === 'c2'
        ? aMessagePage([hit('page two')])
        : aMessagePage([hit('page one')], 'c2'),
    )
    const { user } = renderPage()
    await screen.findByText('page one')

    // One item on a page, and a cursor: the list is not at its end.
    await user.click(screen.getByRole('button', { name: 'Load more' }))

    await screen.findByText('page two')
    expect(searchRequests().map((r) => r.url.searchParams.get('cursor'))).toEqual([null, 'c2'])
    const items = await rows()
    expect(items[0]).toHaveTextContent('page one')
    expect(items[1]).toHaveTextContent('page two')
    expect(screen.queryByRole('button', { name: 'Load more' })).not.toBeInTheDocument()
  })

  it('says nothing matches, with no caveat', async () => {
    stubSideLookups()
    messaging.get(SEARCH, aMessagePage([]))
    renderPage()

    const status = await screen.findByRole('status')

    expect(status.textContent).toBe('No messages match "zeppelin".')
    expect(screen.queryByRole('button', { name: 'Load more' })).not.toBeInTheDocument()
  })

  it('says search is unavailable on a 503, and Retry fetches again', async () => {
    stubSideLookups()
    messaging.problem('get', SEARCH, 503, { title: 'Service Unavailable', detail: 'Search is unavailable.' })
    const { user } = renderPage()

    expect(await screen.findByRole('alert')).toHaveTextContent('Search is unavailable.')
    const retry = screen.getByRole('button', { name: 'Retry' })
    messaging.get(SEARCH, aMessagePage([hit('back again')]))

    await user.click(retry)

    await screen.findByText('back again')
    expect(searchRequests()).toHaveLength(2)
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('keeps the list and offers Load more again when a later page fails', async () => {
    stubSideLookups()
    messaging.get(SEARCH, aMessagePage([hit('page one')], 'c2'))
    // Layered over the stub: only the second page fails, the rest falls through.
    server.use(
      http.get(`${MESSAGING_URL}${SEARCH}`, ({ request }) =>
        new URL(request.url).searchParams.get('cursor') === 'c2'
          ? Response.json(
              { status: 503, title: 'Service Unavailable', detail: 'Search is unavailable.' },
              { status: 503, headers: { 'Content-Type': 'application/problem+json' } },
            )
          : undefined,
      ),
    )
    const { user } = renderPage()
    await screen.findByText('page one')

    await user.click(screen.getByRole('button', { name: 'Load more' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Search is unavailable.')
    expect(screen.getByText('page one')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Load more' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Retry' })).not.toBeInTheDocument()
  })

  it('shows the cached list at once on return, then refetches', async () => {
    stubSideLookups()
    const gate = deferred()
    let calls = 0
    messaging.get(SEARCH, async () => {
      calls += 1
      if (calls === 1) return aMessagePage([hit('the old list')])
      await gate.promise
      return aMessagePage([hit('the new list')])
    })
    const queryClient = createTestQueryClient()
    const first = renderPage({ queryClient })
    await screen.findByText('the old list')
    first.unmount()

    renderPage({ queryClient })

    // Synchronously: the cached rows are on screen before the refetch answers.
    expect(screen.getByText('the old list')).toBeInTheDocument()
    await vi.waitFor(() => expect(searchRequests()).toHaveLength(2))
    expect(screen.getByText('the old list')).toBeInTheDocument()

    gate.release()

    await screen.findByText('the new list')
    expect(screen.queryByText('the old list')).not.toBeInTheDocument()
  })

  it('does not update a list on screen on focus or reconnect', async () => {
    stubSideLookups()
    messaging.get(SEARCH, aMessagePage([hit('a result')]))
    const queryClient = createTestQueryClient()
    const first = renderPage({ queryClient })
    await screen.findByText('a result')
    expect(searchRequests()).toHaveLength(1)

    // The tab is hidden and comes back, and the window is refocused…
    act(() => setPageAttention({ visible: false, focused: false }))
    act(() => setPageAttention({ visible: true, focused: true }))
    // … and the network drops and returns.
    act(() => onlineManager.setOnline(false))
    act(() => onlineManager.setOnline(true))
    await sleep(100)

    expect(searchRequests()).toHaveLength(1)

    // The positive half: a return to the page *does* refetch, so the count above
    // would have moved had focus or reconnect been refetching.
    first.unmount()
    renderPage({ queryClient })
    await vi.waitFor(() => expect(searchRequests()).toHaveLength(2))
  })

  it('searches the new workspace on a switch and shows nothing from the old one', async () => {
    stubSideLookups()
    const gate = deferred()
    const seen: Array<string | null> = []
    messaging.get(SEARCH, async ({ request }) => {
      const authorization = request.headers.get('authorization')
      seen.push(authorization)
      if (authorization === 'Bearer token-b') {
        await gate.promise
        return aMessagePage([hit('workspace B result')])
      }
      return aMessagePage([hit('workspace A result')])
    })
    const view = renderWithProviders(
      <SearchPage accessToken="token-a" workspaceId="workspace-a" />,
      { route: '/search?q=zeppelin', path: '/search' },
    )
    await screen.findByText('workspace A result')

    view.rerender(<SearchPage accessToken="token-b" workspaceId="workspace-b" />)

    expect(screen.queryByText('workspace A result')).not.toBeInTheDocument()
    await vi.waitFor(() => expect(seen).toEqual(['Bearer token-a', 'Bearer token-b']))

    gate.release()

    expect(await screen.findByText('workspace B result')).toBeInTheDocument()
    expect(screen.queryByText('workspace A result')).not.toBeInTheDocument()
  })

  it('fetches nothing for a blank query', async () => {
    stubSideLookups()
    renderPage({ route: '/search?q=%20%20' })

    expect(await screen.findByText('Type in the search box to find messages.')).toBeInTheDocument()
    await sleep(50)

    expect(searchRequests()).toHaveLength(0)
  })

  it('links each result to its message in its channel', async () => {
    stubSideLookups()
    const message = hit('find me')
    messaging.get(SEARCH, aMessagePage([message]))
    const { user, location } = renderPage()
    await screen.findByText('find me')

    // The message's link is the row's meta line (gh-40 decision 14), named by the channel.
    const link = within((await rows())[0]).getByRole('link', { name: /#general/ })

    expect(link).toHaveAttribute('href', `/c/${GENERAL.id}?message=${message.id}`)

    await user.click(link)

    expect(location().pathname).toBe(`/c/${GENERAL.id}`)
    expect(location().search).toBe(`?message=${message.id}`)
  })
})

/*
 * A URL in a result (gh-40 Req 10): its own link, opening its own target, and the row's
 * message opens from anywhere else on the row. The markup never nests one anchor in another.
 */
describe('SearchPage — URLs in a result', () => {
  const DESIGN = '0199a000-0000-7000-8000-0000000000d1'
  const designUrl = () => `${window.location.origin}/d/${DESIGN}`
  const OTHER_URL = 'https://example.com'

  async function renderWithUrls() {
    stubSideLookups()
    const message = hit(`see ${designUrl()} and ${OTHER_URL}`)
    messaging.get(SEARCH, aMessagePage([message]))
    const view = renderPage()
    return { ...view, message, row: (await rows())[0] }
  }

  it('a URL in a result is its own link, never inside another', async () => {
    const { row, message } = await renderWithUrls()

    within(row).getByRole('link', { name: designUrl() })
    within(row).getByRole('link', { name: OTHER_URL })
    expect(within(row).getByRole('link', { name: /#general/ })).toHaveAttribute(
      'href',
      `/c/${GENERAL.id}?message=${message.id}`,
    )
    expect(within(row).getAllByRole('link')).toHaveLength(3)
    expect(row.querySelectorAll('a a')).toHaveLength(0)
  })

  it('clicking a URL in a result opens the URL, not the message', async () => {
    const { user, location, row } = await renderWithUrls()
    const external = within(row).getByRole('link', { name: OTHER_URL })
    const internal = within(row).getByRole('link', { name: designUrl() })
    // A new tab is not jsdom's to open: keep the browser's own follow-through out of the test.
    const stop = (event: Event) => event.preventDefault()
    document.addEventListener('click', stop)

    await user.click(external)
    document.removeEventListener('click', stop)

    // The other origin leaves the app where it was, and does not open the row's message either.
    expect(location().pathname).toBe('/search')

    await user.click(internal)

    expect(location().pathname).toBe(`/d/${DESIGN}`)
  })

  it('clicking elsewhere on a result opens the message', async () => {
    const { user, location, row, message } = await renderWithUrls()
    // The text is not in either URL link — the click below is on the row, not on a link.
    const words = within(row).getByText(/^see/)
    expect(within(row).getByRole('link', { name: designUrl() })).not.toContainElement(words)

    await user.click(words)

    expect(location().pathname).toBe(`/c/${GENERAL.id}`)
    expect(location().search).toBe(`?message=${message.id}`)
  })
})

/*
 * Filters (register D52): `from`, `in`, `after` and `before` come from the URL, as a
 * reload or a shared link would bring them. Each shows as a chip, goes to the server
 * as the request's own query parameters, and is dropped when the workspace changes.
 */

const GRACE = 'user-grace'
const DM_WITH_GRACE = aChannel({
  id: 'channel-dm-grace',
  kind: 'dm',
  name: `dm:${ADA}:${GRACE}`,
  dmPartnerId: GRACE,
})
/** Noon UTC, so the chip's date reads 2026-11-01 in every zone a dev machine is in. */
const NOON = '2026-11-01T12:00:00.000Z'

/** The directory knows Ada and Grace Hopper; the list holds `general` and a DM with Grace. */
function stubFilterLookups() {
  messaging.get('/api/v1/channels', { items: [GENERAL, DM_WITH_GRACE], nextCursor: null })
  auth.members([
    aWorkspaceMember({ id: ADA, displayName: 'Ada Lovelace' }),
    aWorkspaceMember({ id: GRACE, displayName: 'Grace Hopper' }),
  ])
}

const chips = async () => within(await screen.findByRole('list', { name: 'Search filters' }))

describe('SearchPage filters', () => {
  it('searches with the URL’s filters and shows each as a chip, as a reload or shared link would', async () => {
    stubFilterLookups()
    messaging.get(SEARCH, aMessagePage([hit('standup notes')]))
    const route = `/search?q=standup&from=${GRACE}&in=${GENERAL.id}&after=${encodeURIComponent(NOON)}`
    const first = renderPage({ route })

    await screen.findByText('standup notes')

    const { searchParams } = searchRequests()[0].url
    expect(searchParams.get('q')).toBe('standup')
    expect(searchParams.getAll('from')).toEqual([GRACE])
    expect(searchParams.getAll('in')).toEqual([GENERAL.id])
    expect(searchParams.get('after')).toBe(NOON)
    const list = await chips()
    expect(list.getByText('from: Grace Hopper')).toBeInTheDocument()
    expect(list.getByText('in: #general')).toBeInTheDocument()
    expect(list.getByText('after: 2026-11-01')).toBeInTheDocument()
    first.unmount()

    // A direct message is named after the other person, with no #.
    renderPage({ route: `/search?q=standup&in=${DM_WITH_GRACE.id}` })

    const second = await chips()
    expect(await second.findByText('in: Grace Hopper')).toBeInTheDocument()
    expect(second.queryByText(/#/)).not.toBeInTheDocument()
  })

  // A hand-edited link, or a raw `+` in an offset that arrives as a space (doc 02 §3.1.6): the
  // chip must not throw while rendering, and the server's 400 must reach the page.
  it.each(['soon', '2026-11-01T00:00:00 01:00'])(
    'renders the page, and the server’s 400, for an after the SPA did not write: %s',
    async (after) => {
      stubFilterLookups()
      messaging.problem('get', SEARCH, 400, {
        title: 'Bad Request',
        detail: 'Use an ISO 8601 timestamp with an offset.',
      })
      renderPage({ route: `/search?q=x&after=${encodeURIComponent(after)}` })

      expect(await screen.findByText('Use an ISO 8601 timestamp with an offset.')).toBeInTheDocument()
      expect(searchRequests()[0].url.searchParams.get('after')).toBe(after)
    },
  )

  it('searches with filters and no words', async () => {
    stubFilterLookups()
    messaging.get(SEARCH, aMessagePage([hit('something grace said')]))
    renderPage({ route: `/search?from=${GRACE}` })

    expect(await screen.findByText('something grace said')).toBeInTheDocument()

    expect(searchRequests()).toHaveLength(1)
    expect(searchRequests()[0].url.searchParams.has('q')).toBe(false)
    expect(searchRequests()[0].url.searchParams.getAll('from')).toEqual([GRACE])
  })

  it('says no messages match these filters when there are no words', async () => {
    stubFilterLookups()
    messaging.get(SEARCH, aMessagePage([]))
    const first = renderPage({ route: `/search?from=${GRACE}` })

    expect((await screen.findByRole('status')).textContent).toBe(
      'No messages match these filters.',
    )
    first.unmount()

    // With words the text is the one it always was, filters or not.
    renderPage({ route: `/search?q=zeppelin&from=${GRACE}` })

    expect((await screen.findByRole('status')).textContent).toBe('No messages match "zeppelin".')
  })

  it('names an id the directory does not know Unknown person', async () => {
    stubFilterLookups()
    messaging.get(SEARCH, aMessagePage([hit('a hit')]))
    renderPage({ route: `/search?q=a&from=${GRACE}&from=user-stranger` })

    const list = await chips()

    expect(list.getByText('from: Grace Hopper')).toBeInTheDocument()
    expect(await list.findByText('from: Unknown person')).toBeInTheDocument()
  })

  it('shows a placeholder chip and an empty page for an in channel the reader cannot see', async () => {
    stubFilterLookups()
    messaging.problem('get', '/api/v1/channels/{channel_id}', 404, {
      title: 'Not Found',
      detail: 'Channel not found.',
    })
    messaging.get(SEARCH, aMessagePage([]))
    renderPage({ route: '/search?in=channel-secret' })

    const list = await chips()

    expect(await list.findByText('in: #…')).toBeInTheDocument()
    expect((await screen.findByRole('status')).textContent).toBe(
      'No messages match these filters.',
    )
  })

  it('removing a chip searches again without it and keeps the rest', async () => {
    stubFilterLookups()
    messaging.get(SEARCH, aMessagePage([hit('standup notes')]))
    const { user, location } = renderPage({
      route: `/search?q=standup&from=${GRACE}&in=${GENERAL.id}`,
    })
    const list = await chips()
    await screen.findByText('standup notes')

    await user.click(await list.findByRole('button', { name: 'Remove filter from: Grace Hopper' }))

    await vi.waitFor(() => expect(searchRequests()).toHaveLength(2))
    const params = new URLSearchParams(location().search)
    expect(params.has('from')).toBe(false)
    expect(params.getAll('in')).toEqual([GENERAL.id])
    expect(params.get('q')).toBe('standup')
    const [, again] = searchRequests()
    expect(again.url.searchParams.has('from')).toBe(false)
    expect(again.url.searchParams.getAll('in')).toEqual([GENERAL.id])
    expect(screen.queryByText('from: Grace Hopper')).not.toBeInTheDocument()
    expect(screen.getByText('in: #general')).toBeInTheDocument()
  })

  it('warns about a token that did not resolve and searches it as words', async () => {
    stubFilterLookups()
    messaging.get(SEARCH, aMessagePage([hit('standup')]))
    const text = 'from:@gracy standup'
    const first = renderPage({ route: `/search?q=${encodeURIComponent(text)}` })

    const warnings = within(await screen.findByRole('list', { name: 'Search warnings' }))

    expect(warnings.getByText('No one called @gracy')).toBeInTheDocument()
    expect(searchRequests()[0].url.searchParams.get('q')).toBe(text)
    first.unmount()

    // The positive half: a search with nothing unresolved has no list at all.
    renderPage({ route: '/search?q=standup' })
    await screen.findByText('standup')
    expect(screen.queryByRole('list', { name: 'Search warnings' })).not.toBeInTheDocument()
  })

  it('load more keeps the filters', async () => {
    stubFilterLookups()
    messaging.get(SEARCH, ({ request }) =>
      new URL(request.url).searchParams.get('cursor') === 'c2'
        ? aMessagePage([hit('page two')])
        : aMessagePage([hit('page one')], 'c2'),
    )
    const { user } = renderPage({ route: `/search?q=x&from=${GRACE}` })
    await screen.findByText('page one')

    await user.click(screen.getByRole('button', { name: 'Load more' }))

    await screen.findByText('page two')
    expect(searchRequests().map((r) => r.url.searchParams.getAll('from'))).toEqual([
      [GRACE],
      [GRACE],
    ])
    expect(searchRequests()[1].url.searchParams.get('cursor')).toBe('c2')
  })

  it('a return to a filtered search shows the cached list, then refetches', async () => {
    stubFilterLookups()
    const gate = deferred()
    let calls = 0
    messaging.get(SEARCH, async () => {
      calls += 1
      if (calls === 1) return aMessagePage([hit('the old list')])
      await gate.promise
      return aMessagePage([hit('the new list')])
    })
    const queryClient = createTestQueryClient()
    const route = `/search?q=x&from=${GRACE}`
    const first = renderPage({ queryClient, route })
    await screen.findByText('the old list')
    first.unmount()

    renderPage({ queryClient, route })

    expect(screen.getByText('the old list')).toBeInTheDocument()
    await vi.waitFor(() => expect(searchRequests()).toHaveLength(2))
    gate.release()
    await screen.findByText('the new list')
    expect(searchRequests().map((r) => r.url.searchParams.getAll('from'))).toEqual([
      [GRACE],
      [GRACE],
    ])
  })

  it('on a workspace switch drops the filters and searches the words in the new workspace', async () => {
    stubFilterLookups()
    const gate = deferred()
    const seen: Array<{ token: string | null; from: string[]; in: string[]; dates: boolean }> = []
    messaging.get(SEARCH, async ({ request }) => {
      const { searchParams } = new URL(request.url)
      const token = request.headers.get('authorization')
      seen.push({
        token,
        from: searchParams.getAll('from'),
        in: searchParams.getAll('in'),
        dates: searchParams.has('after') || searchParams.has('before'),
      })
      if (token === 'Bearer token-b') {
        await gate.promise
        return aMessagePage([hit('workspace B result')])
      }
      return aMessagePage([hit('workspace A result')])
    })
    const route = `/search?q=zeppelin&from=${GRACE}&in=${GENERAL.id}&after=${encodeURIComponent(NOON)}`
    const view = renderWithProviders(
      <SearchPage accessToken="token-a" workspaceId="workspace-a" />,
      { route, path: '/search' },
    )
    await screen.findByText('workspace A result')
    // Noted now, asserted last: the chips' absence below only means something if they were there.
    const hadChips = screen.queryByRole('list', { name: 'Search filters' }) !== null

    view.rerender(<SearchPage accessToken="token-b" workspaceId="workspace-b" />)

    await vi.waitFor(() => expect(seen.some((s) => s.token === 'Bearer token-b')).toBe(true))
    await vi.waitFor(() => expect(view.location().search).toBe('?q=zeppelin'))
    // Whatever went out under B's token carried none of A's ids or dates.
    for (const request of seen.filter((s) => s.token === 'Bearer token-b')) {
      expect(request).toMatchObject({ from: [], in: [], dates: false })
    }
    expect(screen.queryByText('workspace A result')).not.toBeInTheDocument()
    expect(screen.queryByRole('list', { name: 'Search filters' })).not.toBeInTheDocument()

    gate.release()

    expect(await screen.findByText('workspace B result')).toBeInTheDocument()
    expect(screen.queryByRole('list', { name: 'Search filters' })).not.toBeInTheDocument()
    expect(hadChips).toBe(true)
  })
})

/*
 * The page's own search field (gh-34 Req 4, decision 18): the sidebar no longer has one, so the
 * box is the first thing on `/search` in every state — nothing typed, pending, failed, results.
 */

const field = () => screen.findByRole('searchbox', { name: 'Search messages' })

describe('SearchPage — its own field', () => {
  it('has its own field, filled from ?q= and focused', async () => {
    stubSideLookups()
    messaging.get(SEARCH, aMessagePage([hit('a launch result')]))
    renderPage({ route: '/search?q=launch' })

    const box = await field()

    expect(box).toHaveValue('launch')
    expect(box).toHaveFocus()
    await screen.findByText('a launch result')
    // Still the one field once the results are in, and still holding the words.
    expect(screen.getAllByRole('searchbox')).toHaveLength(1)
    expect(box).toHaveValue('launch')
  })

  it('with no query the field is empty and focused, and the page says how to search', async () => {
    stubSideLookups()
    renderPage({ route: '/search' })

    const box = await field()

    expect(box).toHaveValue('')
    expect(box).toHaveFocus()
    expect(screen.getByText('Type in the search box to find messages.')).toBeInTheDocument()
  })

  it('the field stays while the search is pending', async () => {
    stubSideLookups()
    const gate = deferred()
    messaging.get(SEARCH, async () => {
      await gate.promise
      return aMessagePage([hit('late result')])
    })
    renderPage({ route: '/search?q=launch' })

    // Held: the page says it is searching, and the field is still there with the words.
    expect(await screen.findByText('Searching…')).toBeInTheDocument()
    expect(await field()).toHaveValue('launch')

    gate.release()

    // The positive half: the results arrive and the field is still the one.
    await screen.findByText('late result')
    expect(screen.getAllByRole('searchbox')).toHaveLength(1)
  })

  it('the field stays after the search fails', async () => {
    stubSideLookups()
    messaging.problem('get', SEARCH, 503, { title: 'Service Unavailable', detail: 'Search is unavailable.' })
    renderPage({ route: '/search?q=launch' })

    expect(await screen.findByText('Search is unavailable.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Retry' })).toBeInTheDocument()
    expect(await field()).toHaveValue('launch')
  })

  it('submitting from the page keeps the URL’s filters', async () => {
    stubFilterLookups()
    messaging.get(SEARCH, aMessagePage([hit('standup notes')]))
    const { user, location } = renderPage({ route: `/search?q=launch&from=${GRACE}` })
    const box = await field()
    await screen.findByText('standup notes')

    await user.clear(box)
    await user.type(box, 'rocket{Enter}')

    await vi.waitFor(() => expect(new URLSearchParams(location().search).get('q')).toBe('rocket'))
    // D52: the filter already in the URL is kept, not dropped by the new words.
    expect(new URLSearchParams(location().search).getAll('from')).toEqual([GRACE])
  })

  it('its label is ink on paper', async () => {
    stubSideLookups()
    renderPage({ route: '/search' })

    const box = (await field()) as HTMLInputElement
    const label = box.labels?.[0]

    expect(label).toBeDefined()
    expect(label).toHaveTextContent('Search messages')
    expect(label).toHaveClass('text-ink')
    expect(label).not.toHaveClass('text-muted-on-ink')
  })
})
