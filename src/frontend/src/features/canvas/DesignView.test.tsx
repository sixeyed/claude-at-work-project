/**
 * An open design (issue Req 5 and 8; plan Task 4): its title, owner, last update,
 * the canvas area (the editor, from gh-16), and what a failed load says.
 *
 * Renaming is in `DesignView.rename.test.tsx`. Queried by role, label and text.
 */

import { act, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { ClockContext, formatDateTime } from '../settings/clock'
import { auth, canvas } from '../../test/api'
import { aDesign, aWorkspaceMember, WORKSPACE_ID } from '../../test/factories'
import { renderWithProviders } from '../../test/render'
import { latestCanvasSocket } from '../../test/socket'
import { DesignView } from './DesignView'

const ID = '0199a000-0000-7000-8000-0000000000d1'
const DETAIL = '/api/v1/documents/{document_id}' as const
const ADA = 'user-ada'
const GRACE = 'user-grace'
const NOT_FOUND = "This design doesn't exist, or you can't see it"
const NOW = new Date(2026, 10, 30, 12, 0)

function renderView() {
  return renderWithProviders(
    <ClockContext.Provider value="24h">
      <DesignView accessToken="test-token" workspaceId={WORKSPACE_ID} userId={ADA} />
    </ClockContext.Provider>,
    { route: `/d/${ID}`, path: '/d/:documentId' },
  )
}

afterEach(() => {
  vi.useRealTimers()
})

describe('an open design', () => {
  it('shows the name as the title, the owner and the last update', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(NOW)
    const threeHoursAgo = new Date(NOW.getTime() - 3 * 3_600_000).toISOString()
    auth.members([
      aWorkspaceMember({ id: ADA, displayName: 'Ada Lovelace' }),
      aWorkspaceMember({ id: GRACE, displayName: 'Grace Hopper' }),
    ])
    canvas.get(DETAIL, aDesign({ id: ID, name: 'Homepage', ownerId: GRACE, updatedAt: threeHoursAgo }))

    renderView()

    const heading = await screen.findByRole('heading', { name: 'Homepage' })
    expect(within(heading).getByRole('button', { name: 'Homepage' })).toBeInTheDocument()
    expect(await screen.findByText('Grace Hopper', { exact: false })).toBeInTheDocument()
    expect(screen.getByText('3 h ago')).toHaveAttribute('title', formatDateTime(threeHoursAgo, '24h'))
  })

  it('the canvas area holds the editor: its tools and an empty layers panel', async () => {
    auth.members([aWorkspaceMember({ id: ADA, displayName: 'Ada Lovelace' })])
    canvas.get(DETAIL, aDesign({ id: ID, name: 'Homepage' }))

    renderView()

    await screen.findByRole('heading', { name: 'Homepage' })
    const region = within(screen.getByRole('region', { name: 'Canvas' }))
    expect(region.getByRole('toolbar', { name: 'Tools' })).toBeInTheDocument()
    const panel = region.getByRole('complementary', { name: 'Layers' })
    expect(within(panel).queryAllByRole('button')).toEqual([])
  })

  it('names an owner who joined after the directory loaded', async () => {
    // Call 1 of the directory lacks the owner; the refresh for an unknown id finds her.
    auth.membersBy((_workspaceId, call) =>
      call === 1
        ? [aWorkspaceMember({ id: ADA, displayName: 'Ada Lovelace' })]
        : [
            aWorkspaceMember({ id: ADA, displayName: 'Ada Lovelace' }),
            aWorkspaceMember({ id: GRACE, displayName: 'Grace Hopper' }),
          ],
    )
    canvas.get(DETAIL, aDesign({ id: ID, name: 'Homepage', ownerId: GRACE }))

    renderView()

    expect(await screen.findByText('Grace Hopper', { exact: false })).toBeInTheDocument()
  })

  it('shows who is here in the header: you alone, then Grace once the canvas socket hears she joined', async () => {
    auth.members([
      aWorkspaceMember({ id: ADA, displayName: 'Ada Lovelace' }),
      aWorkspaceMember({ id: GRACE, displayName: 'Grace Hopper' }),
    ])
    canvas.get(DETAIL, aDesign({ id: ID, name: 'Homepage' }))
    renderView()

    const here = await screen.findByRole('list', { name: 'People here' })
    const names = () =>
      within(here)
        .getAllByRole('listitem')
        .map((item) => item.getAttribute('aria-label'))
    expect(await within(here).findByRole('listitem', { name: 'Ada Lovelace (you)' })).toBeInTheDocument()
    expect(names()).toEqual(['Ada Lovelace (you)'])

    act(() => latestCanvasSocket().serverEmit('peer_joined', { userId: GRACE, connectionId: 'c-grace' }))

    expect(await within(here).findByRole('listitem', { name: 'Grace Hopper' })).toBeInTheDocument()
    expect(names()).toEqual(['Ada Lovelace (you)', 'Grace Hopper'])
  })

  it.each([
    ['the Problem detail the service gives', 'No such design.'],
    ['any other detail', 'anything'],
  ])('a 404 with %s shows the one not-found message with a link to Designs', async (_, detail) => {
    auth.members([aWorkspaceMember({ id: ADA, displayName: 'Ada Lovelace' })])
    canvas.problem('get', DETAIL, 404, { title: 'Not Found', detail })

    renderView()

    expect(await screen.findByText(NOT_FOUND)).toBeInTheDocument()
    expect(screen.queryByText(detail)).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Designs' })).toHaveAttribute('href', '/d')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('any other failure shows the problem, not the not-found message', async () => {
    auth.members([aWorkspaceMember({ id: ADA, displayName: 'Ada Lovelace' })])
    canvas.problem('get', DETAIL, 500, { title: 'Internal', detail: 'The canvas is unavailable.' })

    renderView()

    expect(await screen.findByRole('alert')).toHaveTextContent('The canvas is unavailable.')
    expect(screen.queryByText(NOT_FOUND)).not.toBeInTheDocument()
  })
})
