/**
 * Presence through the real editor (issue Req 7–10; plan decisions 20, 21, 27, 32, 33 and Task 3).
 *
 * The same harness as `DesignEditor.test.tsx`: Konva is the stub of `test/canvasStage.tsx`,
 * which records the props the editor gives it (here `remoteOutlines`), and the canvas socket
 * is `latestCanvasSocket()`, played as the server. Everything here imports modules that
 * exist today, so each test runs at red and fails on its own.
 *
 * Queried by role and name, never by `data-testid`. The canvas is the group named "Canvas"
 * (the pointer is heard there, not through Konva: decision 27); other people's cursors are
 * the images in the group "Other people's cursors"; a chip on a layers row is an image named
 * "{name} has {layer} selected". Colours are literals — `user-grace` hashes to `#f59f00`,
 * `user-alan` to `#ae3ec9` — and an assertion that they differ comes first, so a test about
 * "whose colour" cannot pass on two people sharing one.
 */

import { act, fireEvent, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as Y from 'yjs'

import { auth } from '../../test/api'
import { aWorkspaceMember, WORKSPACE_ID } from '../../test/factories'
import { stageProps } from '../../test/canvasStage'
import { renderWithProviders } from '../../test/render'
import { latestCanvasSocket, type FakeSocket } from '../../test/socket'
import { DesignEditor } from './DesignEditor'

const ID = '0199a000-0000-7000-8000-0000000000d1'
const JOINED = { ok: true, data: { role: 'owner' } }
const ADA = 'user-ada'
const GRACE = 'user-grace'
const ALAN = 'user-alan'
const GRACE_COLOUR = '#f59f00'
const ALAN_COLOUR = '#ae3ec9'
const CURSORS = "Other people's cursors"

beforeEach(() => {
  auth.members([
    aWorkspaceMember({ id: ADA, displayName: 'Ada Lovelace' }),
    aWorkspaceMember({ id: GRACE, displayName: 'Grace Hopper' }),
    aWorkspaceMember({ id: ALAN, displayName: 'Alan Turing' }),
  ])
})

afterEach(() => {
  vi.restoreAllMocks()
})

function renderEditor() {
  return renderWithProviders(
    <DesignEditor accessToken="token" documentId={ID} enabled workspaceId={WORKSPACE_ID} />,
  )
}

type User = ReturnType<typeof renderEditor>['user']

const toolbar = () => within(screen.getByRole('toolbar', { name: 'Tools' }))
const layers = () => within(screen.getByRole('complementary', { name: 'Layers' }))
const shapes = () => stageProps().shapes
const settle = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 10)))
const canvasEl = () => screen.getByRole('group', { name: 'Canvas' })
const cursors = () => within(screen.getByRole('group', { name: CURSORS })).queryAllByRole('img')

async function connectAndJoin() {
  const socket = latestCanvasSocket()
  socket.onEmit('join_document', () => JOINED)
  socket.onEmit('sync_step1', () => ({ ok: true }))
  act(() => socket.serverConnect())
  act(() => socket.serverEmit('sync_step1', Y.encodeStateVector(new Y.Doc())))
  await settle()
  return socket
}

/** What this editor sent as presence: the payload after the design id, in order. */
const sentAwareness = (socket: FakeSocket) =>
  socket.emitted
    .filter((e) => e.event === 'awareness_update')
    .map((e) => e.args[1] as { cursor: { x: number; y: number } | null; selection: string[] })

function hear(
  socket: FakeSocket,
  who: { userId: string; connectionId: string },
  state: { cursor?: { x: number; y: number } | null; selection?: string[] } = {},
  extra: Record<string, unknown> = {},
) {
  act(() =>
    socket.serverEmit('awareness_update', {
      ...who,
      cursor: state.cursor === undefined ? { x: 10, y: 20 } : state.cursor,
      selection: state.selection ?? [],
      ...extra,
    }),
  )
}

const grace = { userId: GRACE, connectionId: 'c-grace' }
const alan = { userId: ALAN, connectionId: 'c-alan' }

/** The canvas wrapper's box, as jsdom has no layout. */
function stubRect(element: HTMLElement) {
  element.getBoundingClientRect = () =>
    ({ left: 100, top: 50, right: 900, bottom: 650, width: 800, height: 600, x: 100, y: 50, toJSON: () => ({}) }) as DOMRect
}

const pan = (deltaX: number, deltaY: number) =>
  act(() =>
    stageProps().onWheel({ deltaX, deltaY, ctrlKey: false, metaKey: false, pointer: { x: 0, y: 0 } }),
  )

async function draw(user: User, tool: 'Rectangle' | 'Ellipse') {
  await user.click(toolbar().getByRole('button', { name: tool }))
  act(() => stageProps().onDrawStart({ x: 10, y: 10 }))
  act(() => stageProps().onDrawMove({ x: 110, y: 60 }))
  act(() => stageProps().onDrawEnd())
}

const shapeId = (type: 'rect' | 'ellipse') => {
  const found = shapes().find((shape) => shape.type === type)
  if (!found) throw new Error(`no ${type}`)
  return found.id
}

const outlines = () => stageProps().remoteOutlines ?? []
const outlineColour = (id: string) => outlines().find((o) => o.shapeId === id)?.colour

describe('your pointer', () => {
  it('is sent in canvas units, through the box and the view, and null when it leaves', async () => {
    renderEditor()
    const socket = await connectAndJoin()
    const canvas = canvasEl()
    stubRect(canvas)
    pan(-20, -10)
    expect(stageProps().view).toMatchObject({ x: 20, y: 10, scale: 1 })

    // (130, 80) on the page is (30, 30) in the box, and (10, 20) once the pan is undone.
    fireEvent.pointerMove(canvas, { clientX: 130, clientY: 80 })

    expect(sentAwareness(socket).at(-1)).toEqual({ cursor: { x: 10, y: 20 }, selection: [] })
    fireEvent.pointerLeave(canvas)
    expect(sentAwareness(socket).at(-1)).toEqual({ cursor: null, selection: [] })
  })

  it('draws no cursor of its own', async () => {
    renderEditor()
    const socket = await connectAndJoin()
    hear(socket, grace)
    expect(await screen.findByRole('img', { name: 'Grace Hopper' })).toBeInTheDocument()
    const canvas = canvasEl()
    stubRect(canvas)

    fireEvent.pointerMove(canvas, { clientX: 130, clientY: 80 })

    // The send is the anchor: the pointer was heard, and still only Grace is drawn.
    expect(sentAwareness(socket).at(-1)).toEqual({ cursor: { x: 30, y: 30 }, selection: [] })
    expect(cursors()).toHaveLength(1)
  })

  it('sends the selection at once, and an empty one when it is cleared', async () => {
    const { user } = renderEditor()
    const socket = await connectAndJoin()
    await draw(user, 'Rectangle')
    const id = shapes()[0].id

    act(() => stageProps().onSelect(id))
    expect(sentAwareness(socket).at(-1)).toEqual({ cursor: null, selection: [id] })
    act(() => stageProps().onSelect(null))

    expect(sentAwareness(socket).at(-1)).toEqual({ cursor: null, selection: [] })
  })
})

describe('other people’s cursors', () => {
  it('are named from the directory, never from the payload', async () => {
    renderEditor()
    const socket = await connectAndJoin()

    hear(socket, grace, {}, { name: 'Mallory' })

    const cursor = await screen.findByRole('img', { name: 'Grace Hopper' })
    expect(cursors()).toHaveLength(1)
    expect(within(cursor).getByText('Grace Hopper')).toBeInTheDocument()
    expect(screen.queryByText('Mallory')).not.toBeInTheDocument()
    expect(screen.queryByRole('img', { name: 'Mallory' })).not.toBeInTheDocument()
  })

  it('follow the viewer’s pan and zoom', async () => {
    renderEditor()
    const socket = await connectAndJoin()
    hear(socket, grace, { cursor: { x: 10, y: 20 } })
    const cursor = async () => screen.findByRole('img', { name: 'Grace Hopper' })
    expect(await cursor()).toHaveStyle({ left: '10px', top: '20px' })

    pan(-30, -40)
    expect(await cursor()).toHaveStyle({ left: '40px', top: '60px' })

    // A zoom in about the origin of the page: view (33, 44) at scale 1.1.
    act(() =>
      stageProps().onWheel({ deltaX: 0, deltaY: -1, ctrlKey: true, metaKey: false, pointer: { x: 0, y: 0 } }),
    )
    expect(stageProps().view.scale).toBeCloseTo(1.1)
    const zoomed = await cursor()
    expect(parseFloat(zoomed.style.left)).toBeCloseTo(44)
    expect(parseFloat(zoomed.style.top)).toBeCloseTo(66)
  })

  it('are hidden by a null cursor, come back with a position, and go on peer_left', async () => {
    renderEditor()
    const socket = await connectAndJoin()
    hear(socket, grace)
    expect(await screen.findByRole('img', { name: 'Grace Hopper' })).toBeInTheDocument()

    hear(socket, grace, { cursor: null })
    expect(cursors()).toHaveLength(0)
    hear(socket, grace, { cursor: { x: 5, y: 6 } })
    expect(cursors()).toHaveLength(1)
    act(() => socket.serverEmit('peer_left', grace))

    expect(cursors()).toHaveLength(0)
  })

  it('are drawn for peers heard before the join was acknowledged, once it lands (decision 32)', async () => {
    renderEditor()
    const socket = latestCanvasSocket()
    let release!: (ack: unknown) => void
    socket.onEmit(
      'join_document',
      () =>
        new Promise((resolve) => {
          release = resolve
        }),
    )
    socket.onEmit('sync_step1', () => ({ ok: true }))
    act(() => socket.serverConnect())
    await settle()
    const canvas = canvasEl()
    stubRect(canvas)

    hear(socket, grace)
    fireEvent.pointerMove(canvas, { clientX: 130, clientY: 80 })
    await settle()
    // Held: this client has said nothing, because the server would drop it.
    expect(sentAwareness(socket)).toEqual([])
    await act(async () => release(JOINED))
    await settle()

    expect(await screen.findByRole('img', { name: 'Grace Hopper' })).toBeInTheDocument()
    expect(sentAwareness(socket)).toEqual([{ cursor: { x: 30, y: 30 }, selection: [] }])
  })

  it('name a peer who joined after the directory loaded, once it is fetched again', async () => {
    auth.membersBy((_workspaceId, call) =>
      call === 1
        ? [aWorkspaceMember({ id: ADA, displayName: 'Ada Lovelace' })]
        : [
            aWorkspaceMember({ id: ADA, displayName: 'Ada Lovelace' }),
            aWorkspaceMember({ id: GRACE, displayName: 'Grace Hopper' }),
          ],
    )
    renderEditor()
    const socket = await connectAndJoin()

    hear(socket, grace)

    // Until the directory has her, her short id (`shortId` is the first 8 characters).
    expect(screen.getByRole('img', { name: 'user-gra' })).toBeInTheDocument()
    expect(await screen.findByRole('img', { name: 'Grace Hopper' })).toBeInTheDocument()
    expect(screen.queryByRole('img', { name: 'user-gra' })).not.toBeInTheDocument()
  })
})

describe('other people’s selections', () => {
  it('outline the shape and chip its row, and leave yours alone', async () => {
    const { user } = renderEditor()
    const socket = await connectAndJoin()
    await draw(user, 'Rectangle')
    const id = shapes()[0].id
    expect(outlines()).toEqual([])
    expect(stageProps().remoteOutlines).toEqual([])

    hear(socket, grace, { selection: [id] })

    const chip = await screen.findByRole('img', { name: 'Grace Hopper has Rectangle selected' })
    expect(chip).toHaveTextContent('GH')
    expect(chip).toHaveStyle({ backgroundColor: GRACE_COLOUR })
    expect(stageProps().remoteOutlines).toEqual([{ shapeId: id, colour: GRACE_COLOUR }])
    // Yours is untouched: no row pressed, nothing selected, so no fill palette.
    expect(layers().getByRole('button', { name: 'Rectangle' })).toHaveAttribute('aria-pressed', 'false')
    expect(stageProps().selectedId).toBeNull()
    expect(screen.queryByRole('group', { name: 'Fill' })).not.toBeInTheDocument()
  })

  it('give two people on a shape two chips, and the outline to whoever changed theirs last', async () => {
    const { user } = renderEditor()
    const socket = await connectAndJoin()
    await draw(user, 'Rectangle')
    await draw(user, 'Ellipse')
    const rect = shapeId('rect')
    const ellipse = shapeId('ellipse')
    expect(GRACE_COLOUR).not.toBe(ALAN_COLOUR)

    hear(socket, grace, { selection: [rect] })
    hear(socket, alan, { selection: [rect] })

    expect(await screen.findByRole('img', { name: 'Grace Hopper has Rectangle selected' })).toBeInTheDocument()
    expect(await screen.findByRole('img', { name: 'Alan Turing has Rectangle selected' })).toBeInTheDocument()
    expect(outlines().filter((o) => o.shapeId === rect)).toHaveLength(1)
    expect(outlineColour(rect)).toBe(ALAN_COLOUR)

    // Grace's heartbeat repeats her selection from a new place: nothing changed, so
    // the outline stays Alan's.
    hear(socket, grace, { selection: [rect], cursor: { x: 99, y: 99 } })
    expect(outlineColour(rect)).toBe(ALAN_COLOUR)

    // She selects the ellipse: the rectangle is Alan's alone, the ellipse is hers.
    hear(socket, grace, { selection: [ellipse] })
    expect(outlineColour(rect)).toBe(ALAN_COLOUR)
    expect(outlineColour(ellipse)).toBe(GRACE_COLOUR)

    // And back to the rectangle: hers is now the last change.
    hear(socket, grace, { selection: [rect] })
    expect(outlineColour(rect)).toBe(GRACE_COLOUR)
    expect(outlines().filter((o) => o.shapeId === rect)).toHaveLength(1)
    expect(screen.getAllByRole('img', { name: /has Rectangle selected/ })).toHaveLength(2)
  })

  it('lose their outline and chip when the shape is deleted, and an id that is no shape is ignored', async () => {
    const { user } = renderEditor()
    const socket = await connectAndJoin()
    await draw(user, 'Rectangle')
    const id = shapes()[0].id

    hear(socket, grace, { selection: [id, 'ghost'] })

    expect(await screen.findByRole('img', { name: 'Grace Hopper has Rectangle selected' })).toBeInTheDocument()
    expect(outlines()).toEqual([{ shapeId: id, colour: GRACE_COLOUR }])
    act(() => stageProps().onSelect(id))
    ;(document.activeElement as HTMLElement | null)?.blur()
    fireEvent.keyDown(document.body, { key: 'Delete' })

    expect(shapes()).toEqual([])
    expect(outlines()).toEqual([])
    expect(screen.queryAllByRole('img', { name: /selected/ })).toEqual([])
  })
})
