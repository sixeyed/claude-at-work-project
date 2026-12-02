import type { ComponentProps } from 'react'

export type ButtonVariant = 'primary' | 'secondary' | 'plain' | 'danger'

type Props = { variant?: ButtonVariant } & ComponentProps<'button'>

const BASE =
  'inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-lg border-2 px-5 font-bold ' +
  'transition-[transform,box-shadow] disabled:cursor-not-allowed disabled:opacity-40'

/** Hover grows the shadow and moves the button up-left; pressed sinks it into the page. */
const LIFT =
  'shadow-pop hover:-translate-x-0.5 hover:-translate-y-0.5 hover:shadow-pop-lg ' +
  'active:translate-x-1 active:translate-y-1 active:shadow-none disabled:shadow-none'

const VARIANTS: Record<ButtonVariant, string> = {
  // Violet is the one primary action on a screen.
  primary: `bg-accent text-accent-ink border-ink ${LIFT}`,
  secondary: `bg-you text-you-ink border-ink ${LIFT}`,
  plain: 'bg-surface text-ink border-ink hover:bg-surface-sunken',
  // Pop has no danger button: this is its error look (a danger outline, no fill) on an action.
  // The words say what it does, so the colour is never the only sign.
  danger: 'bg-surface text-danger border-danger hover:bg-surface-sunken',
}

/**
 * Pop's button. It sets no `outline-*` of its own — the one global `:focus-visible` rule draws
 * the ring, and the offset shadow is not a focus ring.
 */
export function Button({ variant = 'primary', type = 'button', className = '', ...rest }: Props) {
  return <button type={type} className={`${BASE} ${VARIANTS[variant]} ${className}`.trim()} {...rest} />
}
