/**
 * Which people the `@` picker offers, and when it is open (gh-29 Req 1, decision 24).
 *
 * **Not search's `fold`**, which keeps accents and matches whole names: here `jose` finds
 * `José`, and `alv` finds `Álvarez`, because the person typing is not going to type an accent.
 */

import type { Person } from './mentionTokens'

/** The most options the list shows. */
export const MAX_OPTIONS = 8

/** NFD, combining marks dropped, lower-cased. */
export function foldForPicker(text: string): string {
  return text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
}

/**
 * People whose name has a word starting with the query — `gr` and `hop` find Grace Hopper,
 * `ace` does not — sorted by name, at most `limit`. A query may hold a space (`grace h`).
 */
export function matchPeople(
  query: string,
  people: readonly Person[],
  limit: number = MAX_OPTIONS,
): Person[] {
  const wanted = foldForPicker(query)
  return people
    .filter((person) => {
      const name = foldForPicker(person.name)
      for (let i = 0; i < name.length; i++) {
        const atWordStart = i === 0 || /\s/.test(name[i - 1])
        if (atWordStart && name.startsWith(wanted, i)) return true
      }
      return wanted === ''
    })
    .sort((a, b) => a.name.localeCompare(b.name))
    .slice(0, limit)
}

/**
 * The `@` the caret is in, if any: where it starts and what has been typed after it.
 *
 * It opens for an `@` at the start or after whitespace (so `a@b` is not one), reads up to
 * the caret and not to the end of the text, keeps spaces in the query, and closes past a
 * newline.
 */
export function activeMention(
  text: string,
  caret: number,
): { start: number; query: string } | null {
  const before = text.slice(0, caret)
  const start = before.lastIndexOf('@')
  if (start === -1) return null
  if (start > 0 && !/\s/.test(before[start - 1])) return null

  const query = before.slice(start + 1)
  if (query.includes('\n') || /^\s/.test(query)) return null
  return { start, query }
}
