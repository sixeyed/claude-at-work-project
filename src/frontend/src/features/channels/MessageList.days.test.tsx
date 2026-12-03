/**
 * Day dividers in the channel's message list (gh-31 Req 5, decision 20): a `role="separator"`
 * named "Today", "Yesterday" or the date, before the first message of each local day, and the
 * unread "New messages" divider still one, after the day's.
 *
 * Only `Date` is faked (`toFake: ['Date']`): the list's own queries and the helpers' waits keep
 * real timers. Messages are built with local `new Date(y, m, d, …)`.
 */

import { screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import type { Message } from '../../lib/api/messaging'
import { auth, messaging } from '../../test/api'
import {
  aMessage,
  aMessagePage,
  aWorkspaceMember,
  messageIdAt,
  WORKSPACE_ID,
} from '../../test/factories'
import { setPageAttention } from '../../test/page'
import { renderWithProviders } from '../../test/render'
import { FakeSocket } from '../../test/socket'
import { MessageList } from './MessageList'

const CHANNEL = 'channel-general'
const ADA = 'user-ada'
const GRACE = 'user-grace'

const at = (day: number, hour: number) => new Date(2026, 8, day, hour, 0, 0).toISOString()
const m = (n: number, createdAt: string) =>
  aMessage({ id: messageIdAt(n), channelId: CHANNEL, authorId: GRACE, body: `message ${n}`, createdAt })

/** Two messages yesterday (the 14th), two today (the 15th). */
const history = () => [m(1, at(14, 10)), m(2, at(14, 11)), m(3, at(15, 9)), m(4, at(15, 10))]

function renderList(messages: Message[], lastReadId: string | null = null) {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 8, 15, 12, 0, 0))
  auth.members([aWorkspaceMember({ id: ADA }), aWorkspaceMember({ id: GRACE })])
  messaging.get('/api/v1/channels/{channel_id}/messages', aMessagePage([...messages].reverse()))
  // Not visible, not focused: nothing marks anything read, so the marker handed in is the only one.
  setPageAttention({ visible: false, focused: false })
  return renderWithProviders(
    <MessageList
      accessToken="token"
      workspaceId={WORKSPACE_ID}
      channelId={CHANNEL}
      userId={ADA}
      myRole={null}
      lastReadId={lastReadId}
      channelFetching={false}
    />,
    { socket: new FakeSocket('token') },
  )
}

afterEach(() => {
  vi.useRealTimers()
})

const separator = (name: string) => screen.queryByRole('separator', { name })
const articles = () => screen.getAllByRole('article')
const before = (a: Element, b: Element) => Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING)

describe('MessageList — day dividers', () => {
  it('draws a separator before the first message of each day, and only one per day', async () => {
    renderList(history())
    await screen.findByText('message 4')

    const yesterday = separator('Yesterday')
    const today = separator('Today')
    expect(yesterday).toBeInTheDocument()
    expect(today).toBeInTheDocument()
    const [m1, m2, m3, m4] = articles()
    // Yesterday's rule opens yesterday; today's opens today, between the two days.
    expect(before(yesterday as Element, m1)).toBe(true)
    expect(before(m2, today as Element)).toBe(true)
    expect(before(today as Element, m3)).toBe(true)
    // One per day, not one per message: four messages, two separators, neither inside its day.
    expect(screen.getAllByRole('separator')).toHaveLength(2)
    expect(before(m1, yesterday as Element)).toBe(false)
    expect(before(m3, today as Element)).toBe(false)
    expect(m4).toBeInTheDocument()
  })

  it('the message column takes the gutter variable, not a fixed 24px (Req 12)', async () => {
    renderList(history())
    await screen.findByText('message 4')

    for (const article of articles()) {
      // The gutter is on the row or on a wrapper around the rows inside the list (plan: `px-(--gutter)`).
      expect(article.closest('[class*="px-(--gutter)"]')).not.toBeNull()
      // And the fixed padding it replaces is gone from the row.
      expect(article).not.toHaveClass('px-6')
    }
  })

  it('the New messages divider is still one, after the day’s', async () => {
    // Read up to message 2: the first unread one is today's first.
    renderList(history(), messageIdAt(2))
    await screen.findByRole('separator', { name: 'New messages' })

    const unread = screen.getAllByRole('separator', { name: 'New messages' })
    expect(unread).toHaveLength(1)
    const today = separator('Today') as Element
    expect(today).toBeInTheDocument()
    const [, , m3] = articles()
    expect(before(today, unread[0])).toBe(true)
    expect(before(unread[0], m3)).toBe(true)
    // And yesterday's is still there, before both.
    expect(before(separator('Yesterday') as Element, today)).toBe(true)
  })
})
