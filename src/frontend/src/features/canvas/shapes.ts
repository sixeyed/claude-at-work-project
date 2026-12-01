/**
 * The shapes in a design, as pure functions over a `Y.Doc` (doc 06 §5.3; issue Req 3–5, 7).
 *
 * The document is `doc.getMap('shapes')`: shape id → a `Y.Map` of that shape's fields.
 * This module is the only code that reads or writes it, and it writes the way Yjs's
 * conflict rules need:
 *
 * - **Fields are set on the shape's existing `Y.Map`, never by replacing it.** A move
 *   concurrent with a delete then ends deleted on both sides; replacing the map would
 *   resurrect the shape. Two moves, or two text commits, end on one of the two values.
 * - **One `doc.transact` per operation**, so one operation is one update on the wire.
 * - **An id that is not there is a no-op that writes nothing**: Yjs would otherwise
 *   emit an empty update, and a delete from another tab may have got there first.
 * - **A shape of a type this build does not know is left alone** and counted for `z` —
 *   a newer client's shape is not painted over by accident (plan decision 24) — but
 *   never read, drawn or listed.
 *
 * No React and no Konva, so every rule here is a unit test.
 */

import * as Y from 'yjs'

import { uuidv7 } from '../../lib/uuid7'
import type { Point } from './view'

export type ShapeType = 'rect' | 'ellipse' | 'text'

export interface Box {
  x: number
  y: number
  width: number
  height: number
}

export interface Shape extends Box {
  id: string
  type: ShapeType
  rotation: number
  fill: string
  stroke: string
  text?: string
  z: number
}

/** Plan decision 26. The first is Ink, the default stroke and text fill. */
export const PALETTE: readonly { name: string; hex: string }[] = [
  { name: 'Ink', hex: '#1e1e1e' },
  { name: 'Grey', hex: '#868e96' },
  { name: 'Red', hex: '#e03131' },
  { name: 'Orange', hex: '#f08c00' },
  { name: 'Yellow', hex: '#fcc419' },
  { name: 'Green', hex: '#2f9e44' },
  { name: 'Blue', hex: '#1971c2' },
  { name: 'Violet', hex: '#9c36b5' },
]

const INK = '#1e1e1e'
const BLUE = '#1971c2'

/** A drag under this many canvas units in either dimension creates nothing. */
export const MIN_DRAW = 2

/** Characters of a text shape shown in its layer's label: code points, as `NAME_MAX` counts. */
const LABEL_CHARS = 30

const KNOWN: readonly string[] = ['rect', 'ellipse', 'text']

export function shapesMap(doc: Y.Doc): Y.Map<Y.Map<unknown>> {
  return doc.getMap<Y.Map<unknown>>('shapes')
}

/** The known shapes in paint order: `z` ascending, then id, so the order is the same everywhere. */
export function readShapes(doc: Y.Doc): Shape[] {
  const shapes: Shape[] = []
  for (const [id, entry] of shapesMap(doc)) {
    const fields = entry.toJSON() as Omit<Shape, 'id'>
    if (KNOWN.includes(fields.type)) shapes.push({ ...fields, id })
  }
  return shapes.sort((a, b) => a.z - b.z || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
}

/** The layers panel's order: the shape painted last — the frontmost — first. */
export function layerOrder(shapes: readonly Shape[]): Shape[] {
  return [...shapes].reverse()
}

export function layerLabel(shape: Shape): string {
  if (shape.type === 'rect') return 'Rectangle'
  if (shape.type === 'ellipse') return 'Ellipse'
  return `Text: ${Array.from(shape.text ?? '')
    .slice(0, LABEL_CHARS)
    .join('')}`
}

/** The box a drag from `a` to `b` draws, normalised to up-left; `null` if it is too small. */
export function boxFromDrag(a: Point, b: Point): Box | null {
  const box = {
    x: Math.min(a.x, b.x),
    y: Math.min(a.y, b.y),
    width: Math.abs(b.x - a.x),
    height: Math.abs(b.y - a.y),
  }
  return box.width < MIN_DRAW || box.height < MIN_DRAW ? null : box
}

/**
 * Konva's `Transformer` changes a node's `scaleX`/`scaleY`, not its width and height. The
 * document stores the size, so fold the scale in. A handle dragged past the far side gives
 * a negative scale; a size is never negative.
 */
export function normaliseTransform(raw: Box & { scaleX: number; scaleY: number }): Box {
  return {
    x: raw.x,
    y: raw.y,
    width: raw.width * Math.abs(raw.scaleX),
    height: raw.height * Math.abs(raw.scaleY),
  }
}

/** One above the highest `z` of every entry — unknown types included — or 0 in an empty doc. */
function nextZ(doc: Y.Doc): number {
  let highest = -1
  for (const entry of shapesMap(doc).values()) {
    const z = entry.get('z')
    if (typeof z === 'number' && z > highest) highest = z
  }
  return highest + 1
}

export function createShape(doc: Y.Doc, init: Box & { type: ShapeType; text?: string }): string {
  const id = uuidv7()
  doc.transact(() => {
    const entry = new Y.Map<unknown>()
    entry.set('type', init.type)
    entry.set('x', init.x)
    entry.set('y', init.y)
    entry.set('width', init.width)
    entry.set('height', init.height)
    entry.set('rotation', 0)
    entry.set('fill', init.type === 'text' ? INK : BLUE)
    entry.set('stroke', INK)
    entry.set('z', nextZ(doc))
    if (init.type === 'text') entry.set('text', init.text ?? '')
    shapesMap(doc).set(id, entry)
  })
  return id
}

/** Run `write` on the shape's own map in one transaction, or do nothing if it is gone. */
function edit(doc: Y.Doc, id: string, write: (entry: Y.Map<unknown>) => void): void {
  const entry = shapesMap(doc).get(id)
  if (!entry) return
  doc.transact(() => write(entry))
}

export function moveShape(doc: Y.Doc, id: string, x: number, y: number): void {
  edit(doc, id, (entry) => {
    entry.set('x', x)
    entry.set('y', y)
  })
}

export function resizeShape(doc: Y.Doc, id: string, box: Box): void {
  edit(doc, id, (entry) => {
    entry.set('x', box.x)
    entry.set('y', box.y)
    entry.set('width', box.width)
    entry.set('height', box.height)
  })
}

export function setFill(doc: Y.Doc, id: string, fill: string): void {
  edit(doc, id, (entry) => entry.set('fill', fill))
}

/** Written once per edit, never per keystroke; the last commit wins (plan decision 4). */
export function setText(doc: Y.Doc, id: string, text: string): void {
  edit(doc, id, (entry) => entry.set('text', text))
}

export function deleteShape(doc: Y.Doc, id: string): void {
  if (!shapesMap(doc).has(id)) return
  doc.transact(() => shapesMap(doc).delete(id))
}
