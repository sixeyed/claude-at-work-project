/**
 * When a click on a search or Mentions row opens the row's message (gh-40 Req 10, decisions 14, 15).
 *
 * A real DOM row: a `div` holding a `p` with a text `span` and an `a` with a `span` inside it.
 * Each case flips one thing from the plain click the first test proves opens the row.
 */

import { describe, expect, it } from 'vitest'

import { opensRow, type RowClick } from './rowClick'

function aRow() {
  const row = document.createElement('div')
  row.innerHTML = '<p><span id="words">see</span> <a href="/x"><span id="inside">link</span></a></p>'
  const find = (id: string) => row.querySelector(`#${id}`) as HTMLElement
  return {
    row,
    words: find('words'),
    anchor: row.querySelector('a') as HTMLElement,
    inside: find('inside'),
  }
}

function click(row: Element, target: EventTarget | null, overrides: Partial<RowClick> = {}): RowClick {
  return {
    target,
    currentTarget: row,
    button: 0,
    ctrlKey: false,
    metaKey: false,
    shiftKey: false,
    altKey: false,
    defaultPrevented: false,
    ...overrides,
  }
}

describe('opensRow', () => {
  it("a plain click on the row's text opens the row", () => {
    const { row, words } = aRow()

    expect(opensRow(click(row, words))).toBe(true)
    expect(opensRow(click(row, row))).toBe(true)
  })

  it('a click on an anchor, or on an element inside one, does not', () => {
    const { row, words, anchor, inside } = aRow()

    expect(opensRow(click(row, anchor))).toBe(false)
    expect(opensRow(click(row, inside))).toBe(false)
    // A sibling in the same row does: the anchor is what stops it, not the row.
    expect(opensRow(click(row, words))).toBe(true)
  })

  it.each(['ctrlKey', 'metaKey', 'shiftKey', 'altKey'] as const)('%s alone stops it', (modifier) => {
    const { row, words } = aRow()

    expect(opensRow(click(row, words, { [modifier]: true }))).toBe(false)
    expect(opensRow(click(row, words))).toBe(true)
  })

  it('a middle click and a prevented click do not', () => {
    const { row, words } = aRow()

    expect(opensRow(click(row, words, { button: 1 }))).toBe(false)
    expect(opensRow(click(row, words, { defaultPrevented: true }))).toBe(false)
    expect(opensRow(click(row, words, { button: 0, defaultPrevented: false }))).toBe(true)
  })
})
