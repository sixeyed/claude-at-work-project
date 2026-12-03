/** The eight fill colours (issue Req 2), shown only while a shape is selected. */

import { PALETTE } from './shapes'

interface Props {
  /** The selected shape's fill, so its swatch can show it is the current one. */
  current: string
  onPick(hex: string): void
}

export function FillPalette({ current, onPick }: Props) {
  return (
    // Wraps: eight 44px swatches are wider than a 360px phone.
    <div role="group" aria-label="Fill" className="flex flex-wrap gap-1">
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
          // Pressed adds the lime offset, never an outline: the swatch keeps its own colour and the
          // global focus ring stays distinguishable from "chosen" (decision 29).
          className="size-11 cursor-pointer rounded-lg border-2 border-ink aria-pressed:shadow-pop-sm"
        />
      ))}
    </div>
  )
}
