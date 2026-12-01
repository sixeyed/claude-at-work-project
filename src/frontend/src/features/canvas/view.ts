/**
 * Pan and zoom (issue Req 6): a viewer's own transform, never sent and never in the
 * document. `screen = canvas × scale + (x, y)`.
 */

export interface Point {
  x: number
  y: number
}

export interface View {
  x: number
  y: number
  scale: number
}

export const MIN_SCALE = 0.25
export const MAX_SCALE = 4
export const ZOOM_STEP = 1.1

export interface WheelInput {
  deltaX: number
  deltaY: number
  ctrlKey: boolean
  metaKey: boolean
  pointer: Point
}

/** The canvas point under a screen point. */
export function toCanvasPoint(view: View, screen: Point): Point {
  return { x: (screen.x - view.x) / view.scale, y: (screen.y - view.y) / view.scale }
}

/**
 * A wheel event applied to the view: a pan by default, a zoom with ctrl or meta (which is
 * also what a trackpad pinch reports). A scroll up zooms in. The scale is clamped, and the
 * canvas point under the pointer stays under it — including at a clamp, where the offset
 * is worked out from the scale actually reached and not the one asked for.
 */
export function applyWheel(view: View, input: WheelInput): View {
  if (!input.ctrlKey && !input.metaKey) {
    return { ...view, x: view.x - input.deltaX, y: view.y - input.deltaY }
  }

  const asked = view.scale * ZOOM_STEP ** -Math.sign(input.deltaY)
  const scale = Math.min(MAX_SCALE, Math.max(MIN_SCALE, asked))
  const anchor = toCanvasPoint(view, input.pointer)
  return {
    scale,
    x: input.pointer.x - anchor.x * scale,
    y: input.pointer.y - anchor.y * scale,
  }
}
