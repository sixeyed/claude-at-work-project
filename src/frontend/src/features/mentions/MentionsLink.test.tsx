/**
 * The sidebar's **Mentions** entry (gh-29 Req 7): a link to `/mentions` with the total of
 * new mentions in the workspace, which comes from the server, not from the channel pills.
 */

import { act, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { messaging, requests } from '../../test/api'
import { WORKSPACE_ID } from '../../test/factories'
import { renderWithProviders } from '../../test/render'
import { mentionKeys } from './useMentions'
import { MentionsLink } from './MentionsLink'

const COUNT = '/api/v1/mentions/count' as const
const countGets = () => requests().filter((r) => r.url.pathname === COUNT).length
const link = () => screen.findByRole('link', { name: /^Mentions/ })

describe('MentionsLink', () => {
  it('shows the total from the server and links to /mentions', async () => {
    messaging.get(COUNT, { newCount: 3 })

    renderWithProviders(<MentionsLink accessToken="token" workspaceId={WORKSPACE_ID} />)

    expect(await link()).toHaveAttribute('href', '/mentions')
    const pill = await screen.findByLabelText('3 new mentions')
    expect(pill).toHaveTextContent('3')
  })

  it('the entry is violet and its total lime, current or not (gh-31 Req 6)', async () => {
    messaging.get(COUNT, { newCount: 3 })

    const away = renderWithProviders(<MentionsLink accessToken="token" workspaceId={WORKSPACE_ID} />)
    const notCurrent = await link()
    const total = await screen.findByLabelText('3 new mentions')
    expect(notCurrent).not.toHaveAttribute('aria-current')
    expect(notCurrent).toHaveClass('bg-accent', 'text-accent-ink')
    expect(notCurrent).not.toHaveClass('text-ink')
    expect(total).toHaveClass('bg-you')
    away.unmount()

    // The neighbour: on /mentions the link is current, and is just as violet.
    renderWithProviders(<MentionsLink accessToken="token" workspaceId={WORKSPACE_ID} />, {
      route: '/mentions',
    })
    const current = await link()
    expect(current).toHaveAttribute('aria-current', 'page')
    expect(current).toHaveClass('bg-accent', 'text-accent-ink')
    expect(await screen.findByLabelText('3 new mentions')).toHaveClass('bg-you')
  })

  it('shows no pill at 0, and one once there are some', async () => {
    messaging.get(COUNT, { newCount: 0 })
    const { queryClient } = renderWithProviders(
      <MentionsLink accessToken="token" workspaceId={WORKSPACE_ID} />,
    )
    await link()
    await vi.waitFor(() => expect(countGets()).toBe(1))
    await act(() => new Promise<void>((resolve) => setTimeout(resolve, 50)))
    expect(screen.queryByLabelText(/new mention/)).not.toBeInTheDocument()

    // The guard's positive: the same link shows a pill the moment the server says 2.
    messaging.get(COUNT, { newCount: 2 })
    await act(() => queryClient.invalidateQueries({ queryKey: mentionKeys.count(WORKSPACE_ID) }))

    expect(await screen.findByLabelText('2 new mentions')).toBeInTheDocument()
  })
})
