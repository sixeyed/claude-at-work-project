/**
 * Pan and zoom (issue Req 6; plan Task 3): a viewer's own transform, never sent.
 *
 * `screen = canvas × scale + (x, y)`. The numbers are literals on purpose: a test that
 * advanced the zoom by an imported `ZOOM_STEP` would move with a wrong constant.
 */

import { describe, expect, it } from 'vitest'

import { applyWheel, MAX_SCALE, MIN_SCALE, toCanvasPoint, ZOOM_STEP, type View } from './view'

const IDENTITY: View = { x: 0, y: 0, scale: 1 }
const OFFSET: View = { x: 30, y: -20, scale: 2 }
const POINTER = { x: 200, y: 150 }

function wheel(deltaY: number, modifiers: { ctrlKey?: boolean; metaKey?: boolean } = {}) {
  return { deltaX: 0, deltaY, ctrlKey: false, metaKey: false, pointer: POINTER, ...modifiers }
}

describe('the limits', () => {
  it('are 25% to 400% in steps of 1.1', () => {
    expect(MIN_SCALE).toBe(0.25)
    expect(MAX_SCALE).toBe(4)
    expect(ZOOM_STEP).toBe(1.1)
  })
})

describe('panning', () => {
  it('subtracts both deltas and leaves the scale alone', () => {
    const next = applyWheel(IDENTITY, { ...wheel(20), deltaX: 10 })

    expect(next).toEqual({ x: -10, y: -20, scale: 1 })
  })

  it('pans from where the view already is', () => {
    expect(applyWheel(OFFSET, { ...wheel(-5), deltaX: -7 })).toEqual({ x: 37, y: -15, scale: 2 })
  })
})

describe('zooming', () => {
  it.each([
    ['ctrl', { ctrlKey: true }],
    ['meta', { metaKey: true }],
  ])('%s with the wheel zooms in on a scroll up and out on a scroll down', (_, modifiers) => {
    const zoomedIn = applyWheel(OFFSET, wheel(-100, modifiers))
    const zoomedOut = applyWheel(OFFSET, wheel(100, modifiers))

    expect(zoomedIn.scale).toBeCloseTo(2 * 1.1, 10)
    expect(zoomedOut.scale).toBeCloseTo(2 / 1.1, 10)
  })

  it('does not zoom without ctrl or meta', () => {
    expect(applyWheel(OFFSET, wheel(-100)).scale).toBe(2)
  })

  it.each([
    ['in', -100, { ...OFFSET }],
    ['out', 100, { ...OFFSET }],
  ])('keeps the canvas point under the pointer fixed when zooming %s', (_, deltaY, view) => {
    const before = toCanvasPoint(view, POINTER)

    const after = toCanvasPoint(applyWheel(view, wheel(deltaY, { ctrlKey: true })), POINTER)

    expect(after.x).toBeCloseTo(before.x, 8)
    expect(after.y).toBeCloseTo(before.y, 8)
  })

  it('holds at 25% against further zooming out, and zooms in from it', () => {
    const atMin: View = { x: 0, y: 0, scale: 0.25 }

    expect(applyWheel(atMin, wheel(100, { ctrlKey: true })).scale).toBe(0.25)
    expect(applyWheel(atMin, wheel(-100, { ctrlKey: true })).scale).toBeCloseTo(0.275, 10)
  })

  it('clamps rather than overshooting 25%', () => {
    const near: View = { x: 0, y: 0, scale: 0.26 }

    expect(applyWheel(near, wheel(100, { ctrlKey: true })).scale).toBe(0.25)
  })

  it('holds at 400% against further zooming in, and zooms out from it', () => {
    const atMax: View = { x: 0, y: 0, scale: 4 }

    expect(applyWheel(atMax, wheel(-100, { ctrlKey: true })).scale).toBe(4)
    expect(applyWheel(atMax, wheel(100, { ctrlKey: true })).scale).toBeCloseTo(4 / 1.1, 10)
  })

  it('clamps rather than overshooting 400%', () => {
    const near: View = { x: 0, y: 0, scale: 3.9 }

    expect(applyWheel(near, wheel(-100, { ctrlKey: true })).scale).toBe(4)
  })

  it('keeps the pointer’s canvas point fixed at a clamp too', () => {
    const near: View = { x: 30, y: -20, scale: 3.9 }
    const before = toCanvasPoint(near, POINTER)

    const after = toCanvasPoint(applyWheel(near, wheel(-100, { ctrlKey: true })), POINTER)

    expect(after.x).toBeCloseTo(before.x, 8)
    expect(after.y).toBeCloseTo(before.y, 8)
  })
})

describe('toCanvasPoint', () => {
  it('inverts the transform at a scale other than 1 and an offset other than 0', () => {
    expect(toCanvasPoint(OFFSET, { x: 230, y: 80 })).toEqual({ x: 100, y: 50 })
  })

  it('is the identity for the identity view', () => {
    expect(toCanvasPoint(IDENTITY, { x: 7, y: 9 })).toEqual({ x: 7, y: 9 })
  })
})
