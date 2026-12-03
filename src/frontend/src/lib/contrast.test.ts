/**
 * WCAG 2.x contrast and the text colour that goes on a presence colour (gh-31 decision 21).
 */

import { describe, expect, it } from 'vitest'

import { contrastRatio, textOn } from './contrast'

describe('contrastRatio', () => {
  it('is 21 for black on white and 1 for a colour on itself', () => {
    expect(contrastRatio('#000000', '#ffffff')).toBeCloseTo(21, 5)
    expect(contrastRatio('#c8f25a', '#c8f25a')).toBeCloseTo(1, 5)
  })

  it('is the same either way round', () => {
    expect(contrastRatio('#5b2ee5', '#fff7e8')).toBeCloseTo(contrastRatio('#fff7e8', '#5b2ee5'), 10)
  })

  it('puts #767676 on white just over 4.5', () => {
    // The linearisation threshold, not a rounded shortcut: 4.542…
    expect(contrastRatio('#767676', '#ffffff')).toBeCloseTo(4.54, 2)
  })

  it('reads upper and lower case alike', () => {
    expect(contrastRatio('#C8F25A', '#121212')).toBeCloseTo(contrastRatio('#c8f25a', '#121212'), 10)
  })
})

describe('textOn', () => {
  it('picks ink on amber and white on blue', () => {
    // One of each, so neither constant answer passes.
    expect(textOn('#f59f00')).toBe('#121212')
    expect(textOn('#3b5bdb')).toBe('#ffffff')
  })
})
