/**
 * What a message row shows, and what it offers. Hiding a control is a courtesy
 * and not authorization — `check_editable` and `check_deletable` are the rules,
 * unit-tested in Messaging — so these tests are about the offer.
 *
 * Every action sits behind the row's "⋯" menu button (gh-8): the menu is in a
 * portal, so its items are found with `screen`, never `within(row)`.
 */

import { act, fireEvent, screen, within } from '@testing-library/react'
import { cloneElement } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import type { Message } from '../../lib/api/messaging'
import { aMessage } from '../../test/factories'
import { renderWithProviders } from '../../test/render'
import { MessageItem } from './MessageItem'

const ADA = '0199a000-0000-7000-8000-00000000000a'
const GRACE = '0199a000-0000-7000-8000-00000000000b'

function itemElement(
  message: Message,
  viewer: { userId?: string; myRole?: string | null } = {},
  handlers: { onEdit?: () => void; onDelete?: () => void; onOpenThread?: () => void } = {},
) {
  return (
    <MessageItem
      key={message.id}
      message={message}
      authorName="Ada Lovelace"
      userId={viewer.userId ?? ADA}
      myRole={viewer.myRole ?? null}
      editError={undefined}
      editPending={false}
      onEdit={handlers.onEdit ?? vi.fn()}
      onDelete={handlers.onDelete ?? vi.fn()}
      onToggleReaction={vi.fn()}
      onOpenThread={handlers.onOpenThread}
    />
  )
}

function renderItem(
  message: Message,
  viewer: { userId?: string; myRole?: string | null } = {},
  options: { onOpenThread?: () => void } = {},
) {
  const onEdit = vi.fn()
  const onDelete = vi.fn()
  const view = renderWithProviders(itemElement(message, viewer, { onEdit, onDelete, ...options }))
  return { ...view, onEdit, onDelete }
}

const actions = (row?: HTMLElement) =>
  (row ? within(row) : screen).getByRole('button', { name: 'Message actions' })
const items = () => screen.getAllByRole('menuitem').map((e) => e.textContent?.trim())
const menus = () => screen.queryAllByRole('menu')

describe('MessageItem', () => {
  it('shows its author and the time it was sent', () => {
    const message = aMessage({
      authorId: ADA,
      body: 'the eagle has landed',
      createdAt: '2026-09-15T09:30:00Z',
    })

    renderItem(message)

    expect(screen.getByText('Ada Lovelace')).toBeInTheDocument()
    expect(screen.getByText('the eagle has landed')).toBeInTheDocument()
    const shown = new Date(message.createdAt).toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
    })
    expect(screen.getByText(shown).closest('time')).toHaveAttribute('dateTime', message.createdAt)
  })

  it('marks a message that has been edited', () => {
    renderItem(aMessage({ authorId: ADA, editedAt: '2026-09-15T09:31:00Z' }))

    expect(screen.getByText('(edited)')).toBeInTheDocument()
  })

  it('does not mark a message nobody edited', () => {
    renderItem(aMessage({ authorId: ADA }))

    expect(screen.queryByText('(edited)')).not.toBeInTheDocument()
  })
})

describe('MessageItem — the jump-to highlight (gh-34 Req 11)', () => {
  const classesOf = (row: HTMLElement) => Array.from(row.classList)

  it('a message jumped to is lime, not violet; one not jumped to is neither', () => {
    const message = aMessage({ authorId: ADA, body: 'jumped to' })
    const view = renderWithProviders(cloneElement(itemElement(message), { highlighted: true }))

    const lit = screen.getByText('jumped to').closest('article') as HTMLElement
    expect(lit).toHaveAttribute('data-highlighted', 'true')
    // "Lime is about you": your current place, as a token and not the paper's violet.
    expect(classesOf(lit).some((name) => /^bg-you(\/\d+)?$/.test(name))).toBe(true)
    expect(classesOf(lit).some((name) => /^bg-accent/.test(name))).toBe(false)

    // The neighbour: the same row once the highlight has faded carries neither.
    view.rerender(cloneElement(itemElement(message), { highlighted: false }))
    const plain = screen.getByText('jumped to').closest('article') as HTMLElement
    expect(plain).not.toHaveAttribute('data-highlighted')
    expect(classesOf(plain).some((name) => /^bg-you(\/\d+)?$/.test(name))).toBe(false)
    expect(classesOf(plain).some((name) => /^bg-accent/.test(name))).toBe(false)
  })
})

describe('MessageItem — the "⋯" menu', () => {
  it('has no hover-revealed row: before "⋯" is pressed no React, Reply, Edit or Delete control is in the document; after, Edit is a menuitem', async () => {
    const { user } = renderItem(aMessage({ authorId: ADA }), {}, { onOpenThread: vi.fn() })

    // jsdom ignores `opacity-0`, so a row hidden by CSS is still in the DOM: it must not be.
    expect(
      screen.queryAllByRole('button', { name: /^(Add a reaction|React|Reply in thread|Edit|Delete)$/ }),
    ).toHaveLength(0)
    expect(screen.queryAllByRole('menuitem')).toHaveLength(0)

    await user.click(actions())

    expect(screen.getByRole('menuitem', { name: 'Edit' })).toBeInTheDocument()
  })

  it('your own message’s "⋯" offers React, Reply in thread, Edit, Delete', async () => {
    const { user } = renderItem(aMessage({ authorId: ADA }), { userId: ADA, myRole: 'member' }, {
      onOpenThread: vi.fn(),
    })

    await user.click(actions())

    expect(items()).toEqual(['React', 'Reply in thread', 'Copy link', 'Edit', 'Delete'])
  })

  it('"⋯" on Grace’s message offers React, Reply in thread and Copy link only', async () => {
    const { user } = renderItem(aMessage({ authorId: GRACE, body: 'shipping this afternoon' }), {
      userId: ADA,
      myRole: 'member',
    }, { onOpenThread: vi.fn() })

    await user.click(actions())

    expect(items()).toEqual(['React', 'Reply in thread', 'Copy link'])
  })

  it('a channel admin’s "⋯" on someone else’s message offers Delete, never Edit', async () => {
    const { user } = renderItem(aMessage({ authorId: GRACE }), { userId: ADA, myRole: 'admin' })

    await user.click(actions())

    expect(items()).toEqual(['React', 'Copy link', 'Delete'])
  })

  it('a tombstone’s "⋯" offers Copy link alone — the live message beside it offers more', async () => {
    const { user } = renderWithProviders(
      <>
        {itemElement(aMessage({ authorId: ADA, body: 'still here' }), { myRole: 'admin' })}
        {itemElement(
          aMessage({
            authorId: ADA,
            body: '',
            editedAt: '2026-09-15T09:31:00Z',
            deletedAt: '2026-09-15T09:32:00Z',
          }),
          { myRole: 'admin' },
        )}
      </>,
    )
    const [live, tombstone] = screen.getAllByRole('article')

    expect(within(tombstone).getByText('This message was deleted.')).toBeInTheDocument()
    expect(within(tombstone).queryByText('(edited)')).not.toBeInTheDocument()
    await user.click(actions(live))
    expect(items()).toEqual(['React', 'Copy link', 'Edit', 'Delete'])
    await user.click(actions(tombstone))
    expect(items()).toEqual(['Copy link'])
  })

  it('a pending message has no "⋯" — the confirmed one beside it does', () => {
    renderWithProviders(
      <>
        {itemElement(aMessage({ authorId: ADA, body: 'delivered' }))}
        {itemElement(aMessage({ id: 'temp:1234', authorId: ADA, body: 'lunch is at one' }))}
      </>,
    )
    const [confirmed, pending] = screen.getAllByRole('article')

    expect(actions(confirmed)).toBeInTheDocument()
    expect(within(pending).getByText('lunch is at one')).toBeInTheDocument()
    expect(within(pending).queryByRole('button', { name: 'Message actions' })).not.toBeInTheDocument()
  })

  it('choosing Edit closes the menu and puts focus in the editor', async () => {
    const { user } = renderItem(aMessage({ authorId: ADA }))
    await user.click(actions())

    await user.click(screen.getByRole('menuitem', { name: 'Edit' }))

    expect(menus()).toHaveLength(0)
    expect(screen.getByRole('textbox', { name: 'Edit message' })).toHaveFocus()
  })

  it('editing through the menu sends the version it holds; after Enter, focus is on "⋯" and no menu is open', async () => {
    const message = aMessage({ authorId: ADA, body: 'teh plan', version: 2 })
    const { user, onEdit } = renderItem(message)
    await user.click(actions())
    await user.click(screen.getByRole('menuitem', { name: 'Edit' }))

    const input = screen.getByRole('textbox', { name: 'Edit message' })
    await user.clear(input)
    await user.type(input, 'the plan{Enter}')

    expect(onEdit).toHaveBeenCalledExactlyOnceWith('the plan', 2)
    expect(screen.queryByRole('textbox', { name: 'Edit message' })).not.toBeInTheDocument()
    expect(actions()).toHaveFocus()
    expect(menus()).toHaveLength(0)
  })

  it('Escape in the editor cancels; focus returns to "⋯" and the menu stays shut', async () => {
    const { user, onEdit } = renderItem(aMessage({ authorId: ADA, body: 'as it was' }))
    await user.click(actions())
    await user.click(screen.getByRole('menuitem', { name: 'Edit' }))
    expect(screen.getByRole('textbox', { name: 'Edit message' })).toHaveFocus()

    await user.keyboard('{Escape}')

    expect(screen.queryByRole('textbox', { name: 'Edit message' })).not.toBeInTheDocument()
    expect(screen.getByText('as it was')).toBeInTheDocument()
    expect(onEdit).not.toHaveBeenCalled()
    expect(actions()).toHaveFocus()
    expect(menus()).toHaveLength(0)
  })

  it('Delete in the menu asks for a delete once', async () => {
    const { user, onDelete } = renderItem(aMessage({ authorId: ADA }))
    await user.click(actions())

    await user.click(screen.getByRole('menuitem', { name: 'Delete' }))

    expect(onDelete).toHaveBeenCalledOnce()
  })

  it('keyboard only: Tab reaches "⋯", Enter opens it, ArrowDown reaches Reply in thread, Enter opens the thread', async () => {
    const onOpenThread = vi.fn()
    const { user } = renderItem(aMessage({ authorId: GRACE }), {}, { onOpenThread })

    await user.tab()
    expect(screen.getByRole('button', { name: 'Message actions' })).toHaveFocus()
    await user.keyboard('{Enter}')
    expect(screen.getByRole('menuitem', { name: 'React' })).toHaveFocus()
    await user.keyboard('{ArrowDown}')
    expect(screen.getByRole('menuitem', { name: 'Reply in thread' })).toHaveFocus()
    await user.keyboard('{Enter}')

    expect(onOpenThread).toHaveBeenCalledOnce()
  })
})

describe('MessageItem — Copy link (gh-19 Req 2)', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    vi.useRealTimers()
  })

  const CHANNEL = 'channel-general'
  const NOTICE = 'Link copied'
  const REFUSED = "Couldn't copy the link."

  /**
   * Fire the clicks rather than `user.click`: user-event waits on `setTimeout`, and
   * these tests fake that clock to pin the two seconds. The clipboard is user-event's
   * stub, attached to `navigator` by `renderWithProviders`' `userEvent.setup()`.
   */
  async function copy() {
    fireEvent.click(actions())
    fireEvent.click(screen.getByRole('menuitem', { name: 'Copy link' }))
    // The write is a promise: let it settle without moving the clock.
    await act(() => vi.advanceTimersByTimeAsync(0))
  }

  const fakeClock = () => vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
  const notice = (text: string) => screen.queryByText(text)

  it('writes the absolute link and says "Link copied" for two seconds', async () => {
    fakeClock()
    const message = aMessage({ authorId: GRACE, channelId: CHANNEL })
    renderItem(message)

    await copy()

    expect(await navigator.clipboard.readText()).toBe(
      `${window.location.origin}/c/${CHANNEL}?message=${message.id}`,
    )
    expect(screen.getByRole('status')).toHaveTextContent(NOTICE)
    await act(() => vi.advanceTimersByTimeAsync(1999))
    expect(notice(NOTICE)).toBeInTheDocument()
    await act(() => vi.advanceTimersByTimeAsync(1))
    expect(notice(NOTICE)).not.toBeInTheDocument()
  })

  it('a second copy restarts the two seconds', async () => {
    fakeClock()
    renderItem(aMessage({ authorId: GRACE, channelId: CHANNEL }))
    await copy()
    await act(() => vi.advanceTimersByTimeAsync(1500))
    expect(notice(NOTICE)).toBeInTheDocument()

    await copy()

    // 1999 after the second copy, 3499 after the first: a timer that was kept would be gone.
    await act(() => vi.advanceTimersByTimeAsync(1999))
    expect(notice(NOTICE)).toBeInTheDocument()
    await act(() => vi.advanceTimersByTimeAsync(1))
    expect(notice(NOTICE)).not.toBeInTheDocument()
  })

  it('a reply’s link names its thread', async () => {
    fakeClock()
    const reply = aMessage({ authorId: GRACE, channelId: CHANNEL, threadRootId: 'the-root' })
    renderItem(reply)

    await copy()

    expect(await navigator.clipboard.readText()).toBe(
      `${window.location.origin}/c/${CHANNEL}?thread=the-root&message=${reply.id}`,
    )
  })

  it('a tombstone copies its link too', async () => {
    fakeClock()
    const gone = aMessage({
      authorId: GRACE,
      channelId: CHANNEL,
      body: '',
      deletedAt: '2026-09-15T09:32:00Z',
    })
    renderItem(gone)

    await copy()

    expect(await navigator.clipboard.readText()).toBe(
      `${window.location.origin}/c/${CHANNEL}?message=${gone.id}`,
    )
    expect(screen.getByRole('status')).toHaveTextContent(NOTICE)
  })

  it('a refused copy says "Couldn’t copy the link." for two seconds, and never "Link copied"', async () => {
    fakeClock()
    renderItem(aMessage({ authorId: GRACE, channelId: CHANNEL }))
    const write = vi.spyOn(navigator.clipboard, 'writeText').mockRejectedValue(new Error('denied'))

    await copy()

    expect(write).toHaveBeenCalledOnce()
    expect(screen.getByRole('status')).toHaveTextContent(REFUSED)
    expect(notice(NOTICE)).not.toBeInTheDocument()
    await act(() => vi.advanceTimersByTimeAsync(1999))
    expect(notice(REFUSED)).toBeInTheDocument()
    await act(() => vi.advanceTimersByTimeAsync(1))
    expect(notice(REFUSED)).not.toBeInTheDocument()
  })

  it('shows no notice before anything is copied', () => {
    renderItem(aMessage({ authorId: GRACE, channelId: CHANNEL }))

    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })
})
