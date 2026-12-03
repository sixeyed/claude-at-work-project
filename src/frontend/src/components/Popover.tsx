import type { ComponentProps } from 'react'

/**
 * The one menu surface: a card with an ink outline and the large pop shadow. `role`, the name,
 * handlers and `ref` all go straight to the element — the message menu keeps its keyboard
 * behaviour through them.
 */
export function Popover({ className = '', ...rest }: ComponentProps<'div'>) {
  return <div className={`rounded-xl border-2 border-ink bg-surface shadow-pop-lg ${className}`.trim()} {...rest} />
}
