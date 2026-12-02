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

  it('a tombstone offers Copy link and nothing else, even to its admin author', () => {
    const live = aMessage({ authorId: ADA })
    const tombstone = aMessage({ authorId: ADA, body: '', deletedAt: '2026-09-15T09:32:00Z' })
    const admin = { ...asAda, myRole: 'admin' as string | null }

    expect(offeredActions(live, admin)).toHaveLength(5)
    expect(offeredActions(tombstone, admin)).toEqual(['link'])
  })
})
