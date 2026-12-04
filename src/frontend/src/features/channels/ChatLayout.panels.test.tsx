/**
 * The wide shell's resizable, hideable sidebar (gh-41 Req 1–9; plan decisions 11–17, 24), through
 * the shell the app really mounts: `ChatLayout` around a page, Auth and Messaging stubbed at the
 * network edge, the socket the fake, and `openTab()` saying what the page remembered.
 *
 * What is read, and where (the code-writer builds to it): the width in the grid `div`'s
 * `style.gridTemplateColumns` (the parent of `main`), the handle by its role and name, Hide in
 * the `<aside>` and Show in `<main>`, and the dot as a `data-dot` span in the Show button.
 * jsdom does no layout, so no pixel is measured — only what the shell asks the browser for.
 */

import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { useEffect } from 'react'
import { describe, expect, it } from 'vitest'

import { auth, messaging, requests } from '../../test/api'
import { aChannel, aSession, aWorkspaceMember } from '../../test/factories'
import { openTab, refuseStorage, storedLayout } from '../../test/panels'
import { renderWithProviders } from '../../test/render'
import { latestSocket } from '../../test/socket'
import { setViewportWidth } from '../../test/viewport'
import { ChatLayout } from './ChatLayout'

const GRACE = 'user-grace'
const general = aChannel({ name: 'general' })
const unreadChannel = aChannel({ name: 'general', unreadCount: 3 })

let mounts = 0

/** A page with a text box and a count of how many times it has mounted. */
function Page() {
  useEffect(() => {
    mounts += 1
  }, [])
  return <textarea aria-label="Page text" />
}

interface Options {
  route?: string
  /** What the Mentions total answers. */
  count?: number
  channels?: ReturnType<typeof aChannel>[]
}

async function renderShell({ route = '/search', count = 0, channels = [general] }: Options = {}) {
  mounts = 0
  const current = aSession({
    workspaces: [{ id: aSession().activeWorkspaceId as string, name: 'Analytical Engines', role: 'owner' }],
  })
  auth.members([
    aWorkspaceMember({ id: current.profile.id, displayName: 'Ada Lovelace' }),
    aWorkspaceMember({ id: GRACE, displayName: 'Grace Hopper' }),
  ])
  auth.preferences({})
  messaging.get('/api/v1/channels', { items: channels, nextCursor: null })
  messaging.get('/api/v1/mentions/count', { newCount: count })
  const view = renderWithProviders(
    <ChatLayout current={current}>
      <Page />
    </ChatLayout>,
    { route },
  )
  // Present whether the sidebar shows or not: the shell's only complementary landmark.
  const aside = await screen.findByRole('complementary', { hidden: true })
  return { ...view, aside }
}

const main = () => screen.getByRole('main')
const columns = () => (main().parentElement as HTMLElement).style.gridTemplateColumns
const handle = () => screen.getByRole('separator', { name: 'Resize sidebar' })
const handleAnywhere = () => screen.queryByRole('separator', { name: 'Resize sidebar', hidden: true })
const hide = () => screen.getByRole('button', { name: 'Hide sidebar' })
const show = () => within(main()).getByRole('button', { name: /^Show sidebar/ })
const showAnywhere = () => screen.queryByRole('button', { name: /^Show sidebar/, hidden: true })
const hideAnywhere = () => screen.queryByRole('button', { name: 'Hide sidebar', hidden: true })
const chord = (target: Element, extra: KeyboardEventInit = { ctrlKey: true }) =>
  fireEvent.keyDown(target, { key: '\\', ...extra })
const down = (x: number) => fireEvent.pointerDown(handle(), { clientX: x, pointerId: 1 })
const move = (x: number) => fireEvent.pointerMove(handle(), { clientX: x, pointerId: 1 })
const up = (x: number) => fireEvent.pointerUp(handle(), { clientX: x, pointerId: 1 })
const isHidden = (aside: HTMLElement) => aside.hasAttribute('hidden')

describe('ChatLayout — the sidebar’s width', () => {
  it('first visit: a 256px sidebar with its handle and Hide', async () => {
    openTab()
    const { aside } = await renderShell()

    expect(columns()).toBe('256px minmax(0, 1fr)')
    expect(handle()).toHaveAttribute('aria-valuenow', '256')
    expect(within(aside).getByRole('button', { name: 'Hide sidebar' })).toBeInTheDocument()
    expect(within(aside).getByRole('separator', { name: 'Resize sidebar' })).toBe(handle())
  })

  it('a stored width is the width', async () => {
    openTab({ sidebarWidth: 320 })
    await renderShell()

    expect(columns()).toBe('320px minmax(0, 1fr)')
    expect(handle()).toHaveAttribute('aria-valuenow', '320')
  })

  it('an arrow widens the sidebar and is saved', async () => {
    openTab()
    const { user } = await renderShell()

    handle().focus()
    await user.keyboard('{ArrowRight}')

    expect(columns()).toBe('272px minmax(0, 1fr)')
    expect(storedLayout()?.sidebarWidth).toBe(272)
  })

  it('a drag moves the grid live and saves on release', async () => {
    openTab()
    await renderShell()

    down(100)
    move(140)

    expect(columns()).toBe('296px minmax(0, 1fr)')
    expect(storedLayout()).toBeNull()

    // A move after the first still follows: the drag survives the renders it causes.
    move(150)
    expect(columns()).toBe('306px minmax(0, 1fr)')

    up(150)

    expect(columns()).toBe('306px minmax(0, 1fr)')
    expect(storedLayout()?.sidebarWidth).toBe(306)
  })

  it('refused storage: defaults, and Hide still hides', async () => {
    refuseStorage()
    openTab()
    const { aside, user } = await renderShell()

    expect(columns()).toBe('256px minmax(0, 1fr)')

    await user.click(hide())

    expect(isHidden(aside)).toBe(true)
    expect(show()).toBeInTheDocument()
  })
})

describe('ChatLayout — hiding', () => {
  it('Hide hides it, Show brings it back at its width, and focus follows', async () => {
    openTab()
    const { aside, user } = await renderShell()
    handle().focus()
    await user.keyboard('{ArrowRight}')
    expect(columns()).toBe('272px minmax(0, 1fr)')

    await user.click(hide())

    expect(isHidden(aside)).toBe(true)
    expect(columns()).toBe('minmax(0, 1fr)')
    expect(handleAnywhere()).not.toBeInTheDocument()
    await waitFor(() => expect(show()).toHaveFocus())
    expect(storedLayout()?.sidebarHidden).toBe(true)

    await user.click(show())

    expect(isHidden(aside)).toBe(false)
    expect(columns()).toBe('272px minmax(0, 1fr)')
    await waitFor(() => expect(hide()).toHaveFocus())
    expect(storedLayout()).toMatchObject({ sidebarWidth: 272, sidebarHidden: false })
  })

  it('a stored hidden sidebar opens hidden', async () => {
    openTab({ sidebarHidden: true })
    const { aside } = await renderShell()

    expect(isHidden(aside)).toBe(true)
    expect(show()).toBeInTheDocument()
    expect(columns()).toBe('minmax(0, 1fr)')
    expect(handleAnywhere()).not.toBeInTheDocument()
  })

  it('hiding, showing and dragging never remount the page', async () => {
    openTab()
    const { user } = await renderShell()
    const box = screen.getByRole('textbox', { name: 'Page text' })
    expect(mounts).toBe(1)

    await user.click(hide())
    await user.click(show())
    down(100)
    move(140)
    up(140)
    chord(document.body)
    chord(document.body)

    expect(mounts).toBe(1)
    expect(box).toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: 'Page text' })).toBe(box)
  })
})

describe('ChatLayout — Ctrl+\\ and Cmd+\\', () => {
  it('toggle it; a plain backslash types', async () => {
    openTab()
    const { aside, user } = await renderShell()
    const box = screen.getByRole('textbox', { name: 'Page text' })

    chord(document.body, { ctrlKey: true })
    expect(isHidden(aside)).toBe(true)
    expect(storedLayout()?.sidebarHidden).toBe(true)

    chord(document.body, { metaKey: true })
    expect(isHidden(aside)).toBe(false)

    // A plain backslash is text: the shell takes no part, and the key is not prevented.
    await user.type(box, 'a\\b')
    expect(box).toHaveValue('a\\b')
    expect(chord(box, {})).toBe(true)
    expect(isHidden(aside)).toBe(false)

    // Shift added: a different chord, ignored.
    expect(chord(document.body, { ctrlKey: true, shiftKey: true })).toBe(true)
    expect(isHidden(aside)).toBe(false)

    // The chord itself is taken: the browser gets no default for it.
    expect(chord(document.body, { ctrlKey: true })).toBe(false)
    expect(isHidden(aside)).toBe(true)
  })

  it('keeps focus where it is, unless the sidebar held it', async () => {
    openTab()
    const { aside } = await renderShell()
    const box = screen.getByRole('textbox', { name: 'Page text' })
    box.focus()

    chord(box)

    expect(isHidden(aside)).toBe(true)
    expect(box).toHaveFocus()

    chord(box)
    expect(isHidden(aside)).toBe(false)
    const link = within(aside).getByRole('link', { name: 'Search' })
    link.focus()

    chord(link)

    expect(isHidden(aside)).toBe(true)
    await waitFor(() => expect(show()).toHaveFocus())
  })

  it('showing with focus on Show moves it to Hide, not to the page body', async () => {
    openTab()
    const { aside, user } = await renderShell()
    await user.click(hide())
    await waitFor(() => expect(show()).toHaveFocus())

    chord(show())

    expect(isHidden(aside)).toBe(false)
    await waitFor(() => expect(hide()).toHaveFocus())
    expect(document.body).not.toHaveFocus()
  })

  it('mid-drag hides the sidebar and saves the width the drag began at', async () => {
    openTab()
    const { aside } = await renderShell()
    down(100)
    move(140)
    expect(columns()).toBe('296px minmax(0, 1fr)')
    expect(document.documentElement).toHaveAttribute('data-resizing')

    chord(document.body)

    expect(isHidden(aside)).toBe(true)
    expect(storedLayout()).toEqual({ sidebarWidth: 256, rightWidth: 320, sidebarHidden: true })
    expect(document.documentElement).not.toHaveAttribute('data-resizing')

    fireEvent.click(show())
    // Not 296: the drag was cancelled when the handle went, not left half-applied.
    expect(columns()).toBe('256px minmax(0, 1fr)')
  })
})

describe('ChatLayout — narrow, and back to wide', () => {
  it('narrow ignores all of it, and wide brings it back', async () => {
    openTab({ sidebarWidth: 320, sidebarHidden: true })
    const { aside, user } = await renderShell()
    // The positive half: wide, hidden, with Show.
    expect(show()).toBeInTheDocument()

    setViewportWidth(600)

    expect(handleAnywhere()).not.toBeInTheDocument()
    expect(hideAnywhere()).not.toBeInTheDocument()
    expect(showAnywhere()).not.toBeInTheDocument()
    chord(document.body)
    expect(screen.queryByRole('dialog', { name: 'Sidebar' })).not.toBeInTheDocument()
    expect(storedLayout()).toMatchObject({ sidebarWidth: 320, sidebarHidden: true })

    await user.click(screen.getByRole('button', { name: 'Open sidebar' }))
    expect(screen.getByRole('dialog', { name: 'Sidebar' })).toBe(aside)
    expect(hideAnywhere()).not.toBeInTheDocument()
    expect(handleAnywhere()).not.toBeInTheDocument()

    setViewportWidth(1024)

    expect(isHidden(aside)).toBe(true)
    expect(columns()).toBe('minmax(0, 1fr)')
    await user.click(show())
    expect(columns()).toBe('320px minmax(0, 1fr)')
  })

  it('narrow with the sidebar never hidden has no handle and no Hide, drawer closed or open', async () => {
    openTab()
    const { user } = await renderShell()
    // The positive half: wide, same tab, both are there.
    expect(handle()).toBeInTheDocument()
    expect(hide()).toBeInTheDocument()

    setViewportWidth(600)

    expect(handleAnywhere()).not.toBeInTheDocument()
    expect(hideAnywhere()).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Open sidebar' }))
    expect(screen.getByRole('dialog', { name: 'Sidebar' })).toBeInTheDocument()
    expect(handleAnywhere()).not.toBeInTheDocument()
    expect(hideAnywhere()).not.toBeInTheDocument()

    setViewportWidth(1024)

    await waitFor(() => expect(handle()).toBeInTheDocument())
    expect(hide()).toBeInTheDocument()
  })

  it('a hidden sidebar’s drawer closing into wide hands focus to Show', async () => {
    openTab({ sidebarHidden: true })
    setViewportWidth(600)
    const { user, aside } = await renderShell()
    await user.click(screen.getByRole('button', { name: 'Open sidebar' }))
    const drawer = await screen.findByRole('dialog', { name: 'Sidebar' })
    await waitFor(() => expect(drawer.contains(document.activeElement)).toBe(true))
    expect(aside).toBe(drawer)

    setViewportWidth(1024)

    await waitFor(() => expect(show()).toHaveFocus())
  })
})

describe('ChatLayout — the dot on Show sidebar', () => {
  const dotOf = (button: HTMLElement) => button.querySelector('[data-dot]')

  it('is lime for a mention, paper for unread, none for nothing', async () => {
    openTab({ sidebarHidden: true })

    const mention = await renderShell({ count: 1, channels: [unreadChannel] })
    const lime = await within(main()).findByRole('button', { name: 'Show sidebar, new mentions' })
    expect(dotOf(lime)).toHaveAttribute('data-dot', 'mention')
    expect(dotOf(lime)).toHaveClass('bg-you', 'border-ink')
    mention.unmount()

    const unread = await renderShell({ count: 0, channels: [unreadChannel] })
    const paper = await within(main()).findByRole('button', { name: 'Show sidebar, unread messages' })
    expect(dotOf(paper)).toHaveAttribute('data-dot', 'unread')
    expect(dotOf(paper)).toHaveClass('bg-surface-sunken', 'border-ink')
    unread.unmount()

    await renderShell({ count: 0, channels: [general] })
    const plain = await within(main()).findByRole('button', { name: 'Show sidebar' })
    // The lists have answered: nothing unread is a button with no dot.
    await waitFor(() => expect(requests().some((r) => r.url.pathname === '/api/v1/channels')).toBe(true))
    await act(() => new Promise<void>((resolve) => setTimeout(resolve, 25)))
    expect(dotOf(plain)).toBeNull()
  })

  it('turns lime when a mention arrives while hidden', async () => {
    openTab({ sidebarHidden: true })
    await renderShell({ count: 0 })
    await within(main()).findByRole('button', { name: 'Show sidebar' })
    await waitFor(() => expect(requests().some((r) => r.url.pathname === '/api/v1/mentions/count')).toBe(true))

    messaging.get('/api/v1/mentions/count', { newCount: 1 })
    act(() => latestSocket().serverEmit('mentions_changed', { channelId: general.id }))

    expect(
      await within(main()).findByRole('button', { name: 'Show sidebar, new mentions' }),
    ).toBeInTheDocument()
  })

  it('reads the sidebar’s own queries: one channel list and one count, not a second fetch', async () => {
    openTab({ sidebarHidden: true })
    await renderShell({ count: 0, channels: [unreadChannel] })
    await within(main()).findByRole('button', { name: 'Show sidebar, unread messages' })
    await waitFor(() =>
      expect(requests().filter((r) => r.url.pathname === '/api/v1/mentions/count')).toHaveLength(1),
    )
    await act(() => new Promise<void>((resolve) => setTimeout(resolve, 25)))

    const gets = (path: string) =>
      requests().filter((r) => r.method === 'GET' && r.url.pathname === path)
    expect(gets('/api/v1/channels')).toHaveLength(1)
    expect(gets('/api/v1/mentions/count')).toHaveLength(1)
  })
})

describe('ChatLayout — every page it wraps', () => {
  it.each(['/search', '/mentions', '/d'])('%s resizes and hides, and has no right column', async (route) => {
    openTab()
    await renderShell({ route })

    expect(handle()).toBeInTheDocument()
    expect(hide()).toBeInTheDocument()
    expect(screen.queryByRole('separator', { name: 'Resize panel', hidden: true })).not.toBeInTheDocument()
  })
})
