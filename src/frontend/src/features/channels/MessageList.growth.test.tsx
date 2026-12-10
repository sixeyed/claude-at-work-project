/**
 * A reader at the bottom stays at the bottom when a message already on screen
 * grows (gh-59): a reaction, a thread summary, an edit, an image loading, the
 * unread divider.
 *
 * jsdom does no layout and has no `ResizeObserver`. Geometry is given with
 * `giveLayout` (which records every `scrollTop` write), and the fake observer of
 * `test/resize.ts` fires only when a test calls `fireResize()` — after the test
 * has changed the geometry, as a browser reports a size change after layout.
 * "At the bottom" is a 500px viewport over 1000px, `scrollTop` 500, then a scroll
 * event (the reader's own measurement); "it grows" is `giveLayout` again with the
 * same `scrollTop` and a taller `scrollHeight`, then `fireResize()`.
 *
 * What it does not prove: that a browser reports a row's growth before paint. That
 * is the event loop's order, seen on the preview.
 */

import type { QueryClient } from '@tanstack/react-query'
import { act, fireEvent, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import type { Message } from '../../lib/api/messaging'
import { auth, messaging } from '../../test/api'
import {
  aMessage,
  aMessagePage,
  anAttachment,
  aWorkspaceMember,
  messageIdAt,
  WORKSPACE_ID,
} from '../../test/factories'
import { giveLayout } from '../../test/layout'
import { renderWithProviders } from '../../test/render'
import { fireResize, resizeObserved } from '../../test/resize'
import { MessageList } from './MessageList'
import { messageKeys, upsertMessage } from './useMessages'

const CHANNEL = 'channel-general'
const ADA = 'user-ada'
const GRACE = 'user-grace'
const KEY = messageKeys.list(WORKSPACE_ID, CHANNEL)
const DOWNLOAD = '/api/v1/messages/{message_id}/attachments/{asset_id}/download-url'

const oldest = aMessage({ channelId: CHANNEL, authorId: ADA, body: 'the first message' })
const middle = aMessage({ channelId: CHANNEL, authorId: ADA, body: 'the second message' })
const newest = aMessage({ channelId: CHANNEL, authorId: ADA, body: 'the latest message' })

/** Two pages, newest first on the wire, the way Messaging serves them. */
function stubHistory() {
  messaging.get('/api/v1/channels/{channel_id}/messages', ({ request }) =>
    new URL(request.url).searchParams.get('cursor') === 'older'
      ? aMessagePage([oldest])
      : aMessagePage([newest, middle], 'older'),
  )
}

function deferred() {
  let release!: () => void
  const promise = new Promise<void>((resolve) => {
    release = resolve
  })
  return { promise, release }
}

/** As `stubHistory`, but the older page is held until `held` resolves. */
function stubHistoryHoldingOlder(held: Promise<void>) {
  messaging.get('/api/v1/channels/{channel_id}/messages', async ({ request }) => {
    if (new URL(request.url).searchParams.get('cursor') === 'older') {
      await held
      return aMessagePage([oldest])
    }
    return aMessagePage([newest, middle], 'older')
  })
}

// `onOpenThread` is given because a row shows its thread summary only then.
function renderList(lastReadId: string | null = null) {
  auth.members([
    aWorkspaceMember({ id: ADA, displayName: 'Ada Lovelace' }),
    aWorkspaceMember({ id: GRACE, displayName: 'Grace Hopper' }),
  ])
  return renderWithProviders(
    <MessageList
      accessToken="token"
      workspaceId={WORKSPACE_ID}
      channelId={CHANNEL}
      userId={ADA}
      myRole={null}
      lastReadId={lastReadId}
      channelFetching={false}
      onOpenThread={vi.fn()}
    />,
  )
}

const scrollerElement = () => screen.getAllByRole('article')[0].parentElement as HTMLElement
const articleOf = (id: string) =>
  document.querySelector<HTMLElement>(`article[data-message-id="${id}"]`) as HTMLElement

/** What a `message_received` event does to the cache, without the socket. */
function messageArrives(queryClient: QueryClient, body: string) {
  act(() =>
    upsertMessage(queryClient, KEY, aMessage({ channelId: CHANNEL, authorId: ADA, body })),
  )
}

const BOTTOM = { clientHeight: 500, scrollHeight: 1000, scrollTop: 500 }

/** The reader sits at the bottom and has said so with a scroll event. */
function sitAtBottom(scroller: HTMLElement) {
  const layout = giveLayout(scroller, BOTTOM)
  fireEvent.scroll(scroller)
  return layout
}

const growTo = (scroller: HTMLElement, scrollHeight: number, scrollTop = 500) =>
  giveLayout(scroller, { clientHeight: 500, scrollHeight, scrollTop })

const GROWTH_CAUSES: Array<{
  cause: string
  change: Partial<Message>
  /** Something only the changed row shows, so the cause really rendered. */
  shown: () => HTMLElement | Promise<HTMLElement>
}> = [
  {
    cause: 'a reaction',
    change: { reactions: [{ emoji: 'tada', count: 1, reacted: false }] },
    shown: () => screen.findByRole('button', { name: /, 1$/ }),
  },
  {
    cause: 'a thread summary',
    change: { replyCount: 1, lastReplyAt: '2026-09-15T10:00:00Z' },
    shown: () => screen.findByText('1 reply'),
  },
  {
    cause: 'an edit',
    change: {
      body: 'the latest message, edited to say a good deal more than before',
      version: 1,
      editedAt: '2026-09-15T10:05:00Z',
    },
    shown: () => screen.findByText('the latest message, edited to say a good deal more than before'),
  },
  {
    cause: 'an image',
    change: { attachments: [anAttachment({ fileName: 'diagram.png', contentType: 'image/png' })] },
    shown: async () => {
      const image = await screen.findByRole('img', { name: 'diagram.png' })
      await vi.waitFor(() => expect(image).toHaveAttribute('src', 'http://garage.test/get/1'))
      // The browser reports the load: the row is taller from here.
      fireEvent.load(image)
      return image
    },
  },
]

describe('MessageList — growth at the bottom', () => {
  it.each(GROWTH_CAUSES)(
    'a reader at the bottom is taken to the bottom when a row grows — $cause',
    async ({ change, shown }) => {
      stubHistory()
      messaging.get(DOWNLOAD, () => ({
        url: 'http://garage.test/get/1',
        expiresAt: '2026-10-01T09:15:00Z',
      }))
      const { queryClient } = renderList()
      await screen.findByText('the latest message')
      const scroller = scrollerElement()
      sitAtBottom(scroller)

      act(() => upsertMessage(queryClient, KEY, { ...newest, ...change }))
      // The positive first: the cause is on screen, in the row we say is observed.
      const evidence = await shown()
      const row = evidence.closest('article') as HTMLElement
      expect(row).toBe(articleOf(newest.id))
      expect(resizeObserved()).toContain(row)

      growTo(scroller, 1100)
      fireResize()

      expect(scroller.scrollTop).toBe(1100)
    },
  )

  it('the unread divider appearing is observed', async () => {
    // The divider orders by message id, and `aMessage`'s ids are random: with them
    // "unread" sorted before "read" in some runs and no divider was drawn.
    const read = aMessage({
      id: messageIdAt(1),
      channelId: CHANNEL,
      authorId: GRACE,
      body: 'already read',
    })
    const unread = aMessage({
      id: messageIdAt(2),
      channelId: CHANNEL,
      authorId: GRACE,
      body: 'not read yet',
    })
    messaging.get('/api/v1/channels/{channel_id}/messages', aMessagePage([unread, read]))
    renderList(read.id)
    const divider = await screen.findByRole('separator', { name: 'New messages' })
    const scroller = scrollerElement()
    sitAtBottom(scroller)

    expect(resizeObserved()).toContain(divider)
    growTo(scroller, 1100)
    fireResize()

    expect(scroller.scrollTop).toBe(1100)
  })

  it('a reader scrolled up is not moved, and is again once back at the bottom', async () => {
    stubHistory()
    renderList()
    await screen.findByText('the latest message')
    const scroller = scrollerElement()
    giveLayout(scroller, { clientHeight: 500, scrollHeight: 1200, scrollTop: 300 })
    fireEvent.scroll(scroller)

    growTo(scroller, 1300, 300)
    fireResize()
    expect(scroller.scrollTop).toBe(300)

    // The positive: the same reader at the bottom is taken down by the same kind of growth.
    giveLayout(scroller, { clientHeight: 500, scrollHeight: 1300, scrollTop: 800 })
    fireEvent.scroll(scroller)
    growTo(scroller, 1400, 800)
    fireResize()
    expect(scroller.scrollTop).toBe(1400)
  })

  it('a scroll up after a growth is the reader’s latest word', async () => {
    stubHistory()
    renderList()
    await screen.findByText('the latest message')
    const scroller = scrollerElement()
    sitAtBottom(scroller)

    growTo(scroller, 1100)
    fireResize()
    expect(scroller.scrollTop).toBe(1100)

    // The reader scrolls up more than 80px, then something grows.
    giveLayout(scroller, { clientHeight: 500, scrollHeight: 1100, scrollTop: 300 })
    fireEvent.scroll(scroller)
    growTo(scroller, 1200, 300)
    fireResize()

    expect(scroller.scrollTop).toBe(300)
  })

  it('a new message and the growth it causes make one scroll', async () => {
    stubHistory()
    const { queryClient } = renderList()
    await screen.findByText('the latest message')
    const scroller = scrollerElement()
    const arrival = sitAtBottom(scroller)

    messageArrives(queryClient, 'a message that just arrived')
    await screen.findByText('a message that just arrived')
    // The component's own layout effect scrolled the new message in, once.
    expect(arrival.writes).toEqual([1000])

    // The observer's notification for that same layout finds nothing changed.
    fireResize()
    expect(arrival.writes).toEqual([1000])

    // The new row then settles 40px taller: one more scroll, to the new bottom.
    const settled = giveLayout(scroller, { clientHeight: 500, scrollHeight: 1040, scrollTop: 1000 })
    fireResize()
    expect(settled.writes).toEqual([1040])
    expect(resizeObserved()).toContain(
      screen.getByText('a message that just arrived').closest('article'),
    )
  })
})

describe('MessageList — growth and an older page', () => {
  /**
   * A short list whose reader is near the top *and* at the bottom: two 300px
   * rows in a 500px viewport at `scrollTop` 50 (gap 50, under 120 from the top).
   * `scrollHeight` follows the rows, plus `state.extra` for a row that grows.
   */
  function shortList(scroller: HTMLElement) {
    const state = { extra: 0 }
    const layout = giveLayout(scroller, { clientHeight: 500, scrollHeight: 0, scrollTop: 50 })
    Object.defineProperty(scroller, 'scrollHeight', {
      configurable: true,
      get: () => scroller.querySelectorAll('article').length * 300 + state.extra,
    })
    return { state, layout }
  }

  it('a prepend keeps its anchor, and growth after it still sticks', async () => {
    const held = deferred()
    stubHistoryHoldingOlder(held.promise)
    renderList()
    await screen.findByText('the latest message')
    const scroller = scrollerElement()
    const { state } = shortList(scroller)

    // The scroll asks for the older page; the response is held.
    fireEvent.scroll(scroller)
    await screen.findByText('Loading older messages…')

    // A row grows while the prepend is in flight: the prepend owns scrollTop.
    state.extra = 40
    fireResize()
    expect(scroller.scrollTop).toBe(50)

    held.release()
    await screen.findByText('the first message')
    // 600 when the fetch started, 900 + 40 once the page landed: the anchor adds the 340 gained.
    expect(scroller.scrollTop).toBe(50 + 340)

    // The rows' own notifications for that layout change nothing.
    fireResize()
    expect(scroller.scrollTop).toBe(390)

    // The reader is at the bottom again, so growth after the prepend sticks.
    state.extra = 80
    fireResize()
    expect(scroller.scrollTop).toBe(scroller.scrollHeight)
  })

  it('an older page cancelled before it lands does not leave Req 1 switched off', async () => {
    const held = deferred()
    stubHistoryHoldingOlder(held.promise)
    const { queryClient } = renderList()
    await screen.findByText('the latest message')
    const scroller = scrollerElement()
    const { state } = shortList(scroller)

    fireEvent.scroll(scroller)
    await screen.findByText('Loading older messages…')

    // A refetch cancels the page fetch (the default `cancelRefetch`) and answers at once.
    await act(() => queryClient.invalidateQueries({ queryKey: KEY }))
    await vi.waitFor(() => expect(queryClient.getQueryState(KEY)?.fetchStatus).toBe('idle'))
    await vi.waitFor(() =>
      expect(screen.queryByText('Loading older messages…')).not.toBeInTheDocument(),
    )
    expect(screen.getAllByRole('article')).toHaveLength(2)

    // No scroll event here: one at `scrollTop` 50 would start a new older-page
    // fetch, rightly suspending the rule again. The reader was at the bottom
    // (gap 50) when they last scrolled, and nothing has measured them since.
    state.extra = 40
    fireResize()

    expect(scroller.scrollTop).toBe(scroller.scrollHeight)
    held.release()
  })
})
