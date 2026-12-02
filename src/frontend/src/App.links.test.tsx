/**
 * A message link opened signed out (gh-19 *Paths*): sign-in remembers the whole
 * route — path **and** query — so the reader lands on the message afterwards.
 *
 * **Green by design.** `App.tsx` already keeps `pathname + search`; this guards it.
 * The wrong build it fails drops `location.search`, which would send a reply link
 * back to the channel with neither its thread nor its message.
 */

import { screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { auth } from './test/api'
import { renderWithProviders } from './test/render'

const RETURN_KEY = 'collabhub.returnTo'
const CHANNEL = '0199a000-0000-7000-8000-00000000c001'
const ROOT = '0199a000-0000-7000-8000-000000000b01'
const REPLY = '0199a000-0000-7000-8000-000000000a01'

type AppModule = typeof import('./App')
let App: AppModule['App']

beforeEach(async () => {
  // A fresh App, and with it a fresh session store: both are module state.
  vi.resetModules()
  ;({ App } = await import('./App'))
  window.sessionStorage.clear()
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('signing in on the way to a message link', () => {
  it('a signed-out visit to a reply link is remembered with its query', async () => {
    // No session to restore: the refresh answers 401, as for a first visit.
    auth.problem('post', '/api/v1/auth/refresh', 401, { title: 'Unauthorized' })
    const assign = vi.fn()
    vi.stubGlobal('location', { ...window.location, assign })
    const { user, location } = renderWithProviders(<App />, {
      route: `/c/${CHANNEL}?thread=${ROOT}&message=${REPLY}`,
    })

    await user.click(await screen.findByRole('button', { name: 'Sign in' }))

    await vi.waitFor(() => expect(assign).toHaveBeenCalled())
    expect(location().pathname).toBe('/sign-in')
    expect(window.sessionStorage.getItem(RETURN_KEY)).toBe(
      `/c/${CHANNEL}?thread=${ROOT}&message=${REPLY}`,
    )
  })
})
