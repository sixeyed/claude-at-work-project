/**
 * The thread panel (R5, R7, R10, R13): the root, its replies oldest first, a
 * composer; its own scroll rules; and what it shows for a thread that is not
 * there.
 *
 * jsdom does no layout, so every scroll rule gives the replies scroller its
 * dimensions with `giveLayout`, one test per direction of each boundary.
 */

import type { QueryClient } from '@tanstack/react-query'
import { act, fireEvent, screen, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import type { Message } from '../../lib/api/messaging'
import { useChatStore } from '../../stores/chat'
import { auth, messaging, requests } from '../../test/api'
import { aMessage, aThreadPage, aWorkspaceMember, WORKSPACE_ID } from '../../test/factories'
import { giveLayout } from '../../test/layout'
import { renderWithProviders } from '../../test/render'
import { fireResize, resizeObserved } from '../../test/resize'
import { FakeSocket } from '../../test/socket'
import { threadKeys, upsertThreadMessage } from './threadCache'
import { ThreadPanel } from './ThreadPanel'

const CHANNEL = 'channel-general'
const ADA = 'user-ada'
const GRACE = 'user-grace'
const THREAD = '/api/v1/messages/{message_id}/thread' as const

const root = aMessage({
  channelId: CHANNEL,
  authorId: ADA,
  body: 'who is on call tonight?',
  replyCount: 2,
  lastReplyAt: '2026-09-15T10:00:00Z',
})
const key = threadKeys.detail(WORKSPACE_ID, CHANNEL, root.id)

function reply(overrides: Partial<Message> = {}): Message {
  return aMessage({ channelId: CHANNEL, threadRootId: root.id, authorId: GRACE, ...overrides })
}

function panel(channelId = CHANNEL, onClose = vi.fn(), fullScreen = false) {
  return (
    <ThreadPanel
      accessToken="token"
      workspaceId={WORKSPACE_ID}
      channelId={channelId}
      rootId={root.id}
      userId={ADA}
      myRole={null}
      onClose={onClose}
      fullScreen={fullScreen}
    />
  )
}

function renderPanel({ channelId = CHANNEL, onClose = vi.fn(), fullScreen = false } = {}) {
  auth.members([
    aWorkspaceMember({ id: ADA, displayName: 'Ada Lovelace' }),
    aWorkspaceMember({ id: GRACE, displayName: 'Grace Hopper' }),
  ])
  useChatStore.getState().setConnectionStatus('connected')
  const socket = new FakeSocket('token')
  const view = renderWithProviders(panel(channelId, onClose, fullScreen), { socket })
  return { ...view, socket, onClose }
}

const articles = () => screen.getAllByRole('article')
const bodies = () => articles().map((article) => article.querySelector('p')?.textContent)
const scroller = () => screen.getByRole('log', { name: 'Replies' })
const arrives = (queryClient: QueryClient, message: Message) =>
  act(() => upsertThreadMessage(queryClient, key, message))

describe('ThreadPanel — what it shows', () => {
  it('shows the root, then the replies oldest first, then the composer', async () => {
    const older = reply({ body: 'older reply' })
    const newer = reply({ body: 'newer reply' })
    messaging.get(THREAD, aThreadPage(root, [newer, older]))

    renderPanel()

    await screen.findByText('newer reply')
    expect(screen.getByRole('complementary', { name: 'Thread' })).toBeInTheDocument()
    expect(bodies()).toEqual(['who is on call tonight?', 'older reply', 'newer reply'])
    const composer = screen.getByRole('textbox', { name: 'Reply' })
    const lastReply = articles().at(-1) as HTMLElement
    expect(lastReply.compareDocumentPosition(composer) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('the panel’s root has reactions, edit and delete, no summary, no Reply in thread', async () => {
    const reacted = { ...root, reactions: [{ emoji: 'tada', count: 1, reacted: false }] }
    messaging.get(THREAD, aThreadPage(reacted, [reply()]))
    const { user } = renderPanel()
    await screen.findByText('who is on call tonight?')
    const [rootRow] = articles()

    // The positives first: the root takes everything a message takes.
    expect(within(rootRow).getByRole('button', { name: /, 1$/ })).toBeInTheDocument()
    await user.click(within(rootRow).getByRole('button', { name: 'Message actions' }))
    expect(screen.getByRole('menuitem', { name: 'React' })).toBeInTheDocument()
    expect(screen.getByRole('menuitem', { name: 'Edit' })).toBeInTheDocument()
    expect(screen.getByRole('menuitem', { name: 'Delete' })).toBeInTheDocument()
    expect(within(rootRow).queryByText(/repl(y|ies)/)).not.toBeInTheDocument()
    expect(screen.queryByRole('menuitem', { name: 'Reply in thread' })).not.toBeInTheDocument()
    expect(screen.getByRole('menuitem', { name: 'Copy link' })).toBeInTheDocument()
    expect(screen.getAllByRole('menuitem')).toHaveLength(4)
  })

  it('replies offer no Reply in thread', async () => {
    messaging.get(
      THREAD,
      aThreadPage(root, [
        reply({ authorId: ADA, body: 'my own reply' }),
        reply({ authorId: GRACE, body: 'her reply' }),
      ]),
    )
    const { user } = renderPanel()
    await screen.findByText('my own reply')
    // Replies are oldest first: Ada's is last in the wire page, so it comes first.
    const rows = articles()
    const mine = rows.find((row) => within(row).queryByText('my own reply')) as HTMLElement
    const hers = rows.find((row) => within(row).queryByText('her reply')) as HTMLElement

    await user.click(within(mine).getByRole('button', { name: 'Message actions' }))
    expect(screen.getAllByRole('menuitem').map((e) => e.textContent?.trim())).toEqual([
      'React',
      'Copy link',
      'Edit',
      'Delete',
    ])

    await user.click(within(hers).getByRole('button', { name: 'Message actions' }))
    expect(screen.getAllByRole('menuitem').map((e) => e.textContent?.trim())).toEqual([
      'React',
      'Copy link',
    ])
    expect(screen.queryByRole('menuitem', { name: 'Reply in thread' })).not.toBeInTheDocument()
  })

  it('a reply deleted while its menu is open: no menu, the tombstone keeps "⋯", and focus is on "⋯"', async () => {
    const mine = reply({ authorId: ADA, body: 'my own reply' })
    messaging.get(THREAD, aThreadPage(root, [mine]))
    const { user, queryClient } = renderPanel()
    await screen.findByText('my own reply')
    const row = articles().find((r) => within(r).queryByText('my own reply')) as HTMLElement
    await user.click(within(row).getByRole('button', { name: 'Message actions' }))
    expect(screen.getByRole('menuitem', { name: 'Delete' })).toBeInTheDocument()

    arrives(queryClient, { ...mine, body: '', deletedAt: '2026-09-15T09:32:00Z', version: 2 })

    expect(await screen.findByText('This message was deleted.')).toBeInTheDocument()
    expect(screen.queryAllByRole('menu')).toHaveLength(0)
    const tombstone = screen.getByText('This message was deleted.').closest('article') as HTMLElement
    const opener = within(tombstone).getByRole('button', { name: 'Message actions' })
    expect(opener).toHaveFocus()
    expect(screen.getByRole('complementary', { name: 'Thread' })).not.toHaveFocus()
  })

  it('a deleted reply is a tombstone', async () => {
    messaging.get(
      THREAD,
      aThreadPage(root, [
        reply({ body: 'a live reply' }),
        reply({ body: '', deletedAt: '2026-09-15T09:32:00Z' }),
      ]),
    )

    renderPanel()

    await screen.findByText('a live reply')
    expect(screen.getByText('This message was deleted.')).toBeInTheDocument()
  })

  it('Close thread calls onClose', async () => {
    messaging.get(THREAD, aThreadPage(root, []))
    const { user, onClose } = renderPanel()
    await screen.findByText('who is on call tonight?')

    await user.click(screen.getByRole('button', { name: 'Close thread' }))

    expect(onClose).toHaveBeenCalledOnce()
  })
})

describe('ThreadPanel — scrolling', () => {
  it('scrolling to the top loads older replies and keeps the position', async () => {
    const [newest, middle, oldest] = ['newest', 'middle', 'oldest'].map((body) => reply({ body }))
    messaging.get(THREAD, ({ request }) =>
      new URL(request.url).searchParams.get('cursor') === 'older'
        ? aThreadPage(root, [oldest])
        : aThreadPage(root, [newest, middle], 'older'),
    )
    renderPanel()
    await screen.findByText('newest')
    const log = scroller()
    // Every reply is 100px tall, so the height grows when the older page lands —
    // before the panel's layout effect measures it, as a browser would.
    giveLayout(log, { clientHeight: 100, scrollHeight: 200, scrollTop: 0 })
    Object.defineProperty(log, 'scrollHeight', {
      configurable: true,
      get: () => log.querySelectorAll('article').length * 100,
    })

    fireEvent.scroll(log)

    await screen.findByText('oldest')
    // 300 now, 200 before: what was under the reader's eye is still under it.
    expect(log.scrollTop).toBe(100)
    // Only the thread's own requests: the panel also fetches member names.
    expect(
      requests()
        .filter((r) => r.url.pathname.endsWith('/thread'))
        .map((r) => r.url.searchParams.get('cursor')),
    ).toEqual([null, 'older'])
  })

  it('your own reply scrolls to the bottom from far up', async () => {
    messaging.get(THREAD, aThreadPage(root, [reply({ body: 'already here' })]))
    const { queryClient } = renderPanel()
    await screen.findByText('already here')
    const log = scroller()
    giveLayout(log, { clientHeight: 300, scrollHeight: 2000, scrollTop: 0 })
    fireEvent.scroll(log)

    arrives(queryClient, reply({ authorId: ADA, body: 'my reply' }))

    await screen.findByText('my reply')
    expect(log.scrollTop).toBe(2000)
  })

  it('someone else’s reply scrolls at a 79px gap', async () => {
    messaging.get(THREAD, aThreadPage(root, [reply({ body: 'already here' })]))
    const { queryClient } = renderPanel()
    await screen.findByText('already here')
    const log = scroller()
    // 1000 − 421 − 500 = 79 below the viewport.
    giveLayout(log, { clientHeight: 500, scrollHeight: 1000, scrollTop: 421 })
    fireEvent.scroll(log)

    arrives(queryClient, reply({ body: 'from grace' }))

    await screen.findByText('from grace')
    expect(log.scrollTop).toBe(1000)
  })

  it('…and not at 80px', async () => {
    messaging.get(THREAD, aThreadPage(root, [reply({ body: 'already here' })]))
    const { queryClient } = renderPanel()
    await screen.findByText('already here')
    const log = scroller()
    // 1000 − 420 − 500 = 80: on the threshold, which is not within it.
    giveLayout(log, { clientHeight: 500, scrollHeight: 1000, scrollTop: 420 })
    fireEvent.scroll(log)

    arrives(queryClient, reply({ body: 'from grace' }))

    await screen.findByText('from grace')
    expect(log.scrollTop).toBe(420)
  })
})

/**
 * gh-59: a reader at the bottom of the replies stays there when a row grows. The
 * fake `ResizeObserver` fires only on `fireResize()`, after the test has changed
 * the geometry — as a browser reports a size change after layout.
 */
describe('ThreadPanel — growth', () => {
  const tada = [{ emoji: 'tada', count: 1, reacted: false }]

  /**
   * Replies of 100px each in a 150px viewport at `scrollTop` 0: two replies are 50px
   * short of filling it, so the reader is at the bottom *and* at the top. `state.extra`
   * is a row growing taller.
   */
  function shortLog(log: HTMLElement) {
    const state = { extra: 0 }
    giveLayout(log, { clientHeight: 150, scrollHeight: 0, scrollTop: 0 })
    Object.defineProperty(log, 'scrollHeight', {
      configurable: true,
      get: () => log.querySelectorAll('article').length * 100 + state.extra,
    })
    return state
  }

  const [newestReply, middleReply, oldestReply] = ['newest', 'middle', 'oldest'].map((body) =>
    reply({ body }),
  )

  it.each([false, true])(
    'at the bottom, a reaction on the last reply keeps it in view (fullScreen: %s)',
    async (fullScreen) => {
      messaging.get(THREAD, aThreadPage(root, [reply({ body: 'already here' })]))
      const { queryClient } = renderPanel({ fullScreen })
      await screen.findByText('already here')
      const log = scroller()
      // 1000 − 421 − 500 = 79 below the viewport: within reach of the bottom.
      giveLayout(log, { clientHeight: 500, scrollHeight: 1000, scrollTop: 421 })
      fireEvent.scroll(log)

      arrives(queryClient, reply({ body: 'the last reply', reactions: tada }))
      await screen.findByText('the last reply')
      const row = screen.getByText('the last reply').closest('article') as HTMLElement
      // The positive first: the chip is there, in the row the observer is on.
      expect(within(row).getByRole('button', { name: /, 1$/ })).toBeInTheDocument()
      expect(resizeObserved()).toContain(row)

      giveLayout(log, { clientHeight: 500, scrollHeight: 1040, scrollTop: log.scrollTop })
      fireResize()

      expect(log.scrollTop).toBe(1040)
    },
  )

  it('scrolled up, a reaction on the last reply moves nothing — and back at the bottom it does', async () => {
    const last = reply({ body: 'already here' })
    messaging.get(THREAD, aThreadPage(root, [last]))
    const { queryClient } = renderPanel()
    await screen.findByText('already here')
    const log = scroller()
    // 1000 − 420 − 500 = 80: on the threshold, which is not within it.
    giveLayout(log, { clientHeight: 500, scrollHeight: 1000, scrollTop: 420 })
    fireEvent.scroll(log)

    arrives(queryClient, { ...last, reactions: tada, version: 1 })
    await screen.findByRole('button', { name: /, 1$/ })
    giveLayout(log, { clientHeight: 500, scrollHeight: 1040, scrollTop: 420 })
    fireResize()
    expect(log.scrollTop).toBe(420)

    // The positive: the same reader at the bottom is taken down by the same kind of growth.
    giveLayout(log, { clientHeight: 500, scrollHeight: 1040, scrollTop: 500 })
    fireEvent.scroll(log)
    giveLayout(log, { clientHeight: 500, scrollHeight: 1100, scrollTop: 500 })
    fireResize()
    expect(log.scrollTop).toBe(1100)
  })

  it('your own reply from far up, then its row settling taller, stays at the bottom', async () => {
    messaging.get(THREAD, aThreadPage(root, [reply({ body: 'already here' })]))
    const { queryClient } = renderPanel()
    await screen.findByText('already here')
    const log = scroller()
    giveLayout(log, { clientHeight: 300, scrollHeight: 2000, scrollTop: 0 })
    fireEvent.scroll(log)

    arrives(queryClient, reply({ authorId: ADA, body: 'my reply' }))
    await screen.findByText('my reply')
    expect(log.scrollTop).toBe(2000)

    // The row settles 40px taller. The reader was last measured at the top, so only a
    // measurement after the panel's own scroll can say they are at the bottom now.
    giveLayout(log, { clientHeight: 300, scrollHeight: 2040, scrollTop: 2000 })
    fireResize()

    expect(log.scrollTop).toBe(2040)
  })

  it('a prepend keeps its anchor, and growth after it still sticks', async () => {
    messaging.get(THREAD, ({ request }) =>
      new URL(request.url).searchParams.get('cursor') === 'older'
        ? aThreadPage(root, [oldestReply])
        : aThreadPage(root, [newestReply, middleReply], 'older'),
    )
    renderPanel()
    await screen.findByText('newest')
    const log = scroller()
    const state = shortLog(log)

    fireEvent.scroll(log)
    await screen.findByText('oldest')
    // 300 now, 200 before: what was under the reader's eye is still under it.
    expect(log.scrollTop).toBe(100)

    fireResize()
    expect(log.scrollTop).toBe(100)

    // One more row's worth of height, and the reader is at the bottom again.
    state.extra = 40
    fireResize()
    expect(log.scrollTop).toBe(340)
  })

  it('a scroll to the top during a thread refetch does not switch growth off — and loads older replies after it', async () => {
    const refetchHeld = (() => {
      let release!: () => void
      const promise = new Promise<void>((resolve) => {
        release = resolve
      })
      return { promise, release }
    })()
    let firstPageCalls = 0
    messaging.get(THREAD, async ({ request }) => {
      if (new URL(request.url).searchParams.get('cursor') === 'older') {
        return aThreadPage(root, [oldestReply])
      }
      firstPageCalls += 1
      // The load answers at once; the refetch after it is held.
      if (firstPageCalls === 2) await refetchHeld.promise
      return aThreadPage(root, [newestReply, middleReply], 'older')
    })
    const { queryClient } = renderPanel()
    await screen.findByText('newest')
    const log = scroller()
    const state = shortLog(log)
    const threadCursors = () =>
      requests()
        .filter((r) => r.url.pathname.endsWith('/thread'))
        .map((r) => r.url.searchParams.get('cursor'))

    act(() => void queryClient.invalidateQueries({ queryKey: key }))
    await vi.waitFor(() => expect(firstPageCalls).toBe(2))
    // Near the top and at the bottom, while the refetch runs: no older page is asked for.
    fireEvent.scroll(log)
    expect(threadCursors()).not.toContain('older')

    refetchHeld.release()
    await vi.waitFor(() => expect(queryClient.getQueryState(key)?.fetchStatus).toBe('idle'))
    state.extra = 40
    fireResize()
    expect(log.scrollTop).toBe(240)

    // The positive: a later scroll to the top still loads the older replies, anchored.
    log.scrollTop = 0
    fireEvent.scroll(log)
    await screen.findByText('oldest')
    expect(log.scrollTop).toBe(100)
  })

  it('a page fetch cancelled by a thread refetch does not switch growth off', async () => {
    let release!: () => void
    const olderHeld = new Promise<void>((resolve) => {
      release = resolve
    })
    messaging.get(THREAD, async ({ request }) => {
      if (new URL(request.url).searchParams.get('cursor') === 'older') {
        await olderHeld
        return aThreadPage(root, [oldestReply])
      }
      return aThreadPage(root, [newestReply, middleReply], 'older')
    })
    const { queryClient } = renderPanel()
    await screen.findByText('newest')
    const log = scroller()
    const state = shortLog(log)

    fireEvent.scroll(log)
    await screen.findByText('Loading older replies…')

    // The refetch cancels the page fetch (the default `cancelRefetch`) and answers at once.
    await act(() => queryClient.invalidateQueries({ queryKey: key }))
    await vi.waitFor(() => expect(queryClient.getQueryState(key)?.fetchStatus).toBe('idle'))
    await vi.waitFor(() =>
      expect(screen.queryByText('Loading older replies…')).not.toBeInTheDocument(),
    )
    expect(log.querySelectorAll('article')).toHaveLength(2)

    // No scroll event: one at 0 would start a new older fetch, and suspend growth by design.
    state.extra = 40
    fireResize()

    expect(log.scrollTop).toBe(240)
    release()
  })
})

describe('ThreadPanel — the channel’s read state', () => {
  it('a reply leaves the channel’s read state alone', async () => {
    messaging.get(THREAD, aThreadPage(root, [reply({ body: 'already here' })]))
    useChatStore.getState().setReadingChannel(CHANNEL)
    const { queryClient, socket } = renderPanel()
    await screen.findByText('already here')

    arrives(queryClient, reply({ body: 'a new reply' }))
    await screen.findByText('a new reply')

    expect(useChatStore.getState().readingChannelId).toBe(CHANNEL)
    expect(socket.emitted.filter((e) => e.event === 'mark_read')).toEqual([])
  })
})

describe('ThreadPanel — a thread that is not there', () => {
  const NOTICE = "This thread isn't available."

  it('a 404 shows the notice', async () => {
    messaging.problem('get', THREAD, 404, { title: 'Not Found', detail: 'No such channel.' })

    renderPanel()

    expect(await screen.findByText(NOTICE)).toBeInTheDocument()
  })

  it('a reply id (404) shows the notice', async () => {
    messaging.problem('get', THREAD, 404, { title: 'Not Found', detail: 'No such thread.' })

    renderPanel()

    expect(await screen.findByText(NOTICE)).toBeInTheDocument()
  })

  it('a root from another channel shows the notice', async () => {
    const foreign = { ...root, channelId: 'channel-elsewhere' }
    messaging.get(THREAD, aThreadPage(foreign, [reply({ body: 'a foreign reply' })]))
    const first = renderPanel({ channelId: 'channel-elsewhere' })
    // The positive half: the same thread under its own channel shows the root.
    await screen.findByText('who is on call tonight?')
    first.unmount()

    renderPanel({ channelId: CHANNEL })

    expect(await screen.findByText(NOTICE)).toBeInTheDocument()
    expect(screen.queryByText('who is on call tonight?')).not.toBeInTheDocument()
    expect(screen.queryByText('a foreign reply')).not.toBeInTheDocument()
  })

  it('a failed refetch keeps the loaded thread', async () => {
    // Decision 23: with data in hand, a background failure is not "unavailable".
    messaging.get(THREAD, aThreadPage(root, [reply({ body: 'already here' })]))
    const { queryClient } = renderPanel()
    await screen.findByText('already here')
    messaging.problem('get', THREAD, 500, { title: 'Internal Server Error' })

    await act(() => queryClient.invalidateQueries({ queryKey: key }))
    // `retry: false` in the test client: the 500 is an error state at once.
    await vi.waitFor(() => expect(queryClient.getQueryState(key)?.status).toBe('error'))
    // The cache reads `error` before React re-renders: let the render happen, so the
    // "no notice" check below is made after a wrong build's notice could have appeared.
    await act(() => new Promise((resolve) => setTimeout(resolve, 100)))

    expect(screen.getByText('already here')).toBeInTheDocument()
    expect(screen.queryByText(NOTICE)).not.toBeInTheDocument()
  })
})

describe('ThreadPanel — a deleted root', () => {
  it('shows the tombstone and the composer still sends', async () => {
    messaging.get(THREAD, aThreadPage(root, [reply({ body: 'already here' })]))
    const { queryClient, socket, user } = renderPanel()
    await screen.findByText('already here')
    socket.onEmit('send_message', () => new Promise(() => undefined))

    arrives(queryClient, { ...root, body: '', deletedAt: '2026-09-15T11:00:00Z' })

    expect(await screen.findByText('This message was deleted.')).toBeInTheDocument()
    await user.type(screen.getByRole('textbox', { name: 'Reply' }), 'still here{Enter}')
    expect(socket.emitted.filter((e) => e.event === 'send_message')).toEqual([
      {
        event: 'send_message',
        args: [{ channelId: CHANNEL, body: 'still here', threadRootId: root.id }],
      },
    ])
  })
})

describe('ThreadPanel — mentions seen (gh-29 decision 16)', () => {
  // A mention token is a UUID, so the reader here is not the file's `user-ada`.
  const ME = '0199a000-0000-7000-8000-00000000a001'
  const SOMEONE = '0199a000-0000-7000-8000-00000000a002'
  const seenPosts = () =>
    requests().filter(
      (r) => r.method === 'POST' && r.url.pathname === `/api/v1/messages/${root.id}/thread/seen`,
    )

  function renderAsMe() {
    messaging.get(THREAD, aThreadPage(root, [reply({ body: 'first reply' })]))
    auth.members([aWorkspaceMember({ id: ME, displayName: 'Me Myself' })])
    useChatStore.getState().setConnectionStatus('connected')
    return renderWithProviders(
      <ThreadPanel
        accessToken="token"
        workspaceId={WORKSPACE_ID}
        channelId={CHANNEL}
        rootId={root.id}
        userId={ME}
        myRole={null}
        onClose={vi.fn()}
      />,
      { socket: new FakeSocket('token') },
    )
  }

  it('opening posts thread seen', async () => {
    renderAsMe()

    await vi.waitFor(() => expect(seenPosts()).toHaveLength(1))
    await screen.findByText('first reply')
  })

  it('a new reply mentioning me posts again', async () => {
    const { queryClient } = renderAsMe()
    await vi.waitFor(() => expect(seenPosts()).toHaveLength(1))
    await screen.findByText('first reply')

    arrives(queryClient, reply({ body: `<@${ME}> are you there?` }))

    await vi.waitFor(() => expect(seenPosts()).toHaveLength(2))
  })

  it('a reply not mentioning me does not', async () => {
    const { queryClient } = renderAsMe()
    // The positive first: the open-time post is recorded exactly once.
    await vi.waitFor(() => expect(seenPosts()).toHaveLength(1))
    await screen.findByText('first reply')
    const before = articles().length

    // It names someone else, so only "this reply mentions *me*" can tell it apart.
    arrives(queryClient, reply({ body: `<@${SOMEONE}> are you there?` }))
    await vi.waitFor(() => expect(articles()).toHaveLength(before + 1))
    await act(() => new Promise<void>((resolve) => setTimeout(resolve, 100)))

    expect(seenPosts()).toHaveLength(1)
  })
})
