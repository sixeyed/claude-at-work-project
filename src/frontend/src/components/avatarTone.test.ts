/**
 * An avatar's colour is one of three, chosen by a stable hash of the user's id (gh-31
 * Req 11, decision 15): `fnv1a32(userId) % 3 + 1`. The ids below are picked from the FNV-1a
 * vectors so each of the three tones appears, and a build that forgets the `+ 1` fails.
 */

import { describe, expect, it } from 'vitest'

import { avatarTone } from './avatarTone'

describe('avatarTone', () => {
  it.each([
    ['a', 2], // 0xe40c292c % 3 = 1
    ['c', 3], // 0xe60c2c52 % 3 = 2
    ['foo', 1], // 0xa9f37ed7 % 3 = 0
  ] as const)('gives %j tone %i', (userId, tone) => {
    expect(avatarTone(userId)).toBe(tone)
  })

  it('gives the same id the same tone every time', () => {
    expect(avatarTone('0199a000-0000-7000-8000-00000000a002')).toBe(
      avatarTone('0199a000-0000-7000-8000-00000000a002'),
    )
  })
})
