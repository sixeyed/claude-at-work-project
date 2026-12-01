/**
 * The layers panel (issue Req 7; plan decision 23 and Task 4): every shape, frontmost first,
 * with a swatch of its fill, live as anyone edits.
 *
 * Built from a `Y.Doc`, the way the editor gives it: the panel subscribes to the doc itself,
 * so an update applied from a second doc adds a row with no prop changing. Queried by role
 * and name; the swatch is the one `aria-hidden` element in a row.
 */

import { act, screen, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import * as Y from 'yjs'

import { renderWithProviders } from '../../test/render'
import { LayersPanel } from './LayersPanel'

function put(doc: Y.Doc, id: string, fields: Record<string, unknown>) {
  doc.transact(() => {
    const entry = new Y.Map<unknown>()
    for (const [key, value] of Object.entries({
      type: 'rect',
      x: 0,
      y: 0,
      width: 10,
      height: 10,
      rotation: 0,
      fill: '#1971c2',
      stroke: '#1e1e1e',
      z: 0,
      ...fields,
    }))
      entry.set(key, value)
    doc.getMap<Y.Map<unknown>>('shapes').set(id, entry)
  })
}

function renderPanel(doc: Y.Doc, selectedId: string | null = null) {
  const onSelect = vi.fn()
  const view = renderWithProviders(<LayersPanel doc={doc} selectedId={selectedId} onSelect={onSelect} />)
  return { ...view, onSelect }
}

const panel = () => within(screen.getByRole('complementary', { name: 'Layers' }))
const rowNames = () => panel().queryAllByRole('button').map((row) => row.textContent)

describe('the layers panel', () => {
  it('is a complementary region named Layers, empty for an empty design', () => {
    renderPanel(new Y.Doc())

    expect(screen.getByRole('complementary', { name: 'Layers' })).toBeInTheDocument()
    expect(panel().queryAllByRole('button')).toEqual([])
  })

  it('lists the frontmost shape first, and for equal z the one painted last', () => {
    const doc = new Y.Doc()
    // Same z: painted by id, so `a` then `b`. Inserted `b` first, so an insertion-order
    // build lists them the other way round.
    put(doc, 'b', { type: 'ellipse', z: 1 })
    put(doc, 'a', { type: 'rect', z: 1 })
    put(doc, 'c', { type: 'text', text: 'Bottom', z: 0 })

    renderPanel(doc)

    expect(rowNames()).toEqual(['Ellipse', 'Rectangle', 'Text: Bottom'])
  })

  it('labels a text shape with its first 30 characters', () => {
    const doc = new Y.Doc()
    put(doc, 'a', { type: 'text', text: 'x'.repeat(31) })

    renderPanel(doc)

    expect(rowNames()).toEqual([`Text: ${'x'.repeat(30)}`])
  })

  it('leaves out a shape of a type it does not know', () => {
    const doc = new Y.Doc()
    put(doc, 'a', { type: 'rect', z: 0 })
    put(doc, 'star', { type: 'star', z: 5 })

    renderPanel(doc)

    expect(rowNames()).toEqual(['Rectangle'])
  })

  it('shows each row’s fill as the background of its swatch', () => {
    const doc = new Y.Doc()
    put(doc, 'a', { type: 'rect', fill: '#e03131', z: 0 })
    put(doc, 'b', { type: 'ellipse', fill: '#2f9e44', z: 1 })

    renderPanel(doc)

    const swatchOf = (name: string) =>
      panel().getByRole('button', { name }).querySelector('[aria-hidden="true"]')
    expect(swatchOf('Rectangle')).toHaveStyle({ backgroundColor: '#e03131' })
    expect(swatchOf('Ellipse')).toHaveStyle({ backgroundColor: '#2f9e44' })
  })

  it('marks the selected row pressed, and no other', () => {
    const doc = new Y.Doc()
    put(doc, 'a', { type: 'rect', z: 0 })
    put(doc, 'b', { type: 'ellipse', z: 1 })

    renderPanel(doc, 'a')

    expect(panel().getByRole('button', { name: 'Rectangle' })).toHaveAttribute('aria-pressed', 'true')
    expect(panel().getByRole('button', { name: 'Ellipse' })).not.toHaveAttribute('aria-pressed', 'true')
  })

  it('marks no row pressed with no selection', () => {
    const doc = new Y.Doc()
    put(doc, 'a', { type: 'rect' })

    renderPanel(doc, null)

    expect(panel().getByRole('button', { name: 'Rectangle' })).not.toHaveAttribute('aria-pressed', 'true')
  })

  it('selects a shape by clicking its row', async () => {
    const doc = new Y.Doc()
    put(doc, 'a', { type: 'rect', z: 0 })
    put(doc, 'b', { type: 'ellipse', z: 1 })
    const { user, onSelect } = renderPanel(doc)

    await user.click(panel().getByRole('button', { name: 'Rectangle' }))

    expect(onSelect).toHaveBeenCalledTimes(1)
    expect(onSelect).toHaveBeenCalledWith('a')
  })

  it('adds a row when an update from another doc arrives, with no prop changing', () => {
    const doc = new Y.Doc()
    put(doc, 'a', { type: 'rect', z: 0 })
    const other = new Y.Doc()
    Y.applyUpdate(other, Y.encodeStateAsUpdate(doc))
    renderPanel(doc)
    expect(rowNames()).toEqual(['Rectangle'])

    put(other, 'b', { type: 'ellipse', z: 1 })
    act(() => Y.applyUpdate(doc, Y.encodeStateAsUpdate(other)))

    expect(rowNames()).toEqual(['Ellipse', 'Rectangle'])
  })

  it('drops a row when another doc deletes its shape, and shows a recolour', () => {
    const doc = new Y.Doc()
    put(doc, 'a', { type: 'rect', z: 0 })
    put(doc, 'b', { type: 'ellipse', z: 1, fill: '#1971c2' })
    const other = new Y.Doc()
    Y.applyUpdate(other, Y.encodeStateAsUpdate(doc))
    renderPanel(doc)

    other.transact(() => {
      other.getMap('shapes').delete('a')
      ;(other.getMap('shapes').get('b') as Y.Map<unknown>).set('fill', '#9c36b5')
    })
    act(() => Y.applyUpdate(doc, Y.encodeStateAsUpdate(other)))

    expect(rowNames()).toEqual(['Ellipse'])
    expect(
      panel().getByRole('button', { name: 'Ellipse' }).querySelector('[aria-hidden="true"]'),
    ).toHaveStyle({ backgroundColor: '#9c36b5' })
  })
})
