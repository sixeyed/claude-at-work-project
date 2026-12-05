/**
 * The editor for one open design: toolbar, canvas, layers panel, and the connection's state
 * (issue Req 1–7, 11, 12, 14; doc 06 §5.3).
 *
 * **D24: no shape lives in React state.** The `Y.Doc` from `useCanvasDoc` is the only copy,
 * read through `useShapes`. What this component owns is *client* state — the tool, the
 * selection, the box being typed into, the rectangle being dragged, the view — none of it
 * document content and none of it sent. Every write goes through `shapes.ts`.
 *
 * **A rectangle or ellipse is drawn as a draft** held here and written as one `createShape`
 * on release; a drag under `MIN_DRAW` writes nothing, and Escape cancels the draft before
 * anything exists (plan decision 20). Text is the same: the box is local, the commit is the
 * one write (decision 21).
 *
 * **Keys are heard on `document`** (plan decision 31), not on this component's root: Konva's
 * container is a plain `<div>`, so after a click on the canvas focus stays on `body` and a
 * listener on the root would never hear Delete or Escape. `inField` says whether the event
 * came from a text field, where Delete and Backspace edit text.
 */

import { useEffect, useMemo, useRef, useState } from 'react'

import { Button } from '../../components/Button'
import { WarningIcon } from '../../components/icons'
import { useReadOnly } from '../../lib/auth/readOnly'
import { useWorkspaceMembers } from '../channels/useWorkspaceMembers'
import { colourFor, selectionsByShape } from '../presence/presence'
import { PresenceStore } from '../presence/presenceStore'
import { RemoteCursors } from '../presence/RemoteCursors'
import { useAwareness } from '../presence/useAwareness'
import { useSelections } from '../presence/usePresence'
import { CanvasStage } from './CanvasStage'
import { FillPalette } from './FillPalette'
import { keyAction } from './keys'
import { LayersPanel } from './LayersPanel'
import {
  boxFromDrag,
  createShape,
  deleteShape,
  moveShape,
  normaliseTransform,
  resizeShape,
  setFill,
  setText,
} from './shapes'
import type { CanvasStageProps, Tool } from './stageProps'
import { TextEditor } from './TextEditor'
import { Toolbar } from './Toolbar'
import { useCanvasDoc } from './useCanvasDoc'
import { useShapes } from './useShapes'
import { applyWheel, toCanvasPoint, type Point, type View } from './view'

interface Props {
  accessToken: string
  documentId: string
  enabled: boolean
  /** Names the people whose selections show on the layers; without it they are short ids. */
  workspaceId?: string | null
  /** The peers, when the page's header reads them too; the editor keeps its own otherwise. */
  presence?: PresenceStore
}

/** A new text box: 200 × 24 canvas units (plan decision 26). */
const TEXT_BOX = { width: 200, height: 24 }

const OFFLINE = 'Offline — changes will sync'

type Editing = { kind: 'new'; at: Point } | { kind: 'edit'; id: string }

function inTextField(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  return (
    ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName) ||
    target.closest('[contenteditable="true"], [contenteditable=""]') !== null
  )
}

export function DesignEditor({
  accessToken,
  documentId,
  enabled,
  workspaceId = null,
  presence,
}: Props) {
  const { doc, socket, status, joinedDocumentId, notice, dismissNotice } = useCanvasDoc(
    accessToken,
    documentId,
    enabled,
  )
  const shapes = useShapes(doc)
  const readOnly = useReadOnly()

  // Presence (doc 06 §5.3): other people's state, in its own store and never in the doc.
  // Only the selections are read here, so a moving pointer re-renders `RemoteCursors` alone.
  const [ownStore] = useState(() => new PresenceStore())
  const store = presence ?? ownStore
  const { moveCursor, select } = useAwareness(
    socket,
    documentId,
    joinedDocumentId === documentId,
    store,
  )
  const selections = useSelections(store)
  const { nameFor } = useWorkspaceMembers(accessToken, workspaceId)

  const [tool, setTool] = useState<Tool>('select')
  const [selection, setSelection] = useState<string | null>(null)
  const [editing, setEditing] = useState<Editing | null>(null)
  const [drag, setDrag] = useState<{ from: Point; to: Point } | null>(null)
  const [view, setView] = useState<View>({ x: 0, y: 0, scale: 1 })
  // The drag also lives in a ref: Konva's mouse events can arrive faster than React
  // re-renders, and `onDrawEnd` must see the last `onDrawMove`.
  const dragRef = useRef(drag)
  dragRef.current = drag

  // A selected shape someone else deleted is no longer selected.
  const selected = shapes.find((shape) => shape.id === selection) ?? null
  const selectedId = selected?.id ?? null

  // Tell the others what is selected: on change, and again when a new socket is bound.
  useEffect(() => {
    select(selectedId ? [selectedId] : [])
  }, [select, selectedId, socket])

  const selectedBy = useMemo(
    () => selectionsByShape(selections, new Set(shapes.map((shape) => shape.id))),
    [selections, shapes],
  )
  const remoteOutlines = useMemo(
    () =>
      [...selectedBy].map(([shapeId, { outlineBy }]) => ({
        shapeId,
        colour: colourFor(outlineBy),
      })),
    [selectedBy],
  )
  // Not memoised: a name arrives when the directory does, with no selection changing.
  const chips = new Map(
    [...selectedBy].map(([shapeId, { people }]) => [
      shapeId,
      people.map((userId) => ({ userId, name: nameFor(userId), colour: colourFor(userId) })),
    ]),
  )

  const draftType = tool === 'rect' || tool === 'ellipse' ? tool : null
  const draftBox = drag ? boxFromDrag(drag.from, drag.to) : null
  const draft = drag && draftType && draftBox ? { ...draftBox, type: draftType } : null

  const drawing = drag !== null
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const action = keyAction(event.key, {
        drawing,
        selectedId,
        inField: inTextField(event.target),
      })
      if (action === 'delete' && selectedId) {
        // A viewer's Delete removes nothing (D58); the selection stays as it was.
        if (readOnly) return
        deleteShape(doc, selectedId)
        setSelection(null)
      } else if (action === 'cancel-draw') {
        setDrag(null)
      }
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [doc, drawing, selectedId, readOnly])

  // A viewer (D58) reads the design and can select, pan and zoom, but every edit is a no-op
  // here as well as refused by the stage and the server: the tool is always `select`, so a
  // draw or a text box can never begin, and a move or a resize never touches the doc.
  const stage: CanvasStageProps = {
    shapes,
    selectedId,
    editingId: editing?.kind === 'edit' ? editing.id : null,
    draft,
    tool: readOnly ? 'select' : tool,
    view,
    remoteOutlines,
    readOnly,
    onSelect: setSelection,
    onMove: (id, x, y) => {
      if (!readOnly) moveShape(doc, id, x, y)
    },
    onTransformEnd: (id, raw) => {
      if (!readOnly) resizeShape(doc, id, normaliseTransform(raw))
    },
    onDrawStart: (point) => {
      if (draftType && !readOnly) setDrag({ from: point, to: point })
    },
    onDrawMove: (point) => {
      const current = dragRef.current
      if (current) setDrag({ from: current.from, to: point })
    },
    onDrawEnd: () => {
      const current = dragRef.current
      setDrag(null)
      if (!current || !draftType || readOnly) return
      const box = boxFromDrag(current.from, current.to)
      if (!box) return
      createShape(doc, { type: draftType, ...box })
      setTool('select')
    },
    onPlaceText: (at) => {
      if (!readOnly) setEditing({ kind: 'new', at })
    },
    onEditText: (id) => {
      if (!readOnly) setEditing({ kind: 'edit', id })
    },
    onWheel: (input) => setView((current) => applyWheel(current, input)),
  }

  const editedShape = editing?.kind === 'edit' ? shapes.find((s) => s.id === editing.id) : undefined
  const editorAt =
    editing?.kind === 'new' ? editing.at : editedShape ? { x: editedShape.x, y: editedShape.y } : null

  const commitText = (text: string) => {
    if (editing?.kind === 'new') {
      if (text !== '') createShape(doc, { type: 'text', ...editing.at, ...TEXT_BOX, text })
      setTool('select')
    } else if (editing) {
      setText(doc, editing.id, text)
    }
    setEditing(null)
  }

  return (
    <div className="flex h-full min-h-0 flex-col gap-2">
      <div className="flex flex-wrap items-center gap-3">
        {!readOnly && <Toolbar tool={tool} onChange={setTool} />}
        {!readOnly && selected && (
          <FillPalette current={selected.fill} onPick={(hex) => setFill(doc, selected.id, hex)} />
        )}
        <span
          role="status"
          aria-label="Canvas connection"
          data-testid="canvas-status"
          data-status={status}
          data-joined-document={joinedDocumentId ?? ''}
          className="ml-auto text-xs text-ink-muted"
        >
          {status === 'connected' ? 'Connected' : status === 'connecting' ? 'Connecting' : 'Offline'}
        </span>
      </div>

      {status === 'disconnected' && (
        <p data-testid="canvas-offline" className="rounded-lg border-2 border-ink bg-surface px-3 py-1 text-sm text-ink">
          {OFFLINE}
        </p>
      )}
      {notice && (
        <div
          role="alert"
          data-testid="canvas-notice"
          className="flex items-center gap-3 rounded-lg border-2 border-danger bg-surface px-3 py-1 text-sm text-danger"
        >
          <WarningIcon />
          <span>{notice}</span>
          <Button variant="plain" onClick={dismissNotice} className="px-3 text-sm">
            Dismiss
          </Button>
        </div>
      )}

      <div className="flex min-h-0 flex-1 gap-2">
        {/* The pointer is heard here, not through Konva, which sends no stage events while a
            shape is dragged or transformed (plan decision 27); pointer events cover touch too. */}
        <div
          role="group"
          aria-label="Canvas"
          onPointerMove={(event) => {
            const box = event.currentTarget.getBoundingClientRect()
            moveCursor(
              toCanvasPoint(view, { x: event.clientX - box.left, y: event.clientY - box.top }),
            )
          }}
          onPointerLeave={() => moveCursor(null)}
          className="relative min-h-0 flex-1 overflow-hidden rounded-xl border-2 border-ink bg-surface"
        >
          <CanvasStage {...stage} />
          <RemoteCursors
            store={store}
            view={view}
            accessToken={accessToken}
            workspaceId={workspaceId}
          />
          {editing && editorAt && (
            <TextEditor
              // A new box per edit: its text is local state, seeded once.
              key={editing.kind === 'edit' ? editing.id : 'new'}
              initial={editedShape?.text ?? ''}
              left={editorAt.x * view.scale + view.x}
              top={editorAt.y * view.scale + view.y}
              width={TEXT_BOX.width * view.scale}
              onCommit={commitText}
              onCancel={() => setEditing(null)}
            />
          )}
        </div>
        <LayersPanel doc={doc} selectedId={selectedId} onSelect={setSelection} chips={chips} />
      </div>
    </div>
  )
}
