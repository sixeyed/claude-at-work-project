/**
 * The day dividers' two rules (gh-31 Req 5, decision 20): which local day a message belongs to,
 * and what that day is called. Everything is built with local `new Date(y, m, d, …)`, so the test
 * holds in any time zone the suite runs in.
 *
 * Red: `Failed to resolve import "./dayDivider"` for the whole file.
 */

import { afterEach, describe, expect, it } from 'vitest'

import { dayKey, dayLabel } from './dayDivider'

const NOW = new Date(2026, 8, 15, 12, 0, 0)
const iso = (year: number, month: number, day: number, hour = 0, minute = 0, second = 0, ms = 0) =>
  new Date(year, month, day, hour, minute, second, ms).toISOString()

describe('dayLabel', () => {
  it('names today and yesterday by the local day', () => {
    // Both edges of today, and the second before it: midnight is the boundary, not 24 hours.
    expect(dayLabel(iso(2026, 8, 15, 0, 0, 0), NOW)).toBe('Today')
    expect(dayLabel(iso(2026, 8, 15, 23, 59, 59, 999), NOW)).toBe('Today')
    expect(dayLabel(iso(2026, 8, 14, 23, 59, 59, 999), NOW)).toBe('Yesterday')
    expect(dayLabel(iso(2026, 8, 14, 0, 0, 0), NOW)).toBe('Yesterday')
    // And the day before that is neither.
    const earlier = dayLabel(iso(2026, 8, 13, 23, 59, 59, 999), NOW)
    expect(earlier).not.toBe('Today')
    expect(earlier).not.toBe('Yesterday')
  })

  it('an older day is its date, with the year only when it differs', () => {
    const threeDaysBack = dayLabel(iso(2026, 8, 12, 9, 0, 0), NOW)
    expect(threeDaysBack).toBe(
      new Date(2026, 8, 12).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' }),
    )
    expect(threeDaysBack).not.toContain('2026')

    // Last December, seen from January: the year is added.
    const january = new Date(2027, 0, 5, 12, 0, 0)
    const lastYear = dayLabel(iso(2026, 11, 20, 9, 0, 0), january)
    expect(lastYear).toBe(
      new Date(2026, 11, 20).toLocaleDateString(undefined, {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        year: 'numeric',
      }),
    )
    expect(lastYear).toContain('2026')
    // And yesterday across New Year is still "Yesterday", not a date.
    expect(dayLabel(iso(2026, 11, 31, 22, 0, 0), new Date(2027, 0, 1, 8, 0, 0))).toBe('Yesterday')
  })
})

describe('dayKey', () => {
  const original = process.env.TZ
  afterEach(() => {
    if (original === undefined) delete process.env.TZ
    else process.env.TZ = original
  })

  it('keys by the local day, not the UTC one', () => {
    // The probe: Node rereads TZ on assignment, so the offset really moves in this worker.
    process.env.TZ = 'America/Los_Angeles'
    expect(new Date(2026, 0, 1).getTimezoneOffset()).toBe(480)

    // 03:00 UTC on the 2nd is 19:00 on the 1st in Los Angeles.
    expect(dayKey('2026-12-02T03:00:00Z')).toBe('2026-12-01')

    // The other direction: 20:00 UTC on the 1st is already the 2nd in Tokyo.
    process.env.TZ = 'Asia/Tokyo'
    expect(new Date(2026, 0, 1).getTimezoneOffset()).toBe(-540)
    expect(dayKey('2026-12-01T20:00:00Z')).toBe('2026-12-02')
  })

  it('is YYYY-MM-DD, zero-padded', () => {
    expect(dayKey(iso(2026, 0, 5, 12, 0, 0))).toBe('2026-01-05')
  })
})
