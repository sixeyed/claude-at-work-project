/**
 * Every shape in the design, frontmost first, with a swatch of its fill (issue Req 7; plan
 * decision 23). It reads the doc through `useShapes`, so it follows anyone's edit with no
 * prop changing.
 */

import type * as Y from 'yjs'

import { layerLabel, layerOrder } from './shapes'
import { useShapes } from './useShapes'

interface Props {
  doc: Y.Doc
  selectedId: string | null
  onSelect(id: string): void
}

export function LayersPanel({ doc, selectedId, onSelect }: Props) {
  const rows = layerOrder(useShapes(doc))

  return (
    <aside
      aria-label="Layers"
      data-testid="layers-panel"
      className="flex w-56 flex-col gap-1 overflow-y-auto rounded border border-border p-2"
    >
      {rows.map((shape) => (
        <button
          key={shape.id}
          type="button"
          aria-pressed={shape.id === selectedId}
          data-testid="layer-row"
          data-shape-id={shape.id}
          onClick={() => onSelect(shape.id)}
          className="flex items-center gap-2 rounded px-2 py-1 text-left text-sm text-ink aria-pressed:bg-accent aria-pressed:text-accent-ink"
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
      ))}
    </aside>
  )
}
