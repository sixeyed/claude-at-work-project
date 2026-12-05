/**
 * An open design for a read-only viewer (gh-50 Req 11): the title is text, not a button that
 * renames; **Share** goes; **Copy link** stays — it writes nothing.
 *
 * Rendered under `ReadOnlyContext` as `false` and then `true`.
 */

import { screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { ReadOnlyContext } from '../../lib/auth/readOnly'
import { auth, canvas } from '../../test/api'
import { aDesign, aWorkspaceMember, WORKSPACE_ID } from '../../test/factories'
import { renderWithProviders } from '../../test/render'
import { DesignView } from './DesignView'

const ID = '0199a000-0000-7000-8000-0000000000d1'
const ADA = 'user-ada'

function view(readOnly: boolean) {
  return (
    <ReadOnlyContext.Provider value={readOnly}>
      <DesignView accessToken="test-token" workspaceId={WORKSPACE_ID} userId={ADA} />
    </ReadOnlyContext.Provider>
  )
}

describe('an open design for a read-only viewer', () => {
  it('shows the title as text, with no Share, and keeps Copy link', async () => {
    auth.members([aWorkspaceMember({ id: ADA, displayName: 'Ada Lovelace' })])
    canvas.get('/api/v1/documents/{document_id}', aDesign({ id: ID, name: 'Homepage', ownerId: ADA }))
    const { rerender } = renderWithProviders(view(false), {
      route: `/d/${ID}`,
      path: '/d/:documentId',
    })
    const heading = await screen.findByRole('heading', { name: 'Homepage' })
    expect(within(heading).getByRole('button', { name: 'Homepage' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Share' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Copy link' })).toBeInTheDocument()

    rerender(view(true))

    const readOnlyHeading = screen.getByRole('heading', { name: 'Homepage' })
    expect(within(readOnlyHeading).queryByRole('button')).not.toBeInTheDocument()
    expect(readOnlyHeading).toHaveTextContent('Homepage')
    expect(screen.queryByRole('button', { name: 'Share' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Copy link' })).toBeInTheDocument()
  })
})
