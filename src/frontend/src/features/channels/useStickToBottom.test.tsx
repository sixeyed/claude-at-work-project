/**
 * `useStickToBottom` (gh-59): the one rule both lists share — a reader who was at
 * the bottom is taken back to it when the scrolled content's size changes.
 *
 * The hook is driven through a small harness that renders `<div role="log">` with
 * a list of `<p>` rows and hands the hook the test's own `wasAtBottom` ref and
 * `suspended` function. jsdom has no layout and no `ResizeObserver`: geometry is
 * given with `giveLayout`, and the fake observer of `test/resize.ts` fires only
 * when a test calls `fireResize()`, the way a browser would report a change.
 *
 * `giveLayout` returns the record of every `scrollTop` write since that call, so
 * "writes nothing" and "writes once, to the bottom" are asserted on the writes.
 */

import { render, screen } from '@testing-library/react'
import { useLayoutEffect, useRef, type RefObject } from 'react'
import { describe, expect, it, vi } from 'vitest'

import { giveLayout } from '../../test/layout'
import { fireResize, resizeObserved } from '../../test/resize'
import { atLiveEnd, useStickToBottom } from './useStickToBottom'

interface HarnessProps {
  rows: string[]
  wasAtBottom: RefObject<boolean>
  suspended?: () => boolean
  onMeasured?: (atBottom: boolean) => void
  /** A new key remounts the scroller element. */
  scrollerKey?: string
  /** Changing it makes the harness's own layout effect call `settle()`, as a component's does. */
  settleKey?: number
}

function Harness({
  rows,
  wasAtBottom,
  suspended = () => false,
  onMeasured,
  scrollerKey = 'one',
  settleKey = 0,
}: HarnessProps) {
  const scroller = useRef<HTMLDivElement>(null)
  const { settle } = useStickToBottom(scroller, { wasAtBottom, suspended, onMeasured })
  // Declared after the hook's own effect, as a component's layout effect is.
  useLayoutEffect(() => {
    if (settleKey > 0) settle()
  }, [settleKey, settle])
  return (
    <div key={scrollerKey} ref={scroller} role="log" aria-label="Rows">
      {rows.map((row) => (
        <p key={row}>{row}</p>
      ))}
    </div>
  )
}

const scrollerEl = () => screen.getByRole('log', { name: 'Rows' })

/** 500px viewport, scrolled fully down: the gap below is 0. */
const AT_BOTTOM = { clientHeight: 500, scrollHeight: 1000, scrollTop: 500 }

/**
 * Mounts a harness whose scroller has been given `AT_BOTTOM` and settled, so the
 * hook has a recorded height and `wasAtBottom` has been measured.
 */
function mountSettled(props: Partial<HarnessProps> = {}) {
  const wasAtBottom: RefObject<boolean> = { current: false }
  const all: HarnessProps = { rows: ['a', 'b'], wasAtBottom, ...props }
  const view = render(<Harness {...all} />)
  giveLayout(scrollerEl(), AT_BOTTOM)
  view.rerender(<Harness {...all} settleKey={1} />)
  return { wasAtBottom, scroller: scrollerEl(), all }
}

describe('atLiveEnd', () => {
  it('atLiveEnd counts a 79px gap as the bottom and 80px as not', () => {
    const element = document.createElement('div')

    // 1000 − 421 − 500 = 79 below the viewport.
    giveLayout(element, { clientHeight: 500, scrollHeight: 1000, scrollTop: 421 })
    expect(atLiveEnd(element)).toBe(true)

    // 1000 − 420 − 500 = 80: on the threshold, which is not within it. A build that
    // took `scrollHeight − scrollTop` (579, 580) would answer false for both.
    giveLayout(element, { clientHeight: 500, scrollHeight: 1000, scrollTop: 420 })
    expect(atLiveEnd(element)).toBe(false)
  })
})

describe('useStickToBottom — what it observes', () => {
  it('observes the scroller and exactly its children, after rows are added and removed', () => {
    const wasAtBottom: RefObject<boolean> = { current: true }
    const view = render(<Harness rows={['a', 'b', 'c']} wasAtBottom={wasAtBottom} />)
    const scroller = scrollerEl()
    const expectObserved = (expected: Element[]) => {
      expect(resizeObserved()).toHaveLength(expected.length)
      expect(resizeObserved()).toEqual(expect.arrayContaining(expected))
    }

    expectObserved([scroller, ...scroller.children])

    view.rerender(<Harness rows={['a', 'b', 'c', 'd']} wasAtBottom={wasAtBottom} />)
    expectObserved([scroller, ...scroller.children])
    expect(scroller.children).toHaveLength(4)

    const first = screen.getByText('a')
    view.rerender(<Harness rows={['b', 'c', 'd']} wasAtBottom={wasAtBottom} />)
    expect(first).not.toBeInTheDocument()
    expectObserved([scroller, ...scroller.children])
    expect(resizeObserved()).not.toContain(first)
  })

  it('a remounted scroller is observed and the old one forgotten', () => {
    const wasAtBottom: RefObject<boolean> = { current: true }
    const view = render(<Harness rows={['a', 'b']} wasAtBottom={wasAtBottom} scrollerKey="one" />)
    const old = scrollerEl()
    const oldRows = [...old.children]
    expect(resizeObserved()).toContain(old)

    view.rerender(<Harness rows={['a', 'b']} wasAtBottom={wasAtBottom} scrollerKey="two" />)

    const fresh = scrollerEl()
    expect(fresh).not.toBe(old)
    expect(resizeObserved()).toHaveLength(1 + fresh.children.length)
    expect(resizeObserved()).toEqual(expect.arrayContaining([fresh, ...fresh.children]))
    expect(resizeObserved()).not.toContain(old)
    for (const row of oldRows) expect(resizeObserved()).not.toContain(row)
  })
})

describe('useStickToBottom — when a callback acts', () => {
  it('a callback with nothing changed since settle writes nothing; a changed height writes once', () => {
    const onMeasured = vi.fn()
    const { wasAtBottom, scroller } = mountSettled({ onMeasured })
    // The precondition: settle() measured the reader at the bottom, and told the component.
    expect(wasAtBottom.current).toBe(true)
    expect(onMeasured).toHaveBeenLastCalledWith(true)

    const same = giveLayout(scroller, AT_BOTTOM)
    fireResize()
    expect(same.writes).toEqual([])

    const grown = giveLayout(scroller, { ...AT_BOTTOM, scrollHeight: 1040 })
    fireResize()
    expect(grown.writes).toEqual([1040])
    expect(wasAtBottom.current).toBe(true)
  })

  it('suspended() and a reader off the bottom each hold it off alone', () => {
    const state = { suspended: true }
    const { wasAtBottom, scroller } = mountSettled({ suspended: () => state.suspended })

    // Only `suspended` says no: the reader is at the bottom.
    expect(wasAtBottom.current).toBe(true)
    const heldBySuspension = giveLayout(scroller, { ...AT_BOTTOM, scrollHeight: 1040 })
    fireResize()
    expect(heldBySuspension.writes).toEqual([])

    // Only the reader says no: nothing is suspended.
    state.suspended = false
    wasAtBottom.current = false
    const heldByReader = giveLayout(scroller, { ...AT_BOTTOM, scrollHeight: 1080 })
    fireResize()
    expect(heldByReader.writes).toEqual([])

    // The positive: both cleared, a fresh growth is acted on.
    wasAtBottom.current = true
    const acted = giveLayout(scroller, { ...AT_BOTTOM, scrollHeight: 1120 })
    fireResize()
    expect(acted.writes).toEqual([1120])
  })

  it('a height change seen while held off is not acted on by a later unchanged notification', () => {
    const { wasAtBottom, scroller } = mountSettled()
    wasAtBottom.current = false

    // Seen while the reader is off the bottom: recorded, not acted on.
    const seen = giveLayout(scroller, { ...AT_BOTTOM, scrollHeight: 1040 })
    fireResize()
    expect(seen.writes).toEqual([])

    // The reader is back at the bottom, but nothing has changed since: still nothing.
    // A build that records the height only in settle() writes [1040] here.
    wasAtBottom.current = true
    const unchanged = giveLayout(scroller, { ...AT_BOTTOM, scrollHeight: 1040 })
    fireResize()
    expect(unchanged.writes).toEqual([])

    // The positive: a real change now acts.
    const grown = giveLayout(scroller, { ...AT_BOTTOM, scrollHeight: 1080 })
    fireResize()
    expect(grown.writes).toEqual([1080])
  })
})
