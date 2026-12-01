/** The eight fill colours (issue Req 2), shown only while a shape is selected. */

import { PALETTE } from './shapes'

interface Props {
  /** The selected shape's fill, so its swatch can show it is the current one. */
  current: string
  onPick(hex: string): void
}

export function FillPalette({ current, onPick }: Props) {
  return (
    <div role="group" aria-label="Fill" className="flex gap-1">
      {PALETTE.map(({ name, hex }) => (
        <button
          key={hex}
          type="button"
          aria-label={name}
          aria-pressed={hex === current}
          data-testid="fill-swatch"
          data-fill={hex}
          onClick={() => onPick(hex)}
          style={{ backgroundColor: hex }}
          className="h-6 w-6 rounded border border-border aria-pressed:ring-2 aria-pressed:ring-accent"
        />
      ))}
    </div>
  )
}
