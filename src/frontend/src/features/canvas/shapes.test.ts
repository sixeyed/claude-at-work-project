/**
 * The shape operations, as pure functions over a `Y.Doc` (issue Req 3, 4, 5, 7; plan Task 3).
 *
 * No React and no Konva: the editor's callbacks call exactly these. Each operation is one
 * `doc.transact`, counted through `afterTransaction`, and the concurrent cases use two real
 * docs exchanging updates, because "Yjs's rules, not code to write" holds only if the code
 * writes the shapes the way those rules need — a move that re-set the shape's whole map
 * would resurrect a shape someone deleted.
 */

import { describe, expect, it } from 'vitest'
import * as Y from 'yjs'

import {
  boxFromDrag,
  createShape,
  deleteShape,
  layerLabel,
  layerOrder,
  MIN_DRAW,
  moveShape,
  normaliseTransform,
  PALETTE,
  readShapes,
  resizeShape,
  setFill,
  setText,
  shapesMap,
  type Shape,
} from './shapes'

const V7 = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/

function transactions(doc: Y.Doc) {
  const seen = { count: 0 }
  doc.on('afterTransaction', () => {
    seen.count += 1
  })
  return seen
}

/** Updates the doc emits: none for an operation that wrote nothing. */
function updates(doc: Y.Doc) {
  const seen = { count: 0 }
  doc.on('update', () => {
    seen.count += 1
  })
  return seen
}

/** A shape written straight into the map, as another client (or a newer one) would. */
function put(doc: Y.Doc, id: string, fields: Record<string, unknown>) {
  doc.transact(() => {
    const entry = new Y.Map<unknown>()
    for (const [key, value] of Object.entries(fields)) entry.set(key, value)
    shapesMap(doc).set(id, entry)
  })
}

const rect = (z: number, extra: Record<string, unknown> = {}) => ({
  type: 'rect',
  x: 0,
  y: 0,
  width: 10,
  height: 10,
  rotation: 0,
  fill: '#1971c2',
  stroke: '#1e1e1e',
  z,
  ...extra,
})

const BOX = { x: 10, y: 20, width: 100, height: 50 }

function raw(doc: Y.Doc, id: string) {
  return shapesMap(doc).get(id)?.toJSON()
}

/** Everything `a` holds goes to `b`, and the other way — the whole of a sync. */
function exchange(a: Y.Doc, b: Y.Doc) {
  Y.applyUpdate(b, Y.encodeStateAsUpdate(a))
  Y.applyUpdate(a, Y.encodeStateAsUpdate(b))
}

function aShape(overrides: Partial<Shape> = {}): Shape {
  return {
    id: 'shape-1',
    type: 'rect',
    x: 0,
    y: 0,
    width: 10,
    height: 10,
    rotation: 0,
    fill: '#1971c2',
    stroke: '#1e1e1e',
    z: 0,
    ...overrides,
  }
}

describe('the palette', () => {
  it('is exactly eight colours, in order', () => {
    expect(PALETTE).toEqual([
      { name: 'Ink', hex: '#1e1e1e' },
      { name: 'Grey', hex: '#868e96' },
      { name: 'Red', hex: '#e03131' },
      { name: 'Orange', hex: '#f08c00' },
      { name: 'Yellow', hex: '#fcc419' },
      { name: 'Green', hex: '#2f9e44' },
      { name: 'Blue', hex: '#1971c2' },
      { name: 'Violet', hex: '#9c36b5' },
    ])
  })
})

describe('createShape', () => {
  it('writes every schema field, with a version 7 id', () => {
    const doc = new Y.Doc()

    const id = createShape(doc, { type: 'rect', ...BOX })

    expect(id).toMatch(V7)
    expect(raw(doc, id)).toEqual({
      type: 'rect',
      ...BOX,
      rotation: 0,
      fill: '#1971c2',
      stroke: '#1e1e1e',
      z: 0,
    })
  })

  it('gives an ellipse the blue fill and a text shape the ink fill, with its text', () => {
    const doc = new Y.Doc()

    const ellipse = createShape(doc, { type: 'ellipse', ...BOX })
    const text = createShape(doc, { type: 'text', x: 5, y: 6, width: 200, height: 24, text: 'Hello' })

    expect(raw(doc, ellipse)).toMatchObject({ type: 'ellipse', fill: '#1971c2', stroke: '#1e1e1e' })
    expect(raw(doc, text)).toMatchObject({
      type: 'text',
      fill: '#1e1e1e',
      stroke: '#1e1e1e',
      text: 'Hello',
      width: 200,
      height: 24,
    })
  })

  it('is one transaction', () => {
    const doc = new Y.Doc()
    const seen = transactions(doc)

    createShape(doc, { type: 'rect', ...BOX })

    expect(seen.count).toBe(1)
  })

  it('gives z 0 in an empty doc and one above the highest after that', () => {
    const doc = new Y.Doc()

    const first = createShape(doc, { type: 'rect', ...BOX })
    const second = createShape(doc, { type: 'rect', ...BOX })

    expect(raw(doc, first)?.z).toBe(0)
    expect(raw(doc, second)?.z).toBe(1)
  })

  it('goes one above the highest z across gaps', () => {
    const doc = new Y.Doc()
    put(doc, 'a', rect(0))
    put(doc, 'b', rect(5))

    const id = createShape(doc, { type: 'rect', ...BOX })

    expect(raw(doc, id)?.z).toBe(6)
  })

  it('counts a shape of a type it does not know when choosing z', () => {
    const doc = new Y.Doc()
    put(doc, 'a', rect(2))
    put(doc, 'star', rect(9, { type: 'star' }))

    const id = createShape(doc, { type: 'rect', ...BOX })

    expect(raw(doc, id)?.z).toBe(10)
  })
})

describe('reading shapes', () => {
  it('skips a type it does not know and leaves it as it was through every operation', () => {
    const doc = new Y.Doc()
    put(doc, 'star', rect(3, { type: 'star', points: 5 }))
    const before = raw(doc, 'star')
    const mine = createShape(doc, { type: 'rect', ...BOX })

    moveShape(doc, mine, 1, 2)
    resizeShape(doc, mine, { x: 0, y: 0, width: 5, height: 5 })
    setFill(doc, mine, '#e03131')
    setText(doc, mine, 'text')
    deleteShape(doc, mine)

    expect(readShapes(doc)).toEqual([])
    expect(raw(doc, 'star')).toEqual(before)
  })

  it('returns the known shapes in paint order: z ascending', () => {
    const doc = new Y.Doc()
    put(doc, 'c', rect(2))
    put(doc, 'a', rect(0))
    put(doc, 'b', rect(1))

    expect(readShapes(doc).map((shape) => shape.id)).toEqual(['a', 'b', 'c'])
  })

  it('breaks a tie in z by id, not by insertion order', () => {
    const doc = new Y.Doc()
    put(doc, 'b', rect(1))
    put(doc, 'a', rect(1))

    expect(readShapes(doc).map((shape) => shape.id)).toEqual(['a', 'b'])
  })

  it('puts a lower z first even when its id sorts last', () => {
    const doc = new Y.Doc()
    put(doc, 'a', rect(2))
    put(doc, 'z', rect(1))

    expect(readShapes(doc).map((shape) => shape.id)).toEqual(['z', 'a'])
  })

  it('layerOrder is the exact reverse of paint order', () => {
    const doc = new Y.Doc()
    put(doc, 'b', rect(1))
    put(doc, 'a', rect(1))
    put(doc, 'c', rect(0))
    const painted = readShapes(doc)

    expect(layerOrder(painted).map((shape) => shape.id)).toEqual(
      painted.map((shape) => shape.id).reverse(),
    )
    expect(layerOrder(painted).map((shape) => shape.id)).toEqual(['b', 'a', 'c'])
  })
})

describe('layerLabel', () => {
  it('names a rectangle and an ellipse', () => {
    expect(layerLabel(aShape({ type: 'rect' }))).toBe('Rectangle')
    expect(layerLabel(aShape({ type: 'ellipse' }))).toBe('Ellipse')
  })

  it('shows a text shape’s first 30 characters, at 29, 30 and 31', () => {
    const at = (length: number) => layerLabel(aShape({ type: 'text', text: 'a'.repeat(length) }))

    expect(at(29)).toBe(`Text: ${'a'.repeat(29)}`)
    expect(at(30)).toBe(`Text: ${'a'.repeat(30)}`)
    expect(at(31)).toBe(`Text: ${'a'.repeat(30)}`)
  })

  it('counts an emoji as one character, never splitting it', () => {
    const text = `${'a'.repeat(29)}😀bbbbb`

    expect(layerLabel(aShape({ type: 'text', text }))).toBe(`Text: ${'a'.repeat(29)}😀`)
  })
})

describe('boxFromDrag', () => {
  it('normalises a drag to the up-left', () => {
    expect(boxFromDrag({ x: 110, y: 60 }, { x: 10, y: 10 })).toEqual({
      x: 10,
      y: 10,
      width: 100,
      height: 50,
    })
  })

  it('is a box from the down-right as well', () => {
    expect(boxFromDrag({ x: 10, y: 10 }, { x: 110, y: 60 })).toEqual({
      x: 10,
      y: 10,
      width: 100,
      height: 50,
    })
  })

  it('has a minimum of 2 canvas units', () => {
    expect(MIN_DRAW).toBe(2)
  })

  it('is nothing under 2 units in either dimension on its own, and a box at 2', () => {
    expect(boxFromDrag({ x: 0, y: 0 }, { x: 1.9, y: 50 })).toBeNull()
    expect(boxFromDrag({ x: 0, y: 0 }, { x: 50, y: 1.9 })).toBeNull()
    expect(boxFromDrag({ x: 0, y: 0 }, { x: 2, y: 50 })).toEqual({ x: 0, y: 0, width: 2, height: 50 })
    expect(boxFromDrag({ x: 0, y: 0 }, { x: 50, y: 2 })).toEqual({ x: 0, y: 0, width: 50, height: 2 })
  })
})

describe('normaliseTransform', () => {
  it('folds the scale into width and height', () => {
    expect(normaliseTransform({ x: 10, y: 20, width: 100, height: 50, scaleX: 2, scaleY: 0.5 })).toEqual({
      x: 10,
      y: 20,
      width: 200,
      height: 25,
    })
  })

  it('keeps a size positive when the handle is dragged past the far side', () => {
    const box = normaliseTransform({ x: 10, y: 20, width: 100, height: 50, scaleX: -2, scaleY: -0.5 })

    expect(box.width).toBe(200)
    expect(box.height).toBe(25)
  })
})

describe('the operations', () => {
  function withShape() {
    const doc = new Y.Doc()
    const id = createShape(doc, { type: 'rect', ...BOX })
    return { doc, id }
  }

  it('moveShape sets x and y on the existing map, in one transaction', () => {
    const { doc, id } = withShape()
    const entry = shapesMap(doc).get(id)
    const seen = transactions(doc)

    moveShape(doc, id, 33, 44)

    expect(seen.count).toBe(1)
    expect(shapesMap(doc).get(id)).toBe(entry)
    expect(raw(doc, id)).toMatchObject({ x: 33, y: 44, width: 100, height: 50 })
  })

  it('resizeShape writes the whole box, in one transaction', () => {
    const { doc, id } = withShape()
    const seen = transactions(doc)

    resizeShape(doc, id, { x: 1, y: 2, width: 3, height: 4 })

    expect(seen.count).toBe(1)
    expect(raw(doc, id)).toMatchObject({ x: 1, y: 2, width: 3, height: 4 })
  })

  it('setFill and setText each write one field in one transaction', () => {
    const { doc, id } = withShape()
    const seen = transactions(doc)

    setFill(doc, id, '#e03131')
    setText(doc, id, 'words')

    expect(seen.count).toBe(2)
    expect(raw(doc, id)).toMatchObject({ fill: '#e03131', text: 'words' })
  })

  it('deleteShape removes the entry, in one transaction', () => {
    const { doc, id } = withShape()
    const seen = transactions(doc)

    deleteShape(doc, id)

    expect(seen.count).toBe(1)
    expect(shapesMap(doc).has(id)).toBe(false)
  })

  it('an operation on an id that is not there writes nothing', () => {
    const { doc } = withShape()
    const emitted = updates(doc)
    const before = Y.encodeStateAsUpdate(doc)

    moveShape(doc, 'missing', 1, 1)
    resizeShape(doc, 'missing', BOX)
    setFill(doc, 'missing', '#e03131')
    setText(doc, 'missing', 'x')
    deleteShape(doc, 'missing')

    expect(emitted.count).toBe(0)
    expect(Y.encodeStateAsUpdate(doc)).toEqual(before)
    expect(shapesMap(doc).has('missing')).toBe(false)
  })
})

describe('two people at once', () => {
  function twoDocs() {
    const a = new Y.Doc()
    const b = new Y.Doc()
    const id = createShape(a, { type: 'rect', ...BOX })
    exchange(a, b)
    return { a, b, id }
  }

  it('a move concurrent with a delete ends deleted on both', () => {
    const { a, b, id } = twoDocs()

    deleteShape(a, id)
    moveShape(b, id, 500, 500)
    exchange(a, b)

    expect(shapesMap(a).has(id)).toBe(false)
    expect(shapesMap(b).has(id)).toBe(false)
  })

  it('two concurrent moves end with one value, the same on both', () => {
    const { a, b, id } = twoDocs()

    moveShape(a, id, 10, 10)
    moveShape(b, id, 20, 20)
    exchange(a, b)

    expect(raw(a, id)).toEqual(raw(b, id))
    expect([10, 20]).toContain(raw(a, id)?.x)
    expect([10, 20]).toContain(raw(a, id)?.y)
  })

  it('two concurrent text commits end with one value, the same on both', () => {
    const { a, b, id } = twoDocs()

    setText(a, id, 'from Ada')
    setText(b, id, 'from Grace')
    exchange(a, b)

    expect(raw(a, id)?.text).toBe(raw(b, id)?.text)
    expect(['from Ada', 'from Grace']).toContain(raw(a, id)?.text)
  })

  it('a move and a recolour of different fields both survive', () => {
    const { a, b, id } = twoDocs()

    moveShape(a, id, 77, 88)
    setFill(b, id, '#2f9e44')
    exchange(a, b)

    expect(raw(a, id)).toMatchObject({ x: 77, y: 88, fill: '#2f9e44' })
    expect(raw(b, id)).toEqual(raw(a, id))
  })
})
