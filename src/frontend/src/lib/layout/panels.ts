/**
 * The rules behind the resizable panels (gh-41, register D57): each width held to its limits,
 * both fitted into the window so `<main>` keeps its room, how far a drag or a key may go, and
 * the storage key read and written without ever throwing.
 *
 * Pixels everywhere: 1rem is 16px (`index.css` sets no root font-size), and keys and drags are
 * pixel events. Pure — storage is a function handed in, so a test never touches the page's own.
 */

export type Panel = 'sidebar' | 'right'

export const SIDEBAR = { min: 192, max: 384, default: 256 } as const
export const RIGHT = { min: 256, max: 640, default: 320 } as const
/** `<main>` never gives up less than this. */
export const MAIN_MIN = 320
/** One arrow press. */
export const KEY_STEP = 16
export const LAYOUT_KEY = 'collabhub.layout'

export interface StoredLayout {
  sidebarWidth: number
  rightWidth: number
  sidebarHidden: boolean
}

export const DEFAULT_LAYOUT: StoredLayout = {
  sidebarWidth: SIDEBAR.default,
  rightWidth: RIGHT.default,
  sidebarHidden: false,
}

const LIMITS = { sidebar: SIDEBAR, right: RIGHT } as const

/** Hold a width to its panel's limits; anything that is not a finite number is the default. */
export function clampWidth(panel: Panel, px: number): number {
  const limits = LIMITS[panel]
  if (!Number.isFinite(px)) return limits.default
  return Math.min(limits.max, Math.max(limits.min, px))
}

export interface Fit {
  /** The width wanted: saved, or live during a drag. */
  sidebarWidth: number
  rightWidth: number
  /** A hidden sidebar or an absent right column takes no room. */
  sidebarShown: boolean
  rightShown: boolean
  windowWidth: number
}

/**
 * The widths to draw. When both do not fit beside `<main>`'s 320px, the right column gives way
 * first, down to its minimum, then the sidebar down to its own (decision 10). Integers, floored,
 * so `sidebar + right + 320 <= window` always holds. A panel that takes no room is returned
 * clamped, never shrunk.
 */
export function fitPanels(fit: Fit): { sidebar: number; right: number } {
  let sidebar = clampWidth('sidebar', fit.sidebarWidth)
  let right = clampWidth('right', fit.rightWidth)
  let excess =
    (fit.sidebarShown ? sidebar : 0) + (fit.rightShown ? right : 0) + MAIN_MIN - Math.floor(fit.windowWidth)

  if (fit.rightShown && excess > 0) {
    const cut = Math.min(excess, right - RIGHT.min)
    right -= cut
    excess -= cut
  }
  if (fit.sidebarShown && excess > 0) {
    sidebar -= Math.min(excess, sidebar - SIDEBAR.min)
  }
  return { sidebar, right }
}

/**
 * How far a drag or a key may take a panel: its limits, and what fits now (decision 11) — the
 * sidebar leaves the right column its minimum, the right column leaves the sidebar as shown.
 * Never below the panel's own minimum.
 */
export function reach(panel: Panel, fit: Fit): { min: number; max: number } {
  const limits = LIMITS[panel]
  const room = Math.floor(fit.windowWidth) - MAIN_MIN
  let max: number
  if (panel === 'sidebar') {
    max = room - (fit.rightShown ? RIGHT.min : 0)
  } else {
    max = room - (fit.sidebarShown ? fitPanels(fit).sidebar : 0)
  }
  return { min: limits.min, max: Math.max(limits.min, Math.min(limits.max, max)) }
}

const browserStorage = () => window.localStorage

/** Each field is validated alone: a bad one is repaired, the others are kept. */
export function readLayout(storage: () => Storage = browserStorage): StoredLayout {
  let parsed: unknown
  try {
    const raw = storage().getItem(LAYOUT_KEY)
    if (raw === null) return { ...DEFAULT_LAYOUT }
    parsed = JSON.parse(raw)
  } catch {
    // Storage refused, or what it holds is not JSON: the defaults.
    return { ...DEFAULT_LAYOUT }
  }
  if (typeof parsed !== 'object' || parsed === null) return { ...DEFAULT_LAYOUT }
  const stored = parsed as Record<string, unknown>
  const width = (panel: Panel, value: unknown) =>
    typeof value === 'number' ? clampWidth(panel, value) : LIMITS[panel].default
  return {
    sidebarWidth: width('sidebar', stored.sidebarWidth),
    rightWidth: width('right', stored.rightWidth),
    sidebarHidden: stored.sidebarHidden === true,
  }
}

/** Writes the whole layout. A refusal (private mode, a sandboxed frame) is not an error. */
export function writeLayout(layout: StoredLayout, storage: () => Storage = browserStorage): void {
  try {
    storage().setItem(LAYOUT_KEY, JSON.stringify(layout))
  } catch {
    // The screen already changed; only the memory of it is lost.
  }
}
