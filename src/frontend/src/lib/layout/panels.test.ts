/**
 * The rules behind the resizable panels (gh-41 Req 2, 7): each width held to its limits, both
 * fitted into the window so `<main>` keeps 320px, how far a drag or a key may go, and the
 * storage key read and written without ever throwing.
 *
 * Pure: storage is a function handed in, never the page's own. Values are literals, never the
 * module's constants, so a missing export cannot drive a test (a constant is `undefined` at red).
 */

import { describe, expect, it, vi } from 'vitest'

import {
  clampWidth,
  fitPanels,
  KEY_STEP,
  LAYOUT_KEY,
  MAIN_MIN,
  reach,
  readLayout,
  RIGHT,
  SIDEBAR,
  writeLayout,
} from './panels'

/** A storage holding one raw value under the layout key. */
function holding(raw: string | null): () => Storage {
  return () =>
    ({
      getItem: (key: string) => (key === 'collabhub.layout' ? raw : null),
      setItem: () => undefined,
    }) as unknown as Storage
}

const DEFAULTS = { sidebarWidth: 256, rightWidth: 320, sidebarHidden: false }

const fit = (overrides: Partial<Parameters<typeof fitPanels>[0]> = {}) => ({
  sidebarWidth: 384,
  rightWidth: 640,
  sidebarShown: true,
  rightShown: true,
  windowWidth: 1344,
  ...overrides,
})

describe('the limits', () => {
  it('the limits, the step and the key', () => {
    expect(SIDEBAR).toEqual({ min: 192, max: 384, default: 256 })
    expect(RIGHT).toEqual({ min: 256, max: 640, default: 320 })
    expect(MAIN_MIN).toBe(320)
    expect(KEY_STEP).toBe(16)
    expect(LAYOUT_KEY).toBe('collabhub.layout')
  })

  it('clampWidth holds each panel to its limits on both sides', () => {
    expect(clampWidth('sidebar', 191)).toBe(192)
    expect(clampWidth('sidebar', 192)).toBe(192)
    expect(clampWidth('sidebar', 300)).toBe(300)
    expect(clampWidth('sidebar', 384)).toBe(384)
    expect(clampWidth('sidebar', 385)).toBe(384)
    expect(clampWidth('right', 255)).toBe(256)
    expect(clampWidth('right', 256)).toBe(256)
    expect(clampWidth('right', 640)).toBe(640)
    expect(clampWidth('right', 641)).toBe(640)
    expect(clampWidth('sidebar', Number.NaN)).toBe(256)
    expect(clampWidth('right', Number.NaN)).toBe(320)
  })
})

describe('fitPanels', () => {
  it('leaves saved widths alone when they fit', () => {
    expect(fitPanels(fit({ windowWidth: 1344 }))).toEqual({ sidebar: 384, right: 640 })
  })

  it('gives way one pixel past the fit, right column first', () => {
    expect(fitPanels(fit({ windowWidth: 1343 }))).toEqual({ sidebar: 384, right: 639 })
  })

  it('the issue’s window: 384 and 640 in 1000px keep main at 320', () => {
    expect(fitPanels(fit({ windowWidth: 1000 }))).toEqual({ sidebar: 384, right: 296 })
  })

  it('the sidebar gives way once the right column is at its minimum', () => {
    expect(fitPanels(fit({ windowWidth: 900 }))).toEqual({ sidebar: 324, right: 256 })
  })

  it('at 768 both are at their minimums', () => {
    expect(fitPanels(fit({ windowWidth: 768 }))).toEqual({ sidebar: 192, right: 256 })
  })

  it('a hidden sidebar takes no room', () => {
    const fitted = fitPanels(fit({ windowWidth: 1000, sidebarShown: false }))

    expect(fitted.right).toBe(640)
    expect(fitted.sidebar).toBe(384)
    // The positive half: with the sidebar shown the same window does squeeze the right column.
    expect(fitPanels(fit({ windowWidth: 1000 })).right).toBe(296)
  })

  it('no right column: the sidebar fits alone', () => {
    const fitted = fitPanels(fit({ windowWidth: 768, rightShown: false, rightWidth: 320 }))

    expect(fitted.sidebar).toBe(384)
    expect(fitted.right).toBe(320)
    // The positive half: with a right column the same window squeezes the sidebar.
    expect(fitPanels(fit({ windowWidth: 768, rightWidth: 320 })).sidebar).toBe(192)
  })

  it('returns integers', () => {
    const fitted = fitPanels(fit({ windowWidth: 1000.5 }))

    expect(Number.isInteger(fitted.sidebar)).toBe(true)
    expect(Number.isInteger(fitted.right)).toBe(true)
    expect(fitted.sidebar + fitted.right + 320).toBeLessThanOrEqual(1000.5)
  })
})

describe('reach', () => {
  it('is the limits and what fits now, for each panel', () => {
    // The sidebar leaves the right column its minimum (256) and main its 320.
    expect(reach('sidebar', fit({ windowWidth: 1000 }))).toEqual({ min: 192, max: 384 })
    expect(reach('sidebar', fit({ windowWidth: 800 }))).toEqual({ min: 192, max: 224 })
    expect(reach('sidebar', fit({ windowWidth: 800, rightShown: false }))).toEqual({
      min: 192,
      max: 384,
    })
    // The right column leaves main its 320 and the sidebar as shown.
    expect(reach('right', fit({ windowWidth: 1000 }))).toEqual({ min: 256, max: 296 })
    expect(reach('right', fit({ windowWidth: 1000, sidebarShown: false }))).toEqual({
      min: 256,
      max: 640,
    })
  })
})

describe('readLayout', () => {
  it('gives the defaults when nothing is stored', () => {
    expect(readLayout(holding(null))).toEqual(DEFAULTS)
  })

  it('reads what was stored', () => {
    const stored = { sidebarWidth: 300, rightWidth: 400, sidebarHidden: true }

    expect(readLayout(holding(JSON.stringify(stored)))).toEqual(stored)
  })

  it('keeps each good field and repairs each bad one, alone', () => {
    const good = { sidebarWidth: 300, rightWidth: 400, sidebarHidden: true }

    expect(readLayout(holding(JSON.stringify({ ...good, sidebarWidth: 'wide' })))).toEqual({
      ...good,
      sidebarWidth: 256,
    })
    expect(readLayout(holding(JSON.stringify({ ...good, rightWidth: 9999 })))).toEqual({
      ...good,
      rightWidth: 640,
    })
    expect(readLayout(holding(JSON.stringify({ ...good, sidebarHidden: 'yes' })))).toEqual({
      ...good,
      sidebarHidden: false,
    })
  })

  it('falls back to defaults when storage refuses or holds junk', () => {
    const denied = () => new DOMException('denied', 'SecurityError')
    const noAccess = () => {
      throw denied()
    }
    const noRead = () =>
      ({
        getItem: () => {
          throw denied()
        },
      }) as unknown as Storage

    expect(readLayout(noAccess)).toEqual(DEFAULTS)
    expect(readLayout(noRead)).toEqual(DEFAULTS)
    expect(readLayout(holding('{not json'))).toEqual(DEFAULTS)
    expect(readLayout(holding('null'))).toEqual(DEFAULTS)
    // The positive half: the same reader does read a good value.
    expect(
      readLayout(holding('{"sidebarWidth":300,"rightWidth":400,"sidebarHidden":true}')).sidebarWidth,
    ).toBe(300)
  })
})

describe('writeLayout', () => {
  it('writes the whole layout under the key, and survives a refusal', () => {
    const setItem = vi.fn()
    const layout = { sidebarWidth: 300, rightWidth: 400, sidebarHidden: true }

    writeLayout(layout, () => ({ setItem }) as unknown as Storage)

    expect(setItem).toHaveBeenCalledTimes(1)
    expect(setItem.mock.calls[0][0]).toBe('collabhub.layout')
    expect(JSON.parse(setItem.mock.calls[0][1] as string)).toEqual(layout)

    const refusing = () => {
      throw new DOMException('denied', 'SecurityError')
    }
    expect(() => writeLayout(layout, refusing)).not.toThrow()
    expect(() => writeLayout(layout, () => ({ setItem: refusing }) as unknown as Storage)).not.toThrow()
  })
})
