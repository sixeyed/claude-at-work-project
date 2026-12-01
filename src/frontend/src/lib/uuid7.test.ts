/**
 * UUID v7 for shape ids (issue Req 3; plan decision 29): the version and variant bits, the
 * timestamp in the first 48 bits, and ids that sort by time. `crypto.randomUUID()` is v4,
 * which is what a lazy build would use and what the version check rejects.
 */

import { describe, expect, it } from 'vitest'

import { uuidv7 } from './uuid7'

const NOW = 1_700_000_000_123
const SHAPE = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/

describe('uuidv7', () => {
  it('has the version nibble 7 and a variant of 8 to b', () => {
    for (let n = 0; n < 50; n += 1) expect(uuidv7(NOW + n)).toMatch(SHAPE)
    expect(uuidv7()).toMatch(SHAPE)
  })

  it('holds the given time in its first 48 bits', () => {
    const hex = uuidv7(NOW).replace(/-/g, '').slice(0, 12)

    expect(parseInt(hex, 16)).toBe(NOW)
  })

  it('defaults to the current time', () => {
    const before = Date.now()
    const hex = uuidv7().replace(/-/g, '').slice(0, 12)
    const after = Date.now()

    expect(parseInt(hex, 16)).toBeGreaterThanOrEqual(before)
    expect(parseInt(hex, 16)).toBeLessThanOrEqual(after)
  })

  it('sorts later ids after earlier ones', () => {
    const times = [NOW, NOW + 1, NOW + 1000, NOW + 86_400_000]
    const ids = times.map((time) => uuidv7(time))

    expect([...ids].sort()).toEqual(ids)
  })

  it('makes a different id each call, even at one instant', () => {
    expect(new Set(Array.from({ length: 20 }, () => uuidv7(NOW))).size).toBe(20)
  })
})
