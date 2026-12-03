/**
 * `Dialog` (gh-34 Req 5, decisions 10, 11): the modal the new-channel form sits in — a portal into
 * `document.body`, named by its title, holding focus, and the top layer for Escape.
 *
 * It is built without `<dialog>.showModal()` (jsdom 29 has none), so what a test sees is the
 * `role="dialog"` element and the keys it handles. The backdrop has no role and a Vitest test may
 * not use a `data-testid`, so it is found by the plan's `inset-0` class.
 * Red: `Failed to resolve import "./Dialog"` for the whole file — every test needs it.
 */

import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createRef, type ReactNode, type RefObject } from 'react'
import { describe, expect, it, vi } from 'vitest'

import { Dialog } from './Dialog'

const FOCUSABLE = 'a[href], button, input, select, textarea, [tabindex]:not([tabindex="-1"])'

function controls(dialog: HTMLElement): HTMLElement[] {
  return Array.from(dialog.querySelectorAll<HTMLElement>(FOCUSABLE))
}

function Form() {
  return (
    <>
      <input aria-label="First" />
      <input aria-label="Second" />
      <button type="button">Last</button>
    </>
  )
}

interface Options {
  open?: boolean
  onClose?: () => void
  initialFocus?: RefObject<HTMLElement | null>
  children?: ReactNode
}

function ui({ open = true, onClose = () => {}, initialFocus, children = <Form /> }: Options = {}) {
  return (
    <div data-testid="parent">
      <button type="button">Opener</button>
      <Dialog open={open} title="New channel" onClose={onClose} initialFocus={initialFocus}>
        {children}
      </Dialog>
    </div>
  )
}

describe('Dialog', () => {
  it('renders nothing while closed; open, a modal dialog named by its title, in document.body outside the parent’s node', () => {
    const { container, rerender } = render(ui({ open: false }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.queryByLabelText('First')).not.toBeInTheDocument()

    // The positive half: the same props, open, show it.
    rerender(ui({ open: true }))
    const dialog = screen.getByRole('dialog', { name: 'New channel' })
    expect(dialog).toHaveAttribute('aria-modal', 'true')
    expect(screen.getByRole('heading', { name: 'New channel' })).toBeVisible()
    expect(dialog).toContainElement(screen.getByLabelText('First'))
    expect(document.body).toContainElement(dialog)
    expect(container).not.toContainElement(dialog)
  })

  it('focuses initialFocus when given, else the first control', () => {
    const second = createRef<HTMLInputElement>()
    const withRef = render(
      ui({
        initialFocus: second,
        children: (
          <>
            <input aria-label="First" />
            <input aria-label="Second" ref={second} />
          </>
        ),
      }),
    )
    expect(screen.getByLabelText('Second')).toHaveFocus()
    withRef.unmount()

    render(ui())
    const dialog = screen.getByRole('dialog')
    const [first] = controls(dialog)
    expect(first).toBeDefined()
    expect(first).toHaveFocus()
    // Focus is inside the dialog, not on the opener behind it.
    expect(screen.getByRole('button', { name: 'Opener' })).not.toHaveFocus()
  })

  it('Tab from the last control goes to the first; Shift+Tab from the first to the last', async () => {
    const user = userEvent.setup()
    render(ui())
    const dialog = screen.getByRole('dialog')
    const all = controls(dialog)
    expect(all.length).toBeGreaterThan(2)
    const first = all[0]
    const last = all[all.length - 1]

    // The opener sits before the portal in the document, so a Tab that escaped the dialog would land on it.
    last.focus()
    await user.tab()
    expect(first).toHaveFocus()

    await user.tab({ shift: true })
    expect(last).toHaveFocus()
  })

  it('Escape calls onClose once and never reaches a parent’s onKeyDown; another key does', async () => {
    const user = userEvent.setup()
    const onClose = vi.fn()
    const parentKey = vi.fn()
    render(
      <div onKeyDown={(event) => parentKey(event.key)}>
        <Dialog open title="New channel" onClose={onClose}>
          <Form />
        </Dialog>
      </div>,
    )

    // A character key bubbles through the React tree to the parent and closes nothing.
    await user.keyboard('a')
    expect(parentKey).toHaveBeenCalledWith('a')
    expect(onClose).not.toHaveBeenCalled()

    parentKey.mockClear()
    await user.keyboard('{Escape}')
    expect(onClose).toHaveBeenCalledTimes(1)
    expect(parentKey).not.toHaveBeenCalled()
  })

  it('a press on the backdrop calls onClose; a press inside the card does not', () => {
    const onClose = vi.fn()
    render(ui({ onClose }))
    const dialog = screen.getByRole('dialog')
    const backdrop = document.body.querySelector<HTMLElement>('.inset-0')
    expect(backdrop).not.toBeNull()
    expect(backdrop).not.toBe(dialog)

    fireEvent.pointerDown(dialog)
    fireEvent.pointerDown(screen.getByLabelText('First'))
    expect(onClose).not.toHaveBeenCalled()

    fireEvent.pointerDown(backdrop as HTMLElement)
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('closing returns focus to what had it when it opened', () => {
    const { rerender } = render(ui({ open: false }))
    const opener = screen.getByRole('button', { name: 'Opener' })
    opener.focus()
    expect(opener).toHaveFocus()

    rerender(ui({ open: true }))
    expect(opener).not.toHaveFocus()
    expect(screen.getByRole('dialog')).toContainElement(document.activeElement as HTMLElement)

    rerender(ui({ open: false }))
    expect(opener).toHaveFocus()
  })

  it('the card carries focus-on-paper', () => {
    render(ui())

    expect(screen.getByRole('dialog')).toHaveClass('focus-on-paper')
  })
})
