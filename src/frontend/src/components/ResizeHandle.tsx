/**
 * The edge of a resizable panel (gh-41, register D57): a focusable vertical separator that moves
 * with the arrows, resets with Enter or a double-click, and follows the pointer during a drag.
 *
 * It is controlled — given the width shown and its reach, it reports `onChange` (live, during a
 * drag), `onCommit` (save: release, an arrow, a reset) and `onCancel` (a drag that ended without
 * a save: Escape, `pointercancel`, a release where it began, or unmounting mid-drag). A commit
 * only ever carries a width that differs from `value`, so an arrow at the reach saves nothing.
 *
 * While dragging, `<html data-resizing>` lets one CSS rule hold the cursor and stop text
 * selection everywhere. The drag's state is in refs, not React state, so the unmount cleanup
 * sees the drag as it is now and runs only on unmount, whatever the caller re-renders with.
 */

import {
  type CSSProperties,
  type KeyboardEvent,
  type PointerEvent,
  useCallback,
  useEffect,
  useRef,
} from 'react'

import { KEY_STEP } from '../lib/layout/panels'

export interface ResizeHandleProps {
  label: string
  /** The width shown, px. */
  value: number
  /** The reach (decision 11); also `aria-valuemin` and `aria-valuemax`. */
  min: number
  max: number
  /** Enter and double-click. */
  defaultValue: number
  /** The sidebar grows rightwards, the right column leftwards. */
  grows: 'right' | 'left'
  onChange: (px: number) => void
  onCommit: (px: number) => void
  onCancel: () => void
  className?: string
  style?: CSSProperties
  'data-testid'?: string
}

interface Drag {
  startX: number
  start: number
  last: number
}

const RESIZING = 'data-resizing'

export function ResizeHandle(props: ResizeHandleProps) {
  const { label, value, min, max, defaultValue, grows, className = '', style } = props
  const drag = useRef<Drag | null>(null)

  // The latest props, for handlers and the effects below that must not re-subscribe on a render.
  const latest = useRef(props)
  useEffect(() => {
    latest.current = props
  })

  const clamp = (px: number) => Math.min(max, Math.max(min, px))

  // Reads refs only, so it is stable: the effect below can list it without re-running.
  const cancelDrag = useCallback(() => {
    if (drag.current === null) return
    drag.current = null
    document.documentElement.removeAttribute(RESIZING)
    latest.current.onCancel()
  }, [])

  function endDrag() {
    drag.current = null
    document.documentElement.removeAttribute(RESIZING)
  }

  useEffect(() => {
    function onEscape(event: globalThis.KeyboardEvent) {
      if (event.key !== 'Escape' || drag.current === null) return
      event.preventDefault()
      event.stopPropagation()
      cancelDrag()
    }
    window.addEventListener('keydown', onEscape, true)
    return () => {
      window.removeEventListener('keydown', onEscape, true)
      // Unmounting mid-drag is a drag that never ended: cancelled, as Escape does (decision 12a).
      cancelDrag()
    }
  }, [cancelDrag])

  function commit(px: number) {
    const next = clamp(px)
    if (next !== value) props.onCommit(next)
  }

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
      event.preventDefault()
      const toward = event.key === 'ArrowRight' ? 1 : -1
      commit(value + (grows === 'right' ? toward : -toward) * KEY_STEP)
    } else if (event.key === 'Enter') {
      event.preventDefault()
      commit(defaultValue)
    }
  }

  function onPointerDown(event: PointerEvent<HTMLDivElement>) {
    if (event.button !== 0) return
    drag.current = { startX: event.clientX, start: value, last: value }
    document.documentElement.setAttribute(RESIZING, '')
    event.currentTarget.setPointerCapture?.(event.pointerId)
  }

  function onPointerMove(event: PointerEvent<HTMLDivElement>) {
    const current = drag.current
    if (current === null) return
    const dx = event.clientX - current.startX
    current.last = clamp(current.start + (grows === 'right' ? dx : -dx))
    props.onChange(current.last)
  }

  function onPointerUp() {
    const current = drag.current
    if (current === null) return
    endDrag()
    if (current.last !== current.start) props.onCommit(current.last)
    else props.onCancel()
  }

  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label={label}
      aria-valuenow={value}
      aria-valuemin={min}
      aria-valuemax={max}
      tabIndex={0}
      data-testid={props['data-testid']}
      className={`w-11 cursor-col-resize touch-none ${className}`.trim()}
      style={style}
      onKeyDown={onKeyDown}
      onDoubleClick={() => commit(defaultValue)}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={cancelDrag}
    />
  )
}
