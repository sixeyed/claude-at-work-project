/**
 * A design's address (gh-40 decision 26): `/d/<id>`, and the same with an origin in front
 * for what goes into a message or onto the clipboard. Built here and nowhere else, as
 * `messageLink.test.ts` pins for messages.
 */

import { describe, expect, it } from 'vitest'

import { absoluteDesignLink, designLink } from './designLink'

const ID = '0199a000-0000-7000-8000-0000000000d1'

describe('designLink', () => {
  it('is the design route with the id', () => {
    expect(designLink(ID)).toBe(`/d/${ID}`)
  })

  it('absolute is this window’s origin in front', () => {
    expect(absoluteDesignLink(ID)).toBe(`${window.location.origin}/d/${ID}`)
  })

  it('an explicit origin wins', () => {
    expect(absoluteDesignLink(ID, 'https://preview.example')).toBe(`https://preview.example/d/${ID}`)
  })
})
