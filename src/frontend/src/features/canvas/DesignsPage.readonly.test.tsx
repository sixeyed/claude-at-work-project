/**
 * The Designs page for a read-only viewer (gh-50 Req 11): the list stays, **New design** goes.
 *
 * Rendered under `ReadOnlyContext` as `false` and then `true`.
 */

import { screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { ReadOnlyContext } from '../../lib/auth/readOnly'
import { auth, canvas } from '../../test/api'
import { aDesign, aDesignPage, aWorkspaceMember, WORKSPACE_ID } from '../../test/factories'
import { renderWithProviders } from '../../test/render'
import { DesignsPage } from './DesignsPage'

function page(readOnly: boolean) {
  return (
    <ReadOnlyContext.Provider value={readOnly}>
      <DesignsPage accessToken="test-token" workspaceId={WORKSPACE_ID} />
    </ReadOnlyContext.Provider>
  )
}

describe('the Designs page for a read-only viewer', () => {
  it('lists the designs and offers no New design', async () => {
    auth.members([aWorkspaceMember({ id: 'user-ada', displayName: 'Ada Lovelace' })])
    canvas.get('/api/v1/documents', aDesignPage([aDesign({ id: 'd-one', name: 'Homepage' })]))
    const { rerender } = renderWithProviders(page(false), { route: '/d', path: '/d' })
    expect(await screen.findByRole('link', { name: /Homepage/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'New design' })).toBeInTheDocument()

    rerender(page(true))

    expect(screen.queryByRole('button', { name: 'New design' })).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Homepage/ })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Designs' })).toBeInTheDocument()
  })
})
