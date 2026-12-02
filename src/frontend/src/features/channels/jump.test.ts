/**
 * The jump's pure rules (gh-19 Req 5, 7): which message a URL targets, and what
 * the channel's and the thread's jumps do next.
 *
 * `nextJumpStep` precedence: failure (not-found → `missing`, other → `failed`) →
 * fetching → `wait` → target loaded → `found` → no window around the target yet →
 * `load-window` → the window lacks it → `missing`. There is no page cap any more.
 *
 * Plan values are literals here, never imports: an import that doesn't exist yet
 * is `undefined`.
 */

import { describe, expect, it } from 'vitest'

import { aMessage, messageIdAt } from '../../test/factories'
import { linkTargets, nextJumpStep, nextReplyJumpStep } from './jump'

const TARGET = messageIdAt(5)
const loaded = [aMessage({ id: messageIdAt(6) }), aMessage({ id: messageIdAt(7) })]
const withTarget = [aMessage({ id: TARGET }), ...loaded]

describe('linkTargets', () => {
  it('a message alone targets the channel', () => {
    expect(linkTargets(new URLSearchParams(`message=${TARGET}`))).toEqual({
      channel: TARGET,
      thread: null,
    })
  })

  it('a message with a thread targets the root in the channel and the message in the thread', () => {
    expect(linkTargets(new URLSearchParams(`thread=root-1&message=${TARGET}`))).toEqual({
      channel: 'root-1',
      thread: TARGET,
    })
  })

  it('a thread alone, or nothing, targets nothing', () => {
    expect(linkTargets(new URLSearchParams('thread=root-1'))).toEqual({
      channel: null,
      thread: null,
    })
    expect(linkTargets(new URLSearchParams(''))).toEqual({ channel: null, thread: null })
  })
})

describe('nextJumpStep', () => {
  const base = {
    target: TARGET,
    messages: loaded,
    windowAnchor: null as string | null,
    fetching: false,
    failure: null as 'not-found' | 'other' | null,
  }

  it('a failure ends the jump before anything else: not-found is missing, any other is failed', () => {
    // Each with the target loaded and a fetch in flight, so only the failure can decide.
    const busy = { ...base, messages: withTarget, fetching: true }

    expect(nextJumpStep({ ...busy, failure: 'not-found' })).toBe('missing')
    expect(nextJumpStep({ ...busy, failure: 'other' })).toBe('failed')
    // The positive: the same input with no failure is not either of them.
    expect(nextJumpStep({ ...busy, failure: null })).toBe('wait')
  })

  it('waits while history is fetching, even with the target loaded', () => {
    expect(nextJumpStep({ ...base, messages: withTarget, fetching: true })).toBe('wait')
    expect(nextJumpStep({ ...base, messages: withTarget, fetching: false })).toBe('found')
  })

  it('finds the target when it is loaded, before it asks for a window', () => {
    // windowAnchor is another message and null in turn: only the loaded target decides.
    expect(nextJumpStep({ ...base, messages: withTarget, windowAnchor: null })).toBe('found')
    expect(nextJumpStep({ ...base, messages: withTarget, windowAnchor: messageIdAt(99) })).toBe(
      'found',
    )
  })

  it('finds a tombstone', () => {
    const tombstone = aMessage({ id: TARGET, body: '', deletedAt: '2026-09-15T10:00:00Z' })

    expect(nextJumpStep({ ...base, messages: [tombstone, ...loaded] })).toBe('found')
  })

  it('loads a window when there is none, or it is around another message', () => {
    expect(nextJumpStep({ ...base, windowAnchor: null })).toBe('load-window')
    expect(nextJumpStep({ ...base, windowAnchor: messageIdAt(99) })).toBe('load-window')
  })

  it('says missing when the window around the target does not hold it', () => {
    expect(nextJumpStep({ ...base, windowAnchor: TARGET })).toBe('missing')
    // The neighbour: the same window with the target in it is found.
    expect(nextJumpStep({ ...base, windowAnchor: TARGET, messages: withTarget })).toBe('found')
  })
})

describe('nextReplyJumpStep', () => {
  const ROOT = messageIdAt(1)
  const REPLY = messageIdAt(8)
  const base = {
    target: REPLY,
    rootId: ROOT,
    replies: [aMessage({ id: messageIdAt(9), threadRootId: ROOT })],
    hasNextPage: true,
    fetching: false,
    failed: false,
  }

  it('the root is found at once', () => {
    expect(nextReplyJumpStep({ ...base, target: ROOT, replies: [] })).toBe('found')
  })

  it('a loaded reply is found', () => {
    const replies = [aMessage({ id: REPLY, threadRootId: ROOT }), ...base.replies]

    expect(nextReplyJumpStep({ ...base, replies })).toBe('found')
  })

  it('an older reply fetches, with no cap on how many pages that takes', () => {
    expect(nextReplyJumpStep(base)).toBe('fetch')
    // Thirty pages in: still `fetch`.
    const deep = Array.from({ length: 60 }, (_, i) =>
      aMessage({ id: messageIdAt(100 + i), threadRootId: ROOT }),
    )
    expect(nextReplyJumpStep({ ...base, replies: deep })).toBe('fetch')
  })

  it('out of pages without it is missing', () => {
    expect(nextReplyJumpStep({ ...base, hasNextPage: false })).toBe('missing')
  })

  it('failed beats fetching beats finding', () => {
    const found = [aMessage({ id: REPLY, threadRootId: ROOT })]

    expect(nextReplyJumpStep({ ...base, replies: found, failed: true, fetching: true })).toBe(
      'failed',
    )
    expect(nextReplyJumpStep({ ...base, replies: found, fetching: true })).toBe('wait')
    expect(nextReplyJumpStep({ ...base, replies: found })).toBe('found')
  })
})
