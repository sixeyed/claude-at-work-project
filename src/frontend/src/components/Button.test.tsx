/**
 * `Button` (gh-31 Req 4, 7, 9): the one hand-built-button replacement. Its look is the token
 * utility classes — Vitest blanks every CSS import, so a class is all a unit test can see
 * (decision 23); its behaviour is by role and name.
 *
 * Red: `Failed to resolve import "./Button"` for the whole file — every test needs it.
 */

import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import { Button } from './Button'

describe('Button', () => {
  it('is a button named by its text, and type="button" unless told', () => {
    const { rerender } = render(<Button>Save</Button>)

    expect(screen.getByRole('button', { name: 'Save' })).toHaveAttribute('type', 'button')

    // The neighbour: a form's own submit passes through, so "always button" isn't what it does.
    rerender(<Button type="submit">Save</Button>)
    expect(screen.getByRole('button', { name: 'Save' })).toHaveAttribute('type', 'submit')
  })

  it('is primary by default: violet with an ink outline and the pop shadow', () => {
    render(<Button>Send</Button>)

    const button = screen.getByRole('button', { name: 'Send' })
    expect(button).toHaveClass(
      'bg-accent',
      'text-accent-ink',
      'border-2',
      'border-ink',
      'rounded-lg',
      'shadow-pop',
      'min-h-11',
      'px-5',
      'font-bold',
    )
  })

  it('secondary is lime with ink text, and not violet', () => {
    render(<Button variant="secondary">Join</Button>)

    const button = screen.getByRole('button', { name: 'Join' })
    expect(button).toHaveClass('bg-you', 'text-you-ink', 'shadow-pop')
    expect(button).not.toHaveClass('bg-accent')
  })

  it('plain is a card with no shadow, paper on hover', () => {
    render(<Button variant="plain">Cancel</Button>)

    const button = screen.getByRole('button', { name: 'Cancel' })
    expect(button).toHaveClass('bg-surface', 'border-2', 'border-ink', 'hover:bg-surface-sunken')
    expect(button).not.toHaveClass('shadow-pop')
    expect(button).not.toHaveClass('bg-accent')
  })

  it('danger is an outlined card in danger, with no danger fill', () => {
    render(<Button variant="danger">Remove</Button>)

    const button = screen.getByRole('button', { name: 'Remove' })
    expect(button).toHaveClass('bg-surface', 'text-danger', 'border-2', 'border-danger')
    expect(button).not.toHaveClass('bg-danger')
    expect(button).not.toHaveClass('shadow-pop')
  })

  it.each(['primary', 'secondary'] as const)('%s lifts on hover and sinks when pressed', (variant) => {
    render(<Button variant={variant}>Go</Button>)

    expect(screen.getByRole('button', { name: 'Go' })).toHaveClass(
      'hover:-translate-x-0.5',
      'hover:-translate-y-0.5',
      'hover:shadow-pop-lg',
      'active:translate-x-1',
      'active:translate-y-1',
      'active:shadow-none',
    )
  })

  it('disabled cannot be clicked and drops its shadow', async () => {
    const onClick = vi.fn()
    render(
      <>
        <Button disabled onClick={onClick}>
          Off
        </Button>
        <Button onClick={onClick}>On</Button>
      </>,
    )

    expect(screen.getByRole('button', { name: 'Off' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Off' })).toHaveClass('disabled:opacity-40', 'disabled:shadow-none')
    await userEvent.click(screen.getByRole('button', { name: 'Off' }))
    expect(onClick).not.toHaveBeenCalled()
    // The positive half: the same handler on the enabled one is called.
    await userEvent.click(screen.getByRole('button', { name: 'On' }))
    expect(onClick).toHaveBeenCalledTimes(1)
  })

  it('never suppresses the focus ring', () => {
    render(
      <>
        <Button>a</Button>
        <Button variant="secondary">b</Button>
        <Button variant="plain">c</Button>
        <Button variant="danger">d</Button>
      </>,
    )

    for (const button of screen.getAllByRole('button')) {
      expect(button.className).not.toMatch(/outline-/)
    }
  })

  it('passes its other attributes and its ref to the button', () => {
    let element: HTMLButtonElement | null = null
    render(
      <Button
        aria-label="Named"
        ref={(node) => {
          element = node
        }}
      >
        x
      </Button>,
    )

    expect(screen.getByRole('button', { name: 'Named' })).toBe(element)
  })
})
