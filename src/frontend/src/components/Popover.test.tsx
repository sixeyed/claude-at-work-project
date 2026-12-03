/**
 * `Popover` (gh-31 Req 4): the one menu surface — a card with the large pop shadow. It must pass
 * `role`, the name, handlers and its ref straight through: the message menu depends on all of them.
 * Red: `Failed to resolve import "./Popover"` for the whole file.
 */

import { render, screen } from '@testing-library/react'
import { createRef } from 'react'
import { describe, expect, it } from 'vitest'

import { Popover } from './Popover'

describe('Popover', () => {
  it('passes role, name and ref through', () => {
    const ref = createRef<HTMLDivElement>()
    render(
      <Popover ref={ref} role="menu" aria-label="Message actions menu" id="menu-1" style={{ top: 12 }}>
        <button type="button" role="menuitem">
          Edit
        </button>
      </Popover>,
    )

    const menu = screen.getByRole('menu', { name: 'Message actions menu' })
    expect(ref.current).toBe(menu)
    expect(menu).toHaveAttribute('id', 'menu-1')
    expect(menu).toHaveStyle({ top: '12px' })
    expect(screen.getByRole('menuitem', { name: 'Edit' })).toBeInTheDocument()
  })

  it('sets the paper focus ring', () => {
    render(<Popover role="menu" aria-label="X" />)

    // A paper island inside the ink sidebar must keep its violet ring (gh-34 decision 12).
    expect(screen.getByRole('menu', { name: 'X' })).toHaveClass('focus-on-paper')
  })

  it('is a card with the large pop shadow', () => {
    render(<Popover role="menu" aria-label="X" />)

    expect(screen.getByRole('menu', { name: 'X' })).toHaveClass(
      'bg-surface',
      'border-2',
      'border-ink',
      'rounded-xl',
      'shadow-pop-lg',
    )
  })
})
