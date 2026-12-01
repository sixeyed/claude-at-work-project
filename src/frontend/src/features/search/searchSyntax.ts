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
 *
 * Names match exactly, never by prefix, after `normalize('NFC').toLowerCase()` —
 * display names are unique per that key (Auth compares them case-folded). An
 * unquoted name takes the longest run of words that is some member's name, so
 * `from:@Grace Hopper standup` is Grace Hopper when there is one and `Grace` when
 * there is not; quotes (`from:@"Grace Hopper"`) say where a name ends.
 */

import type { Channel, SearchFilters } from '../../lib/api/messaging'
import type { WorkspaceMember } from '../../lib/auth/api'

export type { SearchFilters }

export const NO_FILTERS: SearchFilters = { from: [], in: [], after: null, before: null }

export function hasFilters(f: SearchFilters): boolean {
  return f.from.length > 0 || f.in.length > 0 || f.after !== null || f.before !== null
}

export interface SyntaxContext {
  members: readonly WorkspaceMember[]
  channels: readonly Channel[]
  timeZone: string
}

const fold = (name: string) => name.normalize('NFC').toLowerCase()

// --- dates ---------------------------------------------------------------------

/** The zone's offset from UTC at an instant, in ms (positive east of Greenwich). */
function zoneOffset(instant: number, timeZone: string): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: 'numeric',
    minute: 'numeric',
    second: 'numeric',
  }).formatToParts(new Date(instant))
  const at = (type: string) => Number(parts.find((p) => p.type === type)?.value)
  const wall = Date.UTC(at('year'), at('month') - 1, at('day'), at('hour'), at('minute'), at('second'))
  return wall - Math.floor(instant / 1000) * 1000
}

/**
 * `YYYY-MM-DD` as the instant that day starts in `timeZone`, as `toISOString()`
 * gives it (milliseconds, `Z`, so no `+` reaches a query string); null if it is not
 * a calendar date.
 */
export function localMidnight(date: string, timeZone: string): string | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date)
  if (match === null) return null
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])]
  const guess = Date.UTC(year, month - 1, day)
  const real = new Date(guess)
  if (
    real.getUTCFullYear() !== year ||
    real.getUTCMonth() !== month - 1 ||
    real.getUTCDate() !== day
  ) {
    return null
  }
  // The offset at the guess may be the other side of a clock change from the offset
  // at the answer (a day that starts at the change), so it is checked once more.
  const first = guess - zoneOffset(guess, timeZone)
  const second = guess - zoneOffset(first, timeZone)
  return new Date(second).toISOString()
}

/** The date, `YYYY-MM-DD`, that an instant falls on in `timeZone`. */
export function formatFilterDate(iso: string, timeZone: string): string {
  // A link the SPA did not write can carry anything; show it as it is and let the
  // server's 400 explain, rather than throw during render.
  if (Number.isNaN(new Date(iso).getTime())) return iso
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date(iso))
  const at = (type: string) => parts.find((p) => p.type === type)?.value ?? ''
  return `${at('year')}-${at('month')}-${at('day')}`
}

// --- parsing -------------------------------------------------------------------

const PREFIX = /(from|in|after|before):/iy
const WORD_END = /\s|$/g

interface Taken {
  /** The text index just past the token. */
  end: number
  apply: (filters: SearchFilters) => SearchFilters
}

/** Index of the next whitespace at or after `from`, or the end of the text. */
function wordEnd(text: string, from: number): number {
  WORD_END.lastIndex = from
  return WORD_END.exec(text)?.index ?? text.length
}

/**
 * A name starting at `start`: quoted, or the longest run of words for which
 * `lookup` finds something. Returns the lookup's answer and where the name ends.
 */
function takeName<T>(
  text: string,
  start: number,
  lookup: (name: string) => T | undefined,
): { value: T; end: number } | null {
  if (text[start] === '"') {
    const close = text.indexOf('"', start + 1)
    if (close === -1) return null
    const value = lookup(text.slice(start + 1, close))
    return value === undefined ? null : { value, end: close + 1 }
  }
  const ends: number[] = []
  for (let end = wordEnd(text, start); end > start; ) {
    ends.push(end)
    let next = end
    while (next < text.length && /\s/.test(text[next])) next += 1
    end = next < text.length ? wordEnd(text, next) : start
  }
  for (const end of ends.reverse()) {
    const value = lookup(text.slice(start, end))
    if (value !== undefined) return { value, end }
  }
  return null
}

function takeToken(text: string, at: number, ctx: SyntaxContext): Taken | null {
  PREFIX.lastIndex = at
  const prefix = PREFIX.exec(text)
  if (prefix === null) return null
  const kind = prefix[1].toLowerCase()
  const start = at + prefix[0].length

  if (kind === 'after' || kind === 'before') {
    const end = wordEnd(text, start)
    const instant = localMidnight(text.slice(start, end), ctx.timeZone)
    if (instant === null) return null
    return { end, apply: (f) => ({ ...f, [kind]: instant }) }
  }

  const sigil = text[start]
  if (sigil !== '@' && !(kind === 'in' && sigil === '#')) return null

  const person = (name: string) =>
    ctx.members.find((m) => fold(m.user.displayName) === fold(name))?.user.id

  if (kind === 'from') {
    const taken = takeName(text, start + 1, person)
    if (taken === null) return null
    return { end: taken.end, apply: (f) => ({ ...f, from: [...f.from, taken.value] }) }
  }

  const lookup =
    sigil === '#'
      ? (name: string) =>
          ctx.channels.find((c) => c.kind !== 'dm' && fold(c.name) === fold(name))?.id
      : (name: string) => {
          const partner = person(name)
          return partner === undefined
            ? undefined
            : ctx.channels.find((c) => c.kind === 'dm' && c.dmPartnerId === partner)?.id
        }
  const taken = takeName(text, start + 1, lookup)
  if (taken === null) return null
  return { end: taken.end, apply: (f) => ({ ...f, in: [...f.in, taken.value] }) }
}

const once = (values: string[]) => [...new Set(values)]

/**
 * Split typed text into the filters it names and the words left over. `q` is those
 * words, single-spaced and trimmed. A token matches at the start of the text or
 * after whitespace, with its prefix in any case.
 */
export function parseSearchText(
  text: string,
  ctx: SyntaxContext,
): { q: string; filters: SearchFilters } {
  const words: string[] = []
  let filters = NO_FILTERS
  let at = 0
  while (at < text.length) {
    if (/\s/.test(text[at])) {
      at += 1
      continue
    }
    const token = takeToken(text, at, ctx)
    if (token === null) {
      const end = wordEnd(text, at)
      words.push(text.slice(at, end))
      at = end
    } else {
      filters = token.apply(filters)
      at = token.end
    }
  }
  return { q: words.join(' '), filters: { ...filters, from: once(filters.from), in: once(filters.in) } }
}

// --- warnings ------------------------------------------------------------------

const LEFTOVER =
  /(?:^|\s)(?:(from|in):([@#])(?:"([^"]*)"|(\S+))|(after|before):(\S+))/gi

interface Leftover {
  warning: string
  /** A name that may be newer than the cache — the case a refetch can fix. */
  lookup: boolean
}

function leftovers(q: string): Leftover[] {
  const found: Leftover[] = []
  for (const m of q.matchAll(LEFTOVER)) {
    if (m[1] !== undefined) {
      const name = m[3] ?? m[4]
      const kind = m[1].toLowerCase()
      const sigil = m[2]
      const warning =
        kind === 'from'
          ? `No one called @${name}`
          : sigil === '#'
            ? `No channel called #${name}`
            : `No direct message with @${name}`
      found.push({ warning, lookup: true })
    } else if (localMidnight(m[6], 'UTC') === null) {
      found.push({ warning: `Not a date: ${m[6]}`, lookup: false })
    }
  }
  return found
}

/** One warning per filter token still in `q`, from the text alone. */
export function unresolvedWarnings(q: string): string[] {
  return leftovers(q).map((l) => l.warning)
}

/** Whether `q` still holds a `from:` or `in:` token — one a fresher directory or list might resolve. */
export function hasUnresolvedLookups(q: string): boolean {
  return leftovers(q).some((l) => l.lookup)
}

// --- the URL -------------------------------------------------------------------

export function filtersFromParams(params: URLSearchParams): SearchFilters {
  return {
    from: params.getAll('from'),
    in: params.getAll('in'),
    after: params.get('after') || null,
    before: params.get('before') || null,
  }
}

/** `/search?q=…&from=…&in=…&after=…&before=…`; an empty `q` and unset filters are left out. */
export function searchPath(q: string, filters: SearchFilters): string {
  const params = new URLSearchParams()
  if (q !== '') params.set('q', q)
  for (const id of filters.from) params.append('from', id)
  for (const id of filters.in) params.append('in', id)
  if (filters.after !== null) params.set('after', filters.after)
  if (filters.before !== null) params.set('before', filters.before)
  const query = params.toString()
  return query === '' ? '/search' : `/search?${query}`
}

/** `added` on top of `kept`: ids unioned in order, a date replaces only when given. */
export function mergeFilters(kept: SearchFilters, added: SearchFilters): SearchFilters {
  return {
    from: once([...kept.from, ...added.from]),
    in: once([...kept.in, ...added.in]),
    after: added.after ?? kept.after,
    before: added.before ?? kept.before,
  }
}
