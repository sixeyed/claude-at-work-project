/**
 * FNV-1a, 32 bits (gh-31 decision 15): one hash for presence colours and avatar tones, so
 * the same id gives the same colour on every device. The vectors are the published ones.
 */

import { describe, expect, it } from 'vitest'

import { fnv1a32 } from './hash'

describe('fnv1a32', () => {
  it.each([
    ['', 0x811c9dc5],
    ['a', 0xe40c292c],
    ['b', 0xe70c2de5],
    ['foobar', 0xbf9cf968],
  ])('hashes %j to the published value', (text, expected) => {
    expect(fnv1a32(text)).toBe(expected)
  })

  it('is never negative, even where a signed 32-bit result would be', () => {
    // 0xe40c292c has the top bit set: a build that forgets `>>> 0` answers a negative number.
    expect(fnv1a32('a')).toBeGreaterThan(0x7fffffff)
    expect(fnv1a32('a')).toBeGreaterThan(0)
  })
})
