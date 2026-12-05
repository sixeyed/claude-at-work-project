/**
 * The Direct messages section for a read-only viewer (gh-50 Req 11): the **+** goes. A viewer
 * has no DMs of its own to list (the loader adds it to no DM), but the section keeps its heading.
 */

import { screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { ReadOnlyContext } from '../../lib/auth/readOnly'
import { auth, messaging } from '../../test/api'
import { aWorkspaceMember, WORKSPACE_ID } from '../../test/factories'
import { renderWithProviders } from '../../test/render'
import { DirectMessageList } from './DirectMessageList'

const ADA = 'user-ada'

function section(readOnly: boolean) {
  return (
    <ReadOnlyContext.Provider value={readOnly}>
      <DirectMessageList accessToken="token" workspaceId={WORKSPACE_ID} userId={ADA} />
    </ReadOnlyContext.Provider>
  )
}

describe('DirectMessageList for a read-only viewer', () => {
  it('offers New direct message to someone who may write, and not to a viewer', async () => {
    auth.members([
      aWorkspaceMember({ id: ADA, displayName: 'Ada Lovelace' }),
      aWorkspaceMember({ id: 'user-grace', displayName: 'Grace Hopper' }),
    ])
    messaging.get('/api/v1/channels', { items: [], nextCursor: null })
    const { rerender } = renderWithProviders(section(false))
    expect(await screen.findByRole('button', { name: 'New direct message' })).toBeInTheDocument()

    rerender(section(true))

    expect(screen.queryByRole('button', { name: 'New direct message' })).not.toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Direct messages' })).toBeInTheDocument()
  })
})
