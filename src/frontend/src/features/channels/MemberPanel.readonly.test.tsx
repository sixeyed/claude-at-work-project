/**
 * The member panel for a read-only viewer (gh-50 Req 11): the list stays, add and remove go.
 *
 * Rendered under `ReadOnlyContext` as `false` — the controls an admin gets — then `true`.
 */

import { screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import type { Channel, ChannelMember } from '../../lib/api/messaging'
import { ReadOnlyContext } from '../../lib/auth/readOnly'
import { auth, messaging } from '../../test/api'
import { aChannel, aWorkspaceMember, WORKSPACE_ID } from '../../test/factories'
import { renderWithProviders } from '../../test/render'
import { MemberPanel } from './MemberPanel'

const ada = aWorkspaceMember({ displayName: 'Ada Lovelace' })
const grace = aWorkspaceMember({ displayName: 'Grace Hopper' })
const alan = aWorkspaceMember({ displayName: 'Alan Turing' })

const row = (member: typeof ada, role = 'member'): ChannelMember => ({
  userId: member.user.id,
  role,
  joinedAt: '2026-09-15T09:00:00Z',
})

function panel(channel: Channel, readOnly: boolean) {
  return (
    <ReadOnlyContext.Provider value={readOnly}>
      <MemberPanel accessToken="token" workspaceId={WORKSPACE_ID} channel={channel} />
    </ReadOnlyContext.Provider>
  )
}

describe('MemberPanel for a read-only viewer', () => {
  it('lists the members and offers no add and no remove, whatever the channel role says', async () => {
    auth.members([ada, grace, alan])
    messaging.get('/api/v1/channels/{channel_id}/members', {
      items: [row(ada, 'admin'), row(grace)],
      nextCursor: null,
    })
    const channel = aChannel({ kind: 'private', myRole: 'admin' })
    const { rerender } = renderWithProviders(panel(channel, false))
    await within(await screen.findByRole('list')).findByText('Grace Hopper')
    expect(screen.getAllByRole('button', { name: 'Remove' })).toHaveLength(2)
    expect(screen.getByRole('combobox', { name: 'Add someone to this channel' })).toBeInTheDocument()

    rerender(panel(channel, true))

    expect(screen.queryByRole('button', { name: 'Remove' })).not.toBeInTheDocument()
    expect(screen.queryByRole('combobox', { name: 'Add someone to this channel' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Add' })).not.toBeInTheDocument()
    // Reading is untouched.
    expect(screen.getByText('Grace Hopper')).toBeInTheDocument()
    expect(screen.getByText('Ada Lovelace')).toBeInTheDocument()
  })
})
