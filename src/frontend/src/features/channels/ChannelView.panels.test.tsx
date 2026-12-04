/**
 * The right column's width and the sidebar's room, through the shell and the real channel view
 * (gh-41 Req 1, 2, 8, 9; plan decisions 5, 10–12a, 19): `ChatLayout` around `ChannelView` under
 * `<Route path="/c/:channelId">`, Messaging and Auth stubbed at the network edge, the socket the
 * fake, `openTab()` saying what the page remembered and `setViewportWidth` the window.
 *
 * Widths are read from what the plan pins: the grid `div`'s `gridTemplateColumns` (the parent of
 * `main`), the thread panel's and the member panel's inline `width`, and `aria-valuenow`. The
 * member panel is the `<aside>` holding the "Members" heading. A thread is open when the URL has
 * `?thread=`; `go()` navigates the way a link does.
 */

import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { Route, Routes, useNavigate, type NavigateFunction } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { snapshot } from '../../lib/auth/session'
import { auth, messaging } from '../../test/api'
import {
  aChannel,
  aMessage,
  aMessagePage,
  aSession,
  aThreadPage,
  aWorkspaceMember,
} from '../../test/factories'
import { openTab, storedLayout } from '../../test/panels'
import { renderWithProviders } from '../../test/render'
import { setViewportWidth } from '../../test/viewport'
import { ChannelView } from './ChannelView'
import { ChatLayout } from './ChatLayout'

vi.mock('../../lib/auth/session', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../lib/auth/session')>()),
  snapshot: vi.fn(() => ({ status: 'loading' })),
}))

const GRACE = 'user-grace'
const GENERAL = 'channel-general'
const DM = 'channel-dm'
const THREAD = '/api/v1/messages/{message_id}/thread' as const

beforeEach(() => {
  vi.mocked(snapshot).mockReturnValue({ status: 'loading' })
})

const rootA = aMessage({
  channelId: GENERAL,
  authorId: GRACE,
  body: 'root A',
  replyCount: 1,
  lastReplyAt: '2026-09-15T10:00:00Z',
})
const replyToA = aMessage({ channelId: GENERAL, threadRootId: rootA.id, authorId: GRACE, body: 'reply to A' })
const rootDm = aMessage({
  channelId: DM,
  authorId: GRACE,
  body: 'a DM root',
  replyCount: 1,
  lastReplyAt: '2026-09-15T10:00:00Z',
})
const replyInDm = aMessage({ channelId: DM, threadRootId: rootDm.id, authorId: GRACE, body: 'a DM reply' })

let go: NavigateFunction

function Spy() {
  go = useNavigate()
  return null
}

const inGeneral = (thread?: boolean) => `/c/${GENERAL}${thread ? `?thread=${rootA.id}` : ''}`
const inDm = (thread?: boolean) => `/c/${DM}${thread ? `?thread=${rootDm.id}` : ''}`

async function renderChannel(route: string) {
  const current = aSession()
  const channels = {
    [GENERAL]: aChannel({ id: GENERAL, name: 'general' }),
    [DM]: aChannel({ id: DM, name: 'dm:pair', kind: 'dm', dmPartnerId: GRACE }),
  }
  messaging.get('/api/v1/channels', { items: Object.values(channels), nextCursor: null })
  messaging.get('/api/v1/channels/{channel_id}', ({ params }) => ({
    ...channels[params.channel_id as keyof typeof channels],
  }))
  messaging.get('/api/v1/channels/{channel_id}/messages', ({ params }) =>
    aMessagePage(params.channel_id === GENERAL ? [rootA] : [rootDm]),
  )
  messaging.get('/api/v1/channels/{channel_id}/members', { items: [], nextCursor: null })
  messaging.get(THREAD, ({ params }) =>
    params.message_id === rootDm.id ? aThreadPage(rootDm, [replyInDm]) : aThreadPage(rootA, [replyToA]),
  )
  auth.members([
    aWorkspaceMember({ id: current.profile.id, displayName: 'Ada Lovelace' }),
    aWorkspaceMember({ id: GRACE, displayName: 'Grace Hopper' }),
  ])
  auth.preferences({})
  const view = renderWithProviders(
    <ChatLayout current={current}>
      <Spy />
      <Routes>
        <Route
          path="/c/:channelId"
          element={
            <ChannelView
              accessToken={current.accessToken}
              workspaceId={current.activeWorkspaceId}
              userId={current.profile.id}
            />
          }
        />
        <Route path="*" element={<p>Elsewhere</p>} />
      </Routes>
    </ChatLayout>,
    { route },
  )
  await screen.findByRole('heading', { name: /general|Grace Hopper/, level: 2 })
  return view
}

const main = () => screen.getByRole('main')
const columns = () => (main().parentElement as HTMLElement).style.gridTemplateColumns
const members = () => screen.getByRole('heading', { name: 'Members' }).closest('aside') as HTMLElement
const thread = () => screen.getByRole('complementary', { name: 'Thread' })
const findThread = () => screen.findByRole('complementary', { name: 'Thread' })
const panelHandle = () => screen.getByRole('separator', { name: 'Resize panel' })
const panelHandleAnywhere = () => screen.queryByRole('separator', { name: 'Resize panel', hidden: true })
const sidebarHandle = () => screen.getByRole('separator', { name: 'Resize sidebar' })
const down = (x: number) => fireEvent.pointerDown(panelHandle(), { clientX: x, pointerId: 1 })
const move = (x: number) => fireEvent.pointerMove(panelHandle(), { clientX: x, pointerId: 1 })
const up = (x: number) => fireEvent.pointerUp(panelHandle(), { clientX: x, pointerId: 1 })
const resizing = () => document.documentElement.hasAttribute('data-resizing')

describe('ChannelView — the right column’s width', () => {
  it('the member panel is 320px with its handle', async () => {
    openTab()
    await renderChannel(inGeneral())

    await screen.findByRole('heading', { name: 'Members' })

    expect(members().style.width).toBe('320px')
    expect(panelHandle()).toHaveAttribute('aria-valuenow', '320')
  })

  it('thread and members share one width', async () => {
    openTab()
    const { user } = await renderChannel(inGeneral(true))
    const panel = await findThread()
    expect(panel.style.width).toBe('320px')

    panelHandle().focus()
    await user.keyboard('{ArrowLeft}')

    expect(thread().style.width).toBe('336px')
    expect(storedLayout()?.rightWidth).toBe(336)

    await user.click(within(thread()).getByRole('button', { name: 'Close thread' }))
    await screen.findByRole('heading', { name: 'Members' })
    expect(members().style.width).toBe('336px')

    act(() => go(inGeneral(true)))
    expect((await findThread()).style.width).toBe('336px')
  })

  it('a DM has a right column only while a thread is open', async () => {
    openTab()
    await renderChannel(inDm())
    expect(panelHandleAnywhere()).not.toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Members' })).not.toBeInTheDocument()

    act(() => go(inDm(true)))

    await findThread()
    expect(panelHandle()).toBeInTheDocument()
  })

  it('a hidden sidebar leaves the right column all but the Show inset', async () => {
    openTab({ sidebarHidden: true, rightWidth: 640 })
    setViewportWidth(1000)
    await renderChannel(inGeneral())

    await screen.findByRole('heading', { name: 'Members' })

    // 1000 − 56 (`<main>`'s pl-14 while Show shows) − 320 (the pane's floor).
    expect(members().style.width).toBe('624px')
  })

  it('a hidden sidebar still keeps the pane at 20rem', async () => {
    openTab({ sidebarHidden: true, rightWidth: 640 })
    setViewportWidth(800)
    await renderChannel(inGeneral())
    await screen.findByRole('heading', { name: 'Members' })

    // 800 − 56 − 320: the inset is taken room, so the pane is never under 320.
    expect(members().style.width).toBe('424px')
    expect(panelHandle()).toHaveAttribute('aria-valuemax', '424')

    // The positive half: with room to spare the saved width shows whole, so the
    // inset is not subtracted from a width that fits anyway.
    setViewportWidth(1100)

    expect(members().style.width).toBe('640px')
  })
})

describe('ChannelView — narrow, and the window', () => {
  it('narrow: no handle, a full-screen thread, and the width back on return', async () => {
    openTab({ rightWidth: 336 })
    await renderChannel(inGeneral(true))
    expect((await findThread()).style.width).toBe('336px')

    setViewportWidth(600)

    expect(panelHandleAnywhere()).not.toBeInTheDocument()
    expect(thread().style.width).toBe('')

    setViewportWidth(1024)

    expect(thread().style.width).toBe('336px')
    expect(panelHandle()).toBeInTheDocument()
  })

  it('a narrow window shrinks the right column first, and a wider one restores it', async () => {
    openTab({ sidebarWidth: 384, rightWidth: 640 })
    setViewportWidth(1000)
    await renderChannel(inGeneral())
    await screen.findByRole('heading', { name: 'Members' })

    expect(columns()).toBe('384px minmax(0, 1fr)')
    expect(members().style.width).toBe('296px')

    setViewportWidth(1400)

    expect(members().style.width).toBe('640px')
    expect(columns()).toBe('384px minmax(0, 1fr)')
    // What was saved is untouched: the window only changes what shows.
    expect(storedLayout()).toEqual({ sidebarWidth: 384, rightWidth: 640 })
  })

  it('leaving the channel gives the sidebar its room back', async () => {
    openTab({ sidebarWidth: 384 })
    setViewportWidth(800)
    await renderChannel(inGeneral())
    await screen.findByRole('heading', { name: 'Members' })
    expect(columns()).toBe('224px minmax(0, 1fr)')

    act(() => go('/search'))

    await screen.findByText('Elsewhere')
    expect(columns()).toBe('384px minmax(0, 1fr)')
  })

  it('an arrow at a reach the window set keeps the saved width', async () => {
    openTab({ sidebarWidth: 384, rightWidth: 640 })
    setViewportWidth(900)
    const { user } = await renderChannel(inGeneral())
    await screen.findByRole('heading', { name: 'Members' })
    expect(columns()).toBe('324px minmax(0, 1fr)')

    sidebarHandle().focus()
    await user.keyboard('{ArrowRight}')

    expect(columns()).toBe('324px minmax(0, 1fr)')
    expect(storedLayout()?.sidebarWidth).toBe(384)

    await user.keyboard('{ArrowLeft}')

    expect(columns()).toBe('308px minmax(0, 1fr)')
    expect(storedLayout()?.sidebarWidth).toBe(308)
  })
})

describe('ChannelView — a drag the page changes under', () => {
  it('a DM’s thread closing mid-drag puts the width back and saves nothing', async () => {
    openTab()
    await renderChannel(inDm(true))
    expect((await findThread()).style.width).toBe('320px')
    down(500)
    move(460)
    expect(thread().style.width).toBe('360px')
    expect(resizing()).toBe(true)

    act(() => go(inDm()))

    await waitFor(() => expect(panelHandleAnywhere()).not.toBeInTheDocument())
    expect(screen.queryByRole('complementary', { name: 'Thread' })).not.toBeInTheDocument()
    expect(storedLayout()).toBeNull()
    expect(resizing()).toBe(false)

    act(() => go(inDm(true)))

    // Not 360: the cancelled drag left nothing behind.
    expect((await findThread()).style.width).toBe('320px')
  })

  it('closing a thread over members mid-drag keeps the drag going', async () => {
    openTab()
    await renderChannel(inGeneral(true))
    await findThread()
    down(500)
    move(460)
    expect(thread().style.width).toBe('360px')

    act(() => go(inGeneral()))

    await screen.findByRole('heading', { name: 'Members' })
    expect(members().style.width).toBe('360px')
    expect(panelHandle()).toBeInTheDocument()
    expect(resizing()).toBe(true)

    up(460)

    expect(storedLayout()?.rightWidth).toBe(360)
    expect(resizing()).toBe(false)
  })
})
