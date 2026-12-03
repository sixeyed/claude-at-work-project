import type { ComponentProps } from 'react'

type Props = {
  /** The accessible name — the icon inside is hidden from assistive tech. */
  label: string
  /**
   * `paper`: outlined on a paper page. `ink`: transparent on the ink sidebar. `quiet`: no
   * outline and muted at rest, outlined on hover, keyboard focus and while its menu is open
   * (`aria-expanded`) — for a control repeated on every row, such as a message's "⋯".
   */
  tone?: 'paper' | 'ink' | 'quiet'
} & Omit<ComponentProps<'button'>, 'aria-label'>

const TONES = {
  paper: 'bg-surface-sunken text-ink border-2 border-ink hover:bg-surface',
  ink: 'bg-transparent text-surface-sunken hover:bg-ink-raised',
  quiet:
    'border-0 border-ink bg-transparent text-ink-muted hover:border-2 hover:text-ink focus-visible:border-2 aria-expanded:border-2',
}

/** A 44 by 44 target holding one icon. Like `Button`, it leaves the focus ring to the global rule. */
export function IconButton({ label, tone = 'paper', type = 'button', className = '', children, ...rest }: Props) {
  return (
    <button
      type={type}
      aria-label={label}
      className={`inline-flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-lg disabled:cursor-not-allowed disabled:opacity-40 ${TONES[tone]} ${className}`.trim()}
      {...rest}
    >
      {children}
    </button>
  )
}
