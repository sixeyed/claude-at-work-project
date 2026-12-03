/**
 * Every text/background pair Pop uses meets 4.5:1 (gh-31 Req 8). The colours are read from
 * `index.css`'s `@theme` block, so a later palette change is held to the same rule.
 *
 * Red: `Failed to resolve import "./lib/contrast"` for the whole file — every test needs it.
 */

import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

import { contrastRatio } from './lib/contrast'

// A plain path, not `new URL('./index.css', import.meta.url)`: Vite rewrites that literal into
// `self.location`, which `readFileSync` refuses in jsdom.
const css = readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'index.css'), 'utf8').replace(
  /\/\*[\s\S]*?\*\//g,
  '',
)
const theme = /@theme\s*\{([^}]*)\}/.exec(css)?.[1] ?? ''

function token(name: string): string {
  const found = new RegExp(`--color-${name}:\\s*(#[0-9a-fA-F]{6})\\s*;`).exec(theme)
  if (!found) throw new Error(`no --color-${name} in index.css`)
  return found[1]
}

const PAIRS: [text: string, background: string][] = [
  ['ink', 'surface-sunken'],
  ['ink', 'surface'],
  ['ink-muted', 'surface-sunken'],
  ['ink-muted', 'surface'],
  ['accent', 'surface-sunken'],
  ['accent-ink', 'accent'],
  ['you-ink', 'you'],
  ['surface-sunken', 'ink'],
  ['muted-on-ink', 'ink'],
  ['surface-sunken', 'ink-raised'],
  ['muted-on-ink', 'ink-raised'],
  // gh-34 Req 12: the lime ring is drawn on ink and on the user panel's ink-raised.
  ['you', 'ink'],
  ['you', 'ink-raised'],
  ['ink', 'avatar-1'],
  ['ink', 'avatar-2'],
  ['ink', 'avatar-3'],
  ['danger', 'surface-sunken'],
  ['danger', 'surface'],
]

describe('Pop’s contrast pairs', () => {
  it.each(PAIRS)('%s on %s is at least 4.5:1', (text, background) => {
    expect(contrastRatio(token(text), token(background))).toBeGreaterThanOrEqual(4.5)
  })
})
