/**
 * The Designs page's "last updated" strings (issue Req 4; plan Decision 16).
 *
 * Dates are built with the local constructor, so the file does not depend on the
 * machine's time zone. `relativeTime` takes `now`, so no clock is faked.
 */

import { describe, expect, it } from 'vitest'

import { relativeTime } from './relativeTime'

const MINUTE = 60_000
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR

const now = new Date(2026, 10, 30, 12, 0) // 30 Nov 2026, local

/** The text for a design updated `elapsed` ms before `at`. */
function ago(elapsed: number, at: Date = now): string {
  return relativeTime(new Date(at.getTime() - elapsed).toISOString(), at)
}

describe('relativeTime', () => {
  it('under a minute is just now', () => {
    expect(ago(0)).toBe('just now')
    expect(ago(59_999)).toBe('just now')
    // A clock a few seconds ahead of the server's: never a negative age.
    expect(ago(-5_000)).toBe('just now')
  })

  it('minutes', () => {
    expect(ago(MINUTE)).toBe('1 min ago')
    expect(ago(3 * MINUTE)).toBe('3 min ago')
    expect(ago(HOUR - 1)).toBe('59 min ago')
  })

  it('hours', () => {
    expect(ago(HOUR)).toBe('1 h ago')
    expect(ago(5 * HOUR + 30 * MINUTE)).toBe('5 h ago')
    expect(ago(DAY - 1)).toBe('23 h ago')
  })

  it('days', () => {
    expect(ago(DAY)).toBe('1 day ago')
    expect(ago(2 * DAY)).toBe('2 days ago')
    expect(ago(7 * DAY - 1)).toBe('6 days ago')
  })

  it('seven days or more this year is the date', () => {
    expect(ago(7 * DAY)).toBe('23 Nov')
    expect(relativeTime(new Date(2026, 10, 12, 9, 0).toISOString(), now)).toBe('12 Nov')
    // The day is not zero-padded.
    expect(relativeTime(new Date(2026, 0, 3, 9, 0).toISOString(), now)).toBe('3 Jan')
  })

  it('names every month as the plan spells it, September included', () => {
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov']
    // `Intl` in en-GB spells September "Sept" in current ICU: the plan pins "Sep".
    months.forEach((name, month) => {
      expect(relativeTime(new Date(2026, month, 2, 9, 0).toISOString(), now)).toBe(`2 ${name}`)
    })
  })

  it('an earlier year carries the year', () => {
    const early = new Date(2026, 0, 3, 12, 0)
    // 14 days back: 20 Dec 2025. Fails a build that compares the elapsed time to a year.
    expect(ago(14 * DAY, early)).toBe('20 Dec 2025')
    expect(relativeTime(new Date(2025, 8, 9, 9, 0).toISOString(), now)).toBe('9 Sep 2025')
  })

  it('under seven days across New Year is still a count of days, not a dated year', () => {
    const early = new Date(2026, 0, 2, 12, 0)
    // 30 Dec 2025 is an earlier year, but only 3 days ago: the age rules first.
    expect(relativeTime(new Date(2025, 11, 30, 12, 0).toISOString(), early)).toBe('3 days ago')
  })

  it('the year is the viewer’s local year, not UTC’s', () => {
    // 31 Dec 2025 23:30 local and 1 Jan 2026 00:30 local are an hour apart and a year apart.
    const justAfterNewYear = new Date(2026, 0, 20, 12, 0)
    expect(relativeTime(new Date(2026, 0, 1, 0, 30).toISOString(), justAfterNewYear)).toBe('1 Jan')
    expect(relativeTime(new Date(2025, 11, 31, 23, 30).toISOString(), justAfterNewYear)).toBe(
      '31 Dec 2025',
    )
  })
})
