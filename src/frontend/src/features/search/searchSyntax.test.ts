/**
 * The search box's syntax — `from:@name`, `in:#channel`, `in:@name`, `after:` and
 * `before:` — as pure functions (register D52, issue gh-18).
 *
 * `parseSearchText` resolves tokens against the directory and the channel list it is
 * handed and a time zone it is told, so none of it reads a clock, a cache or the
 * browser's zone: the same input gives the same filters on any machine. A token that
 * does not resolve is never dropped — it stays in `q` as words, and
 * `unresolvedWarnings` names it from the text alone, so a reload or a shared link
 * shows the same warning.
 */

import { describe, expect, it } from 'vitest'

import { aChannel, aWorkspaceMember } from '../../test/factories'
import {
  filtersFromParams,
  formatFilterDate,
  hasFilters,
  localMidnight,
  mergeFilters,
  NO_FILTERS,
  parseSearchText,
  searchPath,
  unresolvedWarnings,
  type SyntaxContext,
} from './searchSyntax'

const GRACE = 'user-grace'
const HOPPER = 'user-hopper'
const ADA = 'user-ada'
const LINUS = 'user-linus'
const GENERAL = 'channel-general'
const DM_WITH_GRACE = 'channel-dm-grace'

const members = [
  aWorkspaceMember({ id: GRACE, displayName: 'Grace' }),
  aWorkspaceMember({ id: HOPPER, displayName: 'Grace Hopper' }),
  aWorkspaceMember({ id: ADA, displayName: 'Ada Lovelace' }),
  aWorkspaceMember({ id: LINUS, displayName: 'Linus' }),
]

const channels = [
  aChannel({ id: GENERAL, name: 'general' }),
  aChannel({
    id: DM_WITH_GRACE,
    kind: 'dm',
    name: `dm:${ADA}:${GRACE}`,
    dmPartnerId: GRACE,
  }),
]

const ctx = (over: Partial<SyntaxContext> = {}): SyntaxContext => ({
  members,
  channels,
  timeZone: 'UTC',
  ...over,
})

const parse = (text: string, over: Partial<SyntaxContext> = {}) =>
  parseSearchText(text, ctx(over))

const only = (over: Partial<typeof NO_FILTERS>) => ({ ...NO_FILTERS, ...over })

describe('parseSearchText', () => {
  it('recognises from:@name case-insensitively, anywhere in the text', () => {
    expect(parse('standup FROM:@GRACE notes')).toEqual({
      q: 'standup notes',
      filters: only({ from: [GRACE] }),
    })
  })

  it('takes a quoted name with spaces', () => {
    expect(parse('from:@"Grace Hopper" x')).toEqual({
      q: 'x',
      filters: only({ from: [HOPPER] }),
    })
  })

  it('takes the longest display name an unquoted name matches', () => {
    expect(parse('from:@Grace Hopper standup')).toEqual({
      q: 'standup',
      filters: only({ from: [HOPPER] }),
    })
    // The shorter name is what is left when the following words are not part of one.
    expect(parse('from:@Grace standup')).toEqual({
      q: 'standup',
      filters: only({ from: [GRACE] }),
    })
  })

  it('resolves two filter tokens side by side', () => {
    expect(parse('standup from:@Grace in:#general')).toEqual({
      q: 'standup',
      filters: only({ from: [GRACE], in: [GENERAL] }),
    })
  })

  it('turns from:@grace in:#general into filters and no words', () => {
    expect(parse('from:@grace in:#general')).toEqual({
      q: '',
      filters: only({ from: [GRACE], in: [GENERAL] }),
    })
  })

  it('matches names exactly, never by prefix', () => {
    // "gra" is the start of two names and no one's whole name.
    expect(parse('from:@gra')).toEqual({ q: 'from:@gra', filters: NO_FILTERS })
  })

  it('matches names after Unicode normalisation', () => {
    const zoe = aWorkspaceMember({ id: 'user-zoe', displayName: 'Zoë' })

    // `e` + combining diaeresis typed, `ë` stored: the same name once normalised.
    expect(parse('from:@zoë', { members: [zoe] }).filters).toEqual(
      only({ from: ['user-zoe'] }),
    )
  })

  it('resolves in:#name to a channel, not a DM’s stored name', () => {
    expect(parse('in:#General').filters).toEqual(only({ in: [GENERAL] }))

    const dmName = `in:#dm:${ADA}:${GRACE}`
    expect(parse(dmName)).toEqual({ q: dmName, filters: NO_FILTERS })
  })

  it('resolves in:@name to the direct message with that person', () => {
    expect(parse('in:@grace').filters).toEqual(only({ in: [DM_WITH_GRACE] }))

    // Linus is a member, but no DM with him is listed: nothing to filter on.
    expect(parse('in:@Linus')).toEqual({ q: 'in:@Linus', filters: NO_FILTERS })
  })

  it('leaves an unknown channel in the words', () => {
    expect(parse('in:#plat')).toEqual({ q: 'in:#plat', filters: NO_FILTERS })
  })

  it('keeps an unknown name in the words beside one that resolves', () => {
    expect(parse('from:@gracy from:@Grace standup')).toEqual({
      q: 'from:@gracy standup',
      filters: only({ from: [GRACE] }),
    })
  })

  it('reads a date as local midnight in the given zone', () => {
    const newYork = { timeZone: 'America/New_York' }
    // The clocks go back on 2026-11-01 at 2am, so the two midnights differ in offset.
    expect(parse('after:2026-11-01', newYork).filters.after).toBe('2026-11-01T04:00:00.000Z')
    expect(parse('before:2026-11-08', newYork).filters.before).toBe('2026-11-08T05:00:00.000Z')
    expect(parse('after:2026-11-01', { timeZone: 'Asia/Kolkata' }).filters.after).toBe(
      '2026-10-31T18:30:00.000Z',
    )
    expect(parse('after:2026-11-01', { timeZone: 'UTC' }).filters.after).toBe(
      '2026-11-01T00:00:00.000Z',
    )
  })

  it('leaves a date that is not a calendar date in the words', () => {
    for (const text of ['after:2026-02-30', 'after:2026-13-01', 'before:soon']) {
      expect(parse(text)).toEqual({ q: text, filters: NO_FILTERS })
    }
    // The positive half: a real date in the same place is a filter.
    expect(parse('after:2028-02-29').filters.after).toBe('2028-02-29T00:00:00.000Z')
  })

  it('collects repeated filters once each', () => {
    expect(parse('from:@Grace from:@"Ada Lovelace"').filters.from).toEqual([GRACE, ADA])
    expect(parse('from:@Grace from:@Grace').filters.from).toEqual([GRACE])
  })
})

describe('localMidnight', () => {
  it('is the start of the day in the zone, as an instant', () => {
    expect(localMidnight('2026-11-01', 'America/New_York')).toBe('2026-11-01T04:00:00.000Z')
    expect(localMidnight('2026-11-08', 'America/New_York')).toBe('2026-11-08T05:00:00.000Z')
    expect(localMidnight('2026-11-01', 'UTC')).toBe('2026-11-01T00:00:00.000Z')
  })

  it('is null for what is not a calendar date', () => {
    expect(localMidnight('2026-02-29', 'UTC')).toBeNull()
    expect(localMidnight('2026-13-01', 'UTC')).toBeNull()
    expect(localMidnight('soon', 'UTC')).toBeNull()
    expect(localMidnight('2028-02-29', 'UTC')).toBe('2028-02-29T00:00:00.000Z')
  })
})

describe('unresolvedWarnings', () => {
  it('warns once for each unresolved token', () => {
    expect(
      unresolvedWarnings('from:@gracy in:#plat in:@bob after:2026-02-30 standup'),
    ).toEqual([
      'No one called @gracy',
      'No channel called #plat',
      'No direct message with @bob',
      'Not a date: 2026-02-30',
    ])
    expect(unresolvedWarnings('standup notes')).toEqual([])
  })

  it('warns with a quoted name as typed', () => {
    expect(unresolvedWarnings('from:@"Gracy H"')).toEqual(['No one called @Gracy H'])
  })

  it('names only what parsing left behind', () => {
    const { q } = parse('from:@gracy from:@Grace standup')

    expect(unresolvedWarnings(q)).toEqual(['No one called @gracy'])
  })
})

describe('the URL', () => {
  const filters = {
    from: ['user-a', 'user-b'],
    in: ['channel-c'],
    after: '2026-11-01T04:00:00.000Z',
    before: '2026-11-08T05:00:00.000Z',
  }
  const paramsOf = (path: string) => new URL(path, 'http://x').searchParams

  it('round-trips filters through the URL', () => {
    const path = searchPath('standup notes', filters)

    expect(new URL(path, 'http://x').pathname).toBe('/search')
    expect(paramsOf(path).get('q')).toBe('standup notes')
    expect(paramsOf(path).getAll('from')).toEqual(['user-a', 'user-b'])
    expect(filtersFromParams(paramsOf(path))).toEqual(filters)
  })

  it('omits an empty q, and every filter that is not set', () => {
    expect(paramsOf(searchPath('', filters)).has('q')).toBe(false)
    expect(searchPath('x', NO_FILTERS)).toBe('/search?q=x')
    expect(filtersFromParams(new URLSearchParams('q=x'))).toEqual(NO_FILTERS)
  })
})

describe('mergeFilters', () => {
  it('merges kept and added filters', () => {
    const kept = { from: ['a', 'b'], in: ['x'], after: 'kept-after', before: null }
    const added = { from: ['b', 'c'], in: [], after: 'new-after', before: 'new-before' }

    expect(mergeFilters(kept, added)).toEqual({
      from: ['a', 'b', 'c'],
      in: ['x'],
      after: 'new-after',
      before: 'new-before',
    })
    // An absent date keeps the one already applied.
    expect(mergeFilters(kept, { ...NO_FILTERS, from: ['c'] }).after).toBe('kept-after')
  })
})

describe('hasFilters', () => {
  it('knows when any filter is set', () => {
    expect(hasFilters(NO_FILTERS)).toBe(false)
    expect(hasFilters(only({ from: ['a'] }))).toBe(true)
    expect(hasFilters(only({ in: ['a'] }))).toBe(true)
    expect(hasFilters(only({ after: '2026-11-01T00:00:00.000Z' }))).toBe(true)
    expect(hasFilters(only({ before: '2026-11-01T00:00:00.000Z' }))).toBe(true)
  })
})

describe('formatFilterDate', () => {
  it('formats a filter date in the given zone', () => {
    expect(formatFilterDate('2026-11-01T04:00:00.000Z', 'America/New_York')).toBe('2026-11-01')
    expect(formatFilterDate('2026-11-01T04:00:00.000Z', 'UTC')).toBe('2026-11-01')
    expect(formatFilterDate('2026-10-31T18:30:00.000Z', 'Asia/Kolkata')).toBe('2026-11-01')
  })
})
