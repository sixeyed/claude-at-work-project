import { type ComponentProps, useId } from 'react'

type Props = {
  /** Shown above the field, always — a placeholder is not a label. */
  label: string
  /** Shown below the field as text, and tied to it, so colour is never the only sign. */
  error?: string
  /** Class for the label, for a field that sits on ink. */
  labelClassName?: string
  /** `data-testid` for the error text, for the browser suite. */
  errorTestId?: string
} & ComponentProps<'input'>

/** A visible label tied to a 44px card field. The focused pop is a shadow beside the global ring. */
export function TextField({
  label,
  error,
  id,
  labelClassName = 'text-ink',
  errorTestId,
  className = '',
  ...rest
}: Props) {
  const generated = useId()
  const inputId = id ?? generated
  const errorId = `${inputId}-error`

  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={inputId} className={`text-sm font-bold ${labelClassName}`}>
        {label}
      </label>
      <input
        id={inputId}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? errorId : undefined}
        className={`min-h-11 rounded-lg border-2 bg-surface px-3.5 text-sm text-ink focus-visible:shadow-pop-focus ${
          error ? 'border-danger' : 'border-ink'
        } ${className}`.trim()}
        {...rest}
      />
      {error ? (
        // role="alert": focus is already in the field when a submit fails, and
        // `aria-describedby` alone is read only when the field next takes focus.
        <p id={errorId} role="alert" data-testid={errorTestId} className="text-sm text-danger">
          {error}
        </p>
      ) : null}
    </div>
  )
}
