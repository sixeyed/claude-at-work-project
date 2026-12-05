/**
 * The chips under a message.
 *
 * Queried by role and accessible name — `data-testid` belongs to the acceptance
 * suite, and a Vitest test neither adds nor reads one. That the chips are
 * buttons with names a screen reader can say is part of what is being asserted,
 * not an accident of how the query was written.
 */

import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import { ReactionBar } from './ReactionBar'

describe('ReactionBar', () => {
  it('renders nothing when nobody has reacted', () => {
    // An unreacted message has to look exactly as it did before this feature.
    const { container } = render(<ReactionBar reactions={[]} onToggle={() => undefined} />)

    expect(container).toBeEmptyDOMElement()
  })

  it('shows a count per emoji', () => {
    render(
      <ReactionBar
        reactions={[
          { emoji: 'thumbsup', count: 3, reacted: false },
          { emoji: 'heart', count: 1, reacted: true },
        ]}
        onToggle={() => undefined}
      />,
    )

    expect(screen.getByRole('button', { name: /thumbs up/i })).toHaveTextContent('3')
    expect(screen.getByRole('button', { name: /heart/i })).toHaveTextContent('1')
  })

  it('says which reactions are mine, for a screen reader and not only in colour', () => {
    render(
      <ReactionBar
        reactions={[
          { emoji: 'heart', count: 1, reacted: true },
          { emoji: 'eyes', count: 2, reacted: false },
        ]}
        onToggle={() => undefined}
      />,
    )

    expect(screen.getByRole('button', { name: /heart/i })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: /eyes/i })).toHaveAttribute('aria-pressed', 'false')
  })

  it('my reaction is lime; every chip is a 44px target with a 32px pill (gh-31 decision 19)', () => {
    render(
      <ReactionBar
        reactions={[
          { emoji: 'heart', count: 1, reacted: true },
          { emoji: 'eyes', count: 2, reacted: false },
        ]}
        onToggle={() => undefined}
      />,
    )

    const mine = screen.getByRole('button', { name: /heart/i })
    const theirs = screen.getByRole('button', { name: /eyes/i })
    expect(mine).toHaveAttribute('aria-pressed', 'true')
    expect(mine.querySelector('.bg-you')).not.toBeNull()
    expect(mine.querySelector('.bg-surface-sunken')).toBeNull()
    expect(theirs.querySelector('.bg-surface-sunken')).not.toBeNull()
    expect(theirs.querySelector('.bg-you')).toBeNull()
    for (const chip of [mine, theirs]) {
      expect(chip).toHaveClass('min-h-11')
      expect(chip.querySelector('.rounded-full')).toHaveClass('h-8', 'rounded-full', 'border-2', 'border-ink')
    }
  })

  it('read only shows counts without buttons (gh-50 Req 11, decision 22)', async () => {
    const onToggle = vi.fn()
    const reactions = [
      { emoji: 'thumbsup', count: 3, reacted: false },
      { emoji: 'heart', count: 1, reacted: true },
    ]
    const { container, rerender } = render(
      <ReactionBar reactions={reactions} onToggle={onToggle} readOnly={false} />,
    )
    // The positive: the same reactions are buttons when the viewer may react.
    expect(screen.getAllByRole('button')).toHaveLength(2)

    rerender(<ReactionBar reactions={reactions} onToggle={onToggle} readOnly />)

    expect(screen.queryAllByRole('button')).toHaveLength(0)
    // What was there stays visible: each count is on screen, as text.
    expect(container).toHaveTextContent('3')
    expect(container).toHaveTextContent('1')
    await userEvent.click(screen.getByText('3'))
    expect(onToggle).not.toHaveBeenCalled()
  })

  it('toggles the emoji that was clicked', async () => {
    const onToggle = vi.fn()
    render(
      <ReactionBar
        reactions={[
          { emoji: 'heart', count: 1, reacted: true },
          { emoji: 'eyes', count: 2, reacted: false },
        ]}
        onToggle={onToggle}
      />,
    )

    await userEvent.click(screen.getByRole('button', { name: /eyes/i }))

    expect(onToggle).toHaveBeenCalledWith('eyes')
    expect(onToggle).toHaveBeenCalledTimes(1)
  })
})
