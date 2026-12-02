import type { InfiniteData, QueryClient } from '@tanstack/react-query'
import { act } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { ProblemError } from '../../lib/api/client'
import type { HistoryPage, Message, MessagePage } from '../../lib/api/messaging'
import { messaging, requests } from '../../test/api'
import { aMessage, aMessagePage, messageIdAt } from '../../test/factories'
import { createTestQueryClient, renderHookWithProviders } from '../../test/render'
import { asSocket, FakeSocket } from '../../test/socket'
import {
  applyReaction,
  historyQuery,
  isHistory,
  isPending,
  messageKeys,
  pinToPresent,
  reachesPresent,
  refetchHistory,
  removeMessage,
  replaceMessage,
  upsertMessage,
  useMessages,
  useSendMessage,
  useToggleReaction,
  windowAnchor,
  type ReactionEvent,
} from './useMessages'

const WORKSPACE = 'workspace-1'
const CHANNEL = 'channel-1'
const ADA = 'user-ada'
const key = messageKeys.list(WORKSPACE, CHANNEL)

function seeded(...pages: MessagePage[]) {
  const queryClient = createTestQueryClient()
  queryClient.setQueryData<InfiniteData<MessagePage>>(key, {
    pages,
    pageParams: pages.map(() => undefined),
  })
  return queryClient
}

function pagesIn(queryClient: QueryClient) {
  return queryClient.getQueryData<InfiniteData<MessagePage>>(key)?.pages
}

function itemsIn(queryClient: QueryClient): Message[] {
  return (pagesIn(queryClient) ?? []).flatMap((page) => page.items)
}

describe('upsertMessage', () => {
  it('puts a new message at the head of the newest page', () => {
    const older = aMessage({ body: 'older' })
    const queryClient = seeded(aMessagePage([older], 'cursor-2'))
    const arrived = aMessage({ body: 'arrived' })

    upsertMessage(queryClient, key, arrived)

    expect(pagesIn(queryClient)?.[0].items).toEqual([arrived, older])
    // The cursor belongs to the page, and a live message must not reset it.
    expect(pagesIn(queryClient)?.[0].nextCursor).toBe('cursor-2')
  })

  it('replaces a message where it sits, on whichever page holds it', () => {
    const edited = aMessage({ body: 'before' })
    const newest = aMessagePage([aMessage({ body: 'newest' })], 'cursor-2')
    const queryClient = seeded(newest, aMessagePage([edited]))

    upsertMessage(queryClient, key, { ...edited, body: 'after', editedAt: '2026-09-15T10:00:00Z' })

    expect(pagesIn(queryClient)?.[0]).toEqual(newest)
    expect(pagesIn(queryClient)?.[1].items.map((m) => m.body)).toEqual(['after'])
  })

  it('does not render a message twice when its broadcast arrives again', () => {
    const message = aMessage()
    const queryClient = seeded(aMessagePage([]))

    upsertMessage(queryClient, key, message)
    upsertMessage(queryClient, key, message)

    expect(itemsIn(queryClient)).toEqual([message])
  })

  it('invents no history for a channel nothing has loaded', () => {
    const queryClient = createTestQueryClient()

    upsertMessage(queryClient, key, aMessage())

    expect(queryClient.getQueryData(key)).toBeUndefined()
  })

  it('ignores a reply, however it arrives, and still adds a top-level message', () => {
    // Decision 20: a reply written into history by any path is a leak (R3).
    const existing = aMessage({ body: 'existing' })
    const queryClient = seeded(aMessagePage([existing]))
    const reply = aMessage({ body: 'a reply', threadRootId: existing.id })
    const topLevel = aMessage({ body: 'top level' })

    upsertMessage(queryClient, key, reply)
    upsertMessage(queryClient, key, topLevel)

    expect(itemsIn(queryClient)).toEqual([topLevel, existing])
  })
})

describe('replaceMessage', () => {
  it('replaces a cached row where it sits', () => {
    const edited = aMessage({ body: 'before' })
    const queryClient = seeded(aMessagePage([aMessage({ body: 'newest' })], 'c2'), aMessagePage([edited]))

    replaceMessage(queryClient, key, { ...edited, body: 'after' })

    expect(pagesIn(queryClient)?.[1].items.map((m) => m.body)).toEqual(['after'])
  })

  it('adds nothing for an id that is not cached', () => {
    // Decision 28: an edit of a root nobody loaded must not become the newest message.
    const cached = aMessage({ body: 'cached' })
    const queryClient = seeded(aMessagePage([cached]))

    replaceMessage(queryClient, key, aMessage({ body: 'a stranger' }))
    expect(itemsIn(queryClient)).toEqual([cached])

    // The same call with a cached id replaces it: the silence above was the id check.
    replaceMessage(queryClient, key, { ...cached, body: 'edited' })
    expect(itemsIn(queryClient).map((m) => m.body)).toEqual(['edited'])
  })
})

describe('removeMessage', () => {
  it('drops the message from every page', () => {
    const doomed = aMessage()
    const kept = aMessage()
    const queryClient = seeded(aMessagePage([doomed, kept]))

    removeMessage(queryClient, key, doomed.id)

    expect(itemsIn(queryClient)).toEqual([kept])
  })

  it('leaves an uncached channel uncached', () => {
    const queryClient = createTestQueryClient()

    removeMessage(queryClient, key, 'anything')

    expect(queryClient.getQueryData(key)).toBeUndefined()
  })
})

describe('refetchHistory', () => {
  const historyCursors = () =>
    requests()
      .filter((r) => r.url.pathname.endsWith('/messages'))
      .map((r) => r.url.searchParams.get('cursor'))

  /** Page 1 → `p2`; page 2 is held until `release()`, and ends the history. */
  function stubHeldPageTwo() {
    let release!: () => void
    const held = new Promise<void>((resolve) => {
      release = resolve
    })
    messaging.get('/api/v1/channels/{channel_id}/messages', async ({ request }) => {
      if (new URL(request.url).searchParams.get('cursor') === 'p2') {
        await held
        return aMessagePage([aMessage({ body: 'older' })])
      }
      return aMessagePage([aMessage({ body: 'newer' })], 'p2')
    })
    return release
  }

  it('waits for a page fetch, keeps its page, then refetches', async () => {
    const release = stubHeldPageTwo()
    const queryClient = createTestQueryClient()
    const { result } = renderHookWithProviders(() => useMessages('token', WORKSPACE, CHANNEL), {
      queryClient,
    })
    await vi.waitFor(() => expect(result.current.isSuccess).toBe(true))
    act(() => void result.current.fetchNextPage({ cancelRefetch: false }))
    await vi.waitFor(() => expect(historyCursors()).toEqual([null, 'p2']))

    refetchHistory(queryClient, key)
    // Anchored: the page fetch is in flight, so this is a refetch that has had
    // its chance to start and did not.
    await act(() => new Promise((resolve) => setTimeout(resolve, 50)))
    expect(historyCursors()).toEqual([null, 'p2'])

    release()

    await vi.waitFor(() => expect(historyCursors()).toEqual([null, 'p2', null, 'p2']))
    await vi.waitFor(() => expect(result.current.isFetching).toBe(false))
    expect(pagesIn(queryClient)).toHaveLength(2)
    expect(itemsIn(queryClient).map((m) => m.body)).toEqual(['newer', 'older'])
  })

  it('invalidates at once when no page fetch is in flight', async () => {
    // No observer: the entry is only marked, and nothing is requested.
    const unobserved = seeded(aMessagePage([aMessage()], 'p2'), aMessagePage([aMessage()]))
    refetchHistory(unobserved, key)
    expect(unobserved.getQueryState(key)?.isInvalidated).toBe(true)
    expect(historyCursors()).toEqual([])

    // With one: exactly one more refetch of what is loaded, now.
    stubHeldPageTwo()()
    const queryClient = createTestQueryClient()
    const { result } = renderHookWithProviders(() => useMessages('token', WORKSPACE, CHANNEL), {
      queryClient,
    })
    await vi.waitFor(() => expect(result.current.isSuccess).toBe(true))
    await vi.waitFor(() => expect(result.current.isFetching).toBe(false))
    const before = historyCursors().length

    refetchHistory(queryClient, key)

    await vi.waitFor(() => expect(historyCursors().length).toBe(before + 1))
  })
})

describe('isPending', () => {
  it('is true only for a browser-made temp id', () => {
    expect(isPending(aMessage({ id: 'temp:1234' }))).toBe(true)
    expect(isPending(aMessage())).toBe(false)
  })
})

describe('useSendMessage', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  function renderSend(queryClient: QueryClient, socket: FakeSocket | null) {
    return renderHookWithProviders(
      () => useSendMessage(socket ? asSocket(socket) : null, WORKSPACE, CHANNEL, ADA),
      { queryClient },
    )
  }

  it('shows the message at once, then swaps in the confirmed one', async () => {
    const queryClient = seeded(aMessagePage([]))
    const socket = new FakeSocket('token')
    const confirmed = aMessage({ channelId: CHANNEL, authorId: ADA, body: 'lunch is at one' })
    let confirm: (ack: unknown) => void = () => undefined
    socket.onEmit('send_message', () => new Promise((resolve) => (confirm = resolve)))
    const { result } = renderSend(queryClient, socket)

    act(() =>
      result.current.mutate({ channelId: CHANNEL, body: 'lunch is at one', attachments: [] }),
    )

    await vi.waitFor(() => expect(itemsIn(queryClient)).toHaveLength(1))
    const [pending] = itemsIn(queryClient)
    expect(isPending(pending)).toBe(true)
    expect(pending).toMatchObject({ body: 'lunch is at one', authorId: ADA, channelId: CHANNEL })
    expect(socket.emitted).toEqual([
      { event: 'send_message', args: [{ channelId: CHANNEL, body: 'lunch is at one' }] },
    ])

    await act(async () => confirm({ ok: true, data: confirmed }))

    await vi.waitFor(() => expect(itemsIn(queryClient)).toEqual([confirmed]))
  })

  it('shows a message once when its broadcast beats its acknowledgement', async () => {
    const queryClient = seeded(aMessagePage([]))
    const socket = new FakeSocket('token')
    const confirmed = aMessage({ channelId: CHANNEL, authorId: ADA, body: 'race' })
    let confirm: (ack: unknown) => void = () => undefined
    socket.onEmit('send_message', () => new Promise((resolve) => (confirm = resolve)))
    const { result } = renderSend(queryClient, socket)

    act(() => result.current.mutate({ channelId: CHANNEL, body: 'race', attachments: [] }))
    await vi.waitFor(() => expect(itemsIn(queryClient)).toHaveLength(1))
    // What `useChannelSocket` does with `message_received`.
    upsertMessage(queryClient, key, confirmed)
    await act(async () => confirm({ ok: true, data: confirmed }))

    await vi.waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(itemsIn(queryClient)).toEqual([confirmed])
  })

  it('rolls a refused send back and keeps the server’s reason', async () => {
    const queryClient = seeded(aMessagePage([]))
    const socket = new FakeSocket('token')
    socket.onEmit('send_message', () => ({
      ok: false,
      problem: {
        status: 400,
        title: 'Validation error',
        detail: 'A message must be 8000 characters or fewer.',
        errors: { body: ['A message must be 8000 characters or fewer.'] },
      },
    }))
    const { result } = renderSend(queryClient, socket)

    act(() =>
      result.current.mutate({ channelId: CHANNEL, body: 'a'.repeat(8001), attachments: [] }),
    )

    await vi.waitFor(() => expect(result.current.isError).toBe(true))
    expect(itemsIn(queryClient)).toEqual([])
    expect(result.current.error).toBeInstanceOf(ProblemError)
    expect((result.current.error as ProblemError).fieldError('body')).toBe(
      'A message must be 8000 characters or fewer.',
    )
  })

  it('rolls back within five seconds when no acknowledgement comes', async () => {
    vi.useFakeTimers()
    const queryClient = seeded(aMessagePage([]))
    const { result } = renderSend(queryClient, new FakeSocket('token'))

    act(() =>
      result.current.mutate({ channelId: CHANNEL, body: 'into the void', attachments: [] }),
    )
    await act(() => vi.advanceTimersByTimeAsync(4_999))
    expect(itemsIn(queryClient)).toHaveLength(1)

    await act(() => vi.advanceTimersByTimeAsync(1))

    await vi.waitFor(() =>
      expect(result.current.error?.message).toBe(
        'The server did not confirm that message — it may still arrive.',
      ),
    )
    expect(itemsIn(queryClient)).toEqual([])
  })

  it('refuses to send with no socket', async () => {
    const queryClient = seeded(aMessagePage([]))
    const { result } = renderSend(queryClient, null)

    act(() => result.current.mutate({ channelId: CHANNEL, body: 'hello', attachments: [] }))

    await vi.waitFor(() =>
      expect(result.current.error?.message).toBe('Not connected. Try again in a moment.'),
    )
    expect(itemsIn(queryClient)).toEqual([])
  })
})

describe('applyReaction', () => {
  const MESSAGE = 'message-1'

  function event(overrides: Partial<ReactionEvent> = {}): ReactionEvent {
    return {
      messageId: MESSAGE,
      channelId: CHANNEL,
      emoji: 'tada',
      count: 1,
      userId: 'someone-else',
      reacted: true,
      ...overrides,
    }
  }

  it('sets the count on the message the event names', () => {
    const queryClient = seeded(aMessagePage([aMessage({ id: MESSAGE })]))

    applyReaction(queryClient, key, event({ count: 3 }), ADA)

    expect(itemsIn(queryClient)[0].reactions).toEqual([{ emoji: 'tada', count: 3, reacted: false }])
  })

  it('is idempotent, because the count is authoritative and not a delta', () => {
    // The person who clicked applies their own change three times: optimistically,
    // from the REST response, and from their own echo of the broadcast.
    const queryClient = seeded(aMessagePage([aMessage({ id: MESSAGE })]))

    applyReaction(queryClient, key, event({ count: 2 }), ADA)
    applyReaction(queryClient, key, event({ count: 2 }), ADA)
    applyReaction(queryClient, key, event({ count: 2 }), ADA)

    expect(itemsIn(queryClient)[0].reactions).toEqual([{ emoji: 'tada', count: 2, reacted: false }])
  })

  it('lights the chip only for the person who reacted', () => {
    const queryClient = seeded(aMessagePage([aMessage({ id: MESSAGE })]))

    applyReaction(queryClient, key, event({ userId: ADA, reacted: true }), ADA)

    expect(itemsIn(queryClient)[0].reactions[0].reacted).toBe(true)
  })

  it('leaves my own lit state alone when somebody else reacts', () => {
    const message = aMessage({
      id: MESSAGE,
      reactions: [{ emoji: 'tada', count: 1, reacted: true }],
    })
    const queryClient = seeded(aMessagePage([message]))

    applyReaction(queryClient, key, event({ count: 2, userId: 'grace', reacted: true }), ADA)

    expect(itemsIn(queryClient)[0].reactions).toEqual([{ emoji: 'tada', count: 2, reacted: true }])
  })

  it('drops the chip when the last reaction goes', () => {
    const message = aMessage({
      id: MESSAGE,
      reactions: [{ emoji: 'tada', count: 1, reacted: true }],
    })
    const queryClient = seeded(aMessagePage([message]))

    applyReaction(queryClient, key, event({ count: 0, userId: ADA, reacted: false }), ADA)

    expect(itemsIn(queryClient)[0].reactions).toEqual([])
  })

  it('keeps chips in allowlist order however they arrive', () => {
    const message = aMessage({
      id: MESSAGE,
      reactions: [{ emoji: 'heart', count: 1, reacted: false }],
    })
    const queryClient = seeded(aMessagePage([message]))

    applyReaction(queryClient, key, event({ emoji: 'check', count: 1 }), ADA)
    applyReaction(queryClient, key, event({ emoji: 'thumbsup', count: 1 }), ADA)

    expect(itemsIn(queryClient)[0].reactions.map((r) => r.emoji)).toEqual([
      'thumbsup',
      'heart',
      'check',
    ])
  })

  it('touches no other message', () => {
    const other = aMessage()
    const queryClient = seeded(aMessagePage([aMessage({ id: MESSAGE }), other]))

    applyReaction(queryClient, key, event(), ADA)

    expect(itemsIn(queryClient)[1]).toEqual(other)
  })

  it('invents no history for a channel nothing has loaded', () => {
    const queryClient = createTestQueryClient()

    applyReaction(queryClient, key, event(), ADA)

    expect(queryClient.getQueryData(key)).toBeUndefined()
  })
})

describe('useToggleReaction', () => {
  const MESSAGE = '0199a000-0000-7000-8000-00000000000a'

  function renderToggle(queryClient: QueryClient) {
    return renderHookWithProviders(() => useToggleReaction('token', WORKSPACE, CHANNEL, ADA), {
      queryClient,
    })
  }

  it('lights the chip before the server answers', async () => {
    const message = aMessage({ id: MESSAGE, channelId: CHANNEL })
    const queryClient = seeded(aMessagePage([message]))
    messaging.post('/api/v1/messages/{message_id}/reactions', () => ({
      ...message,
      reactions: [{ emoji: 'tada', count: 1, reacted: true }],
    }))
    const { result } = renderToggle(queryClient)

    act(() => result.current.mutate({ message, emoji: 'tada' }))

    // Before any response has come back, the optimistic write is already there.
    expect(itemsIn(queryClient)[0].reactions).toEqual([{ emoji: 'tada', count: 1, reacted: true }])

    await vi.waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(itemsIn(queryClient)[0].reactions).toEqual([{ emoji: 'tada', count: 1, reacted: true }])
  })

  it('removes when the chip is already lit', async () => {
    const message = aMessage({
      id: MESSAGE,
      channelId: CHANNEL,
      reactions: [{ emoji: 'tada', count: 1, reacted: true }],
    })
    const queryClient = seeded(aMessagePage([message]))
    messaging.delete('/api/v1/messages/{message_id}/reactions/{emoji}', () => ({
      ...message,
      reactions: [],
    }))
    const { result } = renderToggle(queryClient)

    act(() => result.current.mutate({ message, emoji: 'tada' }))

    await vi.waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(itemsIn(queryClient)[0].reactions).toEqual([])
    expect(requests().at(-1)?.method).toBe('DELETE')
  })

  it('puts the chip back when the server refuses', async () => {
    const message = aMessage({ id: MESSAGE, channelId: CHANNEL })
    const queryClient = seeded(aMessagePage([message]))
    messaging.problem('post', '/api/v1/messages/{message_id}/reactions', 409, {
      title: 'Conflict',
      detail: 'This message was deleted.',
    })
    const { result } = renderToggle(queryClient)

    act(() => result.current.mutate({ message, emoji: 'tada' }))

    await vi.waitFor(() => expect(result.current.isError).toBe(true))
    expect(itemsIn(queryClient)[0].reactions).toEqual([])
  })
})

/*
 * gh-19: history windows. A window is the one history query started from
 * `{ around }` instead of the present. The plan's constants are literals here:
 * `LATEST` is `{ latest: true }`, never an import that is `undefined` at red.
 */

const HISTORY = '/api/v1/channels/{channel_id}/messages' as const
const ANCHOR = messageIdAt(5)
const m = (n: number, overrides: Partial<Message> = {}) =>
  aMessage({ id: messageIdAt(n), channelId: CHANNEL, body: `message ${n}`, ...overrides })

/** What each history request asked for: `{}` is the plain latest page. */
const asked = () =>
  requests()
    .filter((r) => r.url.pathname.endsWith('/messages'))
    .map((r) => Object.fromEntries(r.url.searchParams.entries()))

const cacheOf = (queryClient: QueryClient) =>
  queryClient.getQueryData<InfiniteData<HistoryPage, unknown>>(key)

function deferred() {
  let release!: () => void
  const promise = new Promise<void>((resolve) => {
    release = resolve
  })
  return { promise, release }
}

describe('historyQuery', () => {
  it('maps each page param to what the wire is asked', () => {
    expect(historyQuery({ latest: true })).toEqual({})
    expect(historyQuery(undefined)).toEqual({})
    expect(historyQuery('c-older')).toEqual({ cursor: 'c-older' })
    expect(historyQuery({ around: 'a-1' })).toEqual({ around: 'a-1' })
    expect(historyQuery({ newer: 'c-newer' })).toEqual({ cursor: 'c-newer', direction: 'newer' })
  })
})

describe('reachesPresent', () => {
  const withFirst = (prevCursor?: string | null) => ({
    pages: [aMessagePage([], null, prevCursor)],
  })

  it('no data, a null prevCursor, an absent one and no pages reach it; a cursor does not', () => {
    expect(reachesPresent(undefined)).toBe(true)
    expect(reachesPresent({ pages: [] })).toBe(true)
    expect(reachesPresent(withFirst(null))).toBe(true)
    expect(reachesPresent(withFirst(undefined))).toBe(true)
    expect(reachesPresent(withFirst('p-newer'))).toBe(false)
  })

  it('reads the first page only', () => {
    const data = {
      pages: [aMessagePage([], null, null), aMessagePage([], null, 'p-newer')],
    }

    expect(reachesPresent(data)).toBe(true)
  })
})

describe('windowAnchor', () => {
  it('is the around param wherever it sits in pageParams, and null with no window', () => {
    expect(windowAnchor(undefined)).toBeNull()
    expect(windowAnchor({ pageParams: [{ latest: true }, 'c-2'] })).toBeNull()
    expect(windowAnchor({ pageParams: [undefined] })).toBeNull()
    expect(windowAnchor({ pageParams: [{ around: 'a-1' }] })).toBe('a-1')
    expect(windowAnchor({ pageParams: [{ newer: 'x' }, { newer: 'y' }, { around: 'a-1' }, 'c-2'] })).toBe(
      'a-1',
    )
  })
})

describe('pinToPresent', () => {
  const pagesWith = (prevCursor: string | null) => [
    aMessagePage([m(2)], 'c-2', prevCursor),
    aMessagePage([m(1)], null, 'older-page-prev'),
  ]

  it('a first page that reaches the present gets the latest param, whatever it was', () => {
    for (const first of [{ newer: 'x' }, { around: 'a' }, undefined]) {
      const data = { pages: pagesWith(null), pageParams: [first, 'c-2'] }

      const pinned = pinToPresent(data)

      expect(pinned.pageParams).toEqual([{ latest: true }, 'c-2'])
      expect(pinned.pages).toBe(data.pages)
    }
  })

  it('a first page short of the present is returned as it is', () => {
    const data = { pages: pagesWith('p-newer'), pageParams: [{ newer: 'x' }, 'c-2'] }

    expect(pinToPresent(data)).toBe(data)
  })

  it('a cache already pinned is returned as it is', () => {
    const data = { pages: pagesWith(null), pageParams: [{ latest: true }, 'c-2'] }

    expect(pinToPresent(data)).toBe(data)
  })
})

describe('isHistory', () => {
  it('is true for an infinite query’s data and false for the select output and anything else', () => {
    expect(isHistory({ pages: [], pageParams: [] })).toBe(true)
    expect(isHistory([m(1)])).toBe(false)
    expect(isHistory([])).toBe(false)
    expect(isHistory(undefined)).toBe(false)
    expect(isHistory(null)).toBe(false)
    expect(isHistory({ pages: [] })).toBe(false)
  })
})

describe('upsertMessage against a window', () => {
  it('adds nothing to a window short of the present, still replaces in it, and adds once it reaches it', () => {
    const queryClient = createTestQueryClient()
    const inWindow = m(3)
    const seedWindow = (prevCursor: string | null) =>
      queryClient.setQueryData<InfiniteData<HistoryPage, unknown>>(key, {
        pages: [aMessagePage([inWindow], 'c-3', prevCursor)],
        pageParams: [{ around: inWindow.id }],
      })
    seedWindow('p-newer')
    const arrived = m(9, { body: 'live' })

    upsertMessage(queryClient, key, arrived)
    upsertMessage(queryClient, key, { ...inWindow, body: 'edited' })

    expect(itemsIn(queryClient).map((x) => x.body)).toEqual(['edited'])

    // The positive: the same arrival into a window that reaches the present is inserted.
    seedWindow(null)
    upsertMessage(queryClient, key, arrived)

    expect(itemsIn(queryClient).map((x) => x.body)).toEqual(['live', 'message 3'])
  })
})

describe('useMessages — windows', () => {
  const renderMessages = (queryClient: QueryClient, anchor?: string | null) =>
    renderHookWithProviders(() => useMessages('token', WORKSPACE, CHANNEL, anchor), { queryClient })

  it('starts from the window when given an anchor', async () => {
    messaging.get(HISTORY, aMessagePage([m(6), m(5), m(4)], 'c-4', 'p-newer'))
    const queryClient = createTestQueryClient()
    const { result } = renderMessages(queryClient, ANCHOR)

    await vi.waitFor(() => expect(result.current.isSuccess).toBe(true))

    expect(asked()).toEqual([{ around: ANCHOR }])
    expect(result.current.data?.map((x) => x.id)).toEqual([m(4).id, m(5).id, m(6).id])
  })

  it('fetchPreviousPage asks for cursor=<prevCursor>&direction=newer and prepends', async () => {
    messaging.get(HISTORY, ({ request }) =>
      new URL(request.url).searchParams.get('direction') === 'newer'
        ? aMessagePage([m(7)], 'c-7', null)
        : aMessagePage([m(5)], 'c-5', 'p1'),
    )
    const queryClient = createTestQueryClient()
    const { result } = renderMessages(queryClient, ANCHOR)
    await vi.waitFor(() => expect(result.current.hasPreviousPage).toBe(true))

    await act(() => result.current.fetchPreviousPage())

    expect(asked()).toEqual([{ around: ANCHOR }, { cursor: 'p1', direction: 'newer' }])
    // Newest page first in the cache; the select puts the list oldest first.
    expect(cacheOf(queryClient)?.pages.map((p) => p.items[0].id)).toEqual([m(7).id, m(5).id])
    // The observer is notified on a timer, so the hook's state lags the cache: wait on it.
    await vi.waitFor(() => expect(result.current.hasPreviousPage).toBe(false))
    expect(result.current.data?.map((x) => x.id)).toEqual([m(5).id, m(7).id])
  })

  it('hasPreviousPage follows the first page’s prevCursor', async () => {
    messaging.get(HISTORY, aMessagePage([m(2)], null, null))
    const attached = renderMessages(createTestQueryClient())
    await vi.waitFor(() => expect(attached.result.current.isSuccess).toBe(true))
    expect(attached.result.current.hasPreviousPage).toBe(false)
    attached.unmount()

    messaging.get(HISTORY, aMessagePage([m(2)], null, 'p-newer'))
    const detached = renderMessages(createTestQueryClient())
    await vi.waitFor(() => expect(detached.result.current.isSuccess).toBe(true))

    expect(detached.result.current.hasPreviousPage).toBe(true)
  })

  it('a window that reaches the present on its first load is pinned, and still selects a flat list', async () => {
    // Decision 29b and the `select` pass-through: `structuralSharing` also sees the
    // flat Message[] the select returns, which must not go through `pinToPresent`.
    messaging.get(HISTORY, aMessagePage([m(7), m(6), m(5)], null, null))
    const queryClient = createTestQueryClient()
    const { result } = renderMessages(queryClient, ANCHOR)

    await vi.waitFor(() => expect(result.current.isSuccess).toBe(true))

    expect(asked()).toEqual([{ around: ANCHOR }])
    expect(Array.isArray(result.current.data)).toBe(true)
    expect(result.current.data?.map((x) => x.id)).toEqual([m(5).id, m(6).id, m(7).id])
    expect(result.current.isError).toBe(false)
    expect(cacheOf(queryClient)?.pageParams[0]).toEqual({ latest: true })
  })

  it('an anchor given to a list that started at the latest page refetches the latest page; the reset starts the window', async () => {
    messaging.get(HISTORY, ({ request }) =>
      new URL(request.url).searchParams.get('around')
        ? aMessagePage([m(5)], null, 'p-newer')
        : aMessagePage([m(9)], null, null),
    )
    const queryClient = createTestQueryClient()
    let anchor: string | null = null
    const { result, rerender } = renderHookWithProviders(
      () => useMessages('token', WORKSPACE, CHANNEL, anchor),
      { queryClient },
    )
    await vi.waitFor(() => expect(result.current.isSuccess).toBe(true))
    await vi.waitFor(() => expect(result.current.isFetching).toBe(false))
    anchor = ANCHOR
    rerender()

    refetchHistory(queryClient, key)

    // Decision 29a: the anchor held in the options never reaches a refetch of attached history.
    await vi.waitFor(() => expect(asked()).toHaveLength(2))
    await vi.waitFor(() => expect(result.current.isFetching).toBe(false))
    expect(asked()).toEqual([{}, {}])

    await act(() => queryClient.resetQueries({ queryKey: key, exact: true }))

    await vi.waitFor(() => expect(asked()).toHaveLength(3))
    expect(asked()[2]).toEqual({ around: ANCHOR })
  })

  it('a window that reaches the present stays there across a refetch', async () => {
    const sixty = Array.from({ length: 60 }, (_, i) => m(100 + 59 - i))
    messaging.get(HISTORY, ({ request }) => {
      const params = new URL(request.url).searchParams
      if (params.get('around')) return aMessagePage([m(5)], 'c-5', 'p1')
      if (params.get('direction') === 'newer') return aMessagePage([m(6)], 'c-6', null)
      if (params.get('cursor') === 'c-160') return aMessagePage([m(6)], null, 'p-back')
      // The latest page, now holding more than a page of messages newer than the window.
      return aMessagePage(sixty, 'c-160', null)
    })
    const queryClient = createTestQueryClient()
    const { result } = renderMessages(queryClient, ANCHOR)
    await vi.waitFor(() => expect(result.current.hasPreviousPage).toBe(true))
    await act(() => result.current.fetchPreviousPage())
    expect(asked().at(-1)).toEqual({ cursor: 'p1', direction: 'newer' })
    await vi.waitFor(() => expect(result.current.hasPreviousPage).toBe(false))
    const before = asked().length

    refetchHistory(queryClient, key)

    await vi.waitFor(() => expect(asked().length).toBe(before + 2))
    await vi.waitFor(() => expect(result.current.isFetching).toBe(false))
    expect(asked().slice(before)).toEqual([{}, { cursor: 'c-160' }])
    expect(result.current.hasPreviousPage).toBe(false)
    expect(cacheOf(queryClient)?.pages[0].items[0].id).toBe(sixty[0].id)
  })

  it('refetchHistory waits for a newer-page fetch too, and keeps it', async () => {
    const held = deferred()
    messaging.get(HISTORY, async ({ request }) => {
      const params = new URL(request.url).searchParams
      if (params.get('direction') === 'newer') {
        await held.promise
        return aMessagePage([m(7)], 'c-7', 'p2')
      }
      if (params.get('around')) return aMessagePage([m(5)], null, 'p1')
      return aMessagePage([m(7)], null, 'p2')
    })
    const queryClient = createTestQueryClient()
    const { result } = renderMessages(queryClient, ANCHOR)
    await vi.waitFor(() => expect(result.current.hasPreviousPage).toBe(true))
    act(() => void result.current.fetchPreviousPage())
    await vi.waitFor(() => expect(asked()).toHaveLength(2))

    refetchHistory(queryClient, key)

    // Anchored: the page fetch is in flight, so a refetch has had its chance to start and did not.
    await act(() => new Promise((resolve) => setTimeout(resolve, 50)))
    expect(asked()).toHaveLength(2)

    held.release()

    await vi.waitFor(() => expect(asked()).toHaveLength(4))
    await vi.waitFor(() => expect(result.current.isFetching).toBe(false))
    // The newer page was kept (not cancelled); then exactly one refetch of the two
    // pages loaded: from the first page's own param, then its nextCursor.
    expect(asked().slice(2)).toEqual([{ cursor: 'p1', direction: 'newer' }, { cursor: 'c-7' }])
    expect(cacheOf(queryClient)?.pages).toHaveLength(2)
    expect(cacheOf(queryClient)?.pages[0].items[0].id).toBe(m(7).id)
  })
})
