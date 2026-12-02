/**
 * `<@userId>` tokens (gh-29 Req 2, decision 23): found in a body, written from `@Name`
 * on send, and turned back into `@Name` for the edit box. The server reads only
 * tokens; the boxes show names.
 */

import { describe, expect, it } from 'vitest'

import {
  decodeMentions,
  encodeMentions,
  mentionsOf,
  splitMentions,
  type Person,
} from './mentionTokens'

const GRACE = '0199a000-0000-7000-8000-00000000a001'
const GRACIE = '0199a000-0000-7000-8000-00000000a002'
const ALAN = '0199a000-0000-7000-8000-00000000a003'
const STRANGER = '0199a000-0000-7000-8000-00000000a0ff'

const people: Person[] = [
  { id: GRACE, name: 'Grace Hopper' },
  { id: GRACIE, name: 'Grace' },
  { id: ALAN, name: 'Alan Turing' },
]
const nameOf = (id: string) => people.find((p) => p.id === id)?.name

describe('mentionTokens', () => {
  it('splits a body into text and mentions', () => {
    expect(splitMentions(`hi <@${GRACE}> and <@${ALAN.toUpperCase()}>!`)).toEqual([
      { kind: 'text', text: 'hi ' },
      { kind: 'mention', userId: GRACE },
      { kind: 'text', text: ' and ' },
      // Lower-cased: an uppercase id is the same person.
      { kind: 'mention', userId: ALAN },
      { kind: 'text', text: '!' },
    ])
  })

  it('leaves a malformed token as text', () => {
    expect(splitMentions(`<@nope> <@${GRACE}`)).toEqual([{ kind: 'text', text: `<@nope> <@${GRACE}` }])
  })

  it('finds each person once', () => {
    expect(mentionsOf(`<@${GRACE}> <@${ALAN}> <@${GRACE.toUpperCase()}> <@${ALAN}>`)).toEqual([
      GRACE,
      ALAN,
    ])
  })

  it('encodes a picked name and the longest name first', () => {
    // "Grace" is a prefix of "Grace Hopper": the longer name must win, or Grace Hopper
    // becomes a mention of Grace followed by the text " Hopper".
    expect(encodeMentions('@Grace Hopper can you look?', people)).toBe(`<@${GRACE}> can you look?`)
    expect(encodeMentions('@Grace can you look?', people)).toBe(`<@${GRACIE}> can you look?`)
    expect(encodeMentions('@Alan Turing and @Grace Hopper', people)).toBe(
      `<@${ALAN}> and <@${GRACE}>`,
    )
  })

  it('leaves a name followed by a letter as text, and takes one followed by punctuation or the end', () => {
    expect(encodeMentions('@Gracefully done', people)).toBe('@Gracefully done')
    expect(encodeMentions('@Grace, hi', people)).toBe(`<@${GRACIE}>, hi`)
    expect(encodeMentions('thanks @Grace', people)).toBe(`thanks <@${GRACIE}>`)
  })

  it('leaves an @ that names nobody as text', () => {
    expect(encodeMentions('@nobody here', people)).toBe('@nobody here')
  })

  it('decodes known tokens and keeps unknown ones raw', () => {
    expect(decodeMentions(`<@${GRACE}> and <@${STRANGER}>`, nameOf)).toBe(
      `@Grace Hopper and <@${STRANGER}>`,
    )
  })

  it('round-trips a body', () => {
    const body = `<@${GRACE}> and <@${ALAN}> and <@${STRANGER}>, ok?`

    expect(encodeMentions(decodeMentions(body, nameOf), people)).toBe(body)
  })
})
