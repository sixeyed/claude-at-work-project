/**
 * The editor (issue Req 1–4, 6, 7, 11, 12, 14; plan decisions 20–22, 27, 31 and Task 4).
 *
 * Konva is not here: `CanvasStage` is the stub of `test/canvasStage.tsx`, which records the
 * props the editor gives it, and a test plays Konva by calling `stageProps().onDrawEnd()`
 * and the rest. The document is read through those props (`stageProps().shapes`) and the
 * layers panel; writes are counted on `Y.Doc.prototype.transact`, which every shape
 * operation goes through. Queried by role and name; no `data-testid`.
 *
 * **Keys go where a browser sends them** (decision 31). After a click on Konva's `<div>`
 * focus stays on `body`, so those tests blur whatever the test clicked and assert
 * `document.activeElement === document.body` before firing a key at it. A listener on the
 * editor's root never hears an event fired at `body`.
 */

import { act, fireEvent, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as Y from 'yjs'

import { renderWithProviders } from '../../test/render'
import { stageProps } from '../../test/canvasStage'
import { latestCanvasSocket, type FakeSocket } from '../../test/socket'
import { DesignEditor } from './DesignEditor'

const ID = '0199a000-0000-7000-8000-0000000000d1'
const JOINED = { ok: true, data: { role: 'owner' } }
const TOO_LARGE = { ok: false, problem: { status: 413, detail: 'That change is too large.' } }
const OFFLINE = 'Offline — changes will sync'
const NOTICE = 'That change was too large and was undone'
const PALETTE = ['Ink', 'Grey', 'Red', 'Orange', 'Yellow', 'Green', 'Blue', 'Violet']

let transact: ReturnType<typeof vi.spyOn>

beforeEach(() => {
  transact = vi.spyOn(Y.Doc.prototype, 'transact')
})

afterEach(() => {
  vi.restoreAllMocks()
})

function renderEditor(ui = <DesignEditor accessToken="token" documentId={ID} enabled />) {
  return renderWithProviders(ui)
}

type User = ReturnType<typeof renderWithProviders>['user']

const toolbar = () => within(screen.getByRole('toolbar', { name: 'Tools' }))
const layers = () => within(screen.getByRole('complementary', { name: 'Layers' }))
const fillGroup = () => screen.queryByRole('group', { name: 'Fill' })
const shapes = () => stageProps().shapes
const writes = () => transact.mock.calls.length
const settle = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 10)))

function focusBody() {
  ;(document.activeElement as HTMLElement | null)?.blur()
  expect(document.activeElement).toBe(document.body)
}

/** Connect the editor's socket and answer its join, so a leaked send would be seen. */
async function connectAndJoin(updateAck: () => unknown = () => ({ ok: true })) {
  const socket = latestCanvasSocket()
  socket.onEmit('join_document', () => JOINED)
  socket.onEmit('sync_step1', () => ({ ok: true }))
  socket.onEmit('sync_update', updateAck)
  act(() => socket.serverConnect())
  act(() => socket.serverEmit('sync_step1', Y.encodeStateVector(new Y.Doc())))
  await settle()
  return socket
}

const sentUpdates = (socket: FakeSocket) => socket.emitted.filter((e) => e.event === 'sync_update')

async function draw(user: User, tool: 'Rectangle' | 'Ellipse', from = { x: 10, y: 10 }, to = { x: 110, y: 60 }) {
  await user.click(toolbar().getByRole('button', { name: tool }))
  act(() => stageProps().onDrawStart(from))
  act(() => stageProps().onDrawMove(to))
  act(() => stageProps().onDrawEnd())
}

/** Place a text shape and commit it with Enter. */
async function placeText(user: User, text: string, at = { x: 30, y: 40 }) {
  await user.click(toolbar().getByRole('button', { name: 'Text' }))
  act(() => stageProps().onPlaceText(at))
  await user.keyboard(text)
  await user.keyboard('{Enter}')
}

describe('the editor’s furniture', () => {
  it('has the four tools, with Select pressed to begin with', () => {
    renderEditor()

    const tools = toolbar()
    for (const name of ['Select', 'Rectangle', 'Ellipse', 'Text'])
      expect(tools.getByRole('button', { name })).toBeInTheDocument()
    expect(tools.getByRole('button', { name: 'Select' })).toHaveAttribute('aria-pressed', 'true')
    expect(tools.getByRole('button', { name: 'Rectangle' })).toHaveAttribute('aria-pressed', 'false')
  })

  it('presses the tool that was chosen, and only that one', async () => {
    const { user } = renderEditor()

    await user.click(toolbar().getByRole('button', { name: 'Ellipse' }))

    expect(toolbar().getByRole('button', { name: 'Ellipse' })).toHaveAttribute('aria-pressed', 'true')
    expect(toolbar().getByRole('button', { name: 'Select' })).toHaveAttribute('aria-pressed', 'false')
  })

  it('every tool and swatch is a 44px target, and the swatches wrap (gh-31 Req 8, 12)', async () => {
    const { user } = renderEditor()
    await draw(user, 'Rectangle')
    act(() => stageProps().onSelect(shapes()[0].id))

    for (const name of ['Select', 'Rectangle', 'Ellipse', 'Text']) {
      expect(toolbar().getByRole('button', { name })).toHaveClass('min-h-11')
    }
    const group = screen.getByRole('group', { name: 'Fill' })
    const swatches = within(group).getAllByRole('button')
    expect(swatches).toHaveLength(8)
    for (const swatch of swatches) expect(swatch).toHaveClass('size-11')
    expect(group).toHaveClass('flex-wrap')
  })

  it('pressed is lime, never an outline (gh-31 decision 29)', async () => {
    const { user } = renderEditor()
    await draw(user, 'Rectangle')
    act(() => stageProps().onSelect(shapes()[0].id))

    for (const name of ['Select', 'Rectangle', 'Ellipse', 'Text']) {
      const tool = toolbar().getByRole('button', { name })
      expect(tool).toHaveClass('aria-pressed:bg-you', 'aria-pressed:text-you-ink')
      expect(tool.className).not.toMatch(/outline|ring-/)
    }
    const group = within(screen.getByRole('group', { name: 'Fill' }))
    for (const swatch of group.getAllByRole('button')) {
      expect(swatch).toHaveClass('aria-pressed:shadow-pop-sm')
      expect(swatch.className).not.toMatch(/outline|ring-/)
    }
    // The swatch's colour is content: the pressed one is the shape's own fill, unchanged.
    const pressed = group.getAllByRole('button').filter((b) => b.getAttribute('aria-pressed') === 'true')
    expect(pressed).toHaveLength(1)
    expect(pressed[0]).toHaveStyle({ backgroundColor: shapes()[0].fill })
  })

  it('has an empty layers panel and no fill palette for an empty design', () => {
    renderEditor()

    expect(layers().queryAllByRole('button')).toEqual([])
    expect(fillGroup()).not.toBeInTheDocument()
    expect(shapes()).toEqual([])
  })
})

describe.each([
  ['Rectangle', 'rect'],
  ['Ellipse', 'ellipse'],
] as const)('drawing a %s', (tool, type) => {
  it('shows a draft while dragging and writes one shape on release, in one transaction', async () => {
    const { user } = renderEditor()
    await user.click(toolbar().getByRole('button', { name: tool }))
    const before = writes()

    act(() => stageProps().onDrawStart({ x: 10, y: 10 }))
    act(() => stageProps().onDrawMove({ x: 110, y: 60 }))
    expect(stageProps().draft).toMatchObject({ type, x: 10, y: 10, width: 100, height: 50 })
    // Req 3: the draft is a gesture, not document content.
    expect(shapes()).toEqual([])
    expect(writes()).toBe(before)

    act(() => stageProps().onDrawEnd())

    expect(shapes()).toHaveLength(1)
    expect(shapes()[0]).toMatchObject({ type, x: 10, y: 10, width: 100, height: 50 })
    expect(writes()).toBe(before + 1)
    expect(stageProps().draft).toBeNull()
    expect(layers().getByRole('button', { name: tool })).toBeInTheDocument()
  })

  it('writes nothing when Escape comes between the move and the release', async () => {
    const { user } = renderEditor()
    await user.click(toolbar().getByRole('button', { name: tool }))
    const before = writes()
    act(() => stageProps().onDrawStart({ x: 10, y: 10 }))
    act(() => stageProps().onDrawMove({ x: 110, y: 60 }))
    expect(stageProps().draft).not.toBeNull()
    focusBody()

    fireEvent.keyDown(document.activeElement!, { key: 'Escape' })

    expect(stageProps().draft).toBeNull()
    act(() => stageProps().onDrawEnd())
    expect(shapes()).toEqual([])
    expect(writes()).toBe(before)
  })

  it.each([
    ['1.9 wide', { x: 11.9, y: 60 }],
    ['1.9 tall', { x: 110, y: 11.9 }],
  ])('writes nothing for a drag %s', async (_, to) => {
    const { user } = renderEditor()
    await user.click(toolbar().getByRole('button', { name: tool }))
    const before = writes()

    act(() => stageProps().onDrawStart({ x: 10, y: 10 }))
    act(() => stageProps().onDrawMove(to))
    act(() => stageProps().onDrawEnd())

    expect(shapes()).toEqual([])
    expect(writes()).toBe(before)
  })
})

describe('placing text', () => {
  it('opens a focused text box on a click, writes nothing while typing, and one shape on Enter', async () => {
    const { user } = renderEditor()
    await user.click(toolbar().getByRole('button', { name: 'Text' }))
    const before = writes()

    act(() => stageProps().onPlaceText({ x: 30, y: 40 }))
    const box = screen.getByRole('textbox', { name: 'Text' })
    expect(box).toHaveFocus()
    await user.keyboard('Hello')
    expect(box).toHaveValue('Hello')
    expect(writes()).toBe(before)
    expect(shapes()).toEqual([])

    await user.keyboard('{Enter}')

    expect(writes()).toBe(before + 1)
    expect(shapes()).toHaveLength(1)
    expect(shapes()[0]).toMatchObject({ type: 'text', text: 'Hello', x: 30, y: 40, width: 200, height: 24 })
    expect(screen.queryByRole('textbox', { name: 'Text' })).not.toBeInTheDocument()
    expect(layers().getByRole('button', { name: 'Text: Hello' })).toBeInTheDocument()
  })

  it('commits on blur as well', async () => {
    const { user } = renderEditor()
    await user.click(toolbar().getByRole('button', { name: 'Text' }))
    act(() => stageProps().onPlaceText({ x: 5, y: 6 }))
    await user.keyboard('Blurred')

    act(() => screen.getByRole('textbox', { name: 'Text' }).blur())

    expect(shapes()).toHaveLength(1)
    expect(shapes()[0]).toMatchObject({ type: 'text', text: 'Blurred' })
    expect(screen.queryByRole('textbox', { name: 'Text' })).not.toBeInTheDocument()
  })

  it('writes nothing on Escape', async () => {
    const { user } = renderEditor()
    await user.click(toolbar().getByRole('button', { name: 'Text' }))
    act(() => stageProps().onPlaceText({ x: 5, y: 6 }))
    await user.keyboard('Never mind')
    const before = writes()

    await user.keyboard('{Escape}')

    expect(screen.queryByRole('textbox', { name: 'Text' })).not.toBeInTheDocument()
    expect(shapes()).toEqual([])
    expect(writes()).toBe(before)
  })

  it('creates nothing when the text is empty', async () => {
    const { user } = renderEditor()
    await user.click(toolbar().getByRole('button', { name: 'Text' }))
    act(() => stageProps().onPlaceText({ x: 5, y: 6 }))
    const before = writes()

    await user.keyboard('{Enter}')

    expect(shapes()).toEqual([])
    expect(writes()).toBe(before)
  })

  it('edits an existing text in place: the box holds its text, and Enter writes it once', async () => {
    const { user } = renderEditor()
    await placeText(user, 'Hello')
    const id = shapes()[0].id
    const before = writes()

    act(() => stageProps().onEditText(id))
    expect(stageProps().editingId).toBe(id)
    const box = screen.getByRole('textbox', { name: 'Text' })
    expect(box).toHaveValue('Hello')
    await user.keyboard(' world')
    expect(writes()).toBe(before)
    await user.keyboard('{Enter}')

    expect(writes()).toBe(before + 1)
    expect(shapes()).toHaveLength(1)
    expect(shapes()[0].text).toBe('Hello world')
    expect(stageProps().editingId).toBeNull()
  })

  it('keeps the shape, with an empty string, when an existing text is edited to nothing', async () => {
    const { user } = renderEditor()
    await placeText(user, 'Hello')
    const id = shapes()[0].id

    act(() => stageProps().onEditText(id))
    await user.clear(screen.getByRole('textbox', { name: 'Text' }))
    await user.keyboard('{Enter}')

    expect(shapes()).toHaveLength(1)
    expect(shapes()[0].text).toBe('')
  })
})

describe('selecting and recolouring', () => {
  it('shows eight colours for a selection made on the canvas, and Red recolours the shape and its row', async () => {
    const { user } = renderEditor()
    await draw(user, 'Rectangle')
    const id = shapes()[0].id
    expect(fillGroup()).not.toBeInTheDocument()

    act(() => stageProps().onSelect(id))

    const group = within(screen.getByRole('group', { name: 'Fill' }))
    expect(group.getAllByRole('button')).toHaveLength(8)
    for (const name of PALETTE) expect(group.getByRole('button', { name })).toBeInTheDocument()
    expect(stageProps().selectedId).toBe(id)
    await user.click(group.getByRole('button', { name: 'Red' }))

    expect(shapes()[0].fill).toBe('#e03131')
    expect(
      layers().getByRole('button', { name: 'Rectangle' }).querySelector('[aria-hidden="true"]'),
    ).toHaveStyle({ backgroundColor: '#e03131' })
  })

  it('selects from a layers row too', async () => {
    const { user } = renderEditor()
    await draw(user, 'Ellipse')

    await user.click(layers().getByRole('button', { name: 'Ellipse' }))

    expect(stageProps().selectedId).toBe(shapes()[0].id)
    expect(screen.getByRole('group', { name: 'Fill' })).toBeInTheDocument()
    expect(layers().getByRole('button', { name: 'Ellipse' })).toHaveAttribute('aria-pressed', 'true')
  })

  it('hides the palette when the selection is cleared', async () => {
    const { user } = renderEditor()
    await draw(user, 'Rectangle')
    act(() => stageProps().onSelect(shapes()[0].id))
    expect(fillGroup()).toBeInTheDocument()

    act(() => stageProps().onSelect(null))

    expect(fillGroup()).not.toBeInTheDocument()
    expect(stageProps().selectedId).toBeNull()
  })

  it('moves a shape: every drag move writes its x and y', async () => {
    const { user } = renderEditor()
    await draw(user, 'Rectangle')
    const id = shapes()[0].id

    act(() => stageProps().onMove(id, 77, 88))

    expect(shapes()[0]).toMatchObject({ x: 77, y: 88, width: 100, height: 50 })
  })

  it('resizes with the scale normalised into width and height', async () => {
    const { user } = renderEditor()
    await draw(user, 'Rectangle')
    const id = shapes()[0].id

    act(() =>
      stageProps().onTransformEnd(id, { x: 10, y: 10, width: 100, height: 50, scaleX: 2, scaleY: 0.5 }),
    )

    expect(shapes()[0]).toMatchObject({ width: 200, height: 25 })
  })
})

describe('keys', () => {
  it.each(['Delete', 'Backspace'])('%s from the page removes the selected shape', async (key) => {
    const { user } = renderEditor()
    await draw(user, 'Rectangle')
    act(() => stageProps().onSelect(shapes()[0].id))
    focusBody()

    fireEvent.keyDown(document.activeElement!, { key })

    expect(shapes()).toEqual([])
    expect(layers().queryAllByRole('button')).toEqual([])
    expect(fillGroup()).not.toBeInTheDocument()
  })

  it('Delete with nothing selected removes nothing', async () => {
    const { user } = renderEditor()
    await draw(user, 'Rectangle')
    focusBody()
    const before = writes()

    fireEvent.keyDown(document.activeElement!, { key: 'Delete' })

    expect(shapes()).toHaveLength(1)
    expect(writes()).toBe(before)
  })

  it('Backspace in the text box edits the text and the shape stays', async () => {
    const { user } = renderEditor()
    await placeText(user, 'Hello')
    const id = shapes()[0].id
    act(() => stageProps().onSelect(id))

    act(() => stageProps().onEditText(id))
    await user.keyboard('{Backspace}')

    expect(screen.getByRole('textbox', { name: 'Text' })).toHaveValue('Hell')
    expect(shapes()).toHaveLength(1)
    await user.keyboard('{Enter}')
    expect(shapes()[0].text).toBe('Hell')
    expect(shapes()).toHaveLength(1)
  })

  it('Backspace in an input outside the editor leaves the shape, and Delete from the page then removes it', async () => {
    const { user } = renderEditor(
      <>
        <input aria-label="Outside" />
        <DesignEditor accessToken="token" documentId={ID} enabled />
      </>,
    )
    await draw(user, 'Rectangle')
    act(() => stageProps().onSelect(shapes()[0].id))
    const outside = screen.getByRole('textbox', { name: 'Outside' })
    await user.click(outside)
    expect(outside).toHaveFocus()

    await user.keyboard('{Backspace}')
    expect(shapes()).toHaveLength(1)

    focusBody()
    fireEvent.keyDown(document.activeElement!, { key: 'Delete' })
    expect(shapes()).toEqual([])
  })

  it('stops listening when the editor unmounts', async () => {
    const { user, unmount } = renderEditor()
    await draw(user, 'Rectangle')
    act(() => stageProps().onSelect(shapes()[0].id))
    const listeners = vi.spyOn(document, 'removeEventListener')

    unmount()

    expect(listeners.mock.calls.some(([type]) => type === 'keydown')).toBe(true)
  })
})

describe('the view', () => {
  it('a wheel changes the stage’s view and emits and writes nothing', async () => {
    renderEditor()
    const socket = await connectAndJoin()
    const before = stageProps().view
    const writesBefore = writes()

    act(() =>
      stageProps().onWheel({
        deltaX: 0,
        deltaY: 50,
        ctrlKey: false,
        metaKey: false,
        pointer: { x: 0, y: 0 },
      }),
    )

    expect(stageProps().view.y).toBe(before.y - 50)
    // The anchor above: the view moved, so a send caused by it would have gone by now.
    await act(() => new Promise<void>((resolve) => setTimeout(resolve, 100)))
    expect(sentUpdates(socket)).toEqual([])
    expect(writes()).toBe(writesBefore)
  })
})

describe('shapes of a type the editor does not know', () => {
  it('reach neither the stage nor the panel', async () => {
    renderEditor()
    const socket = await connectAndJoin()
    const remote = new Y.Doc()
    remote.transact(() => {
      for (const [id, type, z] of [
        ['a', 'rect', 0],
        ['star', 'star', 1],
      ] as const) {
        const entry = new Y.Map<unknown>()
        for (const [key, value] of Object.entries({
          type,
          x: 0,
          y: 0,
          width: 10,
          height: 10,
          rotation: 0,
          fill: '#1971c2',
          stroke: '#1e1e1e',
          z,
        }))
          entry.set(key, value)
        remote.getMap<Y.Map<unknown>>('shapes').set(id, entry)
      }
    })

    act(() => socket.serverEmit('update', Y.encodeStateAsUpdate(remote)))

    // The rectangle is the anchor: the update landed, and the star is not with it.
    expect(shapes().map((s) => s.id)).toEqual(['a'])
    expect(layers().getAllByRole('button').map((b) => b.textContent)).toEqual(['Rectangle'])
  })
})

describe('the connection', () => {
  it('shows the offline banner when the socket drops, and not while first connecting or once connected', async () => {
    renderEditor()
    const socket = latestCanvasSocket()
    expect(screen.queryByText(OFFLINE)).not.toBeInTheDocument()

    await connectAndJoin()
    expect(screen.queryByText(OFFLINE)).not.toBeInTheDocument()

    act(() => socket.serverDisconnect())
    expect(screen.getByText(OFFLINE)).toBeInTheDocument()

    await connectAndJoin()
    expect(screen.queryByText(OFFLINE)).not.toBeInTheDocument()
  })

  it('reports status and the joined design on the status element', async () => {
    renderEditor()
    const status = () => screen.getByRole('status', { name: 'Canvas connection' })
    expect(status()).toHaveAttribute('data-status', 'connecting')
    expect(status()).not.toHaveAttribute('data-joined-document', ID)
    const socket = latestCanvasSocket()
    let release!: (ack: unknown) => void
    socket.onEmit(
      'join_document',
      () =>
        new Promise((resolve) => {
          release = resolve
        }),
    )

    act(() => socket.serverConnect())
    await settle()
    expect(status()).toHaveAttribute('data-status', 'connected')
    expect(status()).not.toHaveAttribute('data-joined-document', ID)

    await act(async () => release(JOINED))
    expect(status()).toHaveAttribute('data-joined-document', ID)

    act(() => socket.serverDisconnect())
    expect(status()).toHaveAttribute('data-status', 'disconnected')
    expect(status()).not.toHaveAttribute('data-joined-document', ID)
  })

  it('shows a notice when the server refuses a change as too large, until it is dismissed', async () => {
    const { user } = renderEditor()
    await connectAndJoin(() => TOO_LARGE)
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()

    await draw(user, 'Rectangle')

    expect(await screen.findByRole('alert')).toHaveTextContent(NOTICE)
    // Req 12: the doc was discarded, so the shape is gone with it.
    expect(shapes()).toEqual([])

    await user.click(within(screen.getByRole('alert')).getByRole('button', { name: 'Dismiss' }))

    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })
})
