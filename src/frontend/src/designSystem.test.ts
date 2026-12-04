/**
 * Pop, held to its rules at the source (gh-31 Req 1, 2, 3, 7, 8, 9, 12, decisions 9–15, 23).
 *
 * Vitest blanks every CSS import and jsdom computes no Tailwind style, so what a component test
 * can't see is read here: `index.css` as text, and every `.tsx` source as text. The files are
 * read with `node:fs` — a `?raw` import of a `.css` file is blanked to `""`. Nothing here imports
 * a module the build creates, so a missing module hides none of these tests.
 *
 * A scan reads only the string literals of a source (class names live there), with comments
 * removed first so prose can't trip it, and reports `file:line` for each offender.
 */

import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

// Not `new URL('…', import.meta.url)`: Vite rewrites that literal form into `self.location`
// (an http URL in jsdom), and `readFileSync` refuses it. A plain path from `import.meta.url` is left alone.
const SRC = dirname(fileURLToPath(import.meta.url))
const read = (path: string) => readFileSync(path, 'utf8')
const rawCss = read(join(SRC, 'index.css'))
/** `index.css` with comments gone, so prose about the old palette can't satisfy or fail a rule. */
const css = rawCss.replace(/\/\*[\s\S]*?\*\//g, '')

/** The two Fontsource packages, in one place (a fallback to the static ones changes only this). */
const FONT_PACKAGES = ['bricolage-grotesque', 'dm-sans'].map((name) => `@fontsource-variable/${name}`)
const fontCss = (pkg: string) => join(SRC, '..', 'node_modules', pkg, 'opsz.css')

const norm = (value: string) => value.replace(/\s+/g, ' ').trim().toLowerCase()

/** The declarations of the first block whose header matches. */
function declarations(header: RegExp): Map<string, string> {
  const body = new RegExp(`${header.source}\\s*\\{([^}]*)\\}`).exec(css)?.[1]
  const found = new Map<string, string>()
  if (body === undefined) return found
  for (const line of body.split(';')) {
    const at = line.indexOf(':')
    if (at > 0) found.set(line.slice(0, at).trim(), norm(line.slice(at + 1)))
  }
  return found
}

const theme = () => declarations(/@theme/)
const themeInline = () => declarations(/@theme\s+inline/)
const root = () => declarations(/(?:^|[}\s]):root(?![\w[])/)
const rootNarrow = () => declarations(/:root\[data-narrow\]/)
// A block that is `body` alone: `html,\nbody {` (heights) is another rule, and the second `body {` is Pop's.
const body = () => declarations(/(?:^|\})\s*body/)

describe('index.css — the tokens', () => {
  it('every token has Pop’s value', () => {
    const expected: Record<string, string> = {
      '--color-surface': '#ffffff',
      '--color-surface-sunken': '#fff7e8',
      '--color-surface-raised': '#ffffff',
      '--color-border': '#121212',
      '--color-ink': '#121212',
      '--color-ink-muted': '#4a463f',
      '--color-accent': '#5b2ee5',
      '--color-accent-ink': '#ffffff',
      '--color-danger': '#b3261e',
      '--radius-sm': '6px',
      '--radius-md': '10px',
      '--radius-lg': '12px',
      '--radius-xl': '16px',
      '--radius-2xl': '18px',
      '--font-display': "'bricolage grotesque variable', 'bricolage grotesque', system-ui, sans-serif",
      '--font-sans': "'dm sans variable', 'dm sans', system-ui, sans-serif",
      '--font-weight-semibold': '700',
      '--text-heading': '1.375rem',
    }

    const actual = theme()
    expect(Object.fromEntries(Object.keys(expected).map((name) => [name, actual.get(name)]))).toEqual(expected)
  })

  it('the tokens Pop adds exist, and danger-surface is gone', () => {
    const expected: Record<string, string> = {
      '--color-you': '#c8f25a',
      '--color-you-ink': '#121212',
      '--color-muted-on-ink': '#c9c2b4',
      '--color-ink-raised': '#262626',
      '--color-avatar-1': '#ffd45c',
      '--color-avatar-2': '#7fd3ff',
      '--color-avatar-3': '#ff8fc4',
    }

    const actual = theme()
    expect(Object.fromEntries(Object.keys(expected).map((name) => [name, actual.get(name)]))).toEqual(expected)
    // The positive half is above: the block was found and holds colours.
    expect(actual.has('--color-danger-surface')).toBe(false)
  })

  it('shadows are hard offsets that the narrow variables shrink', () => {
    const inline = themeInline()
    expect(Object.fromEntries(inline)).toEqual({
      '--shadow-pop-sm': 'var(--pop-sm) var(--pop-sm) 0 var(--color-you)',
      '--shadow-pop': 'var(--pop) var(--pop) 0 var(--color-ink)',
      '--shadow-pop-md': 'var(--pop-md) var(--pop-md) 0 var(--color-ink)',
      '--shadow-pop-lg': 'var(--pop-lg) var(--pop-lg) 0 var(--color-ink)',
      '--shadow-pop-accent': 'var(--pop-md) var(--pop-md) 0 var(--color-accent)',
      '--shadow-pop-focus': 'var(--pop) var(--pop) 0 var(--color-accent)',
      '--text-heading-xl': 'var(--heading-xl)',
    })
    expect(Object.fromEntries(root())).toEqual({
      '--pop-sm': '3px',
      '--pop': '4px',
      '--pop-md': '5px',
      '--pop-lg': '6px',
      '--heading-xl': '2rem',
      '--gutter': '1.5rem',
      // gh-34 decision 12: the ring's colour is one inherited property, violet by default.
      '--focus-ring': 'var(--color-accent)',
    })
    // Req 12: set on <html> by App from useNarrow(), never a media query.
    expect(Object.fromEntries(rootNarrow())).toEqual({
      '--pop': '3px',
      '--pop-md': '3px',
      '--pop-lg': '3px',
      '--heading-xl': '1.5rem',
      '--gutter': '1rem',
    })
    expect(css).not.toMatch(/@media/)
  })

  it('a drag holds the resize cursor and selects no text everywhere', () => {
    // gh-41 Req 4: `ResizeHandle` marks <html data-resizing> during a drag; this rule is what the mark does.
    const rule = declarations(/:root\[data-resizing\] \*/)

    expect(rule.get('cursor')).toBe('col-resize !important')
    expect(rule.get('user-select')).toBe('none !important')
  })

  it('the page is light only', () => {
    // The negative half: no dark palette anywhere.
    expect(css).not.toMatch(/prefers-color-scheme/)
    expect(css).not.toMatch(/\.dark\b|@variant\s+dark|dark:/)
    // The positive half, so the test isn't passing on absence alone: Pop's paper under `light`.
    expect(body().get('color-scheme')).toBe('light')
    expect(body().get('background')).toBe('var(--color-surface-sunken)')
    expect(body().get('color')).toBe('var(--color-ink)')
  })

  it('the focus ring is one global rule', () => {
    const rule = /:focus-visible\s*\{([^}]*)\}/.exec(css)?.[1]

    expect(rule).toBeDefined()
    expect(norm(rule ?? '')).toContain('outline: 3px solid var(--focus-ring)')
    expect(norm(rule ?? '')).toContain('outline-offset: 2px')
    // gh-34 Req 12, decision 12: the colour is one property the nearest surface sets — lime on
    // ink, violet on paper — so the rule itself names no colour.
    expect(norm(rule ?? '')).not.toContain('var(--color-accent)')
    expect(declarations(/@utility focus-on-ink/).get('--focus-ring')).toBe('var(--color-you)')
    expect(declarations(/@utility focus-on-paper/).get('--focus-ring')).toBe('var(--color-accent)')
  })

  it('body text is DM Sans with a fallback, headings Bricolage', () => {
    const tokens = theme()

    expect(tokens.get('--font-sans')).toMatch(/system-ui, sans-serif$/)
    expect(tokens.get('--font-display')).toMatch(/system-ui, sans-serif$/)
    expect(tokens.get('--font-sans')).toContain('dm sans')
    expect(tokens.get('--font-display')).toContain('bricolage grotesque')
    expect(body().get('font-family')).toBe('var(--font-sans)')
  })
})

describe('the fonts', () => {
  it('come from the two packages, and swap', () => {
    const main = read(join(SRC, 'main.tsx'))
    for (const pkg of FONT_PACKAGES) expect(main).toContain(`${pkg}/opsz.css`)

    // The files themselves: read after the import check, so at red the failure is the import.
    for (const pkg of FONT_PACKAGES) {
      expect(existsSync(fontCss(pkg)), `${pkg}/opsz.css is installed`).toBe(true)
      const faces = read(fontCss(pkg)).replace(/\/\*[\s\S]*?\*\//g, '')
      expect(faces).toMatch(/@font-face/)
      for (const face of faces.split('@font-face').slice(1)) {
        expect(face).toMatch(/font-display:\s*swap/)
      }
      expect(faces).not.toMatch(/https?:/)
    }
  })

  it('nothing asks Google for fonts', () => {
    const scanned = sources({ ext: /\.tsx?$/ })
    // The positive half: the scan really reads the app, so it can't pass on an empty list.
    expect(scanned.map((file) => file.name)).toEqual(expect.arrayContaining(['App.tsx', 'main.tsx']))
    const files = [
      { name: 'index.html', text: read(join(SRC, '..', 'index.html')) },
      { name: 'index.css', text: rawCss },
      ...scanned,
    ]

    expect(files.filter((file) => /fonts\.(googleapis|gstatic)\.com/.test(file.text)).map((f) => f.name)).toEqual([])
  })
})

// --- the scan over the source ------------------------------------------------------------

interface Source {
  name: string
  text: string
}

/** Every source file under `src`, tests and `src/test/` left out. */
function sources({ ext }: { ext: RegExp }): Source[] {
  return (readdirSync(SRC, { recursive: true }) as string[])
    .map((path) => path.toString())
    .filter((path) => ext.test(path) && !/\.test\.tsx?$/.test(path) && !/^test[\\/]/.test(path))
    .map((path) => ({ name: path.split(/[\\/]/).pop() as string, path, text: read(join(SRC, path)) }))
    .sort((a, b) => a.path.localeCompare(b.path))
}

/** A comment becomes nothing but its own newlines, so line numbers hold. `//` only after a space. */
function withoutComments(text: string): string {
  return text
    .replace(/\/\*[\s\S]*?\*\//g, (comment) => comment.replace(/[^\n]/g, ''))
    .replace(/(^|\s)\/\/.*$/gm, '$1')
}

interface Token {
  file: string
  line: number
  text: string
  /** The variants before the utility: `['hover', 'has-[:focus-visible]']`. */
  variants: string[]
  utility: string
}

/** Split at the colons that sit outside `[...]`, so `has-[:focus-visible]:outline-3` is one variant. */
function parseToken(text: string): { variants: string[]; utility: string } {
  const parts: string[] = []
  let depth = 0
  let start = 0
  for (let at = 0; at < text.length; at += 1) {
    const ch = text[at]
    if (ch === '[') depth += 1
    else if (ch === ']') depth -= 1
    else if (ch === ':' && depth === 0) {
      parts.push(text.slice(start, at))
      start = at + 1
    }
  }
  return { variants: parts, utility: text.slice(start) }
}

/** Every whitespace-separated word of every string literal: where class names live. */
function tokens(file: Source & { path?: string }): Token[] {
  const clean = withoutComments(file.text)
  const found: Token[] = []
  for (const literal of clean.matchAll(/'[^'\n]*'|"[^"\n]*"|`[^`]*`/g)) {
    const line = clean.slice(0, literal.index).split('\n').length
    const inner = literal[0].slice(1, -1)
    for (const word of inner.split(/[\s{}$]+/)) {
      if (word === '') continue
      found.push({ file: file.name, line, text: word, ...parseToken(word) })
    }
  }
  return found
}

const APP = sources({ ext: /\.tsx$/ })
const APP_TOKENS = APP.flatMap(tokens)
const where = (found: Token[]) => found.map((t) => `${t.file}:${t.line} ${t.text}`)

describe('the source — Pop’s rules over every .tsx', () => {
  it('reads the app: a non-empty scan that includes the shell', () => {
    expect(APP.map((file) => file.name)).toEqual(expect.arrayContaining(['App.tsx', 'ChatLayout.tsx']))
    expect(APP_TOKENS.length).toBeGreaterThan(500)
  })

  it('no default Tailwind colour in any class', () => {
    const palette =
      /^(?:bg|text|border|ring|outline|fill|stroke|from|to|via|divide|decoration|caret|placeholder|shadow)-(?:black|white|slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)(?:[-/].*)?$/

    expect(where(APP_TOKENS.filter((t) => palette.test(t.utility)))).toEqual([])
  })

  it('no 1px border and no soft shadow', () => {
    const thinBorder = /^border(?:-[tblrxyse])?$/
    const softShadow = /^shadow(?:-(?:xs|sm|md|lg|xl|2xl|inner))?$/

    expect(where(APP_TOKENS.filter((t) => thinBorder.test(t.utility) || softShadow.test(t.utility)))).toEqual([])
  })

  it('no breakpoint variants', () => {
    // The positive half: the reader does see variants, so a clean scan isn't a blind one.
    const toolbar = APP_TOKENS.filter((t) => t.file === 'Toolbar.tsx' && t.variants.includes('aria-pressed'))
    expect(toolbar.length).toBeGreaterThan(0)

    const breakpoint = APP_TOKENS.filter((t) => t.variants.some((v) => /^(?:sm|md|lg|xl|2xl)$/.test(v)))
    expect(where(breakpoint)).toEqual([])
  })

  it('no suppressed focus ring without a replacement', () => {
    const outline = /^-?outline(?:-|$)/
    const ring = [
      'has-[textarea:focus-visible]:outline-3',
      'has-[textarea:focus-visible]:outline-accent',
      'has-[textarea:focus-visible]:outline-offset-2',
    ]
    const hasRing = (file: string) => {
      const own = new Set(APP_TOKENS.filter((t) => t.file === file).map((t) => t.text))
      return ring.every((cls) => own.has(cls))
    }

    const offenders = APP_TOKENS.filter((t) => {
      if (t.file === 'CanvasStage.tsx' || !outline.test(t.utility)) return false
      // The composer's own ring, drawn on its box with all three classes — for its textarea's
      // keyboard focus only (gh-34 Req 10), never `has-[:focus-visible]`, which a button also trips.
      if (t.variants.length === 1 && t.variants[0] === 'has-[textarea:focus-visible]') return false
      if (t.variants.length === 1 && t.variants[0] === 'focus-visible' && t.utility === 'outline-none') {
        return !hasRing(t.file)
      }
      return true
    })

    expect(where(offenders)).toEqual([])
  })

  it('no class names a removed or unknown token', () => {
    // A leftover renders nothing, and no other test would see it.
    const gone = APP_TOKENS.filter((t) => /danger-surface/.test(t.utility) || t.utility === 'border-line')

    expect(where(gone)).toEqual([])
  })

  it('no glyph icons', () => {
    const glyphs = APP.flatMap((file) => {
      const clean = withoutComments(file.text)
      return clean
        .split('\n')
        .flatMap((text, index) => (/☰|⋯|📎/.test(text) ? [`${file.name}:${index + 1} ${text.trim()}`] : []))
    })
    const plus = APP.filter((file) => />\s*\+\s*</.test(withoutComments(file.text))).map((f) => `${f.name}: a lone +`)

    expect([...glyphs, ...plus]).toEqual([])
  })

  it('hex colours only where the canvas draws', () => {
    // The positive half: the canvas file is in the scan, and it does hold a hex.
    expect(APP_TOKENS.filter((t) => t.file === 'CanvasStage.tsx' && t.text === '#2f5bd7').length).toBe(1)

    const hex = APP_TOKENS.filter((t) => t.file !== 'CanvasStage.tsx' && /#[0-9a-fA-F]{3}(?:[0-9a-fA-F]{3})?\b/.test(t.text))
    expect(where(hex)).toEqual([])
  })
})
