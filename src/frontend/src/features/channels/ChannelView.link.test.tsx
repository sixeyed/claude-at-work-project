/**
 * Message links through the real channel view (gh-19 Req 6, 7; decisions 20–22).
 *
 * `/c/:channelId?thread=<root>&message=<reply>` opens the channel's history
 * around the **root**, highlights the root in the list as it does any link target
 * (decision 20), opens the thread panel, and pages the panel back — with no cap —
 * to the reply, which it highlights. `?message=` is removed by the channel's
 * jump; `?thread=` stays; neither jump races the other off the URL (decision 21).
 *
 * Messaging is stubbed at the network edge; the channel list, the history, the
 * thread and the members are the real components, as `ChannelView.thread.test.tsx`
 * has them. Real time throughout, with `fireEvent`.
 */

import { act, screen, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { snapshot } from '../../lib/auth/session'
import { auth, messaging, requests } from '../../test/api'
import {
  aChannel,
  aMessage,
  aMessagePage,
  aThreadPage,
  aWorkspaceMember,
  messageIdAt,
  WORKSPACE_ID,
} from '../../test/factories'
import { stubScrollIntoView } from '../../test/layout'
import { renderWithProviders } from '../../test/render'
import { FakeSocket } from '../../test/socket'
import { ChannelList } from './ChannelList'
import { ChannelView } from './ChannelView'

vi.mock('../../lib/auth/session', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../lib/auth/session')>()),
  snapshot: vi.fn(() => ({ status: 'loading' })),
}))

const ADA = 'user-ada'
const GRACE = 'user-grace'
const GENERAL = 'channel-general'
const HISTORY = '/api/v1/channels/{channel_id}/messages' as const
const THREAD = '/api/v1/messages/{message_id}/thread' as const
const NOTICE = "That message isn't here any more."
const WAIT = { timeout: 4000 }

beforeEach(() => {
  vi.mocked(snapshot).mockReturnValue({ status: 'loading' })
})

const root = aMessage({
  id: messageIdAt(20),
  channelId: GENERAL,
  authorId: GRACE,
  body: 'the root of it all',
  replyCount: 12,
  lastReplyAt: '2026-09-15T10:00:00Z',
})
const replyAt = (n: number) =>
  aMessage({
    id: messageIdAt(100 + n),
    channelId: GENERAL,
    threadRootId: root.id,
    authorId: GRACE,
    body: `reply number ${n}`,
  })
const neighbours = [
  aMessage({ id: messageIdAt(21), channelId: GENERAL, authorId: GRACE, body: 'just after' }),
  aMessage({ id: messageIdAt(19), channelId: GENERAL, authorId: GRACE, body: 'just before' }),
]

function deferred() {
  let release!: () => void
  const promise = new Promise<void>((resolve) => {
    release = resolve
  })
  return { promise, release }
}

interface Serving {
  /** Replies per thread page, newest page first; page k has cursor `t<k>` (k ≥ 2). */
  threadPages?: Array<ReturnType<typeof aMessage>[]>
  holdThread?: Promise<void>
  holdAround?: Promise<void>
  /** The channel is one the caller can't see: its detail answers 404. */
  invisible?: boolean
}

function startServer({
  threadPages = [[replyAt(1)]],
  holdThread,
  holdAround,
  invisible = false,
}: Serving = {}) {
  messaging.get('/api/v1/channels', {
    items: [{ ...aChannel({ id: GENERAL, name: 'general' }) }],
    nextCursor: null,
  })
  messaging.get('/api/v1/channels/{channel_id}', () => ({
    ...aChannel({ id: GENERAL, name: 'general' }),
  }))
  messaging.get(HISTORY, async ({ request }) => {
    if (new URL(request.url).searchParams.get('around')) {
      await holdAround
      // The window around the root: short of the present.
      return aMessagePage([neighbours[0], root, neighbours[1]], 'older-x', 'newer-x')
    }
    return aMessagePage([neighbours[0], root, neighbours[1]])
  })
  messaging.get('/api/v1/channels/{channel_id}/members', { items: [], nextCursor: null })
  messaging.get(THREAD, async ({ request }) => {
    await holdThread
    const cursor = new URL(request.url).searchParams.get('cursor')
    const index = cursor ? Number(cursor.slice(1)) - 1 : 0
    return aThreadPage(root, threadPages[index], index + 1 < threadPages.length ? `t${index + 2}` : null)
  })
  auth.members([aWorkspaceMember({ id: ADA }), aWorkspaceMember({ id: GRACE })])
  // Registered last, so it wins over the detail stub above.
  if (invisible) {
    messaging.problem('get', '/api/v1/channels/{channel_id}', 404, {
      title: 'Not Found',
      detail: 'No such channel.',
    })
  }
}

function renderShell(route: string, serving: Serving = {}) {
  startServer(serving)
  const socket = new FakeSocket('token')
  socket.connected = true
  return renderWithProviders(
    <>
      <ChannelList accessToken="token" workspaceId={WORKSPACE_ID} />
      <ChannelView accessToken="token" workspaceId={WORKSPACE_ID} userId={ADA} />
    </>,
    { route, path: '/c/:channelId', socket },
  )
}

const panel = () => screen.findByRole('complementary', { name: 'Thread' }, WAIT)
const historyAsked = () =>
  requests()
    .filter((r) => r.url.pathname.endsWith('/messages'))
    .map((r) => Object.fromEntries(r.url.searchParams.entries()))
const threadCursors = () =>
  requests()
    .filter((r) => r.url.pathname.endsWith('/thread'))
    .map((r) => r.url.searchParams.get('cursor'))
const searchOf = (view: { location: () => { search: string } }) =>
  new URLSearchParams(view.location().search)
const rowIn = (container: HTMLElement, text: string) =>
  within(container).getByText(text).closest('article') as HTMLElement
const channelRoot = (aside: HTMLElement) =>
  screen
    .getAllByRole('article')
    .find((a) => !aside.contains(a) && within(a).queryByText('the root of it all')) as HTMLElement
const sleep = (ms: number) => act(() => new Promise<void>((resolve) => setTimeout(resolve, ms)))

describe('ChannelView — a link to a reply', () => {
  it('a reply link opens the channel around the root and the thread with the reply highlighted', async () => {
    stubScrollIntoView()
    const reply = replyAt(1)
    renderShell(`/c/${GENERAL}?thread=${root.id}&message=${reply.id}`)

    const aside = await panel()

    await vi.waitFor(
      () => expect(rowIn(aside, 'reply number 1')).toHaveAttribute('data-highlighted', 'true'),
      WAIT,
    )
    // Around the root, in one request, because replies aren't in channel history.
    expect(historyAsked()).toEqual([{ around: root.id }])
    // The root is highlighted in the list as any link target is (decision 20) — not in the panel.
    await vi.waitFor(() =>
      expect(channelRoot(aside)).toHaveAttribute('data-highlighted', 'true'),
    )
    expect(within(aside).getAllByRole('article').filter((a) => a.hasAttribute('data-highlighted'))).toHaveLength(1)
  })

  it('the thread pages back to an older reply with no cap', async () => {
    const spy = stubScrollIntoView()
    // Twelve pages of one reply, newest first: the oldest reply is on the twelfth, past any ten-page cap.
    const pages = Array.from({ length: 12 }, (_, i) => [replyAt(12 - i)])
    const target = replyAt(1)
    renderShell(`/c/${GENERAL}?thread=${root.id}&message=${target.id}`, { threadPages: pages })

    const aside = await panel()

    await vi.waitFor(
      () => expect(rowIn(aside, 'reply number 1')).toHaveAttribute('data-highlighted', 'true'),
      WAIT,
    )
    expect(threadCursors()).toEqual([null, ...Array.from({ length: 11 }, (_, i) => `t${i + 2}`)])
    expect(
      spy.mock.contexts.some((el) => (el as HTMLElement).getAttribute('data-message-id') === target.id),
    ).toBe(true)
  })

  it('once both land, ?message= is gone and ?thread= stays — the thread landing last', async () => {
    stubScrollIntoView()
    const thread = deferred()
    const reply = replyAt(1)
    const view = renderShell(`/c/${GENERAL}?thread=${root.id}&message=${reply.id}`, {
      holdThread: thread.promise,
    })

    // The channel's jump ends first and removes its param; the thread is still on its way.
    await vi.waitFor(() => expect(searchOf(view).has('message')).toBe(false), WAIT)
    expect(searchOf(view).get('thread')).toBe(root.id)
    expect(screen.queryByText('reply number 1')).not.toBeInTheDocument()

    thread.release()

    // The thread's jump kept its target: removing the param did not abandon it.
    const aside = await panel()
    await vi.waitFor(
      () => expect(rowIn(aside, 'reply number 1')).toHaveAttribute('data-highlighted', 'true'),
      WAIT,
    )
    expect(searchOf(view).get('thread')).toBe(root.id)
    expect(searchOf(view).has('message')).toBe(false)
  })

  it('once both land, ?message= is gone and ?thread= stays — the channel landing last', async () => {
    stubScrollIntoView()
    const around = deferred()
    const reply = replyAt(1)
    const view = renderShell(`/c/${GENERAL}?thread=${root.id}&message=${reply.id}`, {
      holdAround: around.promise,
    })

    const aside = await panel()
    await vi.waitFor(
      () => expect(rowIn(aside, 'reply number 1')).toHaveAttribute('data-highlighted', 'true'),
      WAIT,
    )
    // The thread is done, the channel's window is not: the param is still there for it.
    expect(searchOf(view).get('message')).toBe(reply.id)

    around.release()

    await vi.waitFor(() => expect(searchOf(view).has('message')).toBe(false), WAIT)
    expect(searchOf(view).get('thread')).toBe(root.id)
    await screen.findByText('just after', {}, WAIT)
  })

  it('a reply the thread doesn’t hold shows the notice in the panel', async () => {
    stubScrollIntoView()
    const missing = replyAt(99)
    renderShell(`/c/${GENERAL}?thread=${root.id}&message=${missing.id}`)

    const aside = await panel()

    expect(await within(aside).findByRole('status', {}, WAIT)).toHaveTextContent(NOTICE)
    // The positive: the replies it does hold are there, and none is highlighted.
    expect(within(aside).getByText('reply number 1')).toBeInTheDocument()
    expect(rowIn(aside, 'reply number 1')).not.toHaveAttribute('data-highlighted')
  })
})

describe('ChannelView — a link into a channel the caller can’t see', () => {
  it('shows the channel’s not-found state and asks for no history', async () => {
    renderShell(`/c/${GENERAL}?message=${messageIdAt(20)}`, { invisible: true })

    expect(await screen.findByRole('alert', {}, WAIT)).toHaveTextContent('No such channel.')
    await sleep(100)

    expect(historyAsked()).toEqual([])
    expect(screen.queryByText(NOTICE)).not.toBeInTheDocument()
  })
})
