/**
 * `IconButton` (gh-31 Req 4, 8): 44 by 44, named by `label`, the icon hidden from assistive tech.
 * Red: `Failed to resolve import "./IconButton"` for the whole file.
 */

import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { IconButton } from './IconButton'
import { MenuIcon } from './icons'

describe('IconButton', () => {
  it('is named by its label, and the icon is hidden', () => {
    render(
      <IconButton label="Open sidebar">
        <MenuIcon />
      </IconButton>,
    )

    const button = screen.getByRole('button', { name: 'Open sidebar' })
    expect(button).toHaveAttribute('type', 'button')
    const icon = button.querySelector('svg')
    expect(icon).toHaveAttribute('aria-hidden', 'true')
    expect(button.textContent).toBe('')
  })

  it('is 44 by 44', () => {
    render(
      <IconButton label="More">
        <MenuIcon />
      </IconButton>,
    )

    expect(screen.getByRole('button', { name: 'More' })).toHaveClass('size-11', 'rounded-lg')
  })

  it('on paper it is outlined; on ink it is transparent and lifts on hover', () => {
    render(
      <>
        <IconButton label="paper" tone="paper">
          <MenuIcon />
        </IconButton>
        <IconButton label="ink" tone="ink">
          <MenuIcon />
        </IconButton>
      </>,
    )

    const paper = screen.getByRole('button', { name: 'paper' })
    expect(paper).toHaveClass('bg-surface-sunken', 'border-2', 'border-ink')
    const ink = screen.getByRole('button', { name: 'ink' })
    expect(ink).toHaveClass('bg-transparent', 'hover:bg-ink-raised')
    expect(ink).not.toHaveClass('border-ink')
  })

  it('quiet: borderless, shadowless and ink-muted at rest; a 2px ink border on hover, focus-visible and aria-expanded; still 44px', () => {
    render(
      <IconButton label="quiet" tone="quiet">
        <MenuIcon />
      </IconButton>,
    )

    const button = screen.getByRole('button', { name: 'quiet' })
    expect(button).toHaveClass(
      'border-0',
      'border-ink',
      'bg-transparent',
      'text-ink-muted',
      'hover:border-2',
      'focus-visible:border-2',
      'aria-expanded:border-2',
      'size-11',
    )
    // At rest the 2px border must not be there: only the prefixed variants draw it.
    expect(button).not.toHaveClass('border-2')
    expect(Array.from(button.classList).filter((name) => /^shadow/.test(name))).toEqual([])
    expect(button.className).not.toContain('undefined')
    // The positive half: the paper tone is the one with the unprefixed border.
    render(
      <IconButton label="paper">
        <MenuIcon />
      </IconButton>,
    )
    expect(screen.getByRole('button', { name: 'paper' })).toHaveClass('border-2')
  })

  it('passes its other attributes to the button', () => {
    render(
      <IconButton label="Toggle" aria-expanded="true" disabled>
        <MenuIcon />
      </IconButton>,
    )

    const button = screen.getByRole('button', { name: 'Toggle' })
    expect(button).toHaveAttribute('aria-expanded', 'true')
    expect(button).toBeDisabled()
  })
})
