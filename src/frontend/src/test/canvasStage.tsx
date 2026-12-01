/**
 * The stand-in for `features/canvas/CanvasStage`, the only module that imports Konva.
 *
 * `src/test/setup.ts` mocks the real one with this for every test: jsdom has no
 * `<canvas>`, and a canvas mock would test the mock (plan decision 28). It renders
 * nothing and records the props the editor gave it, so a test plays Konva by calling
 * `stageProps().onDrawStart(…)`, `.onSelect(id)` and the rest — the callbacks Konva's
 * own events would call. What Konva draws and hit-tests is proven by the journey.
 */

import type { CanvasStageProps } from '../features/canvas/stageProps'

let latest: CanvasStageProps | null = null

export function CanvasStage(props: CanvasStageProps) {
  latest = props
  return null
}

/** The props of the stage's most recent render. */
export function stageProps(): CanvasStageProps {
  if (!latest) throw new Error('no CanvasStage has rendered')
  return latest
}

export function resetStage(): void {
  latest = null
}
