/**
 * `useStickToBottom` (gh-59): the one rule both lists share — a reader who was within
 * `STICK_THRESHOLD` of the bottom is taken back to it whenever the scrolled content's
 * size changes, whatever changed it (a reaction, a thread summary, an edit, an image
 * loading, the unread divider). Growth fires no scroll event, so nothing else would
 * notice.
 *
 * **What is observed.** The scroller and each of its direct children. The lists have
 * no content wrapper — every row is a child of the scroller — so a row growing is
 * reported on the row. The scroller itself is observed too: its own height changes
 * when something beside it does (a thread root gaining a chip above the replies, the
 * composer growing a line, "Jump to latest" appearing). The set is re-synced after
 * every commit, so a new row is observed and a removed one let go, and a scroller
 * that remounts (a window reset) gets a fresh observer.
 *
 * **Why a recorded height.** A callback acts only when the scroller's `scrollHeight`
 * or `clientHeight` differs from the last pair seen — by `settle()`, at the end of a
 * component's own layout effect, or by an earlier callback. A new message is already
 * scrolled to by that layout effect, and the observer's notification for the same
 * layout then finds nothing changed: one scroll, not two. A width-only change writes
 * nothing. And a change seen while held off (a jump, a detached window, a reader
 * scrolled up) is recorded when it is seen, so a later notification that changed
 * nothing never acts on it.
 *
 * The callback reads the scroller's geometry, never the observer entry's.
 */

import { type RefObject, useCallback, useEffect, useLayoutEffect, useRef } from 'react'

/** Within this many pixels of the bottom counts as "watching the live end". */
export const STICK_THRESHOLD = 80

/**
 * Whether the viewport is at the live end. The gap below the viewport, not the
 * gap below the top edge: at the very bottom `scrollTop` stops a whole
 * `clientHeight` short of `scrollHeight`.
 */
export function atLiveEnd(element: HTMLElement): boolean {
  return element.scrollHeight - element.scrollTop - element.clientHeight < STICK_THRESHOLD
}

export interface StickOptions {
  /** The component's own ref: read before a re-scroll, written by every measurement. */
  wasAtBottom: RefObject<boolean>
  /** Read on every callback: true holds the re-scroll off (a jump, a detached window, a prepend in flight). */
  suspended: () => boolean
  /** Told each measurement — MessageList passes setAtBottom; ThreadPanel passes nothing. */
  onMeasured?: (atBottom: boolean) => void
}

interface Height {
  scrollHeight: number
  clientHeight: number
}

export function useStickToBottom(
  scroller: RefObject<HTMLElement | null>,
  options: StickOptions,
): { settle: () => void } {
  // The latest options, read by the observer's callback, which outlives a render.
  const latest = useRef(options)
  latest.current = options

  const observer = useRef<ResizeObserver | null>(null)
  const observing = useRef<HTMLElement | null>(null)
  const observedRows = useRef(new Set<Element>())
  const recorded = useRef<Height | null>(null)

  const record = useCallback((element: HTMLElement) => {
    recorded.current = { scrollHeight: element.scrollHeight, clientHeight: element.clientHeight }
  }, [])

  const settle = useCallback(() => {
    const element = scroller.current
    if (!element) return
    const bottom = atLiveEnd(element)
    latest.current.wasAtBottom.current = bottom
    latest.current.onMeasured?.(bottom)
    record(element)
  }, [scroller, record])

  const onResize = useCallback(() => {
    const element = observing.current
    if (!element) return
    const seen = recorded.current
    if (
      seen &&
      seen.scrollHeight === element.scrollHeight &&
      seen.clientHeight === element.clientHeight
    ) {
      return
    }
    // Before the guards: a change seen while held off must not be acted on later.
    record(element)
    const { suspended, wasAtBottom } = latest.current
    if (suspended() || !wasAtBottom.current) return
    element.scrollTop = element.scrollHeight
    settle()
  }, [record, settle])

  // After every commit: the scroller, and its rows, may all be new.
  useLayoutEffect(() => {
    const element = scroller.current
    if (observing.current !== element) {
      observer.current?.disconnect()
      observer.current = null
      observedRows.current = new Set()
      recorded.current = null
      observing.current = element
      if (element) observer.current = new ResizeObserver(onResize)
    }
    const current = observer.current
    if (!element || !current) return

    current.observe(element)
    const rows = new Set<Element>(element.children)
    for (const row of rows) {
      if (!observedRows.current.has(row)) current.observe(row)
    }
    for (const row of observedRows.current) {
      if (!rows.has(row)) current.unobserve(row)
    }
    observedRows.current = rows
  })

  useEffect(
    () => () => {
      observer.current?.disconnect()
      observer.current = null
      observing.current = null
      observedRows.current = new Set()
    },
    [],
  )

  return { settle }
}
