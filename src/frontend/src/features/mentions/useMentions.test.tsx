/**
 * Server state for mentions (gh-29 Req 7, 10, *Paths*): the list that is never kept, the
 * count that follows the channel list's poll and the tab's return, and what a click
 * invalidates. Keys are written as literals so the tests do not depend on the module they
 * check, except `mentionKeys`, the one export the plan fixes.
 */

import { act, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { messaging, requests } from '../../test/api'
import { aChannel, aMention, aMentionPage } from '../../test/factories'
import { setPageAttention } from '../../test/page'
import { createTestQueryClient, renderHookWithProviders, renderWithProviders } from '../../test/render'
import { ChannelList } from '../channels/ChannelList'
import { mentionKeys, useMarkMentionSeen, useMentionCount, useMentionList } from './useMentions'

const WS = 'workspace-1'
const OTHER = 'workspace-2'
const LIST = '/api/v1/mentions' as const
const COUNT = '/api/v1/mentions/count' as const
const SEEN = '/api/v1/mentions/{message_id}/seen' as const

const countGets = () => requests().filter((r) => r.url.pathname === COUNT).length
const listGets = () => requests().filter((r) => r.method === 'GET' && r.url.pathname === LIST).length
const sleep = (ms: number) => act(() => new Promise<void>((resolve) => setTimeout(resolve, ms)))

afterEach(() => {
  vi.useRealTimers()
})

describe('the Mentions list', () => {
  it('has the keys the socket invalidates', () => {
    expect(mentionKeys.list(WS)).toEqual(['mentions', WS])
    expect(mentionKeys.count(WS)).toEqual(['mentions-count', WS])
  })

  it('a return to the list refetches and shows nothing cached', async () => {
    const queryClient = createTestQueryClient()
    let release!: () => void
    const gate = new Promise<void>((resolve) => {
      release = resolve
    })
    let calls = 0
    messaging.get(LIST, async () => {
      calls += 1
      if (calls === 1) return aMentionPage([aMention({ body: 'old entry' })])
      await gate
      return aMentionPage([aMention({ body: 'new entry' })])
    })

    const first = renderHookWithProviders(() => useMentionList('token', WS), { queryClient })
    await vi.waitFor(() => expect(first.result.current.data).toBeDefined())
    first.unmount()
    // Leaving the page drops the entry: a cached one would paint the old list first.
    await vi.waitFor(() => expect(queryClient.getQueryData(mentionKeys.list(WS))).toBeUndefined())

    const back = renderHookWithProviders(() => useMentionList('token', WS), { queryClient })
    await vi.waitFor(() => expect(listGets()).toBe(2))

    expect(back.result.current.data).toBeUndefined()
    expect(back.result.current.isPending).toBe(true)
    release()
    await vi.waitFor(() => expect(back.result.current.data).toBeDefined())
    expect(JSON.stringify(back.result.current.data)).toContain('new entry')
    expect(JSON.stringify(back.result.current.data)).not.toContain('old entry')
  })
})

describe('the Mentions count', () => {
  function renderPolled() {
    messaging.get('/api/v1/channels', { items: [aChannel({ name: 'general' })], nextCursor: null })
    messaging.get(COUNT, { newCount: 2 })
    function Probe() {
      useMentionCount('token', WS)
      return <ChannelList accessToken="token" workspaceId={WS} />
    }
    return renderWithProviders(<Probe />)
  }

  it('refetches on the channel list’s poll', async () => {
    // Only the interval is fake: TanStack's notifications use `setTimeout`.
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] })
    setPageAttention({ visible: true, focused: true })
    renderPolled()
    await screen.findByRole('link', { name: 'general' })
    expect(countGets()).toBe(1)

    await act(() => vi.advanceTimersByTimeAsync(29_999))
    await sleep(50)
    expect(countGets()).toBe(1)

    await act(() => vi.advanceTimersByTimeAsync(1))
    await sleep(100)
    expect(countGets()).toBe(2)
  })

  it('refetches once on a return to the tab', async () => {
    setPageAttention({ visible: true, focused: false })
    renderPolled()
    await screen.findByRole('link', { name: 'general' })
    await vi.waitFor(() => expect(countGets()).toBe(1))

    // Only `focus` fires: the tab was visible all along, so TanStack hears nothing.
    act(() => setPageAttention({ visible: true, focused: true }))
    await sleep(150)

    expect(countGets()).toBe(2)
  })
})

describe('marking a mention seen', () => {
  it('invalidates the list, the count and the channels, of this workspace only', async () => {
    const queryClient = createTestQueryClient()
    const keys = (ws: string) => [['mentions', ws], ['mentions-count', ws], ['channels', ws]]
    for (const ws of [WS, OTHER]) for (const key of keys(ws)) queryClient.setQueryData(key, [])
    messaging.noContent('post', SEEN)
    const { result } = renderHookWithProviders(() => useMarkMentionSeen('token', WS), {
      queryClient,
    })
    const invalidated = (key: unknown[]) => queryClient.getQueryState(key)?.isInvalidated
    expect(keys(WS).map(invalidated)).toEqual([false, false, false])

    act(() => result.current.mutate('message-1'))
    await vi.waitFor(() => expect(result.current.isSuccess).toBe(true))

    expect(requests().find((r) => r.method === 'POST')?.url.pathname).toBe(
      '/api/v1/mentions/message-1/seen',
    )
    expect(keys(WS).map(invalidated)).toEqual([true, true, true])
    expect(keys(OTHER).map(invalidated)).toEqual([false, false, false])
  })
})
