/**
 * Which people the `@` picker offers, and when it is open (gh-29 Req 1, decision 24).
 * Not search's `fold`: that keeps accents and matches whole names.
 */

import { describe, expect, it } from 'vitest'

import { activeMention, foldForPicker, matchPeople } from './pickerMatch'

const person = (name: string) => ({ id: `id-${name}`, name })
const names = (people: { name: string }[]) => people.map((p) => p.name)

describe('matchPeople', () => {
  const everyone = ['Grace Hopper', 'Alan Turing', 'Ada Lovelace'].map(person)

  it('matches the start of any word', () => {
    expect(names(matchPeople('gr', everyone))).toEqual(['Grace Hopper'])
    expect(names(matchPeople('tur', everyone))).toEqual(['Alan Turing'])
    expect(names(matchPeople('hop', everyone))).toEqual(['Grace Hopper'])
  })

  it('ignores case and accents both ways', () => {
    expect(foldForPicker('JOSÉ')).toBe('jose')
    expect(names(matchPeople('jose', [person('José Álvarez')]))).toEqual(['José Álvarez'])
    expect(names(matchPeople('JOSÉ', [person('Jose Alvarez')]))).toEqual(['Jose Alvarez'])
    expect(names(matchPeople('alv', [person('José Álvarez')]))).toEqual(['José Álvarez'])
  })

  it('does not match inside a word', () => {
    // The positive: "gra" finds Grace; the guard: "ace" is inside her name, not at a word start.
    expect(names(matchPeople('gra', everyone))).toEqual(['Grace Hopper'])
    expect(matchPeople('ace', everyone)).toEqual([])
  })

  it('matches a query with a space', () => {
    const grace = [person('Grace Hopper'), person('Grace Murray'), person('Alan Grace')]

    expect(names(matchPeople('grace h', grace))).toEqual(['Grace Hopper'])
    expect(names(matchPeople('grace', grace)).sort()).toEqual([
      'Alan Grace',
      'Grace Hopper',
      'Grace Murray',
    ])
  })

  it('caps at 8 sorted by name', () => {
    const pats = ['Pat 09', 'Pat 03', 'Pat 07', 'Pat 01', 'Pat 10', 'Pat 05', 'Pat 02', 'Pat 08', 'Pat 04', 'Pat 06'].map(person)

    expect(names(matchPeople('pat', pats))).toEqual([
      'Pat 01',
      'Pat 02',
      'Pat 03',
      'Pat 04',
      'Pat 05',
      'Pat 06',
      'Pat 07',
      'Pat 08',
    ])
    expect(names(matchPeople('pat', pats, 3))).toEqual(['Pat 01', 'Pat 02', 'Pat 03'])
  })

  it('offers everyone, sorted, for an empty query', () => {
    expect(names(matchPeople('', everyone))).toEqual(['Ada Lovelace', 'Alan Turing', 'Grace Hopper'])
  })
})

describe('activeMention', () => {
  it('opens at the start and after whitespace only', () => {
    expect(activeMention('@gr', 3)).toEqual({ start: 0, query: 'gr' })
    expect(activeMention('hi @gr', 6)).toEqual({ start: 3, query: 'gr' })
    expect(activeMention('hi\n@gr', 6)).toEqual({ start: 3, query: 'gr' })
    expect(activeMention('a@b', 3)).toBeNull()
  })

  it('reads up to the caret, not the end of the text', () => {
    expect(activeMention('@gr tail', 3)).toEqual({ start: 0, query: 'gr' })
    // A caret before the @ is not in a mention.
    expect(activeMention('hi @gr', 3)).toBeNull()
  })

  it('keeps a space in the query, and closes past a newline', () => {
    expect(activeMention('@grace h', 8)).toEqual({ start: 0, query: 'grace h' })
    expect(activeMention('@gr\nmore', 8)).toBeNull()
  })
})
