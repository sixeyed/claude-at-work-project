/**
 * `TextField` (gh-31 Req 4, 7, 8, 9): a visible label tied to the input, an error that is text
 * and not only colour, a 44px card field with the focused pop.
 * Red: `Failed to resolve import "./TextField"` for the whole file.
 */

import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { TextField } from './TextField'

describe('TextField', () => {
  it('has a visible label tied to the input', () => {
    render(<TextField label="Channel name" />)

    const input = screen.getByLabelText('Channel name')
    expect(input.tagName).toBe('INPUT')
    const label = screen.getByText('Channel name')
    expect(label).toBeVisible()
    expect(label).toHaveClass('font-bold')
  })

  it('an error is text, described and marked invalid', () => {
    render(<TextField label="Name" error="That name is taken." />)

    const input = screen.getByLabelText('Name')
    expect(input).toHaveAttribute('aria-invalid', 'true')
    expect(input).toHaveAccessibleDescription('That name is taken.')
    expect(screen.getByText('That name is taken.')).toBeVisible()
    expect(input).toHaveClass('border-danger')
    // gh-34 decision 23: the error is announced when it appears, and is the field's description.
    const alert = screen.getByRole('alert')
    expect(alert).toHaveTextContent('That name is taken.')
    expect(input.getAttribute('aria-describedby')).toBe(alert.id)
  })

  it('with no error, nothing is invalid', () => {
    render(<TextField label="Name" />)

    // The guard's positive is the test above: with an error there is exactly this one alert.
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    const input = screen.getByLabelText('Name')
    expect(input).not.toHaveAttribute('aria-invalid')
    expect(input).toHaveAccessibleDescription('')
    expect(input).not.toHaveClass('border-danger')
  })

  it('is a 44px card field with the focused pop', () => {
    render(<TextField label="Name" />)

    expect(screen.getByLabelText('Name')).toHaveClass(
      'bg-surface',
      'border-2',
      'border-ink',
      'rounded-lg',
      'min-h-11',
      'focus-visible:shadow-pop-focus',
    )
  })

  it('passes the input’s own attributes through', () => {
    render(<TextField label="Name" name="displayName" placeholder="Ada" defaultValue="Ada" />)

    const input = screen.getByLabelText('Name')
    expect(input).toHaveAttribute('name', 'displayName')
    expect(input).toHaveAttribute('placeholder', 'Ada')
    expect(input).toHaveValue('Ada')
  })

  it('two fields keep their own labels', () => {
    render(
      <>
        <TextField label="First" />
        <TextField label="Second" />
      </>,
    )

    expect(screen.getByLabelText('First')).not.toBe(screen.getByLabelText('Second'))
  })
})
