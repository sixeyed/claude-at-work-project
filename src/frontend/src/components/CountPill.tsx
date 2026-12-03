import type { ComponentProps } from 'react'

type Props = {
  /** `unread`: paper on the ink sidebar. `you`: lime — a count that is about the reader. */
  tone: 'unread' | 'you'
} & ComponentProps<'span'>

const TONES = {
  unread: 'bg-surface-sunken text-ink',
  you: 'bg-you text-you-ink',
}

export function CountPill({ tone, className = '', children, ...rest }: Props) {
  return (
    <span
      className={`inline-flex h-[22px] min-w-[22px] items-center justify-center rounded-full px-1.5 text-xs font-bold ${TONES[tone]} ${className}`.trim()}
      {...rest}
    >
      {children}
    </span>
  )
}
