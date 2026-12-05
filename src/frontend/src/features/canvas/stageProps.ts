/**
 * What the editor gives Konva — the one seam between React and the canvas.
 *
 * `CanvasStage` is the only module that imports Konva, and Vitest replaces it with a stub
 * that records these props (plan decision 28), so everything Konva needs from the editor
 * is on this interface, in canvas units, and nothing here is a Konva type.
 */

import type { Box, Shape } from './shapes'
import type { Point, View, WheelInput } from './view'

export type Tool = 'select' | 'rect' | 'ellipse' | 'text'

export interface CanvasStageProps {
  shapes: readonly Shape[]
  selectedId: string | null
  /** The text shape whose box is open: Konva does not draw it while it is edited. */
  editingId: string | null
  /** A rectangle or ellipse mid-drag: a gesture, not document content. */
  draft: (Box & { type: 'rect' | 'ellipse' }) | null
  tool: Tool
  view: View
  /** A shape someone else has selected, outlined in their colour: not yours, never sent. */
  remoteOutlines: readonly { shapeId: string; colour: string }[]
  /** The demo's viewer (D58): shapes cannot be dragged and there is no `Transformer`. */
  readOnly: boolean
  onSelect(id: string | null): void
  /** Every `dragmove`. */
  onMove(id: string, x: number, y: number): void
  onTransformEnd(id: string, raw: Box & { scaleX: number; scaleY: number }): void
  onDrawStart(point: Point): void
  onDrawMove(point: Point): void
  onDrawEnd(): void
  onPlaceText(point: Point): void
  onEditText(id: string): void
  onWheel(input: WheelInput): void
}
