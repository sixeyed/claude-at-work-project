/**
 * A detached window in `MessageList` (gh-19 Req 5, 9, *Where the rules meet*).
 *
 * Every test opens `?message=<id>` on a window that does not reach the present:
 * the history *around* message 10 — 8…12 — with older messages below it and newer
 * ones above. While detached the list shows **Jump to latest**, takes no live
 * insert, reads nothing, and pages newer on a scroll to the bottom. **Expected red
 * for every test: the window never loads, so the first
 * `findByRole('button', { name: 'Jump to latest' })` times out.**
 *
 * The server holds 16 messages (`state.total`) and serves two to a page. Each
 * request is recorded as its query string: `{}` is the latest page, `{ around }`
 * a window (the anchor and two either side), `{ cursor: 'n<x>', direction: 'newer' }`
 * the two above `x`, `{ cursor: 'o<x>' }` the two below it. So from 8…12 the
 * present is two newer pages away (13, 14 — then 15, 16).
 *
 * jsdom has no layout, so geometry is given (`layoutEveryElement`, then
 * `atBottom()` per direction). Plan constants are literals: `{ latest: true }`.
 */

import { act, fireEvent, screen } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { HistoryPage, Message } from '../../lib/api/messaging'
import { useSocket } from '../../lib/realtime/SocketProvider'
import { auth, MESSAGING_URL, server } from '../../test/api'
import {
  aMessage,
  aMessagePage,
  aWorkspaceMember,
  messageIdAt,
  WORKSPACE_ID,
} from '../../test/factories'
import { giveLayout, layoutEveryElement, stubScrollIntoView } from '../../test/layout'
import { setPageAttention } from '../../test/page'
import { renderWithProviders } from '../../test/render'
import { fireResize, resizeObserved } from '../../test/resize'
import { FakeSocket } from '../../test/socket'
import { useChatStore } from '../../stores/chat'
import { MessageList } from './MessageList'
import {
  messageKeys,
  refetchHistory,
  replaceMessage,
  upsertMessage,
  useSendMessage,
} from './useMessages'

const CHANNEL = 'channel-general'
const ADA = 'user-ada'
const GRACE = 'user-grace'
const KEY = messageKeys.list(WORKSPACE_ID, CHANNEL)
const ANCHOR = messageIdAt(10)
const WAIT = { timeout: 4000 }

const m = (n: number, overrides: Partial<Message> = {}) =>
  aMessage({
    id: messageIdAt(n),
    channelId: CHANNEL,
    authorId: GRACE,
    body: `message ${n}`,
    ...overrides,
  })

const state = { total: 16, override: {} as Record<string, Partial<Message>> }
beforeEach(() => {
  state.total = 16
  state.override = {}
})

const numberOf = (id: string) => parseInt(id.slice(-12), 16)

function pageFor(params: URLSearchParams): HistoryPage {
  const { total } = state
  const row = (n: number) => ({ ...m(n), ...state.override[messageIdAt(n)] })
  const rows = (hi: number, lo: number) => {
    const out: Message[] = []
    for (let n = Math.min(hi, total); n >= Math.max(lo, 1); n--) out.push(row(n))
    return out
  }
  const around = params.get('around')
  const cursor = params.get('cursor')
  const x = cursor ? Number(cursor.slice(1)) : 0

  if (around) {
    const n = numberOf(around)
    const hi = Math.min(n + 2, total)
    const lo = Math.max(n - 2, 1)
    return aMessagePage(rows(hi, lo), lo > 1 ? `o${lo}` : null, hi < total ? `n${hi}` : null)
  }
  if (cursor && params.get('direction') === 'newer') {
    const hi = Math.min(x + 2, total)
    return aMessagePage(rows(hi, x + 1), `o${x + 1}`, hi < total ? `n${hi}` : null)
  }
  if (cursor) {
    const lo = Math.max(x - 2, 1)
    return aMessagePage(rows(x - 1, lo), lo > 1 ? `o${lo}` : null, `n${x - 1}`)
  }
  return aMessagePage(rows(total, total - 1), `o${total - 1}`, null)
}

function kindOf(params: URLSearchParams): string {
  if (params.get('around')) return `around:${params.get('around')}`
  if (params.get('direction') === 'newer') return `newer:${params.get('cursor')}`
  if (params.get('cursor')) return `cursor:${params.get('cursor')}`
  return 'plain'
}

function deferred() {
  let release!: () => void
  const promise = new Promise<void>((resolve) => {
    release = resolve
  })
  return { promise, release }
}

/** Serve the history; returns what each request asked for, in order, live. */
function serveHistory(hold: Record<string, Promise<void>> = {}) {
  const asked: Array<Record<string, string>> = []
  server.use(
    http.get(`${MESSAGING_URL}/api/v1/channels/:channelId/messages`, async ({ request }) => {
      const params = new URL(request.url).searchParams
      asked.push(Object.fromEntries(params.entries()))
      await hold[kindOf(params)]
      return HttpResponse.json(pageFor(params))
    }),
  )
  return asked
}

const newerAsked = (asked: Array<Record<string, string>>) =>
  asked.filter((a) => a.direction === 'newer')

/** A sibling in the same providers: the composer's send, without the composer. */
function Sender() {
  const socket = useSocket()
  const send = useSendMessage(socket, WORKSPACE_ID, CHANNEL, ADA)
  return (
    <button
      type="button"
      onClick={() =>
        send.mutate({ channelId: CHANNEL, body: 'sent from the window', attachments: [] })
      }
    >
      send
    </button>
  )
}

function renderWindow({ lastReadId = null }: { lastReadId?: string | null } = {}) {
  auth.members([aWorkspaceMember({ id: ADA }), aWorkspaceMember({ id: GRACE })])
  const socket = new FakeSocket('token')
  socket.connected = true
  socket.onEmit('mark_read', () => ({ ok: true }))
  const view = renderWithProviders(
    <>
      <Sender />
      <MessageList
        accessToken="token"
        workspaceId={WORKSPACE_ID}
        channelId={CHANNEL}
        userId={ADA}
        myRole={null}
        lastReadId={lastReadId}
        channelFetching={false}
      />
    </>,
    { route: `/c/${CHANNEL}?message=${ANCHOR}`, path: '/c/:channelId', socket },
  )
  return { ...view, socket }
}

/** The window is open: the button is the first thing a detached list shows. */
async function openWindow() {
  const view = renderWindow()
  await screen.findByRole('button', { name: 'Jump to latest' }, WAIT)
  return view
}

const jumpToLatest = () => screen.queryByRole('button', { name: 'Jump to latest' })
const scrollerEl = () => screen.getAllByRole('article')[0].parentElement as HTMLElement

/** The reader at the bottom of a 1200px list and a scroll event for it. */
function atBottom() {
  const element = scrollerEl()
  element.scrollTop = 700
  fireEvent.scroll(element)
}

const marks = (socket: FakeSocket) =>
  socket.emitted
    .filter((e) => e.event === 'mark_read')
    .map((e) => (e.args[0] as { messageId: string }).messageId)

const sleep = (ms: number) => act(() => new Promise<void>((resolve) => setTimeout(resolve, ms)))
const fakeClock = () => vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })

async function flush(until?: () => boolean) {
  for (let i = 0; i < (until ? 150 : 20); i++) {
    await act(() => vi.advanceTimersByTimeAsync(0))
    if (until?.()) return
  }
}

beforeEach(() => {
  stubScrollIntoView()
  layoutEveryElement({ clientHeight: 500, scrollHeight: 1200, scrollTop: 0 })
})

afterEach(() => {
  vi.useRealTimers()
})

describe('MessageList — a window short of the present', () => {
  it('shows Jump to latest while short of the present, and not once newer pages reach it', async () => {
    const holdSecond = deferred()
    const asked = serveHistory({ 'newer:n14': holdSecond.promise })
    renderWindow()
    expect(await screen.findByRole('button', { name: 'Jump to latest' }, WAIT)).toBeInTheDocument()
    expect(asked).toEqual([{ around: ANCHOR }])

    atBottom()
    await screen.findByText('message 14', {}, WAIT)
    // Another scroll to the bottom asks for the next page; nothing else does.
    atBottom()
    // Short of the present still: 15 and 16 are above it, and the request for them is held.
    await vi.waitFor(() => expect(newerAsked(asked)).toHaveLength(2), WAIT)
    expect(jumpToLatest()).toBeInTheDocument()

    holdSecond.release()

    await screen.findByText('message 16', {}, WAIT)
    await vi.waitFor(() => expect(jumpToLatest()).not.toBeInTheDocument())
  })

  it('Jump to latest loads the newest page and sits at the bottom', async () => {
    const asked = serveHistory()
    const { user } = await openWindow()

    await user.click(screen.getByRole('button', { name: 'Jump to latest' }))

    await screen.findByText('message 16', {}, WAIT)
    expect(asked).toEqual([{ around: ANCHOR }, {}])
    expect(jumpToLatest()).not.toBeInTheDocument()
    expect(scrollerEl().scrollTop).toBe(1200)
  })

  it('scrolling to the bottom loads newer pages until the present', async () => {
    const asked = serveHistory()
    await openWindow()

    atBottom()
    await screen.findByText('message 14', {}, WAIT)
    atBottom()
    await screen.findByText('message 16', {}, WAIT)

    expect(newerAsked(asked)).toEqual([
      { cursor: 'n12', direction: 'newer' },
      { cursor: 'n14', direction: 'newer' },
    ])
    // At the present: another scroll to the bottom asks for nothing more.
    atBottom()
    await sleep(100)
    expect(asked).toHaveLength(3)
  })

  it('never loads a newer page while another fetch is running', async () => {
    const held = deferred()
    const asked = serveHistory({ 'newer:n12': held.promise })
    await openWindow()

    atBottom()
    await vi.waitFor(() => expect(newerAsked(asked)).toHaveLength(1), WAIT)
    atBottom()
    atBottom()
    await sleep(100)

    expect(newerAsked(asked)).toHaveLength(1)

    held.release()
    await screen.findByText('message 14', {}, WAIT)
  })

  it('a newer page keeps the reader where they were', async () => {
    serveHistory()
    await openWindow()
    // The window opened on a link, so its 2 s highlight is running — and that alone
    // already stops a stick to the bottom. Wait it out: only the newer-page rule is left.
    await sleep(2100)
    const element = scrollerEl()
    // 100px a message plus 800 of padding: five messages leave 1300, seven 1500.
    Object.defineProperty(element, 'scrollHeight', {
      configurable: true,
      get: () => element.querySelectorAll('article').length * 100 + 800,
    })
    // 1300 − 750 − 500 = 50 from the bottom: near enough to load the next page.
    element.scrollTop = 750
    fireEvent.scroll(element)

    await screen.findByText('message 14', {}, WAIT)

    // A build that sticks to the bottom as it grows would have written 1500.
    expect(element.scrollTop).toBe(750)
  })

  it('a live message is not added while detached, and is there once the present is reached', async () => {
    const asked = serveHistory()
    const { queryClient } = await openWindow()
    // The server has it too, one past what it held: the present is now three pages away.
    const live = m(17, { body: 'live from grace' })
    state.total = 17
    state.override = { [live.id]: live }

    act(() => upsertMessage(queryClient, KEY, live))

    await sleep(50)
    expect(screen.queryByText('live from grace')).not.toBeInTheDocument()
    expect(screen.getByText('message 10')).toBeInTheDocument()

    for (const last of ['message 14', 'message 16', 'live from grace']) {
      atBottom()
      await screen.findByText(last, {}, WAIT)
    }
    expect(newerAsked(asked)).toHaveLength(3)
    await vi.waitFor(() => expect(jumpToLatest()).not.toBeInTheDocument())
  })

  it('an edit and a delete apply inside the window', async () => {
    serveHistory()
    const { queryClient } = await openWindow()

    act(() =>
      replaceMessage(queryClient, KEY, {
        ...m(11),
        body: 'message 11, corrected',
        editedAt: '2026-09-15T09:33:00Z',
        version: 1,
      }),
    )
    expect(await screen.findByText('message 11, corrected')).toBeInTheDocument()

    act(() =>
      replaceMessage(queryClient, KEY, {
        ...m(9),
        body: '',
        deletedAt: '2026-09-15T09:34:00Z',
        version: 2,
      }),
    )

    expect(await screen.findByText('This message was deleted.')).toBeInTheDocument()
    expect(screen.queryByText('message 9')).not.toBeInTheDocument()
    // The window is the same window: still short of the present, nothing else moved.
    expect(jumpToLatest()).toBeInTheDocument()
    expect(screen.getByText('message 10')).toBeInTheDocument()
  })

  it('reads nothing while detached — at its bottom, attending — and reads the newest once the present is in view', async () => {
    fakeClock()
    setPageAttention({ visible: true, focused: true })
    serveHistory()
    const { socket } = renderWindow()
    await flush(() => jumpToLatest() !== null)
    // Past the highlight, so only the detachment can be what holds reads off.
    await act(() => vi.advanceTimersByTimeAsync(2000))
    await flush()
    atBottom()
    await flush()

    expect(jumpToLatest()).toBeInTheDocument()
    expect(marks(socket)).toEqual([])
    // The channel is not "being read", so its sidebar badge is not hidden meanwhile.
    expect(useChatStore.getState().readingChannelId).toBeNull()

    atBottom()
    await flush(() => screen.queryByText('message 14') !== null)
    atBottom()
    await flush(() => jumpToLatest() === null)
    await flush()

    expect(screen.getByText('message 16')).toBeInTheDocument()
    expect(marks(socket)).toEqual([messageIdAt(16)])
    expect(useChatStore.getState().readingChannelId).toBe(CHANNEL)
  })

  it('sending while detached returns the list to the present', async () => {
    const asked = serveHistory()
    const { socket } = await openWindow()
    // The server has the message the send will confirm.
    const sent = m(17, { authorId: ADA, body: 'sent from the window' })
    state.total = 17
    state.override = { [sent.id]: sent }
    // Acked after a beat, as a network would: an ack in the same tick settles the
    // mutation before an observer of it is ever notified.
    socket.onEmit(
      'send_message',
      () => new Promise((resolve) => setTimeout(() => resolve({ ok: true, data: sent }), 50)),
    )

    fireEvent.click(screen.getByRole('button', { name: 'send' }))

    expect(await screen.findByText('sent from the window', {}, WAIT)).toBeInTheDocument()
    expect(asked).toEqual([{ around: ANCHOR }, {}])
    expect(jumpToLatest()).not.toBeInTheDocument()
  })

  it('sending from the middle of a window returns to the present with the newest message in view', async () => {
    // Code review 1: the present's page replaces the scroller, which mounts at the top;
    // only a reader who was at the bottom was stuck there. Held as a network would hold it.
    const present = deferred()
    const asked = serveHistory({ plain: present.promise })
    const { socket } = await openWindow()
    const sent = m(17, { authorId: ADA, body: 'sent from the window' })
    state.total = 17
    state.override = { [sent.id]: sent }
    socket.onEmit(
      'send_message',
      () => new Promise((resolve) => setTimeout(() => resolve({ ok: true, data: sent }), 50)),
    )
    // The reader is 400px from the window's bottom (700), not at it.
    const before = scrollerEl()
    before.scrollTop = 300
    fireEvent.scroll(before)

    fireEvent.click(screen.getByRole('button', { name: 'send' }))
    await vi.waitFor(() => expect(asked).toEqual([{ around: ANCHOR }, {}]), WAIT)
    await sleep(300)
    present.release()

    expect(await screen.findByText('sent from the window', {}, WAIT)).toBeInTheDocument()
    expect(jumpToLatest()).not.toBeInTheDocument()
    // A build that leaves the new scroller where it mounted writes 0.
    await vi.waitFor(() => expect(scrollerEl().scrollTop).toBe(1200))
  })

  describe('a send’s ack that lands while the return to the present is fetching (decision 30b)', () => {
    /** The send, the held present, and an ack the test resolves when it chooses. */
    async function sending() {
      const present = deferred()
      const asked = serveHistory({ plain: present.promise })
      const { socket } = await openWindow()
      // What the server read for the present: before the send existed.
      const sent = m(17, { authorId: ADA, body: 'sent from the window' })
      let ack!: (value: unknown) => void
      socket.onEmit('send_message', () => new Promise((resolve) => (ack = resolve)))

      fireEvent.click(screen.getByRole('button', { name: 'send' }))
      await vi.waitFor(() => expect(asked).toEqual([{ around: ANCHOR }, {}]), WAIT)
      return { present, sent, confirm: () => ack({ ok: true, data: sent }) }
    }

    it('the ack first, then the page that was read before the message', async () => {
      const { present, confirm } = await sending()

      await act(async () => confirm())
      await sleep(50)
      present.release()

      expect(await screen.findByText('sent from the window', {}, WAIT)).toBeInTheDocument()
      expect(screen.getByText('message 16')).toBeInTheDocument()
    })

    it('the page first, then the ack', async () => {
      const { present, confirm } = await sending()

      present.release()
      await screen.findByText('message 16', {}, WAIT)
      expect(screen.queryByText('sent from the window')).not.toBeInTheDocument()
      await act(async () => confirm())

      expect(await screen.findByText('sent from the window', {}, WAIT)).toBeInTheDocument()
    })
  })

  // gh-59: growth keeps a reader at the bottom, but never in a window short of the present.
  it('a detached window is not pulled down by growth; after Jump to latest the new list is', async () => {
    const held = deferred()
    // The present's page is held too, so the list is seen to be replaced, not patched.
    const present = deferred()
    const asked = serveHistory({ 'newer:n12': held.promise, plain: present.promise })
    await openWindow()
    // Past the link's highlight, so only the detachment can be what holds growth off.
    await sleep(2100)
    // The reader is at the bottom of the window; the newer page they asked for is held,
    // so the list stays detached with `wasAtBottom` true.
    atBottom()
    await vi.waitFor(() => expect(newerAsked(asked)).toHaveLength(1), WAIT)
    expect(jumpToLatest()).toBeInTheDocument()
    const old = scrollerEl()

    const during = giveLayout(old, { clientHeight: 500, scrollHeight: 1300, scrollTop: 700 })
    fireResize()
    expect(during.writes).toEqual([])
    expect(old.scrollTop).toBe(700)

    fireEvent.click(screen.getByRole('button', { name: 'Jump to latest' }))
    await screen.findByText('Loading messages…', {}, WAIT)
    expect(old).not.toBeInTheDocument()
    present.release()
    await screen.findByText('message 16', {}, WAIT)
    expect(jumpToLatest()).not.toBeInTheDocument()
    held.release()

    // The present's page mounts a new scroller, observed from the start.
    const fresh = scrollerEl()
    expect(fresh).not.toBe(old)
    expect(resizeObserved()).toContain(fresh)
    expect(resizeObserved()).not.toContain(old)
    giveLayout(fresh, { clientHeight: 500, scrollHeight: 1300, scrollTop: 1200 })
    fireResize()
    expect(fresh.scrollTop).toBe(1300)
  })

  it('the page that reaches the present is not jumped past by a later growth', async () => {
    serveHistory()
    await openWindow()
    // Past the link's highlight: after this only the measurement can stop a stick.
    await sleep(2100)
    const element = scrollerEl()
    // 100px a message plus 800 of padding, and `extra` for a row that grows.
    const state = { extra: 0 }
    Object.defineProperty(element, 'scrollHeight', {
      configurable: true,
      get: () => element.querySelectorAll('article').length * 100 + 800 + state.extra,
    })
    const toBottom = () => {
      element.scrollTop = element.scrollHeight - 500
      fireEvent.scroll(element)
    }

    toBottom()
    await screen.findByText('message 14', {}, WAIT)
    toBottom()
    await screen.findByText('message 16', {}, WAIT)
    await vi.waitFor(() => expect(jumpToLatest()).not.toBeInTheDocument())
    // The last page landed below the reader: they have not moved and are 200px up.
    expect(element.scrollTop).toBe(1000)
    expect(element.scrollHeight - element.scrollTop - 500).toBeGreaterThan(80)

    state.extra = 40
    fireResize()
    expect(element.scrollTop).toBe(1000)

    // The positive: once the reader is at the bottom, the same growth moves them.
    toBottom()
    state.extra = 80
    fireResize()
    expect(element.scrollTop).toBe(element.scrollHeight)
  })

  it('a window that reached the present is still there after a refetch with more than a page of new messages', async () => {
    // Decision 29b: the refetch reads the latest page, not "newer than 14".
    const asked = serveHistory()
    const { queryClient } = await openWindow()
    atBottom()
    await screen.findByText('message 14', {}, WAIT)
    atBottom()
    await screen.findByText('message 16', {}, WAIT)
    await vi.waitFor(() => expect(jumpToLatest()).not.toBeInTheDocument())
    state.total = 76
    act(() => {
      for (let n = 17; n <= 76; n++) upsertMessage(queryClient, KEY, m(n))
    })
    expect(await screen.findByText('message 76')).toBeInTheDocument()
    const before = asked.length

    refetchHistory(queryClient, KEY)

    await vi.waitFor(() => expect(asked.length).toBeGreaterThan(before), WAIT)
    await sleep(100)
    expect(asked[before]).toEqual({})
    expect(jumpToLatest()).not.toBeInTheDocument()
    expect(screen.getByText('message 76')).toBeInTheDocument()
  })
})
