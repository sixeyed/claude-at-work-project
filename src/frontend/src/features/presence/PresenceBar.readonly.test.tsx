/**
 * Who is here, for a read-only viewer (gh-50 Req 8, decision 24): the viewer is never listed —
 * the server tells no one it is there, and its own bar does not list it first either — and the
 * members who are here still are.
 *
 * Rendered under `ReadOnlyContext` as `false`, which lists you, then `true`.
 */

import { act, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { ReadOnlyContext } from '../../lib/auth/readOnly'
import { auth } from '../../test/api'
import { aWorkspaceMember, WORKSPACE_ID } from '../../test/factories'
import { renderWithProviders } from '../../test/render'
import { PresenceBar } from './PresenceBar'
import { PresenceStore } from './presenceStore'

const VIEWER = 'user-viewer'
const GRACE = 'user-grace'

function bar(store: PresenceStore, readOnly: boolean) {
  return (
    <ReadOnlyContext.Provider value={readOnly}>
      <PresenceBar store={store} selfId={VIEWER} accessToken="token" workspaceId={WORKSPACE_ID} />
    </ReadOnlyContext.Provider>
  )
}

describe('the header strip for a read-only viewer', () => {
  it('does not list the viewer, and lists the members who are here', async () => {
    auth.members([
      aWorkspaceMember({ id: VIEWER, displayName: 'Demo viewer' }),
      aWorkspaceMember({ id: GRACE, displayName: 'Grace Hopper' }),
    ])
    const store = new PresenceStore()
    const { rerender } = renderWithProviders(bar(store, false))
    expect(await screen.findByRole('listitem', { name: 'Demo viewer (you)' })).toBeInTheDocument()
    act(() => store.joined({ userId: GRACE, connectionId: 'g1' }))
    expect(await screen.findByRole('listitem', { name: 'Grace Hopper' })).toBeInTheDocument()

    rerender(bar(store, true))

    expect(screen.queryByRole('listitem', { name: 'Demo viewer (you)' })).not.toBeInTheDocument()
    expect(screen.queryByRole('listitem', { name: 'Demo viewer' })).not.toBeInTheDocument()
    expect(screen.getByRole('listitem', { name: 'Grace Hopper' })).toBeInTheDocument()
  })

  it('is an empty strip when nobody else is here', async () => {
    auth.members([aWorkspaceMember({ id: VIEWER, displayName: 'Demo viewer' })])
    renderWithProviders(bar(new PresenceStore(), true))

    expect(await screen.findByRole('list', { name: 'People here' })).toBeInTheDocument()
    expect(screen.queryAllByRole('listitem')).toHaveLength(0)
  })
})
