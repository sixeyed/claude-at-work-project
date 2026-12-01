/**
 * The hook that owns the open design's `Y.Doc` and its socket (issue Req 11, 12, 14 and the
 * *Paths* table; plan decisions 17, 27 and Task 3).
 *
 * Through `renderHookWithProviders`, with `connectCanvas()` mocked to `FakeSocket`
 * (`latestCanvasSocket()`). The provider itself is proven in `canvasSync.test.ts`; what is
 * pinned here is the lifecycle around it: when a socket exists, what happens to the doc as
 * the token rotates, the page is left and a change is refused.
 *
 * Fake `setTimeout` only, and no `waitFor`: the provider's 50 ms window is advanced by hand.
 */

import { act } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { renderHookWithProviders } from '../../test/render'
import { latestCanvasSocket, openedCanvasSockets, type FakeSocket } from '../../test/socket'
import { useCanvasDoc } from './useCanvasDoc'

const DOC_ID = '0199a000-0000-7000-8000-0000000000d1'
const JOINED = { ok: true, data: { role: 'owner' } }
const TOO_LARGE = { ok: false, problem: { status: 413, detail: 'That change is too large.' } }
const NOTICE = 'That change was too large and was undone'

const flush = () => act(async () => void (await vi.advanceTimersByTimeAsync(0)))
const advance = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)))

function edit(doc: { getMap(name: string): { set(key: string, value: unknown): void } }, key: string) {
  doc.getMap('shapes').set(key, 1)
}

/** The hook with a token and an `enabled` the test can change before `rerender()`. */
function setUp(initial: { token?: string; enabled?: boolean } = {}) {
  const props = { token: initial.token ?? 'token-1', enabled: initial.enabled ?? true }
  const view = renderHookWithProviders(() => useCanvasDoc(props.token, DOC_ID, props.enabled))
  return { ...view, props }
}

/** Answer joins and connect the socket the hook has just opened. */
async function connected(socket: FakeSocket, joinAck: unknown = JOINED) {
  socket.onEmit('join_document', () => joinAck)
  socket.onEmit('sync_step1', () => ({ ok: true }))
  act(() => socket.serverConnect())
  await flush()
}

const emitted = (socket: FakeSocket, event: string) => socket.emitted.filter((e) => e.event === event)

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
})

afterEach(() => {
  vi.useRealTimers()
})

describe('the socket', () => {
  it('is opened once, with the access token, when enabled', () => {
    setUp({ token: 'token-1' })

    expect(openedCanvasSockets()).toHaveLength(1)
    expect(latestCanvasSocket().accessToken).toBe('token-1')
  })

  it('is not opened when disabled', () => {
    setUp({ enabled: false })

    expect(openedCanvasSockets()).toHaveLength(0)
  })

  it('is closed when the hook becomes disabled, and no other opens', () => {
    const { props, rerender } = setUp()
    const first = latestCanvasSocket()

    props.enabled = false
    rerender()

    expect(first.closed).toBe(true)
    expect(openedCanvasSockets()).toHaveLength(1)
  })

  it('is closed on a refused handshake, and no other opens', () => {
    setUp()
    const socket = latestCanvasSocket()

    act(() => socket.serverRefuse('unauthorized'))

    expect(socket.closed).toBe(true)
    expect(openedCanvasSockets()).toHaveLength(1)
  })
})

describe('status and the joined design', () => {
  it('goes connecting, connected, disconnected; the join is set on the ack and cleared on disconnect', async () => {
    const { result } = setUp()
    const socket = latestCanvasSocket()
    expect(result.current.status).toBe('connecting')
    expect(result.current.joinedDocumentId).toBeNull()
    let release!: (ack: unknown) => void
    socket.onEmit(
      'join_document',
      () =>
        new Promise((resolve) => {
          release = resolve
        }),
    )

    act(() => socket.serverConnect())
    await flush()
    // Connected is not joined: the server acknowledges the join later.
    expect(result.current.status).toBe('connected')
    expect(result.current.joinedDocumentId).toBeNull()

    release(JOINED)
    await flush()
    expect(result.current.joinedDocumentId).toBe(DOC_ID)

    act(() => socket.serverDisconnect())
    expect(result.current.status).toBe('disconnected')
    expect(result.current.joinedDocumentId).toBeNull()
  })

  it('reports no notice to begin with', () => {
    const { result } = setUp()

    expect(result.current.notice).toBeNull()
  })
})

describe('a token rotation', () => {
  it('closes the old socket, opens one with the new token, keeps the doc and its edits, and rejoins', async () => {
    const { result, props, rerender } = setUp({ token: 'token-1' })
    const first = latestCanvasSocket()
    await connected(first)
    const doc = result.current.doc
    edit(doc, 'before-rotation')

    props.token = 'token-2'
    rerender()

    expect(first.closed).toBe(true)
    expect(openedCanvasSockets()).toHaveLength(2)
    const second = latestCanvasSocket()
    expect(second.accessToken).toBe('token-2')
    expect(result.current.doc).toBe(doc)
    expect([...doc.getMap('shapes').keys()]).toEqual(['before-rotation'])

    await connected(second)
    expect(emitted(second, 'join_document')).toEqual([{ event: 'join_document', args: [DOC_ID] }])
    expect(result.current.joinedDocumentId).toBe(DOC_ID)
  })
})

describe('leaving', () => {
  it('on unmount emits leave_document on the connected socket, closes it, and destroys the doc', async () => {
    const { result, unmount } = setUp()
    const socket = latestCanvasSocket()
    await connected(socket)
    const destroyed = vi.fn()
    result.current.doc.on('destroy', destroyed)

    unmount()

    expect(emitted(socket, 'leave_document')).toEqual([{ event: 'leave_document', args: [DOC_ID] }])
    expect(socket.closed).toBe(true)
    expect(destroyed).toHaveBeenCalledTimes(1)
  })
})

describe('a refusal', () => {
  /** A hook whose first update is answered 413, with the ack held until the test says. */
  async function refusable() {
    const view = setUp()
    const socket = latestCanvasSocket()
    let releaseUpdate!: () => void
    const held = new Promise<unknown>((resolve) => {
      releaseUpdate = () => resolve(TOO_LARGE)
    })
    let joins = 0
    let releaseSecondJoin!: () => void
    const secondJoin = new Promise<unknown>((resolve) => {
      releaseSecondJoin = () => resolve(JOINED)
    })
    socket.onEmit('join_document', () => {
      joins += 1
      return joins === 1 ? JOINED : secondJoin
    })
    socket.onEmit('sync_step1', () => ({ ok: true }))
    socket.onEmit('sync_update', () => held)
    act(() => socket.serverConnect())
    await flush()
    const first = view.result.current.doc
    const destroyed = vi.fn()
    first.on('destroy', destroyed)
    return { ...view, socket, first, destroyed, releaseUpdate, releaseSecondJoin }
  }

  it('gives a new empty doc, destroys the old one, rejoins, and says so', async () => {
    const { result, socket, first, destroyed, releaseUpdate } = await refusable()
    edit(first, 'too-big')
    await advance(50)
    expect(emitted(socket, 'sync_update')).toHaveLength(1)

    releaseUpdate()
    await flush()

    expect(result.current.doc).not.toBe(first)
    expect([...result.current.doc.getMap('shapes').keys()]).toEqual([])
    expect(destroyed).toHaveBeenCalledTimes(1)
    expect(emitted(socket, 'join_document')).toHaveLength(2)
    expect(result.current.notice).toBe(NOTICE)
    expect(openedCanvasSockets()).toHaveLength(1)
  })

  it('clears the joined design until the fresh doc’s join is acknowledged', async () => {
    const { result, first, releaseUpdate, releaseSecondJoin } = await refusable()
    expect(result.current.joinedDocumentId).toBe(DOC_ID)
    edit(first, 'too-big')
    await advance(50)

    releaseUpdate()
    await flush()
    expect(result.current.joinedDocumentId).toBeNull()

    releaseSecondJoin()
    await flush()
    expect(result.current.joinedDocumentId).toBe(DOC_ID)
  })

  it('drops a second local edit that was still unacknowledged', async () => {
    const { result, socket, first, releaseUpdate } = await refusable()
    edit(first, 'too-big')
    await advance(50)
    edit(first, 'second')
    await advance(10)

    releaseUpdate()
    await flush()
    await advance(500)

    expect([...result.current.doc.getMap('shapes').keys()]).toEqual([])
    // Only the refused update was ever sent: the second edit's window died with the doc.
    expect(emitted(socket, 'sync_update')).toHaveLength(1)
  })

  it('keeps the notice until it is dismissed', async () => {
    const { result, first, releaseUpdate } = await refusable()
    edit(first, 'too-big')
    await advance(50)
    releaseUpdate()
    await flush()
    await advance(60_000)
    expect(result.current.notice).toBe(NOTICE)

    act(() => result.current.dismissNotice())

    expect(result.current.notice).toBeNull()
  })
})
