/** The four tools (issue Req 1). The pressed one is the editor's `tool`. */

import type { Tool } from './stageProps'

const TOOLS: readonly { tool: Tool; label: string }[] = [
  { tool: 'select', label: 'Select' },
  { tool: 'rect', label: 'Rectangle' },
  { tool: 'ellipse', label: 'Ellipse' },
  { tool: 'text', label: 'Text' },
]

interface Props {
  tool: Tool
  onChange(tool: Tool): void
}

export function Toolbar({ tool, onChange }: Props) {
  return (
    <div role="toolbar" aria-label="Tools" className="flex gap-1">
      {TOOLS.map((entry) => (
        <button
          key={entry.tool}
          type="button"
          aria-pressed={tool === entry.tool}
          data-testid={`tool-${entry.tool}`}
          onClick={() => onChange(entry.tool)}
          className="rounded border border-border px-2 py-1 text-sm text-ink aria-pressed:bg-accent aria-pressed:text-accent-ink"
        >
          {entry.label}
        </button>
      ))}
    </div>
  )
}
