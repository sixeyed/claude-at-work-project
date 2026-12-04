/**
 * The resize handle (gh-41 Req 3, 4; plan decisions 11, 12, 12a): a focusable vertical
 * separator that moves with the arrows, resets with Enter or a double-click, follows the pointer
 * during a drag, and saves only when something changed.
 *
 * The handle is controlled: it is given the width shown (`value`) and its reach, and tells the
 * caller what happened through `onChange` (live), `onCommit` (save) and `onCancel` (the drag
 * never ended in a save). Pointer and key events are dispatched on the handle; jsdom's
 * `PointerEvent` takes `clientX` and `pointerId` (checked in the installed jsdom), and has no
 * `setPointerCapture`, which a test that cares defines on the element.
 */

import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { ResizeHandle, type ResizeHandleProps } from './ResizeHandle'

afterEach(() => document.documentElement.removeAttribute('data-resizing'))

const POINTER = 7

function setUp(props: Partial<ResizeHandleProps> = {}) {
  const onChange = vi.fn()
  const onCommit = vi.fn()
  const onCancel = vi.fn()
  const view = render(
    <ResizeHandle
      label="Resize sidebar"
      value={256}
      min={192}
      max={384}
      defaultValue={256}
      grows="right"
      onChange={onChange}
      onCommit={onCommit}
      onCancel={onCancel}
      {...props}
    />,
  )
  const handle = screen.getByRole('separator', { name: props.label ?? 'Resize sidebar' })
  return { ...view, handle, onChange, onCommit, onCancel }
}

const key = (handle: HTMLElement, name: string) => fireEvent.keyDown(handle, { key: name })
const down = (handle: HTMLElement, x: number) =>
  fireEvent.pointerDown(handle, { clientX: x, pointerId: POINTER })
const move = (handle: HTMLElement, x: number) =>
  fireEvent.pointerMove(handle, { clientX: x, pointerId: POINTER })
const up = (handle: HTMLElement, x: number) =>
  fireEvent.pointerUp(handle, { clientX: x, pointerId: POINTER })
const resizing = () => document.documentElement.hasAttribute('data-resizing')

describe('ResizeHandle — what it is', () => {
  it('is a vertical separator in the Tab order, named, with its value and reach', () => {
    const { handle } = setUp()

    expect(handle).toHaveAttribute('aria-orientation', 'vertical')
    expect(handle).toHaveAttribute('aria-valuenow', '256')
    expect(handle).toHaveAttribute('aria-valuemin', '192')
    expect(handle).toHaveAttribute('aria-valuemax', '384')
    expect(handle).toHaveAttribute('tabindex', '0')
    expect(handle).toHaveClass('w-11', 'cursor-col-resize')
  })

  it('is named what it is given', () => {
    setUp({ label: 'Resize panel', value: 320, min: 256, max: 640 })

    expect(screen.getByRole('separator', { name: 'Resize panel' })).toHaveAttribute(
      'aria-valuenow',
      '320',
    )
  })
})

describe('ResizeHandle — the keyboard', () => {
  it('Right and Left move a sidebar edge 16px', () => {
    const { handle, onCommit } = setUp()

    key(handle, 'ArrowRight')
    expect(onCommit).toHaveBeenLastCalledWith(272)

    key(handle, 'ArrowLeft')
    expect(onCommit).toHaveBeenLastCalledWith(240)
    expect(onCommit).toHaveBeenCalledTimes(2)
  })

  it('Right and Left move a right-column edge the other way', () => {
    const { handle, onCommit } = setUp({ grows: 'left', value: 320, min: 256, max: 640 })

    key(handle, 'ArrowRight')
    expect(onCommit).toHaveBeenLastCalledWith(304)

    key(handle, 'ArrowLeft')
    expect(onCommit).toHaveBeenLastCalledWith(336)
  })

  it('an arrow stops at the reach and saves nothing there', () => {
    const top = setUp({ value: 384 })
    key(top.handle, 'ArrowRight')
    expect(top.onCommit).not.toHaveBeenCalled()
    // The positive half: the other way from the same place does save.
    key(top.handle, 'ArrowLeft')
    expect(top.onCommit).toHaveBeenCalledWith(368)
    top.unmount()

    const bottom = setUp({ value: 192 })
    key(bottom.handle, 'ArrowLeft')
    expect(bottom.onCommit).not.toHaveBeenCalled()
    key(bottom.handle, 'ArrowRight')
    expect(bottom.onCommit).toHaveBeenCalledWith(208)
  })

  it('an arrow at a reach the window set leaves the saved width alone', () => {
    // 384 is saved but only 324 shows: the window set the reach.
    const { handle, onCommit } = setUp({ value: 324, max: 324 })

    key(handle, 'ArrowRight')
    expect(onCommit).not.toHaveBeenCalled()

    key(handle, 'ArrowLeft')
    expect(onCommit).toHaveBeenCalledWith(308)
  })

  it('Enter and a double-click put the default back', () => {
    const entered = setUp({ value: 300 })
    key(entered.handle, 'Enter')
    expect(entered.onCommit).toHaveBeenCalledWith(256)
    entered.unmount()

    const clicked = setUp({ value: 300 })
    fireEvent.doubleClick(clicked.handle)
    expect(clicked.onCommit).toHaveBeenCalledWith(256)
    clicked.unmount()

    // At the default there is nothing to put back, so nothing is saved.
    const resting = setUp({ value: 256 })
    key(resting.handle, 'Enter')
    fireEvent.doubleClick(resting.handle)
    expect(resting.onCommit).not.toHaveBeenCalled()
  })

  it('other keys do nothing', () => {
    const { handle, onCommit } = setUp()

    key(handle, 'ArrowUp')
    key(handle, ' ')
    expect(onCommit).not.toHaveBeenCalled()

    key(handle, 'ArrowRight')
    expect(onCommit).toHaveBeenCalledWith(272)
  })
})

describe('ResizeHandle — a drag', () => {
  it('follows the pointer and saves only on release', () => {
    const { handle, onChange, onCommit, onCancel } = setUp()

    down(handle, 100)
    move(handle, 140)

    expect(onChange).toHaveBeenLastCalledWith(296)
    expect(onCommit).not.toHaveBeenCalled()

    up(handle, 140)

    expect(onCommit).toHaveBeenCalledTimes(1)
    expect(onCommit).toHaveBeenCalledWith(296)
    expect(onCancel).not.toHaveBeenCalled()
  })

  it('a right-column edge grows as the pointer moves left', () => {
    const { handle, onChange, onCommit } = setUp({ grows: 'left', value: 320, min: 256, max: 640 })

    down(handle, 500)
    move(handle, 460)
    expect(onChange).toHaveBeenLastCalledWith(360)

    move(handle, 540)
    expect(onChange).toHaveBeenLastCalledWith(280)

    up(handle, 540)
    expect(onCommit).toHaveBeenCalledWith(280)
  })

  it('a press that doesn’t move saves nothing', () => {
    const still = setUp()
    down(still.handle, 100)
    up(still.handle, 100)
    expect(still.onCancel).toHaveBeenCalledTimes(1)
    expect(still.onCommit).not.toHaveBeenCalled()
    still.unmount()

    // Moved out and back to where it began: the same as not moving.
    const back = setUp()
    down(back.handle, 100)
    move(back.handle, 140)
    expect(back.onChange).toHaveBeenLastCalledWith(296)
    move(back.handle, 100)
    up(back.handle, 100)
    expect(back.onCancel).toHaveBeenCalledTimes(1)
    expect(back.onCommit).not.toHaveBeenCalled()
  })

  it('is held to the reach', () => {
    const { handle, onChange } = setUp()

    down(handle, 100)
    move(handle, 600)
    expect(onChange).toHaveBeenLastCalledWith(384)

    move(handle, -600)
    expect(onChange).toHaveBeenLastCalledWith(192)
  })

  it('Escape mid-drag puts the start width back and saves nothing', () => {
    const { handle, onChange, onCommit, onCancel } = setUp()

    // At rest, Escape is nobody's: nothing is cancelled.
    key(document.body, 'Escape')
    expect(onCancel).not.toHaveBeenCalled()

    down(handle, 100)
    move(handle, 140)
    expect(onChange).toHaveBeenLastCalledWith(296)
    const unhandled = fireEvent.keyDown(document.body, { key: 'Escape' })

    expect(unhandled).toBe(false) // preventDefault: the key was taken
    expect(onCancel).toHaveBeenCalledTimes(1)
    expect(resizing()).toBe(false)

    up(handle, 140)
    expect(onCommit).not.toHaveBeenCalled()

    // The positive half: a second drag, with no Escape, does commit.
    down(handle, 100)
    move(handle, 150)
    up(handle, 150)
    expect(onCommit).toHaveBeenCalledWith(306)
  })

  it('a cancelled pointer is an Escape', () => {
    const { handle, onCommit, onCancel } = setUp()

    down(handle, 100)
    move(handle, 140)
    fireEvent.pointerCancel(handle, { pointerId: POINTER })

    expect(onCancel).toHaveBeenCalledTimes(1)
    expect(onCommit).not.toHaveBeenCalled()
    expect(resizing()).toBe(false)
  })

  it('unmounting mid-drag cancels it; unmounting at rest does not', () => {
    const dragging = setUp()
    down(dragging.handle, 100)
    move(dragging.handle, 140)
    dragging.unmount()

    expect(dragging.onCancel).toHaveBeenCalledTimes(1)
    expect(dragging.onCommit).not.toHaveBeenCalled()
    expect(resizing()).toBe(false)

    const resting = setUp()
    resting.unmount()
    expect(resting.onCancel).not.toHaveBeenCalled()
  })

  it('a re-render mid-drag does not cancel it', () => {
    const { handle, rerender, onCancel, onCommit } = setUp()
    down(handle, 100)
    move(handle, 140)

    // The caller's callbacks are new functions every render, as a component's are.
    rerender(
      <ResizeHandle
        label="Resize sidebar"
        value={296}
        min={192}
        max={384}
        defaultValue={256}
        grows="right"
        onChange={() => undefined}
        onCommit={onCommit}
        onCancel={() => onCancel()}
      />,
    )

    expect(onCancel).not.toHaveBeenCalled()
    expect(resizing()).toBe(true)
  })

  it('the page shows resizing only during a drag', () => {
    const { handle, unmount } = setUp()
    expect(resizing()).toBe(false)

    down(handle, 100)
    expect(resizing()).toBe(true)
    move(handle, 140)
    up(handle, 140)
    expect(resizing()).toBe(false)

    down(handle, 100)
    expect(resizing()).toBe(true)
    key(document.body, 'Escape')
    expect(resizing()).toBe(false)

    down(handle, 100)
    expect(resizing()).toBe(true)
    unmount()
    expect(resizing()).toBe(false)
  })

  it('captures the pointer where the browser can', () => {
    const captured = setUp()
    const capture = vi.fn()
    captured.handle.setPointerCapture = capture
    down(captured.handle, 100)
    expect(capture).toHaveBeenCalledWith(POINTER)
    captured.unmount()

    // Without the method (jsdom has none) the drag still goes through.
    const bare = setUp()
    expect(bare.handle.setPointerCapture).toBeUndefined()
    down(bare.handle, 100)
    move(bare.handle, 140)
    up(bare.handle, 140)
    expect(bare.onCommit).toHaveBeenCalledWith(296)
  })
})
