/**
 * What a key does in the editor (issue Req 1, 2 and *Where the rules meet*: Delete during
 * editing). A pure function of the key and three facts, so the rule is proven once here
 * and the editor tests prove only that the listener asks it with the right facts.
 */

import { describe, expect, it } from 'vitest'

import { keyAction } from './keys'

const SELECTED = { drawing: false, selectedId: 'shape-1', inField: false }

describe('Delete and Backspace', () => {
  it.each(['Delete', 'Backspace'])('%s deletes the selected shape', (key) => {
    expect(keyAction(key, SELECTED)).toBe('delete')
  })

  it.each(['Delete', 'Backspace'])('%s in a text field edits the text and deletes nothing', (key) => {
    expect(keyAction(key, { ...SELECTED, inField: true })).toBeNull()
  })

  it.each(['Delete', 'Backspace'])('%s with nothing selected does nothing', (key) => {
    expect(keyAction(key, { ...SELECTED, selectedId: null })).toBeNull()
  })
})

describe('Escape', () => {
  it('cancels a shape being drawn', () => {
    expect(keyAction('Escape', { drawing: true, selectedId: null, inField: false })).toBe('cancel-draw')
  })

  it('does nothing when no shape is being drawn, even with a selection', () => {
    expect(keyAction('Escape', SELECTED)).toBeNull()
  })

  it('cancels a drawing whatever is selected', () => {
    expect(keyAction('Escape', { ...SELECTED, drawing: true })).toBe('cancel-draw')
  })
})

describe('any other key', () => {
  it.each(['a', 'Enter', 'Tab', 'ArrowLeft'])('%s does nothing', (key) => {
    expect(keyAction(key, { ...SELECTED, drawing: true })).toBeNull()
  })
})
