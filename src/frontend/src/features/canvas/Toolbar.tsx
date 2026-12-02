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
    <div role="toolbar" aria-label="Tools" className="flex flex-wrap gap-1">
      {TOOLS.map((entry) => (
        <button
          key={entry.tool}
          type="button"
          aria-pressed={tool === entry.tool}
          data-testid={`tool-${entry.tool}`}
          onClick={() => onChange(entry.tool)}
          // The pressed tool is lime — "your selection" — and never an outline, so the global
          // violet ring still reads as focus on a pressed tool (decision 29).
          className="min-h-11 cursor-pointer rounded-lg border-2 border-ink bg-surface px-3 text-sm font-bold text-ink hover:bg-surface-sunken aria-pressed:bg-you aria-pressed:text-you-ink"
        >
          {entry.label}
        </button>
      ))}
    </div>
  )
}
