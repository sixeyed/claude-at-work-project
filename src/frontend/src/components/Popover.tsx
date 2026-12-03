import type { ComponentProps } from 'react'

/**
 * The one menu surface: a card with an ink outline and the large pop shadow. `role`, the name,
 * handlers and `ref` all go straight to the element — the message menu keeps its keyboard
 * behaviour through them. It is paper, so its focus ring is violet even inside the ink sidebar.
 */
export function Popover({ className = '', ...rest }: ComponentProps<'div'>) {
  return (
    <div
      className={`rounded-xl border-2 border-ink bg-surface shadow-pop-lg focus-on-paper ${className}`.trim()}
      {...rest}
    />
  )
}
