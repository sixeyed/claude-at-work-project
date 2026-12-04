/**
 * Page keys in the message list (gh-41 Req 10; plan decisions 20, 21, 23): the list is a named,
 * focusable region, and PageUp, PageDown, Home and End scroll it from itself or from a button in
 * it — not from a text field, an open menu, or with a modifier held.
 *
 * jsdom does no layout, so the scroller is given one: client 400, height 2000. **Every start
 * position is set after the first load** — a fresh list writes `scrollTop = scrollHeight` as its
 * rows arrive, and `giveLayout` remembers writes — so each number below is from `scrollTop`
 * 1000: PageDown 1350, PageUp 650, Home 0, End 1600 (seven-eighths of 400 is 350).
 */

import { fireEvent, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { auth, messaging } from '../../test/api'
import { aMessage, aMessagePage, aWorkspaceMember, WORKSPACE_ID } from '../../test/factories'
import { giveLayout } from '../../test/layout'
import { renderWithProviders } from '../../test/render'
import { MessageList } from './MessageList'

const CHANNEL = 'channel-general'
const ADA = 'user-ada'
const GRACE = 'user-grace'

const fromGrace = aMessage({ channelId: CHANNEL, authorId: GRACE, body: 'a message from Grace' })
const mine = aMessage({ channelId: CHANNEL, authorId: ADA, body: 'a message of mine' })

async function renderList() {
  auth.members([
    aWorkspaceMember({ id: ADA, displayName: 'Ada Lovelace' }),
    aWorkspaceMember({ id: GRACE, displayName: 'Grace Hopper' }),
  ])
  messaging.get('/api/v1/channels/{channel_id}/messages', aMessagePage([mine, fromGrace]))
  const view = renderWithProviders(
    <MessageList
      accessToken="token"
      workspaceId={WORKSPACE_ID}
      channelId={CHANNEL}
      userId={ADA}
      myRole={null}
      lastReadId={null}
      channelFetching={false}
    />,
  )
  await screen.findByText('a message from Grace')
  return view
}

/** The list's scroller, found without its new role: the parent of its rows. */
const scroller = () => screen.getAllByRole('article')[0].parentElement as HTMLElement
const region = () => screen.getByRole('region', { name: 'Messages' })
const key = (target: Element, name: string, mods: KeyboardEventInit = {}) =>
  fireEvent.keyDown(target, { key: name, ...mods })

/** The scroller at 1000 of 2000 in a 400px viewport, once its rows have shown. */
function startAt1000() {
  giveLayout(scroller(), { clientHeight: 400, scrollHeight: 2000, scrollTop: 1000 })
  return scroller()
}

describe('MessageList — the list as a focus target', () => {
  it('is in the Tab order, named, and still the focus fallback', async () => {
    await renderList()

    expect(region()).toHaveAttribute('tabindex', '0')
    expect(region()).toHaveAttribute('data-focus-fallback')
    expect(region()).toBe(scroller())
  })
})

describe('MessageList — page keys', () => {
  it('PageDown, PageUp, Home and End scroll the focused list', async () => {
    await renderList()
    const list = startAt1000()
    list.focus()

    key(region(), 'PageDown')
    expect(list.scrollTop).toBe(1350)

    key(region(), 'PageUp')
    expect(list.scrollTop).toBe(1000)

    key(region(), 'Home')
    expect(list.scrollTop).toBe(0)

    key(region(), 'End')
    expect(list.scrollTop).toBe(1600)
  })

  it('a page key from a row’s ⋯ pages; from its open menu it does not', async () => {
    const { user } = await renderList()
    const list = startAt1000()
    const opener = within(screen.getByText('a message from Grace').closest('article') as HTMLElement).getByRole(
      'button',
      { name: 'Message actions' },
    )

    key(opener, 'PageDown')
    expect(list.scrollTop).toBe(1350)

    await user.click(opener)
    const menu = await screen.findByRole('menu')
    key(within(menu).getAllByRole('menuitem')[0], 'PageDown')

    expect(list.scrollTop).toBe(1350)
  })

  it('a page key with Shift held does nothing', async () => {
    await renderList()
    const list = startAt1000()

    key(region(), 'PageDown', { shiftKey: true })
    expect(list.scrollTop).toBe(1000)

    key(region(), 'PageDown')
    expect(list.scrollTop).toBe(1350)
  })

  it('a page key the list takes is not left to the browser', async () => {
    await renderList()
    startAt1000()

    expect(key(region(), 'PageDown')).toBe(false)
    expect(key(region(), 'ArrowDown')).toBe(true)
  })

  it('Home in an edit box stays in the text', async () => {
    const { user } = await renderList()
    const list = startAt1000()
    const row = screen.getByText('a message of mine').closest('article') as HTMLElement
    await user.click(within(row).getByRole('button', { name: 'Message actions' }))
    await user.click(await screen.findByRole('menuitem', { name: 'Edit' }))
    const box = await screen.findByRole('textbox', { name: 'Edit message' })

    key(box, 'Home')
    expect(list.scrollTop).toBe(1000)

    // The positive half: from the list itself the same key scrolls.
    list.focus()
    key(region(), 'Home')
    expect(list.scrollTop).toBe(0)
  })
})
