/**
 * The shell for a read-only viewer (gh-50 Req 11, decisions 15, 24, 25).
 *
 * `ChatLayout` is what offers the `ReadOnlyContext`, from `current.readOnly`, so this file
 * renders it with a session whose flag is `false` and then `true` — asserting the control is
 * there, then that it is gone — rather than wrapping it in a provider.
 */

import { screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { auth, messaging, requests } from '../../test/api'
import { aChannel, aSession, aWorkspaceMember } from '../../test/factories'
import { renderWithProviders } from '../../test/render'
import { ChatLayout } from './ChatLayout'

const BANNER = 'A read-only demo of CollabHub.'
const GRACE = 'user-grace'
const EMAIL = 'ada@collabhub.example'

const general = aChannel({ name: 'general' })

function stubServer(current: ReturnType<typeof aSession>) {
  const dm = aChannel({ kind: 'dm', name: `dm:${current.profile.id}:${GRACE}`, dmPartnerId: GRACE })
  auth.members([
    aWorkspaceMember({ id: current.profile.id, displayName: 'Ada Lovelace' }),
    aWorkspaceMember({ id: GRACE, displayName: 'Grace Hopper' }),
  ])
  auth.preferences({})
  messaging.get('/api/v1/channels', { items: [general, dm], nextCursor: null })
}

function shell(current: ReturnType<typeof aSession>) {
  return (
    <ChatLayout current={current}>
      <p>content</p>
    </ChatLayout>
  )
}

const mentionsCounts = () => requests().filter((r) => r.url.pathname === '/api/v1/mentions/count')

describe('ChatLayout for a read-only viewer', () => {
  it('shows the banner, and hides every control a viewer cannot use', async () => {
    const current = aSession({ readOnly: false })
    stubServer(current)
    const { rerender } = renderWithProviders(shell(current))
    await screen.findByRole('link', { name: 'Grace Hopper' })

    // Present for someone who may write.
    expect(screen.queryByText(BANNER)).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'New channel' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'New direct message' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Settings' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Sign out' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /^Mentions/ })).toBeInTheDocument()
    expect(screen.getByText(EMAIL)).toBeInTheDocument()

    rerender(shell({ ...current, readOnly: true }))

    expect(await screen.findByText(BANNER)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'New channel' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'New direct message' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Settings' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Sign out' })).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /^Mentions/ })).not.toBeInTheDocument()
    expect(screen.queryByText(EMAIL)).not.toBeInTheDocument()
  })

  it('keeps what a viewer can use: the channels, Search, Designs, the switcher and its own name', async () => {
    const base = aSession()
    const current = aSession({
      readOnly: true,
      workspaces: [
        { id: base.activeWorkspaceId as string, name: 'CollabHub', role: 'viewer' },
        { id: 'workspace-northwind', name: 'Northwind Studio', role: 'viewer' },
      ],
      activeWorkspaceId: base.activeWorkspaceId,
    })
    stubServer(current)
    renderWithProviders(shell(current))
    const aside = (await screen.findByRole('link', { name: 'general' })).closest('aside') as HTMLElement

    expect(within(aside).getByRole('link', { name: 'Search' })).toBeInTheDocument()
    expect(within(aside).getByRole('link', { name: 'Designs' })).toBeInTheDocument()
    expect(within(aside).getByRole('link', { name: 'Grace Hopper' })).toBeInTheDocument()
    // The workspace menu: a viewer switches workspace.
    expect(within(aside).getByRole('button', { name: 'CollabHub' })).toBeInTheDocument()
    // Its name is shown, as text rather than a link into Settings (decision 25).
    const panel = within(aside).getByRole('region', { name: 'Your account' })
    expect(within(panel).getByText('Ada Lovelace')).toBeInTheDocument()
    expect(within(panel).queryByRole('link')).not.toBeInTheDocument()
    expect(screen.getByText(BANNER)).toBeInTheDocument()
    // The demo shows which release it is running, as every build does.
    expect(within(panel).getByText('CollabHub dev')).toBeInTheDocument()
  })

  it('asks for the mentions count when it may, and never when read only', async () => {
    const writer = aSession({ readOnly: false })
    stubServer(writer)
    const first = renderWithProviders(shell(writer))
    await screen.findByRole('link', { name: 'general' })
    await waitFor(() => expect(mentionsCounts().length).toBeGreaterThan(0))
    first.unmount()
    const before = mentionsCounts().length

    const viewer = aSession({ readOnly: true })
    stubServer(viewer)
    renderWithProviders(shell(viewer))
    await screen.findByRole('link', { name: 'general' })
    // The sidebar has loaded, and the count it would have asked for has had its chance.
    await screen.findByText(BANNER)
    await new Promise((resolve) => setTimeout(resolve, 100))

    expect(mentionsCounts()).toHaveLength(before)
  })
})
