/**
 * The editor for a read-only viewer (gh-50 Req 7, 11; plan decisions 20, 29): no tools, no
 * fill, a stage that does not drag, and no edit — a move, a delete — changes the doc or reaches
 * the socket. It still shows the design and still selects, to read.
 *
 * Konva is the stub of `test/canvasStage.tsx`, as in `DesignEditor.test.tsx`. A shape arrives
 * the way a member's does, as an `update` the fake socket relays; writes are counted on what the
 * fake canvas socket was asked to send, after a real wait longer than the 50 ms send window.
 */

import { act, fireEvent, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import * as Y from 'yjs'

import { ReadOnlyContext } from '../../lib/auth/readOnly'
import { stageProps } from '../../test/canvasStage'
import { renderWithProviders } from '../../test/render'
import { latestCanvasSocket } from '../../test/socket'
import { DesignEditor } from './DesignEditor'

const ID = '0199a000-0000-7000-8000-0000000000d1'
const JOINED = { ok: true, data: { role: 'editor' } }
const SHAPE = 'shape-one'

const settle = (ms = 150) => act(() => new Promise<void>((resolve) => setTimeout(resolve, ms)))

/** The relayed update that gives a doc one rectangle at (10, 10). */
function aRectangle(): Uint8Array {
  const server = new Y.Doc()
  const entry = new Y.Map<unknown>()
  const shapes = server.getMap<Y.Map<unknown>>('shapes')
  shapes.set(SHAPE, entry)
  entry.set('type', 'rect')
  entry.set('x', 10)
  entry.set('y', 10)
  entry.set('width', 100)
  entry.set('height', 50)
  entry.set('rotation', 0)
  entry.set('fill', '#1971c2')
  entry.set('stroke', '#1e1e1e')
  entry.set('z', 0)
  return Y.encodeStateAsUpdate(server)
}

/** Mount the editor, join, and take the rectangle the server holds. */
async function open(readOnly: boolean) {
  const view = renderWithProviders(
    <ReadOnlyContext.Provider value={readOnly}>
      <DesignEditor accessToken="token" documentId={ID} enabled />
    </ReadOnlyContext.Provider>,
  )
  const socket = latestCanvasSocket()
  socket.onEmit('join_document', () => JOINED)
  socket.onEmit('sync_step1', () => ({ ok: true }))
  socket.onEmit('sync_update', () => ({ ok: true }))
  act(() => socket.serverConnect())
  act(() => socket.serverEmit('sync_step1', Y.encodeStateVector(new Y.Doc())))
  await settle()
  act(() => socket.serverEmit('update', aRectangle()))
  expect(stageProps().shapes).toHaveLength(1)
  const sent = () => socket.emitted.filter((e) => e.event === 'sync_update')
  return { ...view, socket, sent }
}

describe('the editor for someone who may write', () => {
  it('has its tools and fill, moves a shape and sends the change', async () => {
    const { sent } = await open(false)

    expect(screen.getByRole('toolbar', { name: 'Tools' })).toBeInTheDocument()
    expect(stageProps().readOnly).toBe(false)
    act(() => stageProps().onSelect(SHAPE))
    expect(screen.getByRole('group', { name: 'Fill' })).toBeInTheDocument()
    act(() => stageProps().onMove(SHAPE, 50, 60))
    await settle()

    expect(stageProps().shapes[0]).toMatchObject({ x: 50, y: 60 })
    expect(sent()).toHaveLength(1)
  })
})

describe('the editor for a read-only viewer', () => {
  it('has no tools and no fill, and the stage is told it is read only', async () => {
    await open(true)

    expect(stageProps().readOnly).toBe(true)
    expect(screen.queryByRole('toolbar', { name: 'Tools' })).not.toBeInTheDocument()
    // Selecting to read is allowed — the layers panel lists the shape, and it can be chosen —
    // but a selected shape offers no colours.
    expect(
      within(screen.getByRole('complementary', { name: 'Layers' })).getByRole('button', {
        name: 'Rectangle',
      }),
    ).toBeInTheDocument()
    act(() => stageProps().onSelect(SHAPE))
    expect(stageProps().selectedId).toBe(SHAPE)
    expect(screen.queryByRole('group', { name: 'Fill' })).not.toBeInTheDocument()
  })

  it('a move changes no shape and sends nothing', async () => {
    const { sent } = await open(true)

    act(() => stageProps().onMove(SHAPE, 50, 60))
    act(() =>
      stageProps().onTransformEnd(SHAPE, { x: 0, y: 0, width: 10, height: 10, scaleX: 2, scaleY: 2 }),
    )
    await settle()

    expect(stageProps().shapes).toHaveLength(1)
    expect(stageProps().shapes[0]).toMatchObject({ x: 10, y: 10, width: 100, height: 50 })
    expect(sent()).toHaveLength(0)
  })

  it('drawing and placing text create nothing', async () => {
    const { sent } = await open(true)

    act(() => stageProps().onDrawStart({ x: 10, y: 10 }))
    act(() => stageProps().onDrawMove({ x: 110, y: 60 }))
    act(() => stageProps().onDrawEnd())
    act(() => stageProps().onPlaceText({ x: 30, y: 40 }))
    await settle()

    expect(stageProps().shapes).toHaveLength(1)
    expect(screen.queryByRole('textbox', { name: 'Text' })).not.toBeInTheDocument()
    expect(sent()).toHaveLength(0)
  })

  it('Delete does nothing to a selected shape', async () => {
    const { sent } = await open(true)
    act(() => stageProps().onSelect(SHAPE))
    ;(document.activeElement as HTMLElement | null)?.blur()

    fireEvent.keyDown(document.body, { key: 'Delete' })
    await settle()

    expect(stageProps().shapes).toHaveLength(1)
    expect(sent()).toHaveLength(0)
  })

  it('for contrast, Delete removes the shape for someone who may write', async () => {
    const { sent } = await open(false)
    act(() => stageProps().onSelect(SHAPE))
    ;(document.activeElement as HTMLElement | null)?.blur()

    fireEvent.keyDown(document.body, { key: 'Delete' })
    await settle()

    expect(stageProps().shapes).toHaveLength(0)
    expect(sent()).toHaveLength(1)
  })
})
