/**
 * The socket side of presence (issue Req 1, 4, 5, 6, 7; plan decisions 26, 28, 32 and Task 3).
 *
 * `AwarenessClient` is bound to one design's socket. It sends the pointer through a throttle,
 * the selection at once, a heartbeat while joined, and answers `peer_joined`; it feeds what
 * it hears to the store. Time is fake — `setTimeout`, `clearTimeout`, `setInterval`,
 * `clearInterval` and `Date` — and every interval is a literal: an imported constant is
 * `undefined` until the module exists, and advancing the clock by it advances it by `NaN`,
 * so a half that expects nothing to happen would pass for that reason alone.
 *
 * What was sent is read from `FakeSocket.emitted`, which drops an ack function from the
 * arguments; that a client never asks for an ack is read from a responder registered with
 * `onEmit`, which the fake calls only when an ack function was passed.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { asSocket, FakeSocket } from '../../test/socket'
import { AwarenessClient } from './awarenessClient'
import { PresenceStore } from './presenceStore'

const DOC_ID = '0199a000-0000-7000-8000-0000000000d1'
const GRACE = 'user-grace'
const ALAN = 'user-alan'

const advance = (ms: number) => vi.advanceTimersByTimeAsync(ms)

function setUp() {
  const socket = new FakeSocket('token')
  const store = new PresenceStore()
  const ackAsked = vi.fn()
  socket.onEmit('awareness_update', ackAsked)
  const client = new AwarenessClient(asSocket(socket), DOC_ID, store)
  return { socket, store, client, ackAsked }
}

/** Each `awareness_update` the client sent, as the payload after the design id. */
const sent = (socket: FakeSocket) =>
  socket.emitted.filter((e) => e.event === 'awareness_update').map((e) => e.args[1] as { cursor: unknown; selection: unknown })

const hear = (socket: FakeSocket, over: Record<string, unknown> = {}) =>
  socket.serverEmit('awareness_update', {
    userId: GRACE,
    connectionId: 'g1',
    cursor: { x: 1, y: 2 },
    selection: [],
    ...over,
  })

const ids = (store: PresenceStore) => store.getSnapshot().map((peer) => peer.connectionId)

/** A joined client whose first send, and its throttle window, are behind it. */
async function joinedClient() {
  const parts = setUp()
  parts.client.setJoined(true)
  await advance(100)
  return parts
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] })
})

afterEach(() => {
  vi.useRealTimers()
})

describe('the pointer is throttled (Req 7)', () => {
  it('sends the first move at once, the latest of a window when it ends, and opens the next window', async () => {
    const { socket, client } = await joinedClient()
    const base = sent(socket).length

    client.moveCursor({ x: 0, y: 0 }) // t = 0
    expect(sent(socket)).toHaveLength(base + 1)
    expect(sent(socket).at(-1)).toMatchObject({ cursor: { x: 0, y: 0 } })
    await advance(10)
    client.moveCursor({ x: 10, y: 10 }) // t = 10
    await advance(20)
    client.moveCursor({ x: 30, y: 30 }) // t = 30
    await advance(19) // t = 49
    expect(sent(socket)).toHaveLength(base + 1)
    await advance(1) // t = 50

    expect(sent(socket)).toHaveLength(base + 2)
    expect(sent(socket).at(-1)).toMatchObject({ cursor: { x: 30, y: 30 } })

    // The trailing send opened a window of its own: a move at 60 waits for 100.
    await advance(10) // t = 60
    client.moveCursor({ x: 60, y: 60 })
    expect(sent(socket)).toHaveLength(base + 2)
    await advance(39) // t = 99
    expect(sent(socket)).toHaveLength(base + 2)
    await advance(1) // t = 100
    expect(sent(socket)).toHaveLength(base + 3)
    expect(sent(socket).at(-1)).toMatchObject({ cursor: { x: 60, y: 60 } })

    // Nothing pending: quiet to 200, and then a move goes at once.
    await advance(100) // t = 200
    expect(sent(socket)).toHaveLength(base + 3)
    client.moveCursor({ x: 200, y: 200 })
    expect(sent(socket)).toHaveLength(base + 4)
    expect(sent(socket).at(-1)).toMatchObject({ cursor: { x: 200, y: 200 } })
  })

  it('sends null at once and drops the position still waiting', async () => {
    const { socket, client } = await joinedClient()
    const base = sent(socket).length

    client.moveCursor({ x: 0, y: 0 }) // t = 0, sent
    await advance(20)
    client.moveCursor({ x: 20, y: 20 }) // t = 20, waiting for the window to end
    await advance(10)
    client.moveCursor(null) // t = 30
    expect(sent(socket).slice(base).map((s) => s.cursor)).toEqual([{ x: 0, y: 0 }, null])
    await advance(200)

    // The t = 20 point was not sent after the null: the cursor stays gone.
    expect(sent(socket).slice(base).map((s) => s.cursor)).toEqual([{ x: 0, y: 0 }, null])
  })

  it('sends a selection at once inside a window, carrying the latest cursor', async () => {
    const { socket, client } = await joinedClient()
    const base = sent(socket).length

    client.moveCursor({ x: 0, y: 0 }) // t = 0, sent, opens a window
    await advance(5)
    client.moveCursor({ x: 5, y: 5 }) // waiting
    await advance(5)
    client.select(['a']) // t = 10, inside the window

    expect(sent(socket)).toHaveLength(base + 2)
    expect(sent(socket).at(-1)).toEqual({ cursor: { x: 5, y: 5 }, selection: ['a'] })
  })
})

describe('nothing is sent before the join is acknowledged', () => {
  it('stays quiet through moves and a selection, then sends the latest state once on setJoined(true)', async () => {
    const { socket, client } = setUp()

    client.moveCursor({ x: 1, y: 1 })
    await advance(100)
    client.moveCursor({ x: 2, y: 2 })
    client.select(['a'])
    await advance(100)
    expect(sent(socket)).toEqual([])
    client.setJoined(true)

    expect(sent(socket)).toEqual([{ cursor: { x: 2, y: 2 }, selection: ['a'] }])
  })

  it('keeps what it hears, sends nothing in answer, and has it all once joined (decision 32)', async () => {
    const { socket, store, client } = setUp()

    hear(socket, { connectionId: 'g1' })
    socket.serverEmit('peer_joined', { userId: ALAN, connectionId: 'n1' })
    await advance(100)

    expect(ids(store).sort()).toEqual(['g1', 'n1'])
    expect(sent(socket)).toEqual([])
    client.setJoined(true)

    expect(ids(store).sort()).toEqual(['g1', 'n1'])
    expect(sent(socket)).toHaveLength(1)
  })
})

describe('the heartbeat (Req 6, decision 28)', () => {
  it('re-sends the same state every 15 s while joined, and stops when it is not', async () => {
    const { socket, client } = setUp()
    client.setJoined(true)
    client.moveCursor({ x: 3, y: 4 })
    client.select(['a'])
    await advance(100)
    const state = { cursor: { x: 3, y: 4 }, selection: ['a'] }
    const base = sent(socket).length
    // Time since joining: 100 ms. The beats land 15 s after the join.
    await advance(14_899) // t = 14 999
    expect(sent(socket)).toHaveLength(base)
    await advance(1) // t = 15 000

    expect(sent(socket)).toHaveLength(base + 1)
    expect(sent(socket).at(-1)).toEqual(state)
    await advance(15_000) // t = 30 000
    expect(sent(socket)).toHaveLength(base + 2)
    expect(sent(socket).at(-1)).toEqual(state)

    client.setJoined(false)
    await advance(45_000)

    expect(sent(socket)).toHaveLength(base + 2)
  })

  it('keeps its own clock: a send in between does not move the next beat', async () => {
    const { socket, client } = setUp()
    client.setJoined(true) // t = 0, sent
    await advance(10_000)
    client.select(['a']) // t = 10 000, sent at once
    expect(sent(socket)).toHaveLength(2)
    await advance(4_999) // t = 14 999
    expect(sent(socket)).toHaveLength(2)

    await advance(1) // t = 15 000

    expect(sent(socket)).toHaveLength(3)
  })

  it('starts a new interval at a new join, and does not resume the old one', async () => {
    const { socket, client } = setUp()
    client.setJoined(true) // t = 0
    await advance(46_000) // beats at 15, 30, 45 s
    client.setJoined(false)
    await advance(4_000) // t = 50 000
    const before = sent(socket).length

    client.setJoined(true)
    expect(sent(socket)).toHaveLength(before + 1) // at once
    // The old interval would beat at 60 000.
    await advance(14_999) // t = 64 999
    expect(sent(socket)).toHaveLength(before + 1)
    await advance(1) // t = 65 000

    expect(sent(socket)).toHaveLength(before + 2)
  })
})

describe('what is sent', () => {
  it('is the design id and exactly a cursor and a selection, and never asks for an ack', async () => {
    const { socket, client, ackAsked } = await joinedClient()

    client.moveCursor({ x: 1, y: 2 })
    client.select(['a', 'b'])
    client.moveCursor(null)
    await advance(15_000)

    const awareness = socket.emitted.filter((e) => e.event === 'awareness_update')
    expect(awareness.length).toBeGreaterThanOrEqual(4)
    for (const { args } of awareness) {
      expect(args).toHaveLength(2)
      expect(args[0]).toBe(DOC_ID)
      expect(Object.keys(args[1] as object).sort()).toEqual(['cursor', 'selection'])
    }
    expect(ackAsked).not.toHaveBeenCalled()
  })
})

describe('what is heard', () => {
  it('answers a peer_joined at once, even inside a throttle window, and keeps the peer', async () => {
    const { socket, store, client } = await joinedClient()
    client.moveCursor({ x: 0, y: 0 }) // t = 0, opens a window
    await advance(10)
    const base = sent(socket).length

    socket.serverEmit('peer_joined', { userId: ALAN, connectionId: 'n1' })

    expect(ids(store)).toEqual(['n1'])
    expect(sent(socket)).toHaveLength(base + 1)
    expect(sent(socket).at(-1)).toMatchObject({ cursor: { x: 0, y: 0 } })
  })

  it('puts an awareness_update in the store', async () => {
    const { socket, store } = await joinedClient()

    hear(socket, { selection: ['a'], cursor: { x: 5, y: 6 } })

    expect(store.getSnapshot()).toHaveLength(1)
    expect(store.getSnapshot()[0]).toMatchObject({
      userId: GRACE,
      connectionId: 'g1',
      cursor: { x: 5, y: 6 },
      selection: ['a'],
    })
  })

  it.each([
    ['no connectionId', { connectionId: undefined }],
    ['an x that is a string', { cursor: { x: '1', y: 2 } }],
    ['a selection that is not an array', { selection: 'a' }],
  ])('ignores an awareness_update with %s, and still takes the next good one', async (_, bad) => {
    const { socket, store } = await joinedClient()
    hear(socket, { connectionId: 'g1' })
    const before = store.getSnapshot()

    hear(socket, bad)
    expect(store.getSnapshot()).toBe(before)
    hear(socket, { connectionId: 'g2' })

    expect(ids(store)).toEqual(['g1', 'g2'])
  })

  it('ignores a peer_joined or peer_left without both ids', async () => {
    const { socket, store } = await joinedClient()
    hear(socket)
    const base = sent(socket).length

    socket.serverEmit('peer_joined', { userId: ALAN })
    socket.serverEmit('peer_left', { userId: GRACE })

    expect(ids(store)).toEqual(['g1'])
    expect(sent(socket)).toHaveLength(base)
  })

  it('removes a peer on peer_left, and only that connection', async () => {
    const { socket, store } = await joinedClient()
    hear(socket, { connectionId: 'g1' })
    hear(socket, { connectionId: 'g2' })

    socket.serverEmit('peer_left', { userId: GRACE, connectionId: 'g1' })

    expect(ids(store)).toEqual(['g2'])
  })

  it('on disconnect clears every peer and stops the heartbeat', async () => {
    const { socket, store } = await joinedClient()
    hear(socket)
    expect(ids(store)).toEqual(['g1'])
    const base = sent(socket).length

    socket.serverDisconnect()

    expect(ids(store)).toEqual([])
    await advance(15_000)
    expect(sent(socket)).toHaveLength(base)
  })

  it('beats again after a disconnect once the next join is acknowledged', async () => {
    const { socket, client } = await joinedClient()
    socket.serverDisconnect()
    const base = sent(socket).length

    client.setJoined(true)
    expect(sent(socket)).toHaveLength(base + 1)
    await advance(15_000)

    expect(sent(socket)).toHaveLength(base + 2)
  })
})

describe('destroying the client', () => {
  it('takes every listener off, clears the store and stops every timer', async () => {
    const { socket, store, client } = await joinedClient()
    hear(socket)
    const events = ['awareness_update', 'peer_joined', 'peer_left', 'disconnect']
    for (const name of events) expect(socket.listenerCount(name)).toBe(1)
    const base = sent(socket).length

    client.destroy()

    for (const name of events) expect(socket.listenerCount(name)).toBe(0)
    expect(store.getSnapshot()).toEqual([])
    hear(socket, { connectionId: 'late' })
    expect(store.getSnapshot()).toEqual([])
    expect(vi.getTimerCount()).toBe(0)
    await advance(60_000)
    expect(sent(socket)).toHaveLength(base)
  })
})
