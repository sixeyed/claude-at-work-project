/**
 * Every shape in the design, frontmost first, with a swatch of its fill (issue Req 7; plan
 * decision 23). It reads the doc through `useShapes`, so it follows anyone's edit with no
 * prop changing.
 *
 * `chips` are the people who have a shape selected (presence, plan decision 29): beside the
 * row's button, never inside it, so the button's accessible name stays the layer's.
 */

import type * as Y from 'yjs'

import { initials } from '../presence/presence'
import { layerLabel, layerOrder } from './shapes'
import { useShapes } from './useShapes'

export interface Chip {
  userId: string
  name: string
  colour: string
}

interface Props {
  doc: Y.Doc
  selectedId: string | null
  onSelect(id: string): void
  chips?: ReadonlyMap<string, readonly Chip[]>
}

export function LayersPanel({ doc, selectedId, onSelect, chips }: Props) {
  const rows = layerOrder(useShapes(doc))

  return (
    <aside
      aria-label="Layers"
      data-testid="layers-panel"
      className="flex w-56 flex-col gap-1 overflow-y-auto rounded border border-border p-2"
    >
      {rows.map((shape) => (
        <div key={shape.id} className="flex items-center gap-1">
          <button
            type="button"
            aria-pressed={shape.id === selectedId}
            data-testid="layer-row"
            data-shape-id={shape.id}
            onClick={() => onSelect(shape.id)}
            className="flex min-w-0 flex-1 items-center gap-2 rounded px-2 py-1 text-left text-sm text-ink aria-pressed:bg-accent aria-pressed:text-accent-ink"
          >
            <span
              aria-hidden="true"
              data-testid="layer-swatch"
              data-fill={shape.fill}
              style={{ backgroundColor: shape.fill }}
              className="h-4 w-4 shrink-0 rounded border border-border"
            />
            <span className="truncate">{layerLabel(shape)}</span>
          </button>
          {(chips?.get(shape.id) ?? []).map((chip) => (
            <span
              key={chip.userId}
              role="img"
              aria-label={`${chip.name} has ${layerLabel(shape)} selected`}
              title={chip.name}
              data-testid="selection-chip"
              data-shape-id={shape.id}
              data-user-id={chip.userId}
              className="flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full px-1 text-[10px] font-medium text-white"
              style={{ backgroundColor: chip.colour }}
            >
              {initials(chip.name)}
            </span>
          ))}
        </div>
      ))}
    </aside>
  )
}
