import { initials } from '../features/presence/presence'
import { avatarTone } from './avatarTone'

interface Props {
  userId: string
  name: string
  size: 24 | 28 | 44
}

// Whole class names, so Tailwind sees each one.
const TONES = { 1: 'bg-avatar-1', 2: 'bg-avatar-2', 3: 'bg-avatar-3' } as const
const SIZES = {
  44: 'size-11 rounded-xl text-base',
  28: 'size-7 rounded-md text-xs',
  24: 'size-6 rounded-md text-xs',
} as const

/**
 * A person's initials on a tone picked from their id. Decorative: the name sits next to it
 * wherever it is shown, so it is hidden from assistive tech.
 */
export function Avatar({ userId, name, size }: Props) {
  return (
    <span
      aria-hidden="true"
      className={`inline-flex shrink-0 items-center justify-center border-2 border-ink font-bold text-ink select-none ${TONES[avatarTone(userId)]} ${SIZES[size]}`}
    >
      {initials(name)}
    </span>
  )
}
