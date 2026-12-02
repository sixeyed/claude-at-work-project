/**
 * `CountPill` (gh-31 Req 4, 6): the unread pill is paper, the "about you" pill is lime.
 * Red: `Failed to resolve import "./CountPill"` for the whole file.
 */

import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { CountPill } from './CountPill'

describe('CountPill', () => {
  it('shows its children as text and keeps its label', () => {
    render(
      <CountPill tone="unread" aria-label="3 unread messages">
        3
      </CountPill>,
    )

    const pill = screen.getByLabelText('3 unread messages')
    expect(pill.textContent).toBe('3')
  })

  it('unread is paper with ink text; you is lime', () => {
    render(
      <>
        <CountPill tone="unread" aria-label="unread">
          1
        </CountPill>
        <CountPill tone="you" aria-label="you">
          @2
        </CountPill>
      </>,
    )

    const unread = screen.getByLabelText('unread')
    expect(unread).toHaveClass('bg-surface-sunken', 'text-ink')
    expect(unread).not.toHaveClass('bg-you')
    const you = screen.getByLabelText('you')
    expect(you).toHaveClass('bg-you', 'text-you-ink')
    expect(you).not.toHaveClass('bg-surface-sunken')
    for (const pill of [unread, you]) {
      expect(pill).toHaveClass('rounded-full', 'font-bold', 'min-w-[22px]', 'h-[22px]')
    }
  })
})
