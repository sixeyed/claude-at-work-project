/**
 * The Konva canvas — the only module that imports `konva` or `react-konva`.
 *
 * Vitest replaces this with a stub that records its props (`test/canvasStage.tsx`; plan
 * decision 28), because jsdom has no `<canvas>` and a canvas mock would test the mock.
 * Hit-testing, dragging and the `Transformer`'s handles are therefore proven by the journey
 * and by the operations Konva's callbacks call, never here.
 *
 * Everything arrives as props and leaves as callbacks, in **canvas units**: the stage's own
 * position and scale are the view, and a pointer is converted with `toCanvasPoint`. Nothing
 * here keeps a copy of a shape.
 *
 * Two Konva facts the code works around:
 * - An `Ellipse` is positioned by its **centre**, so it is drawn at `x + width / 2` and a
 *   drag's centre is turned back into the document's top-left corner.
 * - A `Transformer` changes a node's `scaleX`/`scaleY`, not its size. On `transformend` the
 *   raw box and scale go out (the editor folds the scale into the size), and the node's
 *   scale is reset to 1 so the next render's size is the only one.
 */

import type Konva from 'konva'
import { useEffect, useRef, useState } from 'react'
import { Ellipse, Layer, Rect, Stage, Text, Transformer } from 'react-konva'

import type { Shape } from './shapes'
import type { CanvasStageProps } from './stageProps'
import { toCanvasPoint } from './view'

const FONT_SIZE = 18
const DRAFT_STROKE = '#2f5bd7'

function useSize<T extends HTMLElement>() {
  const ref = useRef<T>(null)
  const [size, setSize] = useState({ width: 800, height: 600 })
  useEffect(() => {
    const element = ref.current
    if (!element) return undefined
    const measure = () =>
      setSize({ width: element.clientWidth || 800, height: element.clientHeight || 600 })
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => observer.disconnect()
  }, [])
  return { ref, size }
}

export function CanvasStage(props: CanvasStageProps) {
  const { shapes, selectedId, editingId, draft, tool, view } = props
  const { ref, size } = useSize<HTMLDivElement>()
  const nodes = useRef(new Map<string, Konva.Node>())
  const transformer = useRef<Konva.Transformer>(null)

  useEffect(() => {
    const node = selectedId && tool === 'select' ? nodes.current.get(selectedId) : undefined
    transformer.current?.nodes(node ? [node] : [])
    transformer.current?.getLayer()?.batchDraw()
  }, [selectedId, tool, shapes, editingId])

  const pointerOf = (event: Konva.KonvaEventObject<MouseEvent | TouchEvent | WheelEvent>) => {
    const pointer = event.target.getStage()?.getPointerPosition()
    return pointer ? toCanvasPoint(view, pointer) : null
  }

  const drawable = tool === 'rect' || tool === 'ellipse'

  // Another person's selection: a box around the shape (an ellipse by its box too), under
  // the `Transformer` and never listening, so it cannot be grabbed or hide a shape from a click.
  const outlines = props.remoteOutlines.flatMap(({ shapeId, colour }) => {
    const shape = shapes.find((candidate) => candidate.id === shapeId)
    return shape ? [{ shape, colour }] : []
  })

  const onPointerDown = (event: Konva.KonvaEventObject<MouseEvent | TouchEvent>) => {
    const point = pointerOf(event)
    if (!point) return
    if (drawable) props.onDrawStart(point)
    else if (tool === 'select' && event.target === event.target.getStage()) props.onSelect(null)
  }

  // On `click`, not on mousedown: the text box takes focus when it opens, and the
  // browser's own focus change on a mousedown — which comes after Konva's handler — would
  // blur it at once and commit an empty box.
  const onClick = (event: Konva.KonvaEventObject<MouseEvent | TouchEvent>) => {
    if (tool !== 'text') return
    const point = pointerOf(event)
    if (point) props.onPlaceText(point)
  }

  const onPointerMove = (event: Konva.KonvaEventObject<MouseEvent | TouchEvent>) => {
    if (!drawable) return
    const point = pointerOf(event)
    if (point) props.onDrawMove(point)
  }

  const rendered = (shape: Shape) => {
    const common = {
      id: shape.id,
      rotation: shape.rotation,
      draggable: tool === 'select' && !props.readOnly,
      ref: (node: Konva.Node | null) => {
        if (node) nodes.current.set(shape.id, node)
        else nodes.current.delete(shape.id)
      },
      onMouseDown: (event: Konva.KonvaEventObject<MouseEvent>) => {
        if (tool !== 'select') return
        event.cancelBubble = true
        props.onSelect(shape.id)
      },
      onTouchStart: (event: Konva.KonvaEventObject<TouchEvent>) => {
        if (tool !== 'select') return
        event.cancelBubble = true
        props.onSelect(shape.id)
      },
      onTransformEnd: (event: Konva.KonvaEventObject<Event>) => {
        const node = event.target
        const scaleX = node.scaleX()
        const scaleY = node.scaleY()
        const width = node.width()
        const height = node.height()
        const x = shape.type === 'ellipse' ? node.x() - (width * scaleX) / 2 : node.x()
        const y = shape.type === 'ellipse' ? node.y() - (height * scaleY) / 2 : node.y()
        node.scaleX(1)
        node.scaleY(1)
        props.onTransformEnd(shape.id, { x, y, width, height, scaleX, scaleY })
      },
    }
    if (shape.type === 'rect') {
      return (
        <Rect
          {...common}
          key={shape.id}
          x={shape.x}
          y={shape.y}
          width={shape.width}
          height={shape.height}
          fill={shape.fill}
          stroke={shape.stroke}
          onDragMove={(event) => props.onMove(shape.id, event.target.x(), event.target.y())}
        />
      )
    }
    if (shape.type === 'ellipse') {
      return (
        <Ellipse
          {...common}
          key={shape.id}
          x={shape.x + shape.width / 2}
          y={shape.y + shape.height / 2}
          radiusX={shape.width / 2}
          radiusY={shape.height / 2}
          fill={shape.fill}
          stroke={shape.stroke}
          onDragMove={(event) =>
            props.onMove(
              shape.id,
              event.target.x() - shape.width / 2,
              event.target.y() - shape.height / 2,
            )
          }
        />
      )
    }
    return (
      <Text
        {...common}
        key={shape.id}
        x={shape.x}
        y={shape.y}
        width={shape.width}
        height={shape.height}
        text={shape.text ?? ''}
        fontSize={FONT_SIZE}
        fill={shape.fill}
        onDragMove={(event) => props.onMove(shape.id, event.target.x(), event.target.y())}
        onDblClick={() => props.onEditText(shape.id)}
        onDblTap={() => props.onEditText(shape.id)}
      />
    )
  }

  return (
    <div ref={ref} data-testid="canvas-stage" className="absolute inset-0">
      <Stage
        width={size.width}
        height={size.height}
        x={view.x}
        y={view.y}
        scaleX={view.scale}
        scaleY={view.scale}
        onMouseDown={onPointerDown}
        onTouchStart={onPointerDown}
        onClick={onClick}
        onTap={onClick}
        onMouseMove={onPointerMove}
        onTouchMove={onPointerMove}
        onMouseUp={() => props.onDrawEnd()}
        onTouchEnd={() => props.onDrawEnd()}
        onWheel={(event) => {
          event.evt.preventDefault()
          const pointer = event.target.getStage()?.getPointerPosition()
          if (!pointer) return
          props.onWheel({
            deltaX: event.evt.deltaX,
            deltaY: event.evt.deltaY,
            ctrlKey: event.evt.ctrlKey,
            metaKey: event.evt.metaKey,
            pointer,
          })
        }}
      >
        <Layer>
          {shapes.filter((shape) => shape.id !== editingId).map(rendered)}
          {draft && draft.type === 'rect' && (
            <Rect
              x={draft.x}
              y={draft.y}
              width={draft.width}
              height={draft.height}
              stroke={DRAFT_STROKE}
              dash={[6, 4]}
              listening={false}
            />
          )}
          {draft && draft.type === 'ellipse' && (
            <Ellipse
              x={draft.x + draft.width / 2}
              y={draft.y + draft.height / 2}
              radiusX={draft.width / 2}
              radiusY={draft.height / 2}
              stroke={DRAFT_STROKE}
              dash={[6, 4]}
              listening={false}
            />
          )}
          {outlines.map(({ shape, colour }) => (
            <Rect
              key={`outline-${shape.id}`}
              x={shape.x}
              y={shape.y}
              width={shape.width}
              height={shape.height}
              stroke={colour}
              strokeWidth={2 / view.scale}
              listening={false}
            />
          ))}
          {!props.readOnly && (
            <Transformer ref={transformer} rotateEnabled={false} flipEnabled={false} />
          )}
        </Layer>
      </Stage>
    </div>
  )
}
