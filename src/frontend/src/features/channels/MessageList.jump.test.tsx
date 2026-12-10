/**
 * Opening a message link in `MessageList`: `/c/:channelId?message=<id>` (gh-19 Req 5, 6, 8).
 *
 * The list loads the history *around* the message — one request, however old it
 * is — scrolls it to the centre, highlights it for two seconds and removes the
 * param. While it runs nothing is read. It is driven through `MessageList` alone,
 * so every assertion is on what a user or the network sees: requests, the DOM,
 * `scrollIntoView`, the location, `mark_read`.
 *
 * The server holds 60 messages numbered 1…60, oldest to newest, and serves them
 * two to a page. What each request asks for is recorded as its query string:
 * `{}` is the latest page, `{ around }` a window (the anchor and two messages
 * either side, `prevCursor` set unless it reaches 60), `{ cursor: 'o<x>' }` the
 * two below `x`, `{ cursor: 'n<x>', direction: 'newer' }` the two above `x`. A
 * request can be held by its kind, which is how a test looks at the screen
 * between two requests.
 *
 * Two clocks, on purpose. Most tests run in real time and wait on the last
 * effect. The ones that pin the two-second highlight fake only `setTimeout` and
 * `clearTimeout`, from the start, and flush with a bounded loop of
 * `advanceTimersByTimeAsync(0)` — never `vi.waitFor`, which would move the clock
 * on past the instant being pinned.
 *
 * Plan constants are literals: `{ latest: true }` is the latest page's param.
 */

import { act, fireEvent, screen } from '@testing-library/react'
import type { InfiniteData, QueryClient } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import { http, HttpResponse } from 'msw'
import { afterEach, describe, expect, it, vi } from 'vitest'

import type { HistoryPage, Message } from '../../lib/api/messaging'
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
import { createTestQueryClient, renderWithProviders } from '../../test/render'
import { fireResize } from '../../test/resize'
import { FakeSocket } from '../../test/socket'
import { useChatStore } from '../../stores/chat'
import { MessageList } from './MessageList'
import { messageKeys, refetchHistory, upsertMessage } from './useMessages'

const CHANNEL = 'channel-general'
const ADA = 'user-ada'
const GRACE = 'user-grace'
const KEY = messageKeys.list(WORKSPACE_ID, CHANNEL)
const GENERAL = `/c/${CHANNEL}`
const TOTAL = 60
const NOTICE = "That message isn't here any more."

const m = (n: number, overrides: Partial<Message> = {}) =>
  aMessage({
    id: messageIdAt(n),
    channelId: CHANNEL,
    authorId: GRACE,
    body: `message ${n}`,
    ...overrides,
  })

const numberOf = (id: string) => parseInt(id.slice(-12), 16)

function pageFor(
  params: URLSearchParams,
  override: Record<string, Partial<Message>>,
): HistoryPage {
  const row = (n: number) => ({ ...m(n), ...override[messageIdAt(n)] })
  const rows = (hi: number, lo: number) => {
    const out: Message[] = []
    for (let n = Math.min(hi, TOTAL); n >= Math.max(lo, 1); n--) out.push(row(n))
    return out
  }
  const around = params.get('around')
  const cursor = params.get('cursor')
  const x = cursor ? Number(cursor.slice(1)) : 0

  if (around) {
    const n = numberOf(around)
    const hi = Math.min(n + 2, TOTAL)
    const lo = Math.max(n - 2, 1)
    return aMessagePage(rows(hi, lo), lo > 1 ? `o${lo}` : null, hi < TOTAL ? `n${hi}` : null)
  }
  if (cursor && params.get('direction') === 'newer') {
    const hi = Math.min(x + 2, TOTAL)
    return aMessagePage(rows(hi, x + 1), `o${x + 1}`, hi < TOTAL ? `n${hi}` : null)
  }
  if (cursor) {
    const lo = Math.max(x - 2, 1)
    return aMessagePage(rows(x - 1, lo), lo > 1 ? `o${lo}` : null, `n${x - 1}`)
  }
  const lo = TOTAL - 1
  return aMessagePage(rows(TOTAL, lo), `o${lo}`, null)
}

/** What a request is, for holding it: `plain`, `around:<id>`, `cursor:<c>`, `newer:<c>`. */
function kindOf(params: URLSearchParams): string {
  if (params.get('around')) return `around:${params.get('around')}`
  if (params.get('direction') === 'newer') return `newer:${params.get('cursor')}`
  if (params.get('cursor')) return `cursor:${params.get('cursor')}`
  return 'plain'
}

function problem(status: number, detail: string) {
  return Response.json(
    { status, title: status === 404 ? 'Not Found' : 'Unavailable', detail },
    { status, headers: { 'Content-Type': 'application/problem+json' } },
  )
}

function deferred() {
  let release!: () => void
  const promise = new Promise<void>((resolve) => {
    release = resolve
  })
  return { promise, release }
}

interface Serving {
  /** Held until released, by the kind of request. */
  hold?: Record<string, Promise<void>>
  /** Answers a request itself (a refusal), or `undefined` to serve the page. */
  answer?: (params: URLSearchParams) => Response | undefined
  /** Changes to a served message, by id. */
  override?: Record<string, Partial<Message>>
}

/** Serve the history; returns what each request asked for, in order, live. */
function serveHistory({ hold = {}, answer, override = {} }: Serving = {}) {
  const asked: Array<Record<string, string>> = []
  server.use(
    http.get(`${MESSAGING_URL}/api/v1/channels/:channelId/messages`, async ({ request }) => {
      const params = new URL(request.url).searchParams
      asked.push(Object.fromEntries(params.entries()))
      await hold[kindOf(params)]
      return answer?.(params) ?? HttpResponse.json(pageFor(params, override))
    }),
  )
  return asked
}

function connectedSocket(): FakeSocket {
  const socket = new FakeSocket('token')
  socket.connected = true
  socket.onEmit('mark_read', () => ({ ok: true }))
  return socket
}

function GoTo({ to }: { to: string }) {
  const navigate = useNavigate()
  return <button onClick={() => navigate(to)}>{`go ${to}`}</button>
}

interface RenderOptions {
  /** The message the URL asks for; none means a plain `/c/:channelId`. */
  target?: string
  lastReadId?: string | null
  queryClient?: QueryClient
  /** Destinations a test can navigate to, each as a `go <path>` button. */
  nav?: string[]
}

function renderList({ target, lastReadId = null, queryClient, nav = [] }: RenderOptions = {}) {
  auth.members([aWorkspaceMember({ id: ADA }), aWorkspaceMember({ id: GRACE })])
  const socket = connectedSocket()
  const view = renderWithProviders(
    <>
      {nav.map((to) => (
        <GoTo key={to} to={to} />
      ))}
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
    {
      route: target ? `${GENERAL}?message=${target}` : GENERAL,
      path: '/c/:channelId',
      socket,
      queryClient,
    },
  )
  return { ...view, socket }
}

const go = (to: string) => fireEvent.click(screen.getByRole('button', { name: `go ${to}` }))

const marks = (socket: FakeSocket) =>
  socket.emitted
    .filter((e) => e.event === 'mark_read')
    .map((e) => (e.args[0] as { messageId: string }).messageId)

const sleep = (ms: number) => act(() => new Promise<void>((resolve) => setTimeout(resolve, ms)))

const articleOf = (id: string) =>
  document.querySelector<HTMLElement>(`article[data-message-id="${id}"]`)

const highlighted = () =>
  [...document.querySelectorAll('article[data-highlighted="true"]')].map((a) =>
    a.getAttribute('data-message-id'),
  )

const jumpToLatest = () => screen.queryByRole('button', { name: 'Jump to latest' })

const WAIT = { timeout: 4000 }

/** `scrollIntoView` was called on exactly these articles, in order. */
const scrolledTo = (spy: ReturnType<typeof stubScrollIntoView>) =>
  spy.mock.contexts.map((element) => (element as HTMLElement).getAttribute('data-message-id'))

/**
 * Let work run under a faked `setTimeout`: zero-delay timers (TanStack's
 * notifications) and the real network in between. Stops early once `until`
 * holds; bounded either way, and never moves the clock on.
 */
async function flush(until?: () => boolean) {
  for (let i = 0; i < (until ? 150 : 20); i++) {
    await act(() => vi.advanceTimersByTimeAsync(0))
    if (until?.()) return
  }
}

const fakeClock = () => vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })

/**
 * The cache as the list would have it after the latest page loads, for a mount
 * that refetches. Seeded with `{ latest: true }`, the first param TanStack stores
 * after any real load of the latest page: the refetch reads it, never the anchor
 * the list holds in its options (decision 29).
 */
function cachedLatest(): QueryClient {
  const queryClient = createTestQueryClient()
  queryClient.setQueryData<InfiniteData<HistoryPage, unknown>>(KEY, {
    pages: [pageFor(new URLSearchParams(), {})],
    pageParams: [{ latest: true }],
  })
  return queryClient
}

afterEach(() => {
  vi.useRealTimers()
})

describe('MessageList — opening a message link', () => {
  it('opens a link with one request around the message', async () => {
    const spy = stubScrollIntoView()
    const asked = serveHistory()
    const target = messageIdAt(25)
    const { location } = renderList({ target })

    await vi.waitFor(() => expect(spy).toHaveBeenCalledTimes(1), WAIT)

    // However far back it is: one request, not a walk from the newest.
    expect(scrolledTo(spy)).toEqual([target])
    expect(spy).toHaveBeenCalledWith({ block: 'center' })
    expect(articleOf(target)).toHaveAttribute('data-highlighted', 'true')
    expect(highlighted()).toEqual([target])
    // The router commits the navigation a render after the effect that asked for it.
    await vi.waitFor(() => expect(location().search).toBe(''))
    await sleep(100)
    expect(asked).toEqual([{ around: target }])
  })

  it('a link to a message already loaded asks for nothing beyond the history, and a join-ack refetch after it reads the latest page', async () => {
    const spy = stubScrollIntoView()
    const asked = serveHistory()
    const queryClient = cachedLatest()
    const target = messageIdAt(59)
    const { location } = renderList({ target, queryClient })

    await vi.waitFor(() => expect(spy).toHaveBeenCalledTimes(1), WAIT)
    await vi.waitFor(() => expect(location().search).toBe(''))
    await sleep(50)
    // The mount refetch only: no window for a message the cache holds.
    expect(asked).toEqual([{}])
    expect(scrolledTo(spy)).toEqual([target])

    // What the join ack calls. The jump's anchor is still held by the list; a
    // refetch of attached history must read the latest page, not it.
    refetchHistory(queryClient, KEY)

    await vi.waitFor(() => expect(asked).toHaveLength(2))
    await sleep(50)
    expect(asked).toEqual([{}, {}])
    expect(jumpToLatest()).not.toBeInTheDocument()
  })

  it('a message that isn’t there opens at the present with the notice', async () => {
    const spy = stubScrollIntoView()
    const present = deferred()
    const missing = messageIdAt(25)
    const asked = serveHistory({
      hold: { plain: present.promise },
      answer: (params) =>
        params.get('around') ? problem(404, 'No such message.') : undefined,
    })
    // Decision 19: the 404 must never flash the list's error, even for the renders
    // before the reset clears it — so watch every node added, not just the end state.
    let alertEverAdded = false
    const observer = new MutationObserver((records) => {
      for (const record of records)
        for (const node of record.addedNodes)
          if (
            node instanceof HTMLElement &&
            (node.getAttribute('role') === 'alert' || node.querySelector('[role="alert"]'))
          )
            alertEverAdded = true
    })
    observer.observe(document.body, { childList: true, subtree: true })
    const { location } = renderList({ target: missing })

    // While the present is on its way the notice is up, and the 404 is not an error.
    expect(await screen.findByRole('status', {}, WAIT)).toHaveTextContent(NOTICE)
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    await vi.waitFor(() => expect(asked).toEqual([{ around: missing }, {}]))

    present.release()

    await screen.findByText('message 60')
    await sleep(100)
    expect(asked).toEqual([{ around: missing }, {}])
    expect(highlighted()).toEqual([])
    expect(spy).not.toHaveBeenCalled()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(location().search).toBe('')
    // MutationObserver callbacks are microtasks: they have run by now.
    observer.disconnect()
    expect(alertEverAdded).toBe(false)
  })

  it('a missing link followed on a scrolled list opens at the present, at the newest', async () => {
    // Code review 1: the present's page replaces the scroller, which mounts at the top.
    layoutEveryElement({ clientHeight: 500, scrollHeight: 1200, scrollTop: 0 })
    stubScrollIntoView()
    const missing = messageIdAt(25)
    serveHistory()
    renderList({ nav: [`${GENERAL}?message=${missing}`] })
    await screen.findByText('message 60', {}, WAIT)
    const scroller = screen.getAllByRole('article')[0].parentElement as HTMLElement
    scroller.scrollTop = 300
    fireEvent.scroll(scroller)
    const present = deferred()
    const asked = serveHistory({
      hold: { plain: present.promise },
      answer: (params) =>
        params.get('around') ? problem(404, 'No such message.') : undefined,
    })

    go(`${GENERAL}?message=${missing}`)

    expect(await screen.findByRole('status', {}, WAIT)).toHaveTextContent(NOTICE)
    await vi.waitFor(() => expect(asked).toEqual([{ around: missing }, {}]), WAIT)
    await sleep(300)
    present.release()

    await screen.findByText('message 60', {}, WAIT)
    // A build that leaves the new scroller where it mounted writes 0.
    await vi.waitFor(() =>
      expect(
        (screen.getAllByRole('article')[0].parentElement as HTMLElement).scrollTop,
      ).toBe(1200),
    )
  })

  it('ends on a failed window load with the list’s own error', async () => {
    const spy = stubScrollIntoView()
    const asked = serveHistory({
      answer: (params) =>
        params.get('around') ? problem(503, 'History is unavailable.') : undefined,
    })
    const { location } = renderList({ target: messageIdAt(25) })

    expect(await screen.findByRole('alert', {}, WAIT)).toHaveTextContent('History is unavailable.')
    await vi.waitFor(() => expect(location().search).toBe(''))
    await sleep(100)
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
    expect(asked).toEqual([{ around: messageIdAt(25) }])
    expect(spy).not.toHaveBeenCalled()
  })

  it('highlights a tombstone', async () => {
    stubScrollIntoView()
    const target = messageIdAt(25)
    serveHistory({ override: { [target]: { body: '', deletedAt: '2026-09-15T10:00:00Z' } } })
    renderList({ target })

    await vi.waitFor(
      () => expect(articleOf(target)).toHaveAttribute('data-highlighted', 'true'),
      WAIT,
    )
    expect(articleOf(target)).toHaveTextContent('This message was deleted.')
    expect(screen.getByText('message 26')).toBeInTheDocument()
  })

  it('fades the highlight after two seconds', async () => {
    fakeClock()
    const spy = stubScrollIntoView()
    serveHistory()
    const target = messageIdAt(25)
    renderList({ target })

    await flush(() => spy.mock.calls.length > 0)
    expect(highlighted()).toEqual([target])

    await act(() => vi.advanceTimersByTimeAsync(1999))
    expect(highlighted()).toEqual([target])

    await act(() => vi.advanceTimersByTimeAsync(1))
    expect(highlighted()).toEqual([])
  })

  it('a second link replaces the first window', async () => {
    const spy = stubScrollIntoView()
    const asked = serveHistory()
    const a = messageIdAt(10)
    const b = messageIdAt(40)
    renderList({ target: a, nav: [`${GENERAL}?message=${b}`] })
    await vi.waitFor(() => expect(scrolledTo(spy)).toEqual([a]), WAIT)
    expect(screen.getByText('message 8')).toBeInTheDocument()

    go(`${GENERAL}?message=${b}`)

    await vi.waitFor(() => expect(scrolledTo(spy)).toEqual([a, b]), WAIT)
    expect(asked).toEqual([{ around: a }, { around: b }])
    expect(highlighted()).toEqual([b])
    // A's rows are gone with its window.
    expect(screen.queryByText('message 8')).not.toBeInTheDocument()
    expect(screen.getByText('message 40')).toBeInTheDocument()
  })

  it('follows only the latest target', async () => {
    const spy = stubScrollIntoView()
    const a = messageIdAt(10)
    const b = messageIdAt(40)
    const windowA = deferred()
    const asked = serveHistory({ hold: { [`around:${a}`]: windowA.promise } })
    renderList({ target: a, nav: [`${GENERAL}?message=${b}`] })
    await vi.waitFor(() => expect(asked).toEqual([{ around: a }]), WAIT)

    go(`${GENERAL}?message=${b}`)
    // A lands after the reader asked for B.
    windowA.release()

    await vi.waitFor(() => expect(scrolledTo(spy)).toEqual([b]), WAIT)
    await sleep(100)
    expect(scrolledTo(spy)).toEqual([b])
    expect(highlighted()).toEqual([b])
    expect(asked).toEqual([{ around: a }, { around: b }])
  })

  it('waits for a refetch in flight before loading a window', async () => {
    const spy = stubScrollIntoView()
    const refetch = deferred()
    const asked = serveHistory({ hold: { plain: refetch.promise } })
    const target = messageIdAt(25)
    // Page 1 is cached, so the mount refetch is in flight from the first render
    // and the jump has to wait for it.
    renderList({ target, queryClient: cachedLatest() })
    await vi.waitFor(() => expect(asked).toEqual([{}]))
    await sleep(50)
    // The half a build that opens the window at once fails: it asks while the refetch is held.
    expect(asked).toEqual([{}])

    refetch.release()

    await vi.waitFor(() => expect(asked).toEqual([{}, { around: target }]), WAIT)
    await vi.waitFor(() => expect(spy).toHaveBeenCalledTimes(1), WAIT)
    expect(scrolledTo(spy)).toEqual([target])
  })

  it('holds reads off during the jump, then reads once it ends at the present', async () => {
    fakeClock()
    setPageAttention({ visible: true, focused: true })
    layoutEveryElement({ clientHeight: 500, scrollHeight: 1200, scrollTop: 700, frozen: true })
    stubScrollIntoView()
    const asked = serveHistory()
    // A window around 58 reaches the present: 56…60, `prevCursor` null.
    const target = messageIdAt(58)
    const { socket } = renderList({ target })

    await flush(() => articleOf(target) !== null)
    await flush()
    // The target is two messages from the newest: a build that pages back from the present finds it too.
    expect(asked).toEqual([{ around: target }])
    // The negative half comes after the list rendered and the read rule had every
    // chance to fire; the highlight below is what shows the jump was still running.
    expect(marks(socket)).toEqual([])
    expect(useChatStore.getState().readingChannelId).toBeNull()
    expect(highlighted()).toEqual([target])

    await act(() => vi.advanceTimersByTimeAsync(1999))
    expect(marks(socket)).toEqual([])

    await act(() => vi.advanceTimersByTimeAsync(1))
    await flush()
    expect(highlighted()).toEqual([])
    expect(marks(socket)).toEqual([messageIdAt(60)])
    expect(useChatStore.getState().readingChannelId).toBe(CHANNEL)
  })

  it('does not pull to the bottom when a message arrives during the highlight', async () => {
    layoutEveryElement({ clientHeight: 500, scrollHeight: 1200, scrollTop: 700 })
    const spy = stubScrollIntoView()
    serveHistory() // the mount refetch needs a server
    const queryClient = cachedLatest()
    const target = messageIdAt(59)
    renderList({ target, queryClient })
    await vi.waitFor(() => expect(spy).toHaveBeenCalledTimes(1), WAIT)
    expect(highlighted()).toEqual([target])

    // At the bottom of a 1200px list, free to move: a pull would write 1200.
    const scroller = screen.getAllByRole('article')[0].parentElement as HTMLElement
    scroller.scrollTop = 700
    fireEvent.scroll(scroller)
    act(() => upsertMessage(queryClient, KEY, m(61)))
    await screen.findByText('message 61')

    // The highlight is still running (the target is highlighted), so nothing moved the reader.
    expect(highlighted()).toEqual([target])
    expect(scroller.scrollTop).toBe(700)
    expect(scrolledTo(spy)).toEqual([target])
  })

  it('does not pull to the bottom when a row grows during the highlight, and does once it has ended', async () => {
    // gh-59 Req 4. Fake `setTimeout` only, so the highlight's two seconds are ours to spend.
    fakeClock()
    layoutEveryElement({ clientHeight: 500, scrollHeight: 1200, scrollTop: 700 })
    const spy = stubScrollIntoView()
    serveHistory()
    const target = messageIdAt(59)
    renderList({ target, queryClient: cachedLatest() })
    await flush(() => spy.mock.calls.length > 0)
    expect(highlighted()).toEqual([target])

    // At the bottom as the reader last measured, so only the jump guard can stop a re-scroll.
    const scroller = screen.getAllByRole('article')[0].parentElement as HTMLElement
    giveLayout(scroller, { clientHeight: 500, scrollHeight: 1200, scrollTop: 700 })
    fireEvent.scroll(scroller)
    const during = giveLayout(scroller, { clientHeight: 500, scrollHeight: 1300, scrollTop: 700 })
    fireResize()
    expect(scroller.scrollTop).toBe(700)
    expect(during.writes).toEqual([])
    expect(highlighted()).toEqual([target])

    // The highlight ends. Nothing pulls by itself (the reader is 100px up now) …
    await act(() => vi.advanceTimersByTimeAsync(2000))
    await flush()
    expect(highlighted()).toEqual([])
    expect(scroller.scrollTop).toBe(700)

    // … but a reader at the bottom is stuck again by the next growth.
    giveLayout(scroller, { clientHeight: 500, scrollHeight: 1300, scrollTop: 800 })
    fireEvent.scroll(scroller)
    giveLayout(scroller, { clientHeight: 500, scrollHeight: 1400, scrollTop: 800 })
    fireResize()
    expect(scroller.scrollTop).toBe(1400)
  })

  it('holds reads off when a link is followed on the open channel, after flushing a held read', async () => {
    fakeClock()
    setPageAttention({ visible: true, focused: true })
    layoutEveryElement({ clientHeight: 500, scrollHeight: 1200, scrollTop: 700, frozen: true })
    stubScrollIntoView()
    serveHistory()
    const target = messageIdAt(59)
    const { socket, queryClient } = renderList({ nav: [`${GENERAL}?message=${target}`] })

    await flush(() => marks(socket).length > 0)
    expect(marks(socket)).toEqual([messageIdAt(60)])
    // A newer message inside the read's window: its read is held by the throttle.
    act(() => upsertMessage(queryClient, KEY, m(61)))
    await flush()
    expect(marks(socket)).toEqual([messageIdAt(60)])

    // The link is followed on the mounted list: the held read goes out at once,
    // no time having passed, and then nothing is read while the highlight runs.
    go(`${GENERAL}?message=${target}`)
    await flush(() => highlighted().length > 0)
    expect(marks(socket)).toEqual([messageIdAt(60), messageIdAt(61)])
    expect(useChatStore.getState().readingChannelId).toBeNull()

    act(() => upsertMessage(queryClient, KEY, m(62)))
    await flush()
    await act(() => vi.advanceTimersByTimeAsync(1999))
    expect(marks(socket)).toEqual([messageIdAt(60), messageIdAt(61)])

    await act(() => vi.advanceTimersByTimeAsync(1))
    await flush()
    expect(highlighted()).toEqual([])
    expect(marks(socket)).toEqual([messageIdAt(60), messageIdAt(61), messageIdAt(62)])
    expect(useChatStore.getState().readingChannelId).toBe(CHANNEL)
  })

  it('shows the divider and the highlight together', async () => {
    stubScrollIntoView()
    const target = messageIdAt(25)
    serveHistory()
    // The marker is inside the window, so the divider's boundary is loaded with it.
    renderList({ target, lastReadId: messageIdAt(24) })

    await vi.waitFor(
      () => expect(articleOf(target)).toHaveAttribute('data-highlighted', 'true'),
      WAIT,
    )
    expect(screen.getByRole('separator', { name: 'New messages' })).toBeInTheDocument()
  })
})

describe('MessageList — leaving a jump', () => {
  it('abandons the jump when the list unmounts', async () => {
    const spy = stubScrollIntoView()
    const window25 = deferred()
    const target = messageIdAt(25)
    const asked = serveHistory({ hold: { [`around:${target}`]: window25.promise } })
    const { unmount } = renderList({ target })
    await vi.waitFor(() => expect(asked).toEqual([{ around: target }]))

    unmount()
    window25.release()

    await sleep(100)
    expect(asked).toEqual([{ around: target }])
    expect(spy).not.toHaveBeenCalled()
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })

  it('abandons the jump when the param is removed by navigation', async () => {
    const spy = stubScrollIntoView()
    const window25 = deferred()
    const target = messageIdAt(25)
    const asked = serveHistory({ hold: { [`around:${target}`]: window25.promise } })
    renderList({ target, nav: [GENERAL] })
    await vi.waitFor(() => expect(asked).toEqual([{ around: target }]))

    go(GENERAL)
    window25.release()

    await sleep(150)
    expect(spy).not.toHaveBeenCalled()
    expect(highlighted()).toEqual([])
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })

  it('Back after a jump, then returning to the channel: starts at the present', async () => {
    // Decision 17: leaving drops a detached window, so the channel opens at its newest message.
    const spy = stubScrollIntoView()
    const asked = serveHistory()
    const queryClient = createTestQueryClient()
    const target = messageIdAt(55)
    const first = renderList({ target, queryClient })
    await vi.waitFor(() => expect(spy).toHaveBeenCalledTimes(1), WAIT)
    await vi.waitFor(() => expect(first.location().search).toBe(''))
    // A window around 55 stops at 57: the present is further on.
    await screen.findByRole('button', { name: 'Jump to latest' })
    first.unmount()
    const before = asked.length

    renderList({ queryClient })

    await screen.findByText('message 60')
    await sleep(100)
    expect(asked.slice(before)).toEqual([{}])
    expect(jumpToLatest()).not.toBeInTheDocument()
  })
})
