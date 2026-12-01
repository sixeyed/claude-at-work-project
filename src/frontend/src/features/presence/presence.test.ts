/**
 * The presence rules (issue Req 11, 12, 13, 10 and the guards of Req 2; plan decisions 22–24, 33).
 *
 * Pure functions: a colour from an id, initials from a name, the header's list, which people
 * have which shape, and the guards an incoming event passes. The palette and the pinned
 * colours are literals: a test that read `PRESENCE_COLOURS` to build its expectation would
 * move with a wrong palette. The hash is FNV-1a over UTF-16 code units (decision 22), and
 * the index of each pinned id was computed from that definition: `user-alan` → 11,
 * `user-linus` → 0, `user-1` → 4, `user-6` → 5.
 */

import { describe, expect, it } from 'vitest'

import { PALETTE } from '../canvas/shapes'
import {
  colourFor,
  headerPeople,
  HEADER_LIMIT,
  initials,
  isPeerEvent,
  isRelayedAwareness,
  PRESENCE_COLOURS,
  selectionsByShape,
  type Peer,
} from './presence'

const COLOURS = [
  '#c2255c',
  '#e8590c',
  '#5c940d',
  '#0c8599',
  '#3b5bdb',
  '#7048e8',
  '#d6336c',
  '#f59f00',
  '#37b24d',
  '#1098ad',
  '#4263eb',
  '#ae3ec9',
]

function aPeer(over: Partial<Peer> = {}): Peer {
  return {
    connectionId: 'c1',
    userId: 'user-grace',
    cursor: null,
    selection: [],
    firstSeen: 0,
    selectedAt: 0,
    ...over,
  }
}

describe('colourFor', () => {
  it('is the twelve colours of the plan, in its order', () => {
    expect([...PRESENCE_COLOURS]).toEqual(COLOURS)
    expect(new Set(PRESENCE_COLOURS).size).toBe(12)
  })

  it('shares none of them with the fill palette', () => {
    const fills = PALETTE.map((entry) => entry.hex.toLowerCase())

    for (const colour of COLOURS) expect(fills).not.toContain(colour.toLowerCase())
  })

  it('gives a colour of the palette, the same one every time', () => {
    expect(COLOURS).toContain(colourFor('user-ada'))
    expect(colourFor('user-ada')).toBe(colourFor('user-ada'))
  })

  it.each([
    ['user-alan', '#ae3ec9'],
    ['user-linus', '#c2255c'],
    ['user-1', '#3b5bdb'],
    ['user-6', '#7048e8'],
  ])('puts %s on the FNV-1a index the plan gives: %s', (userId, colour) => {
    expect(colourFor(userId)).toBe(colour)
  })

  it('does not give everyone one colour', () => {
    const used = new Set(Array.from({ length: 24 }, (_, n) => colourFor(`user-${n}`)))

    expect(used.size).toBeGreaterThan(1)
  })
})

describe('initials', () => {
  it.each([
    ['grace', 'G'],
    ['Grace Hopper', 'GH'],
    ['Ada King Lovelace', 'AL'],
    ['  ada  ', 'A'],
    ['ada lovelace', 'AL'],
    ['0199a000', '0'],
  ])('%j is %j', (name, expected) => {
    expect(initials(name)).toBe(expected)
  })

  it('takes a whole emoji, by code point, not half of it', () => {
    expect(initials('😀 Smiley')).toBe('😀S')
    expect(initials('😀x')).toBe('😀')
  })
})

describe('headerPeople', () => {
  it('shows you, and no one else, when alone', () => {
    expect(headerPeople('user-ada', [])).toEqual({ shown: ['user-ada'], overflow: 0 })
  })

  it('shows a person with two connections once', () => {
    const peers = [
      aPeer({ connectionId: 'g1', userId: 'user-grace', firstSeen: 1 }),
      aPeer({ connectionId: 'g2', userId: 'user-grace', firstSeen: 2 }),
    ]

    expect(headerPeople('user-ada', peers).shown).toEqual(['user-ada', 'user-grace'])
  })

  it('does not add you twice for your own other tab', () => {
    const peers = [
      aPeer({ connectionId: 'a2', userId: 'user-ada', firstSeen: 0 }),
      aPeer({ connectionId: 'g1', userId: 'user-grace', firstSeen: 1 }),
    ]

    expect(headerPeople('user-ada', peers)).toEqual({
      shown: ['user-ada', 'user-grace'],
      overflow: 0,
    })
  })

  it('puts the others in the order of their earliest connection, however the array is ordered', () => {
    const peers = [
      aPeer({ connectionId: 'g1', userId: 'user-grace', firstSeen: 3 }),
      aPeer({ connectionId: 'n2', userId: 'user-alan', firstSeen: 7 }),
      aPeer({ connectionId: 'n1', userId: 'user-alan', firstSeen: 1 }),
    ]

    expect(headerPeople('user-ada', peers).shown).toEqual(['user-ada', 'user-alan', 'user-grace'])
  })

  it('is five people, you included, with no overflow at five and "+1" at six', () => {
    const others = (n: number) =>
      Array.from({ length: n }, (_, i) =>
        aPeer({ connectionId: `c${i}`, userId: `user-${i}`, firstSeen: i + 1 }),
      )

    expect(HEADER_LIMIT).toBe(5)
    expect(headerPeople('user-ada', others(4))).toEqual({
      shown: ['user-ada', 'user-0', 'user-1', 'user-2', 'user-3'],
      overflow: 0,
    })
    expect(headerPeople('user-ada', others(5))).toEqual({
      shown: ['user-ada', 'user-0', 'user-1', 'user-2', 'user-3'],
      overflow: 1,
    })
    expect(headerPeople('user-ada', others(6)).overflow).toBe(2)
  })

  it('cuts the people who came last, not the last in the array', () => {
    const peers = Array.from({ length: 6 }, (_, i) =>
      aPeer({ connectionId: `c${i}`, userId: `user-${i}`, firstSeen: 6 - i }),
    )

    // Array order is the reverse of arrival: user-5 came first.
    expect(headerPeople('user-ada', peers)).toEqual({
      shown: ['user-ada', 'user-5', 'user-4', 'user-3', 'user-2'],
      overflow: 2,
    })
  })
})

describe('selectionsByShape', () => {
  const shapeIds = new Set(['a', 'b'])

  it('gives both people on a shape and outlines the one whose selection changed last', () => {
    const grace = aPeer({ connectionId: 'g', userId: 'user-grace', selection: ['a'], selectedAt: 9 })
    const alan = aPeer({ connectionId: 'n', userId: 'user-alan', selection: ['a'], selectedAt: 5 })

    // Both ways round: the larger `selectedAt` first in the array, then last.
    const first = selectionsByShape([grace, alan], shapeIds).get('a')
    const last = selectionsByShape([alan, grace], shapeIds).get('a')

    expect(first?.outlineBy).toBe('user-grace')
    expect(last?.outlineBy).toBe('user-grace')
    expect([...(first?.people ?? [])].sort()).toEqual(['user-alan', 'user-grace'])
    const flipped = selectionsByShape(
      [{ ...grace, selectedAt: 5 }, { ...alan, selectedAt: 9 }],
      shapeIds,
    ).get('a')
    expect(flipped?.outlineBy).toBe('user-alan')
    const flippedBack = selectionsByShape(
      [{ ...alan, selectedAt: 9 }, { ...grace, selectedAt: 5 }],
      shapeIds,
    ).get('a')
    expect(flippedBack?.outlineBy).toBe('user-alan')
  })

  it('counts one person with two tabs on a shape once', () => {
    const peers = [
      aPeer({ connectionId: 'g1', userId: 'user-grace', selection: ['a'], selectedAt: 1 }),
      aPeer({ connectionId: 'g2', userId: 'user-grace', selection: ['a'], selectedAt: 2 }),
    ]

    const entry = selectionsByShape(peers, shapeIds).get('a')

    expect(entry?.people).toEqual(['user-grace'])
    expect(entry?.outlineBy).toBe('user-grace')
  })

  it('leaves out an id that is not a shape, and keeps the one that is', () => {
    const peers = [aPeer({ selection: ['a', 'ghost'], selectedAt: 1 })]

    const found = selectionsByShape(peers, shapeIds)

    expect([...found.keys()]).toEqual(['a'])
  })

  it('has an entry for each shape a person has selected, and none for an empty selection', () => {
    const peers = [
      aPeer({ connectionId: 'g', userId: 'user-grace', selection: ['a', 'b'], selectedAt: 1 }),
      aPeer({ connectionId: 'n', userId: 'user-alan', selection: [] }),
    ]

    const found = selectionsByShape(peers, shapeIds)

    expect([...found.keys()].sort()).toEqual(['a', 'b'])
    expect(found.get('b')?.people).toEqual(['user-grace'])
  })
})

describe('the guards on an incoming event', () => {
  const relayed = {
    userId: 'user-grace',
    connectionId: 'c1',
    cursor: { x: 1, y: 2 },
    selection: ['a'],
  }

  it('accepts a whole event, with a cursor or without', () => {
    expect(isRelayedAwareness(relayed)).toBe(true)
    expect(isRelayedAwareness({ ...relayed, cursor: null, selection: [] })).toBe(true)
  })

  it.each([
    ['null', null],
    ['a string', 'hello'],
    ['no connectionId', { ...relayed, connectionId: undefined }],
    ['no userId', { ...relayed, userId: undefined }],
    ['a numeric userId', { ...relayed, userId: 4 }],
    ['an x that is a string', { ...relayed, cursor: { x: '1', y: 2 } }],
    ['a cursor with no y', { ...relayed, cursor: { x: 1 } }],
    ['a selection that is not an array', { ...relayed, selection: 'a' }],
    ['a selection with a non-string id', { ...relayed, selection: ['a', 3] }],
  ])('refuses an event with %s', (_, value) => {
    expect(isRelayedAwareness(relayed)).toBe(true)

    expect(isRelayedAwareness(value)).toBe(false)
  })

  it('accepts a peer event with both ids, and refuses one without either', () => {
    expect(isPeerEvent({ userId: 'user-grace', connectionId: 'c1' })).toBe(true)
    expect(isPeerEvent({ userId: 'user-grace' })).toBe(false)
    expect(isPeerEvent({ connectionId: 'c1' })).toBe(false)
    expect(isPeerEvent({ userId: 1, connectionId: 'c1' })).toBe(false)
    expect(isPeerEvent(null)).toBe(false)
  })
})
