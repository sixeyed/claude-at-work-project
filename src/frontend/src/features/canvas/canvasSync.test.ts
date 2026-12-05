/**
 * The provider: a real `Y.Doc` behind `FakeSocket` (issue Req 8, 9, 11, 12; plan decisions
 * 10, 18, 19 and Task 3).
 *
 * The test plays the server. Two orders matter and both are tested: Canvas emits
 * `sync_step1` **before** the join ack (the ack is the handler's return value), and an edit
 * can land between the two. Only `setTimeout` and `clearTimeout` are faked: the 50 ms window
 * is the thing pinned, and a fake `Date` or microtask queue would move what it does not.
 *
 * Documents hold plain values in `shapes` — the provider moves bytes and does not read
 * shapes, so nothing here depends on `shapes.ts`.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as Y from 'yjs'

import { asSocket, FakeSocket } from '../../test/socket'
import { CanvasSync, MAX_UPDATE_BYTES, SEND_INTERVAL_MS, tooLarge } from './canvasSync'

const DOC_ID = '0199a000-0000-7000-8000-0000000000d1'
const JOINED = { ok: true, data: { role: 'editor' } }
const TOO_LARGE = { ok: false, problem: { status: 413, detail: 'That change is too large.' } }

const keysOf = (doc: Y.Doc) => [...doc.getMap('shapes').keys()].sort()
/**
 * The map keys a sent update carries structs for. Read from the bytes, not by applying them to
 * an empty doc: Yjs parks a struct whose predecessor is missing, so a diff alone would show nothing.
 */
const keysIn = (update: Uint8Array) =>
  Y.decodeUpdate(update)
    .structs.filter((s): s is Y.Item => s instanceof Y.Item)
    .map((s) => s.parentSub)
    .sort()
const edit = (doc: Y.Doc, key: string, value: unknown = 1) => doc.getMap('shapes').set(key, value)
const asArrayBuffer = (bytes: Uint8Array) =>
  bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength)

/** A doc that has been through the same updates as `from`: another client's copy. */
function copyOf(from: Y.Doc): Y.Doc {
  const doc = new Y.Doc()
  Y.applyUpdate(doc, Y.encodeStateAsUpdate(from))
  return doc
}

/** The doc built from the bytes of every `sync_update` sent so far. */
function applyAll(updates: Uint8Array[]): Y.Doc {
  const doc = new Y.Doc()
  for (const update of updates) Y.applyUpdate(doc, update)
  return doc
}

interface Options {
  doc?: Y.Doc
  updateAck?: () => unknown
  /** gh-50: a viewer's provider, which never writes (`{ readOnly }` is the fifth argument). */
  readOnly?: boolean
}

function setUp({ doc = new Y.Doc(), updateAck = () => ({ ok: true }), readOnly }: Options = {}) {
  const socket = new FakeSocket('token')
  socket.onEmit('join_document', () => JOINED)
  socket.onEmit('sync_step1', () => ({ ok: true }))
  socket.onEmit('sync_update', updateAck)
  const events = { onJoined: vi.fn(), onRefused: vi.fn() }
  const sync =
    readOnly === undefined
      ? new CanvasSync(asSocket(socket), DOC_ID, doc, events)
      : new CanvasSync(asSocket(socket), DOC_ID, doc, events, { readOnly })

  const emitted = (event: string) => socket.emitted.filter((e) => e.event === event)
  /** The bytes of each `sync_update`, after checking each was for this design. */
  const sent = () =>
    emitted('sync_update').map((e) => {
      expect(e.args[0]).toBe(DOC_ID)
      return new Uint8Array(e.args[1] as Uint8Array)
    })
  const flush = () => vi.advanceTimersByTimeAsync(0)
  const advance = (ms: number) => vi.advanceTimersByTimeAsync(ms)

  /** The real order: `sync_step1` arrives before the ack is delivered. */
  async function join(serverDoc: Y.Doc = new Y.Doc()) {
    socket.serverConnect()
    socket.serverEmit('sync_step1', Y.encodeStateVector(serverDoc))
    await flush()
  }

  return { socket, doc, events, sync, emitted, sent, flush, advance, join }
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
})

afterEach(() => {
  vi.useRealTimers()
})

describe('the limits', () => {
  it('are a 50 ms window and one binary megabyte', () => {
    expect(SEND_INTERVAL_MS).toBe(50)
    expect(MAX_UPDATE_BYTES).toBe(1_048_576)
  })

  it('tooLarge is false at the limit and true one byte over', () => {
    expect(tooLarge(new Uint8Array(1_048_576))).toBe(false)
    expect(tooLarge(new Uint8Array(1_048_577))).toBe(true)
  })
})

describe('joining', () => {
  it('emits join_document for the design when the socket connects, and not before', async () => {
    const { socket, emitted, flush } = setUp()
    expect(emitted('join_document')).toHaveLength(0)

    socket.serverConnect()
    await flush()

    expect(emitted('join_document')).toEqual([{ event: 'join_document', args: [DOC_ID] }])
  })

  it.each([
    ['owner', { ok: true, data: { role: 'owner' } }],
    ['editor', { ok: true, data: { role: 'editor' } }],
  ] as const)('reports %s from the ack', async (role, ack) => {
    const { socket, events, flush } = setUp()
    socket.onEmit('join_document', () => ack)

    socket.serverConnect()
    await flush()

    expect(events.onJoined).toHaveBeenCalledTimes(1)
    expect(events.onJoined).toHaveBeenCalledWith(role)
  })

  it('rejoins when the socket reconnects', async () => {
    const { socket, emitted, join, flush } = setUp()
    await join()

    socket.serverDisconnect()
    socket.serverConnect()
    await flush()

    expect(emitted('join_document')).toHaveLength(2)
  })
})

describe('the handshake', () => {
  it.each(['before', 'after'] as const)(
    'answers sync_step1 with the client state vector when it arrives %s the join ack',
    async (order) => {
      const doc = new Y.Doc()
      edit(doc, 'mine')
      const { socket, events, emitted, flush } = setUp({ doc })
      let release!: (ack: unknown) => void
      const held = new Promise((resolve) => {
        release = resolve
      })
      socket.onEmit('join_document', () => held)

      socket.serverConnect()
      if (order === 'before') {
        socket.serverEmit('sync_step1', Y.encodeStateVector(new Y.Doc()))
        release(JOINED)
        await flush()
      } else {
        release(JOINED)
        await flush()
        socket.serverEmit('sync_step1', Y.encodeStateVector(new Y.Doc()))
        await flush()
      }

      const [first] = emitted('sync_step1')
      expect(emitted('sync_step1')).toHaveLength(1)
      expect(first.args[0]).toBe(DOC_ID)
      expect(new Uint8Array(first.args[1] as Uint8Array)).toEqual(Y.encodeStateVector(doc))
      expect(events.onJoined).toHaveBeenCalledTimes(1)
    },
  )

  it('sends the diff the server lacks', async () => {
    const doc = new Y.Doc()
    edit(doc, 'one')
    const server = copyOf(doc)
    edit(doc, 'two')
    const { join, sent } = setUp({ doc })

    await join(server)

    expect(sent()).toHaveLength(1)
    Y.applyUpdate(server, sent()[0])
    expect(keysOf(server)).toEqual(['one', 'two'])
    // Only what the server lacks: a build that sends the whole state would carry `one` too.
    expect(keysIn(sent()[0])).toEqual(['two'])
  })

  it('sends nothing when there is nothing to send', async () => {
    const doc = new Y.Doc()
    edit(doc, 'one')
    const { join, sent, emitted } = setUp({ doc })

    await join(copyOf(doc))

    expect(emitted('sync_step1')).toHaveLength(1)
    expect(sent()).toEqual([])
  })

  it('sends nothing for an empty doc against an empty server', async () => {
    const { join, sent } = setUp()

    await join()

    expect(sent()).toEqual([])
  })

  it('sends when the only change is an offline delete (decision 19)', async () => {
    const server = new Y.Doc()
    edit(server, 'gone')
    edit(server, 'stays')
    const doc = copyOf(server)
    doc.getMap('shapes').delete('gone')
    // The delete moved no state vector: a comparison of vectors would call these equal.
    expect(Y.encodeStateVector(doc)).toEqual(Y.encodeStateVector(server))
    const { join, sent } = setUp({ doc })

    await join(server)

    expect(sent()).toHaveLength(1)
    Y.applyUpdate(server, sent()[0])
    expect(keysOf(server)).toEqual(['stays'])
    // The delete alone: a build that re-sends the whole state would carry `stays` as well.
    expect(Y.decodeUpdate(sent()[0]).structs).toHaveLength(0)
  })

  it('applies sync_step2 from an ArrayBuffer and from a Uint8Array', async () => {
    const { socket, doc, join } = setUp()
    await join()
    const other = new Y.Doc()
    edit(other, 'from-buffer')
    const first = Y.encodeStateAsUpdate(other)
    edit(other, 'from-array')
    const second = Y.encodeStateAsUpdate(other)

    socket.serverEmit('sync_step2', asArrayBuffer(first))
    expect(keysOf(doc)).toEqual(['from-buffer'])
    socket.serverEmit('sync_step2', second)

    expect(keysOf(doc)).toEqual(['from-array', 'from-buffer'])
  })

  it('applies a relayed update from an ArrayBuffer and from a Uint8Array, and never echoes it', async () => {
    const { socket, doc, join, sent, advance } = setUp()
    await join()
    const other = new Y.Doc()
    const updates: Uint8Array[] = []
    other.on('update', (update: Uint8Array) => updates.push(update))
    edit(other, 'one')
    edit(other, 'two')

    socket.serverEmit('update', asArrayBuffer(updates[0]))
    socket.serverEmit('update', updates[1])
    await advance(500)

    expect(keysOf(doc)).toEqual(['one', 'two'])
    expect(sent()).toEqual([])
  })
})

describe('sending local edits', () => {
  it('sends one update at 50 ms, and nothing at 49', async () => {
    const { doc, join, sent, advance } = setUp()
    await join()

    edit(doc, 'a')
    await advance(49)
    expect(sent()).toHaveLength(0)
    await advance(1)

    expect(sent()).toHaveLength(1)
    expect(keysOf(applyAll(sent()))).toEqual(['a'])
  })

  it('merges edits at 0, 10 and 40 ms into the one send at 50', async () => {
    const { doc, join, sent, advance } = setUp()
    await join()

    edit(doc, 'a')
    await advance(10)
    edit(doc, 'b')
    await advance(30)
    edit(doc, 'c')
    await advance(9)
    expect(sent()).toHaveLength(0)
    await advance(1)

    expect(sent()).toHaveLength(1)
    expect(keysOf(applyAll(sent()))).toEqual(['a', 'b', 'c'])
  })

  it('starts a second window with the next edit: one at 60 ms is sent at 110', async () => {
    const { doc, join, sent, advance } = setUp()
    await join()
    edit(doc, 'a')
    await advance(60)
    expect(sent()).toHaveLength(1)

    edit(doc, 'b')
    await advance(49)
    expect(sent()).toHaveLength(1)
    await advance(1)

    expect(sent()).toHaveLength(2)
    expect(keysIn(sent()[1])).toEqual(['b'])
  })

  it('holds an edit made between the diff and the ack, and sends it once when the ack lands', async () => {
    const server = new Y.Doc()
    edit(server, 'theirs')
    const { socket, doc, sent, advance, flush, emitted } = setUp()
    let release!: (ack: unknown) => void
    socket.onEmit(
      'join_document',
      () =>
        new Promise((resolve) => {
          release = resolve
        }),
    )
    socket.serverConnect()
    // The server's real order: the state vector goes out before the ack.
    socket.serverEmit('sync_step1', Y.encodeStateVector(server))
    await flush()
    expect(emitted('sync_step1')).toHaveLength(1)

    edit(doc, 'between')
    await advance(60)
    // Not joined yet: a build that sends now has sent before the ack…
    expect(sent()).toHaveLength(0)
    release(JOINED)
    await flush()

    // …and one that drops edits until joined sends nothing at all.
    expect(sent()).toHaveLength(1)
    expect(keysOf(applyAll(sent()))).toEqual(['between'])
  })

  it('reaches a fresh doc through the handshake when the edit was made before connecting', async () => {
    const doc = new Y.Doc()
    edit(doc, 'offline')
    const { join, sent, advance } = setUp({ doc })
    await advance(200)
    expect(sent()).toHaveLength(0)

    await join()

    expect(keysOf(applyAll(sent()))).toEqual(['offline'])
  })

  it('sends nothing for an edit inside a window the socket drops in, and the handshake holds it', async () => {
    const { socket, doc, join, sent, advance, flush } = setUp()
    await join()
    edit(doc, 'in-window')
    await advance(20)

    socket.serverDisconnect()
    await advance(200)
    expect(sent()).toHaveLength(0)

    socket.serverConnect()
    socket.serverEmit('sync_step1', Y.encodeStateVector(new Y.Doc()))
    await flush()

    // Once, from the diff: the cleared window has nothing left to send at the ack.
    expect(sent()).toHaveLength(1)
    expect(keysOf(applyAll(sent()))).toEqual(['in-window'])
  })
})

describe('a read-only viewer (gh-50 decision 29)', () => {
  /** A server doc, and a copy of it that has since deleted a shape: the handshake's delete set. */
  function holdingADelete() {
    const server = new Y.Doc()
    edit(server, 'gone')
    edit(server, 'stays')
    const doc = copyOf(server)
    doc.getMap('shapes').delete('gone')
    return { server, doc }
  }

  it.each([
    [false, 1],
    [true, 0],
  ] as const)(
    'with readOnly %s the handshake sends %i sync_update for a doc holding a delete',
    async (readOnly, expected) => {
      const { server, doc } = holdingADelete()
      const { join, sent, emitted } = setUp({ doc, readOnly })

      await join(server)

      // It joined, and answered the server's vector so it receives the design, either way.
      expect(emitted('join_document')).toHaveLength(1)
      expect(emitted('sync_step1')).toHaveLength(1)
      expect(sent()).toHaveLength(expected)
    },
  )

  it.each([
    [false, 1],
    [true, 0],
  ] as const)('with readOnly %s a local edit sends %i sync_update', async (readOnly, expected) => {
    const { doc, join, sent, advance } = setUp({ readOnly })
    await join()

    edit(doc, 'drawn')
    await advance(500)

    expect(sent()).toHaveLength(expected)
  })

  it('still applies what the server relays, and answers its sync_step1', async () => {
    const { socket, doc, join, emitted } = setUp({ readOnly: true })
    await join()
    const other = new Y.Doc()
    edit(other, 'theirs')

    socket.serverEmit('update', Y.encodeStateAsUpdate(other))

    expect(keysOf(doc)).toEqual(['theirs'])
    expect(emitted('sync_step1')).toHaveLength(1)
  })
})

describe('a change that is too large', () => {
  it('is never sent: a 3,000,000-character text after a small edit that was', async () => {
    const { doc, join, sent, advance, events } = setUp()
    await join()
    edit(doc, 'small')
    await advance(50)
    expect(sent()).toHaveLength(1)

    edit(doc, 'big', 'x'.repeat(3_000_000))
    await advance(50)
    await advance(500)

    expect(sent()).toHaveLength(1)
    expect(events.onRefused).toHaveBeenCalledTimes(1)
  })

  it('is never sent from the handshake either: the same edit made offline', async () => {
    const doc = new Y.Doc()
    edit(doc, 'small')
    edit(doc, 'big', 'x'.repeat(3_000_000))
    const { join, sent, advance, events } = setUp({ doc })

    await join()
    await advance(500)

    expect(sent()).toEqual([])
    expect(events.onRefused).toHaveBeenCalledTimes(1)
  })

  it('is refused by the server with a 413: onRefused once', async () => {
    const { doc, join, advance, events, sent } = setUp({ updateAck: () => TOO_LARGE })
    await join()

    edit(doc, 'a')
    await advance(50)

    expect(sent()).toHaveLength(1)
    expect(events.onRefused).toHaveBeenCalledTimes(1)
  })

  it.each([
    [404, { ok: false, problem: { status: 404, detail: 'No such design.' } }],
    [400, { ok: false, problem: { status: 400, detail: 'That is not a Yjs update.' } }],
  ])('is not the answer to a %s ack', async (_, ack) => {
    const { doc, join, advance, events, sent } = setUp({ updateAck: () => ack })
    await join()

    edit(doc, 'a')
    await advance(50)

    expect(sent()).toHaveLength(1)
    expect(events.onRefused).not.toHaveBeenCalled()
  })

  it('is not the answer to an ordinary ack', async () => {
    const { doc, join, advance, events, sent } = setUp()
    await join()

    edit(doc, 'a')
    await advance(50)

    expect(sent()).toHaveLength(1)
    expect(events.onRefused).not.toHaveBeenCalled()
  })
})

describe('destroy', () => {
  it('removes every listener it added', async () => {
    const { socket, sync, join } = setUp()
    await join()
    const events = ['connect', 'disconnect', 'sync_step1', 'sync_step2', 'update']
    for (const event of events) expect(socket.listenerCount(event), event).toBeGreaterThan(0)

    sync.destroy()

    for (const event of events) expect(socket.listenerCount(event), event).toBe(0)
  })

  it('stops applying what the server relays', async () => {
    const { socket, sync, doc, join } = setUp()
    await join()
    const other = new Y.Doc()
    edit(other, 'late')

    sync.destroy()
    socket.serverEmit('update', Y.encodeStateAsUpdate(other))

    expect(keysOf(doc)).toEqual([])
  })

  it('cancels a window in flight and sends nothing for later edits', async () => {
    const { sync, doc, join, sent, advance } = setUp()
    await join()
    edit(doc, 'in-window')
    await advance(20)

    sync.destroy()
    edit(doc, 'after')
    await advance(500)

    expect(sent()).toEqual([])
  })
})
