/**
 * The peers of an open design (issue Req 4, 5, 6, 10; plan decisions 18, 33).
 *
 * A plain class read through `useSyncExternalStore`, so it is tested as one: no React. Time
 * is fake (`setTimeout`, `clearTimeout` and `Date`), advanced with `advanceTimersByTimeAsync`.
 * The 30 s timeout is a literal: a test that advanced by `AWARENESS_TIMEOUT_MS` would
 * advance by `NaN` before the module exists, and "still there" would pass for that reason.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { PresenceStore } from './presenceStore'

const GRACE = 'user-grace'
const ALAN = 'user-alan'

const event = (over: Record<string, unknown> = {}) => ({
  userId: GRACE,
  connectionId: 'g1',
  cursor: { x: 1, y: 2 },
  selection: [] as string[],
  ...over,
})

const advance = (ms: number) => vi.advanceTimersByTimeAsync(ms)
const ids = (store: PresenceStore) => store.getSnapshot().map((peer) => peer.connectionId)
const peerOf = (store: PresenceStore, connectionId: string) => {
  const found = store.getSnapshot().find((peer) => peer.connectionId === connectionId)
  if (!found) throw new Error(`no peer ${connectionId}`)
  return found
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] })
})

afterEach(() => {
  vi.useRealTimers()
})

describe('hearing a peer', () => {
  it('adds a peer with what it said', () => {
    const store = new PresenceStore()

    store.heard(event({ selection: ['a'] }))

    expect(store.getSnapshot()).toHaveLength(1)
    expect(peerOf(store, 'g1')).toMatchObject({
      userId: GRACE,
      connectionId: 'g1',
      cursor: { x: 1, y: 2 },
      selection: ['a'],
    })
  })

  it('replaces the cursor and the selection of a connection it knows, and keeps when it was first seen', () => {
    const store = new PresenceStore()
    store.heard(event({ connectionId: 'g1' }))
    store.heard(event({ connectionId: 'g2', userId: ALAN }))
    const before = peerOf(store, 'g1').firstSeen

    store.heard(event({ connectionId: 'g1', cursor: { x: 9, y: 9 }, selection: ['b'] }))

    expect(store.getSnapshot()).toHaveLength(2)
    expect(peerOf(store, 'g1')).toMatchObject({ cursor: { x: 9, y: 9 }, selection: ['b'] })
    expect(peerOf(store, 'g1').firstSeen).toBe(before)
    expect(peerOf(store, 'g2').firstSeen).toBeGreaterThan(before)
  })

  it('numbers first sightings apart even when the clock has not moved', () => {
    const store = new PresenceStore()

    store.heard(event({ connectionId: 'a' }))
    store.heard(event({ connectionId: 'b' }))
    store.heard(event({ connectionId: 'c' }))

    const seen = ['a', 'b', 'c'].map((id) => peerOf(store, id).firstSeen)
    expect(seen).toEqual([...seen].sort((x, y) => x - y))
    expect(new Set(seen).size).toBe(3)
  })
})

describe('when a selection last changed (decision 33)', () => {
  it('is set when a connection is first heard with a selection', () => {
    const store = new PresenceStore()

    store.heard(event({ selection: ['a'] }))

    expect(peerOf(store, 'g1').selectedAt).toBeGreaterThan(0)
  })

  it('stays when the same selection comes again with a different cursor', () => {
    const store = new PresenceStore()
    store.heard(event({ selection: ['a'] }))
    const first = peerOf(store, 'g1').selectedAt

    store.heard(event({ selection: ['a'], cursor: { x: 50, y: 60 } }))

    expect(peerOf(store, 'g1').cursor).toEqual({ x: 50, y: 60 })
    expect(peerOf(store, 'g1').selectedAt).toBe(first)
  })

  it('advances when the list is the same ids in another order', () => {
    const store = new PresenceStore()
    store.heard(event({ selection: ['a', 'b'] }))
    const first = peerOf(store, 'g1').selectedAt

    store.heard(event({ selection: ['b', 'a'] }))

    expect(peerOf(store, 'g1').selectedAt).toBeGreaterThan(first)
  })

  it('advances when the selection is cleared', () => {
    const store = new PresenceStore()
    store.heard(event({ selection: ['a'] }))
    const first = peerOf(store, 'g1').selectedAt

    store.heard(event({ selection: [] }))

    expect(peerOf(store, 'g1').selectedAt).toBeGreaterThan(first)
  })

  it('counts across people: whoever changed last has the larger number', () => {
    const store = new PresenceStore()
    store.heard(event({ connectionId: 'g1', selection: ['a'] }))
    store.heard(event({ connectionId: 'n1', userId: ALAN, selection: ['a'] }))

    expect(peerOf(store, 'n1').selectedAt).toBeGreaterThan(peerOf(store, 'g1').selectedAt)
  })

  it('stays 0 for a connection first heard with nothing selected, and for one that only joined', () => {
    const store = new PresenceStore()

    store.heard(event({ connectionId: 'g1', selection: [] }))
    store.joined({ userId: ALAN, connectionId: 'n1' })

    expect(peerOf(store, 'g1').selectedAt).toBe(0)
    expect(peerOf(store, 'n1').selectedAt).toBe(0)
  })
})

describe('a peer who joined', () => {
  it('is added with no cursor and no selection', () => {
    const store = new PresenceStore()

    store.joined({ userId: ALAN, connectionId: 'n1' })

    expect(peerOf(store, 'n1')).toMatchObject({
      userId: ALAN,
      cursor: null,
      selection: [],
    })
  })

  it('does not wipe what a connection already said', () => {
    const store = new PresenceStore()
    store.heard(event({ selection: ['a'] }))

    store.joined({ userId: GRACE, connectionId: 'g1' })

    expect(peerOf(store, 'g1')).toMatchObject({ cursor: { x: 1, y: 2 }, selection: ['a'] })
  })
})

describe('a peer who left', () => {
  it('goes at once, and only that connection', () => {
    const store = new PresenceStore()
    store.heard(event({ connectionId: 'g1' }))
    store.heard(event({ connectionId: 'g2' }))

    store.left('g1')

    expect(ids(store)).toEqual(['g2'])
  })
})

describe('the timeout', () => {
  it('removes a peer 30 s after it was last heard, not a millisecond before', async () => {
    const store = new PresenceStore()
    store.heard(event())

    await advance(29_999)
    expect(ids(store)).toEqual(['g1'])
    await advance(1)

    expect(ids(store)).toEqual([])
  })

  it('moves the deadline when the peer is heard again, for that connection only', async () => {
    const store = new PresenceStore()
    store.heard(event({ connectionId: 'g1' }))
    store.heard(event({ connectionId: 'g2' }))
    await advance(20_000)
    store.heard(event({ connectionId: 'g1' }))

    await advance(9_999)
    expect(ids(store)).toEqual(['g1', 'g2'])
    await advance(1)
    // g2 was last heard at 0 and is gone at 30 000; g1 was heard again at 20 000.
    expect(ids(store)).toEqual(['g1'])
    await advance(19_999)
    expect(ids(store)).toEqual(['g1'])
    await advance(1)

    expect(ids(store)).toEqual([])
  })

  it('is armed by a join too', async () => {
    const store = new PresenceStore()
    store.joined({ userId: ALAN, connectionId: 'n1' })

    await advance(29_999)
    expect(ids(store)).toEqual(['n1'])
    await advance(1)

    expect(ids(store)).toEqual([])
  })

  it('is moved by a join of a peer already known', async () => {
    const store = new PresenceStore()
    store.heard(event())
    await advance(20_000)

    store.joined({ userId: GRACE, connectionId: 'g1' })

    await advance(29_999)
    expect(ids(store)).toEqual(['g1'])
    await advance(1)
    expect(ids(store)).toEqual([])
  })

  it('tells a subscriber when a peer times out', async () => {
    const store = new PresenceStore()
    store.heard(event())
    const listener = vi.fn()
    store.subscribe(listener)

    await advance(30_000)

    expect(listener).toHaveBeenCalledTimes(1)
  })
})

describe('what a subscriber sees', () => {
  it('gets the same snapshot until something changes, and a new one after', () => {
    const store = new PresenceStore()
    store.heard(event())

    const first = store.getSnapshot()
    expect(store.getSnapshot()).toBe(first)
    store.heard(event({ cursor: { x: 5, y: 5 } }))

    expect(store.getSnapshot()).not.toBe(first)
    expect(first[0].cursor).toEqual({ x: 1, y: 2 })
  })

  it('calls a listener on each change, and not after it unsubscribes', () => {
    const store = new PresenceStore()
    // Passed unbound, as `useSyncExternalStore` takes them.
    const { subscribe } = store
    const listener = vi.fn()
    const unsubscribe = subscribe(listener)

    store.heard(event())
    store.joined({ userId: ALAN, connectionId: 'n1' })
    store.left('n1')
    expect(listener).toHaveBeenCalledTimes(3)
    unsubscribe()
    store.heard(event({ cursor: { x: 7, y: 7 } }))

    expect(listener).toHaveBeenCalledTimes(3)
  })

  it('reads its snapshot unbound', () => {
    const store = new PresenceStore()
    const { getSnapshot } = store
    store.heard(event())

    expect(getSnapshot()).toHaveLength(1)
  })
})

describe('clearing', () => {
  it('leaves no peer and no timer, and nothing fires afterwards', async () => {
    const store = new PresenceStore()
    store.heard(event({ connectionId: 'g1' }))
    store.joined({ userId: ALAN, connectionId: 'n1' })
    expect(vi.getTimerCount()).toBeGreaterThan(0)
    const listener = vi.fn()
    store.subscribe(listener)

    store.clear()
    const calls = listener.mock.calls.length
    expect(store.getSnapshot()).toEqual([])
    expect(vi.getTimerCount()).toBe(0)
    await advance(60_000)

    expect(listener).toHaveBeenCalledTimes(calls)
    expect(store.getSnapshot()).toEqual([])
  })
})
