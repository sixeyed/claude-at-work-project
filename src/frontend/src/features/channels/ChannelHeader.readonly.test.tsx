/**
 * The channel header for a read-only viewer (gh-50 Req 11): no rename, no archive — even for
 * a channel `myRole` that says admin, because the viewer role is the rule here, not the channel's.
 *
 * Rendered under `ReadOnlyContext` first as `false`, asserting the controls are offered, then as
 * `true`, asserting they are not.
 */

import { screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import type { Channel } from '../../lib/api/messaging'
import { ReadOnlyContext } from '../../lib/auth/readOnly'
import { aChannel, WORKSPACE_ID } from '../../test/factories'
import { renderWithProviders } from '../../test/render'
import { ChannelHeader } from './ChannelHeader'

function header(channel: Channel, readOnly: boolean) {
  return (
    <ReadOnlyContext.Provider value={readOnly}>
      <ChannelHeader accessToken="token" workspaceId={WORKSPACE_ID} channel={channel} label="general" />
    </ReadOnlyContext.Provider>
  )
}

describe('ChannelHeader for a read-only viewer', () => {
  it('hides rename and archive from a channel admin who is a viewer', () => {
    const channel = aChannel({ name: 'general', myRole: 'admin' })
    const { rerender } = renderWithProviders(header(channel, false), { route: `/c/${channel.id}` })
    expect(screen.getByRole('button', { name: 'Rename' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Archive' })).toBeInTheDocument()

    rerender(header(channel, true))

    expect(screen.queryByRole('button', { name: 'Rename' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Archive' })).not.toBeInTheDocument()
    // The header itself is still the channel's.
    expect(screen.getByRole('heading', { name: /general/ })).toBeInTheDocument()
  })
})
