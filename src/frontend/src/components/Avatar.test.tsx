/**
 * `Avatar` (gh-31 Req 11, decisions 15, 16): initials on one of three tones chosen from the
 * *id*. The ids `'a'`, `'c'` and `'foo'` give tones 2, 3 and 1 (see `avatarTone.test.ts`);
 * literal classes here, so nothing from the missing module drives the test.
 * Red: `Failed to resolve import "./Avatar"` for the whole file.
 */

import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { Avatar } from './Avatar'

describe('Avatar', () => {
  it('shows initials, hidden from assistive tech', () => {
    render(<Avatar userId="a" name="Ada Lovelace" size={44} />)

    const avatar = screen.getByText('AL')
    expect(avatar).toHaveAttribute('aria-hidden', 'true')
  })

  it('takes its colour from the id, not the name', () => {
    render(
      <>
        <Avatar userId="a" name="Same Name" size={28} />
        <Avatar userId="c" name="Same Name" size={28} />
        <Avatar userId="foo" name="Same Name" size={28} />
      </>,
    )

    const [a, c, foo] = screen.getAllByText('SN')
    expect(a).toHaveClass('bg-avatar-2')
    expect(c).toHaveClass('bg-avatar-3')
    expect(foo).toHaveClass('bg-avatar-1')
    // The same name with two ids gives two tones, so the name isn't what decides it.
    expect(a.className).not.toBe(c.className)
  })

  it('has each size’s box and corners', () => {
    render(
      <>
        <Avatar userId="a" name="Big One" size={44} />
        <Avatar userId="a" name="Mid One" size={28} />
        <Avatar userId="a" name="Tiny One" size={24} />
      </>,
    )

    expect(screen.getByText('BO')).toHaveClass('size-11', 'rounded-xl')
    expect(screen.getByText('MO')).toHaveClass('size-7', 'rounded-md')
    expect(screen.getByText('TO')).toHaveClass('size-6', 'rounded-md')
    for (const initials of ['BO', 'MO', 'TO']) {
      expect(screen.getByText(initials)).toHaveClass('border-2', 'border-ink', 'text-ink', 'font-bold')
    }
  })
})
