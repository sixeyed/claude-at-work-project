/**
 * The Designs page (issue Req 1, 3 and 4; plan Task 4).
 *
 * Queried by role, label and text. The owners' names come from the workspace
 * directory (`auth.members`), as everywhere else in the shell.
 */

import { act, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { formatDateTime } from '../settings/clock'
import { auth, canvas, requests } from '../../test/api'
import { aDesign, aDesignPage, aWorkspaceMember, WORKSPACE_ID } from '../../test/factories'
import { renderWithProviders } from '../../test/render'
import { DesignsPage } from './DesignsPage'

const LIST = '/api/v1/documents' as const
const ADA = 'user-ada'
const GRACE = 'user-grace'
const NEW_ID = '0199a000-0000-7000-8000-0000000000e9'
const NOW = new Date(2026, 10, 30, 12, 0)

function deferred<T = void>() {
  let release!: (value: T) => void
  const promise = new Promise<T>((resolve) => {
    release = resolve
  })
  return { promise, release }
}

function renderPage() {
  auth.members([
    aWorkspaceMember({ id: ADA, displayName: 'Ada Lovelace' }),
    aWorkspaceMember({ id: GRACE, displayName: 'Grace Hopper' }),
  ])
  return renderWithProviders(<DesignsPage accessToken="test-token" workspaceId={WORKSPACE_ID} />, {
    route: '/d',
    path: '/d',
  })
}

const listGets = () => requests().filter((r) => r.method === 'GET' && r.url.pathname === LIST)
const posts = () => requests().filter((r) => r.method === 'POST' && r.url.pathname === LIST)
const rows = () => screen.getAllByRole('link')

afterEach(() => {
  vi.useRealTimers()
})

describe('the Designs page', () => {
  it('a first visit with no designs shows No designs yet and New design', async () => {
    canvas.get(LIST, aDesignPage([]))

    renderPage()

    expect(await screen.findByText('No designs yet.')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Designs' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'New design' })).toBeEnabled()
  })

  it('lists each design in the server’s order with its owner and last update', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(NOW)
    const fiveMinutesAgo = new Date(NOW.getTime() - 5 * 60_000).toISOString()
    const twoHoursAgo = new Date(NOW.getTime() - 2 * 3_600_000).toISOString()
    // Neither alphabetical nor newest-first: a page that re-sorts would change the order.
    canvas.get(
      LIST,
      aDesignPage([
        aDesign({ id: 'd-zebra', name: 'Zebra', ownerId: GRACE, updatedAt: twoHoursAgo }),
        aDesign({ id: 'd-alpha', name: 'Alpha', ownerId: ADA, updatedAt: fiveMinutesAgo }),
      ]),
    )

    renderPage()

    await screen.findByRole('link', { name: /Zebra/ })
    expect(rows().map((row) => row.textContent)).toEqual([
      expect.stringContaining('Zebra'),
      expect.stringContaining('Alpha'),
    ])
    await waitFor(() => {
      expect(rows()[0]).toHaveTextContent('Grace Hopper')
      expect(rows()[1]).toHaveTextContent('Ada Lovelace')
    })
    expect(rows()[0]).toHaveTextContent('2 h ago')
    expect(rows()[1]).toHaveTextContent('5 min ago')
    expect(screen.getByText('5 min ago')).toHaveAttribute(
      'title',
      formatDateTime(fiveMinutesAgo, undefined),
    )
  })

  it('each row links to its design', async () => {
    canvas.get(LIST, aDesignPage([aDesign({ id: 'd-one', name: 'Homepage' })]))

    renderPage()

    expect(await screen.findByRole('link', { name: /Homepage/ })).toHaveAttribute('href', '/d/d-one')
  })

  it('Load more appears while nextCursor is set and appends the next page', async () => {
    canvas.get(LIST, ({ request }) =>
      new URL(request.url).searchParams.get('cursor') === 'c1'
        ? aDesignPage([aDesign({ id: 'd-3', name: 'Third' })])
        : aDesignPage(
            [aDesign({ id: 'd-1', name: 'First' }), aDesign({ id: 'd-2', name: 'Second' })],
            'c1',
          ),
    )
    const { user } = renderPage()
    await screen.findByRole('link', { name: /First/ })
    expect(rows()).toHaveLength(2)
    expect(listGets()[0].url.searchParams.get('cursor')).toBeNull()

    await user.click(screen.getByRole('button', { name: 'Load more' }))

    expect(await screen.findByRole('link', { name: /Third/ })).toBeInTheDocument()
    expect(rows()).toHaveLength(3)
    expect(listGets().at(-1)?.url.searchParams.get('cursor')).toBe('c1')
    // The last page said there is no more.
    expect(screen.queryByRole('button', { name: 'Load more' })).not.toBeInTheDocument()
  })

  it('shows no Load more when the first page is the last', async () => {
    canvas.get(LIST, aDesignPage([aDesign({ name: 'Only' })], null))

    renderPage()

    await screen.findByRole('link', { name: /Only/ })
    expect(screen.queryByRole('button', { name: 'Load more' })).not.toBeInTheDocument()
  })

  it('one press makes one design and opens it', async () => {
    canvas.get(LIST, aDesignPage([]))
    const held = deferred<ReturnType<typeof aDesign>>()
    canvas.post(LIST, () => held.promise)
    const { user, location } = renderPage()
    const button = await screen.findByRole('button', { name: 'New design' })

    await user.click(button)
    await waitFor(() => expect(posts()).toHaveLength(1))
    expect(button).toBeDisabled()
    await user.click(button)
    // Anchor the negative: a stray second request would have arrived by now.
    await act(() => new Promise<void>((resolve) => setTimeout(resolve, 25)))
    expect(posts()).toHaveLength(1)
    expect(location().pathname).toBe('/d')

    await act(async () => held.release(aDesign({ id: NEW_ID })))

    await waitFor(() => expect(location().pathname).toBe(`/d/${NEW_ID}`))
    expect(posts()).toHaveLength(1)
  })

  it('a failed create shows the problem and enables New design again', async () => {
    canvas.get(LIST, aDesignPage([]))
    canvas.problem('post', LIST, 500, { title: 'Internal', detail: 'The canvas is unavailable.' })
    const { user, location } = renderPage()

    await user.click(await screen.findByRole('button', { name: 'New design' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('The canvas is unavailable.')
    expect(screen.getByRole('button', { name: 'New design' })).toBeEnabled()
    expect(location().pathname).toBe('/d')
  })
})
