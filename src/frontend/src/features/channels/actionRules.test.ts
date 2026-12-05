/**
 * What a message row offers (gh-8 Req 1, gh-19 Req 2). Hiding a control is a courtesy, not
 * authorization — the server's `check_editable` / `check_deletable` decide — so
 * these are about the offer, one input flipped at a time with the others held true.
 *
 * Copy link is offered on every confirmed message, tombstones included (decision 23).
 */

import { describe, expect, it } from 'vitest'

import { aMessage } from '../../test/factories'
import { offeredActions } from './actionRules'

const ADA = 'user-ada'
const GRACE = 'user-grace'

const asAda = { userId: ADA, myRole: 'member' as string | null, threads: true }

describe('offeredActions', () => {
  it('your own confirmed message offers react, reply, link, edit, delete — in that order', () => {
    expect(offeredActions(aMessage({ authorId: ADA }), asAda)).toEqual([
      'react',
      'reply',
      'link',
      'edit',
      'delete',
    ])
  })

  it('someone else’s message offers react, reply and link only', () => {
    expect(offeredActions(aMessage({ authorId: GRACE }), asAda)).toEqual(['react', 'reply', 'link'])
  })

  it('a channel admin gets delete, never edit, on someone else’s message', () => {
    expect(offeredActions(aMessage({ authorId: GRACE }), { ...asAda, myRole: 'admin' })).toEqual([
      'react',
      'reply',
      'link',
      'delete',
    ])
  })

  it('with threads off — a thread panel row — there is no reply; the same message with threads on has one', () => {
    const message = aMessage({ authorId: ADA })

    expect(offeredActions(message, asAda)).toContain('reply')
    expect(offeredActions(message, { ...asAda, threads: false })).toEqual([
      'react',
      'link',
      'edit',
      'delete',
    ])
  })

  it('a reply in a thread offers no reply even with threads on, but still a link', () => {
    const topLevel = aMessage({ authorId: ADA, threadRootId: null })
    const inThread = aMessage({ authorId: ADA, threadRootId: 'a-root' })

    expect(offeredActions(topLevel, asAda)).toContain('reply')
    expect(offeredActions(inThread, asAda)).toEqual(['react', 'link', 'edit', 'delete'])
  })

  it('a pending message offers nothing, even to its admin author with threads on', () => {
    const confirmed = aMessage({ authorId: ADA })
    const pending = aMessage({ id: 'temp:1234', authorId: ADA })
    const admin = { ...asAda, myRole: 'admin' as string | null }

    expect(offeredActions(confirmed, admin)).toHaveLength(5)
    expect(offeredActions(pending, admin)).toEqual([])
  })

  it('a read-only viewer is offered reply and link only (gh-50 Req 11, decision 21)', () => {
    // The strongest viewer there could be: the author of the message, and a channel admin.
    // Reply opens the thread to read it, and Copy link writes nothing.
    const message = aMessage({ authorId: ADA })
    const viewer = { ...asAda, myRole: 'admin' as string | null, readOnly: true }

    expect(offeredActions(message, viewer)).toEqual(['reply', 'link'])
    // The positive: the same inputs without the flag offer all five.
    expect(offeredActions(message, { ...viewer, readOnly: false })).toEqual([
      'react',
      'reply',
      'link',
      'edit',
      'delete',
    ])
    // Reply is still the thread rule's: none in a thread panel's row, none on a reply.
    expect(offeredActions(message, { ...viewer, threads: false })).toEqual(['link'])
    expect(offeredActions(aMessage({ authorId: ADA, threadRootId: 'a-root' }), viewer)).toEqual([
      'link',
    ])
    // And a tombstone keeps its link, as for everyone.
    expect(
      offeredActions(aMessage({ body: '', deletedAt: '2026-09-15T09:32:00Z' }), viewer),
    ).toEqual(['link'])
  })

  it('a tombstone offers Copy link and nothing else, even to its admin author', () => {
    const live = aMessage({ authorId: ADA })
    const tombstone = aMessage({ authorId: ADA, body: '', deletedAt: '2026-09-15T09:32:00Z' })
    const admin = { ...asAda, myRole: 'admin' as string | null }

    expect(offeredActions(live, admin)).toHaveLength(5)
    expect(offeredActions(tombstone, admin)).toEqual(['link'])
  })
})
