/**
 * The wordmark row and its workspace menu (gh-34 Req 2, decisions 11 and 20).
 *
 * With one workspace the row is the name as text. With more than one it is a menu button: the
 * workspaces are listed only once it is pressed, the current one checked, and choosing another
 * switches as it always did — an exchange of the refresh token for one scoped to that workspace
 * (Conventions §5.4). The session is the real store, set up the way `ChatLayout.test.tsx` does;
 * Auth is stubbed at the network edge. Real time throughout.
 */

import { act, fireEvent, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { Profile, TokenPair, Workspace } from '../../lib/auth/api'
import * as session from '../../lib/auth/session'
import { useSession } from '../../lib/auth/useSession'
import { auth, requests } from '../../test/api'
import { aSession } from '../../test/factories'
import { renderWithProviders } from '../../test/render'
import { WorkspaceSwitcher } from './WorkspaceSwitcher'

const HOME = '0199a000-0000-7000-8000-0000000000a1'
const AWAY = '0199a000-0000-7000-8000-0000000000a2'

const PROFILE: Profile = {
  id: 'user-ada',
  email: 'ada@collabhub.example',
  displayName: 'Ada Lovelace',
  avatarAsset: null,
}
const WORKSPACES: Workspace[] = [
  { id: HOME, name: 'Home', role: 'owner' },
  { id: AWAY, name: 'Away', role: 'member' },
]

function tokenFor(workspaceId: string): string {
  const payload = btoa(JSON.stringify({ wsp: workspaceId }))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '')
  return `header.${payload}.signature`
}
const pair = (workspaceId: string): TokenPair => ({
  accessToken: tokenFor(workspaceId),
  tokenType: 'Bearer',
  expiresIn: 900,
})

const parentKey = vi.fn()
const onNavigate = vi.fn()

/** The switcher as the shell mounts it, inside a parent that listens for keys (decision 11). */
function Harness() {
  const state = useSession()
  if (state.status !== 'signedIn') return null
  return (
    <div onKeyDown={(event) => parentKey(event.key)}>
      <WorkspaceSwitcher current={state.session} onNavigate={onNavigate} />
      <p>somewhere else</p>
    </div>
  )
}

const switchRequests = () =>
  requests().filter((r) => r.url.pathname === '/api/v1/auth/switch-workspace')
const sleep = (ms: number) => act(() => new Promise<void>((resolve) => setTimeout(resolve, ms)))
const menuButton = () => screen.getByRole('button', { name: 'Home' })
const items = () => screen.getAllByRole('menuitemradio')

beforeEach(async () => {
  parentKey.mockReset()
  onNavigate.mockReset()
  auth.me(PROFILE)
  auth.workspaces(WORKSPACES)
  auth.preferences({})
  auth.refresh(pair(HOME))
  await session.restore()
  auth.switchWorkspace(pair(AWAY))
})

describe('WorkspaceSwitcher', () => {
  it('one workspace: the name as text, no button and no menu; two workspaces: a button named "Home" with aria-haspopup="menu" and aria-expanded="false"', async () => {
    const one = renderWithProviders(<WorkspaceSwitcher current={aSession()} />)

    expect(screen.getByText('CollabHub')).toBeVisible()
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
    one.unmount()

    // The positive half: the same component with two workspaces is a menu button named by the
    // current workspace's name alone (the wordmark tile and the chevron are decoration).
    renderWithProviders(<Harness />)
    const button = await screen.findByRole('button', { name: 'Home' })
    expect(button).toHaveAttribute('aria-haspopup', 'menu')
    expect(button).toHaveAttribute('aria-expanded', 'false')
  })

  it('no workspace option shows until the button is pressed; then a menu lists both as menuitemradio, Home checked, Away not', async () => {
    const { user } = renderWithProviders(<Harness />)
    await screen.findByRole('button', { name: 'Home' })

    expect(screen.queryByRole('button', { name: 'Away' })).not.toBeInTheDocument()
    expect(screen.queryByRole('menuitemradio')).not.toBeInTheDocument()
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()

    await user.click(menuButton())

    expect(menuButton()).toHaveAttribute('aria-expanded', 'true')
    const menu = screen.getByRole('menu')
    expect(menu).toContainElement(items()[0])
    expect(items().map((item) => item.textContent)).toEqual(['Home', 'Away'])
    expect(screen.getByRole('menuitemradio', { name: 'Home' })).toHaveAttribute('aria-checked', 'true')
    expect(screen.getByRole('menuitemradio', { name: 'Away' })).toHaveAttribute('aria-checked', 'false')
  })

  it('opening focuses the first item; ArrowDown and ArrowUp move between items and wrap', async () => {
    const { user } = renderWithProviders(<Harness />)
    await screen.findByRole('button', { name: 'Home' })

    await user.click(menuButton())

    const [home, away] = items()
    expect(home).toHaveFocus()
    await user.keyboard('{ArrowDown}')
    expect(away).toHaveFocus()
    // Wrap at the end, and again at the start.
    await user.keyboard('{ArrowDown}')
    expect(home).toHaveFocus()
    await user.keyboard('{ArrowUp}')
    expect(away).toHaveFocus()
    await user.keyboard('{ArrowUp}')
    expect(home).toHaveFocus()
  })

  it('choosing the current one closes the menu and sends nothing; choosing Away sends one switch request with Away’s id, calls onNavigate and closes the menu', async () => {
    const { user } = renderWithProviders(<Harness />)
    await screen.findByRole('button', { name: 'Home' })

    await user.click(menuButton())
    await user.click(screen.getByRole('menuitemradio', { name: 'Home' }))

    // The closed menu is the event the request would follow, so the silence below is after it.
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
    await sleep(50)
    expect(switchRequests()).toHaveLength(0)
    expect(onNavigate).not.toHaveBeenCalled()

    // The positive half: the other item does send it.
    await user.click(menuButton())
    await user.click(screen.getByRole('menuitemradio', { name: 'Away' }))

    await vi.waitFor(() => expect(switchRequests()).toHaveLength(1))
    expect(switchRequests()[0].body).toEqual({ workspaceId: AWAY })
    expect(onNavigate).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
  })

  it('Escape in the menu closes it, focus back on the button, and the parent never sees it; a second Escape, on the button, reaches the parent', async () => {
    const { user } = renderWithProviders(<Harness />)
    await screen.findByRole('button', { name: 'Home' })
    await user.click(menuButton())
    expect(items()[0]).toHaveFocus()

    await user.keyboard('{Escape}')

    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
    expect(menuButton()).toHaveFocus()
    expect(parentKey).not.toHaveBeenCalledWith('Escape')

    // The positive half: with no layer open, the same key goes up to the parent (the drawer).
    await user.keyboard('{Escape}')
    expect(parentKey).toHaveBeenCalledWith('Escape')
  })

  it('a pointer-down outside closes the menu; one inside does not', async () => {
    const { user } = renderWithProviders(<Harness />)
    await screen.findByRole('button', { name: 'Home' })
    await user.click(menuButton())

    fireEvent.pointerDown(screen.getByRole('menu'))
    fireEvent.pointerDown(items()[1])
    expect(screen.getByRole('menu')).toBeInTheDocument()

    fireEvent.pointerDown(screen.getByText('somewhere else'))

    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
  })

  it('the menu is paper: it sits inside focus-on-paper', async () => {
    const { user } = renderWithProviders(<Harness />)
    await screen.findByRole('button', { name: 'Home' })

    await user.click(menuButton())

    expect(screen.getByRole('menu').closest('.focus-on-paper')).not.toBeNull()
  })
})
