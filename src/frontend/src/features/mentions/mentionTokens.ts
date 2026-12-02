/**
 * `<@userId>` tokens (gh-29, decisions 3 and 23).
 *
 * A mention is **text** in the body: `<@` + a hyphenated UUID + `>`. The server reads only
 * tokens; the boxes show `@Name`, which `encodeMentions` turns into tokens on send and
 * `decodeMentions` turns back for the edit box. The grammar is the server's
 * (`messaging.mentions`), hex in either case, so an uppercase id is the same person and is
 * lower-cased here.
 */

export interface Person {
  id: string
  name: string
}

export type Segment = { kind: 'text'; text: string } | { kind: 'mention'; userId: string }

const TOKEN = /<@([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})>/gi

/** A body as text and mentions, in order; anything not a well-formed token stays text. */
export function splitMentions(body: string): Segment[] {
  const segments: Segment[] = []
  let last = 0
  for (const match of body.matchAll(TOKEN)) {
    if (match.index > last) segments.push({ kind: 'text', text: body.slice(last, match.index) })
    segments.push({ kind: 'mention', userId: match[1].toLowerCase() })
    last = match.index + match[0].length
  }
  if (last < body.length) segments.push({ kind: 'text', text: body.slice(last) })
  return segments
}

/** The distinct people a body mentions, in first-appearance order. */
export function mentionsOf(body: string): string[] {
  const found = new Set<string>()
  for (const segment of splitMentions(body)) {
    if (segment.kind === 'mention') found.add(segment.userId)
  }
  return [...found]
}

const LETTER_OR_DIGIT = /[\p{L}\p{N}]/u

/**
 * Turn each `@` + a member's exact display name into that member's token.
 *
 * Longest name first, so "Grace Hopper" is never read as "Grace" followed by " Hopper".
 * The name must end at the end of the text or before a character that is not a letter or
 * digit, so `@Gracefully` stays text. Names are unique in a workspace (D46), so a name typed
 * by hand becomes a mention exactly as a picked one does.
 */
export function encodeMentions(text: string, people: readonly Person[]): string {
  const byLength = [...people].sort((a, b) => b.name.length - a.name.length)
  let out = ''
  let i = 0
  while (i < text.length) {
    if (text[i] === '@') {
      const found = byLength.find((person) => {
        if (!text.startsWith(person.name, i + 1)) return false
        const next = text[i + 1 + person.name.length]
        return next === undefined || !LETTER_OR_DIGIT.test(next)
      })
      if (found) {
        out += `<@${found.id}>`
        i += 1 + found.name.length
        continue
      }
    }
    out += text[i]
    i += 1
  }
  return out
}

/**
 * Turn tokens back into `@Name` for the edit box. A token whose person the directory cannot
 * name is kept raw, so it survives a save instead of being dropped.
 */
export function decodeMentions(body: string, nameOf: (id: string) => string | undefined): string {
  return body.replace(TOKEN, (token, id: string) => {
    const name = nameOf(id.toLowerCase())
    return name === undefined ? token : `@${name}`
  })
}
