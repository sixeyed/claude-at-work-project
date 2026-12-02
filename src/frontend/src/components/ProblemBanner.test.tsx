/**
 * `ProblemBanner` in Pop (gh-31 Req 9): the problem's text in `danger` with a 2px outline in
 * that colour and no soft fill. The component exists, so these tests run at red.
 */

import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { ProblemError } from '../lib/api/client'
import { ProblemBanner } from './ProblemBanner'

describe('ProblemBanner', () => {
  it('is an alert with Pop’s outline and no fill', () => {
    render(<ProblemBanner error={new ProblemError(409, 'A channel with that name already exists.', 'Conflict', {})} />)

    const banner = screen.getByRole('alert')
    expect(banner).toHaveTextContent('A channel with that name already exists.')
    expect(banner).toHaveClass('border-2', 'border-danger', 'text-danger')
    expect(banner).not.toHaveClass('bg-danger-surface')
  })

  it('says nothing when there is no error', () => {
    // Beside the test above, which finds the alert for the same component given an error.
    const { container } = render(<ProblemBanner error={null} />)

    expect(container).toBeEmptyDOMElement()
  })
})
