/**
 * Where a message body's links are (gh-40 Req 7, 8, 9; plan decisions 8–12).
 *
 * A hand-written scanner, not a linkify library: the end-of-URL rules of Req 8 would have to be
 * overridden in one anyway. It runs in three passes, in this order:
 *
 *  1. **Code spans** are found first — a triple-backtick block, then a single-backtick pair on
 *     one line — and nothing inside one is a link. An unpaired backtick is plain text.
 *  2. **`<@id>` tokens** are cut out of every region, code spans included (decision 10: before
 *     gh-40 a token was a chip everywhere). A URL therefore ends at a token glued to it
 *     (decision 9).
 *  3. **URLs** are found only in the plain text that is left: `http://` or `https://`, in
 *     either case, not glued to a letter or digit (decision 11), up to the next whitespace, then
 *     trimmed at the end (decision 12) — and kept only if more than the scheme remains and
 *     `new URL()` accepts it. A URL is shown as written; only `http` and `https` ever become one,
 *     so nothing like `javascript:` can reach an `href`.
 */

import { splitMentions } from '../mentions/mentionTokens'

export type BodySegment =
  | { kind: 'text'; text: string }
  | { kind: 'mention'; userId: string }
  | { kind: 'link'; url: string }

export type LinkTarget = { kind: 'internal'; to: string } | { kind: 'external'; href: string }

interface Region {
  code: boolean
  text: string
}

const FENCE = '```'
const TICK = '`'
/** A scheme, not glued to a letter or digit, and at least one character after `//`. */
const URL_CANDIDATE = /(?<![A-Za-z0-9])https?:\/\/\S+/gi
const SCHEME = /^https?:\/\//i
const TRAILING_MARKS = '.,;:!?\'"'

/** The body cut into code spans and the plain text between them. */
function regions(body: string): Region[] {
  const found: Region[] = []
  let plainFrom = 0
  let i = 0

  function codeSpan(end: number) {
    if (i > plainFrom) found.push({ code: false, text: body.slice(plainFrom, i) })
    found.push({ code: true, text: body.slice(i, end) })
    i = end
    plainFrom = end
  }

  while (i < body.length) {
    if (body.startsWith(FENCE, i)) {
      const close = body.indexOf(FENCE, i + FENCE.length)
      if (close === -1) i += FENCE.length
      else codeSpan(close + FENCE.length)
    } else if (body[i] === TICK) {
      const close = body.indexOf(TICK, i + 1)
      if (close === -1 || body.slice(i, close).includes('\n')) i += 1
      else codeSpan(close + 1)
    } else {
      i += 1
    }
  }
  if (plainFrom < body.length) found.push({ code: false, text: body.slice(plainFrom) })
  return found
}

/** A candidate with its end trimmed: one trailing mark, or a `)` with no `(`, until nothing changes. */
function trimEnd(candidate: string): string {
  let url = candidate
  for (;;) {
    const last = url[url.length - 1]
    if (last === undefined) return url
    if (TRAILING_MARKS.includes(last) || (last === ')' && !url.includes('('))) {
      url = url.slice(0, -1)
    } else {
      return url
    }
  }
}

function isUrl(url: string): boolean {
  if (url.length <= (SCHEME.exec(url)?.[0].length ?? Infinity)) return false
  return URL.canParse(url)
}

/** A run of plain text as text and links. */
function linkify(text: string): BodySegment[] {
  const out: BodySegment[] = []
  let from = 0
  for (const match of text.matchAll(URL_CANDIDATE)) {
    const url = trimEnd(match[0])
    if (!isUrl(url)) continue
    if (match.index > from) out.push({ kind: 'text', text: text.slice(from, match.index) })
    out.push({ kind: 'link', url })
    from = match.index + url.length
  }
  if (from < text.length) out.push({ kind: 'text', text: text.slice(from) })
  return out
}

/** A body as text, mentions and links, in order; adjacent text is merged and none is empty. */
export function segmentBody(body: string): BodySegment[] {
  const out: BodySegment[] = []
  function push(segment: BodySegment) {
    const last = out[out.length - 1]
    if (segment.kind === 'text' && last?.kind === 'text') last.text += segment.text
    else out.push(segment)
  }

  for (const region of regions(body)) {
    for (const segment of splitMentions(region.text)) {
      if (segment.kind === 'mention') push(segment)
      else if (region.code) push(segment)
      else linkify(segment.text).forEach(push)
    }
  }
  return out
}

/**
 * This app's own link is a router path; any other origin is an address for the browser.
 *
 * A path that still starts `//` once parsed (`https://app//evil.example`, or `/\` which `URL`
 * normalises) is not a router path: react-router reads a `to` starting `//` as another host. It
 * stays an external link, whose absolute `href` keeps it on this origin.
 */
export function linkTarget(url: string, origin: string = window.location.origin): LinkTarget {
  const parsed = new URL(url)
  if (parsed.origin !== origin || parsed.pathname.startsWith('//')) {
    return { kind: 'external', href: url }
  }
  return { kind: 'internal', to: `${parsed.pathname}${parsed.search}${parsed.hash}` }
}
