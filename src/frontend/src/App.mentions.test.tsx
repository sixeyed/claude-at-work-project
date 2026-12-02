/**
 * The Mentions entry through the real `App` (gh-29 Req 7, decision 27): the first item of
 * the sidebar's nav, above the channels, with the server's total, opening `/mentions`
 * inside the shell. As in `App.designs.test.tsx`, each test imports a fresh `App`.
 */

import { screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { Profile, TokenPair } from './lib/auth/api'
import { auth, messaging } from './test/api'
import { aChannel, aMentionPage, aWorkspaceMember, WORKSPACE_ID } from './test/factories'
import { renderWithProviders } from './test/render'

type AppModule = typeof import('./App')

const ADA = 'user-ada'
const PROFILE: Profile = {
  id: ADA,
  email: 'ada@collabhub.example',
  displayName: 'Ada Lovelace',
  avatarAsset: null,
}
const PAIR: TokenPair = {
  accessToken: `header.${btoa(JSON.stringify({ wsp: WORKSPACE_ID })).replace(/=+$/, '')}.signature`,
  tokenType: 'Bearer',
  expiresIn: 900,
}

let App: AppModule['App']

beforeEach(async () => {
  vi.resetModules()
  window.sessionStorage.clear()
  ;({ App } = await import('./App'))
})

function aReturningUser() {
  auth.refresh(PAIR)
  auth.me(PROFILE)
  auth.workspaces([{ id: WORKSPACE_ID, name: 'Home', role: 'owner' }])
  auth.preferences({})
  auth.members([aWorkspaceMember({ id: ADA, displayName: 'Ada Lovelace' })])
  messaging.get('/api/v1/channels', { items: [aChannel({ name: 'general' })], nextCursor: null })
  messaging.get('/api/v1/mentions/count', { newCount: 2 })
  messaging.get('/api/v1/mentions', aMentionPage([]))
}

describe('reaching Mentions from the shell', () => {
  it('the Mentions entry opens /mentions in the real shell, above the channels', async () => {
    aReturningUser()
    const { user, location } = renderWithProviders(<App />, { route: '/' })
    const entry = await screen.findByRole('link', { name: /^Mentions/ })
    const general = await screen.findByRole('link', { name: /general/ })
    expect(await screen.findByLabelText('2 new mentions')).toBeInTheDocument()
    expect(entry.compareDocumentPosition(general) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()

    await user.click(entry)

    expect(await screen.findByText('Nobody has mentioned you yet.')).toBeInTheDocument()
    expect(location().pathname).toBe('/mentions')
    // Still the shell: Sign out is in the sidebar.
    expect(screen.getByRole('button', { name: 'Sign out' })).toBeInTheDocument()
  })
})
