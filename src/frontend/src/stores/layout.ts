/**
 * Layout state (register D57; D24: client state only): the sidebar's and the right column's
 * widths and whether the sidebar is hidden, remembered per browser in `localStorage`.
 *
 * Read once, when the module loads, and written only on a commit — release, a key, a reset,
 * hide/show. Not zustand's `persist`: it writes on every `set`, and a drag would write on every
 * move. No `storage` listener either: another tab's change moves nothing here.
 *
 * A drag in progress lives in `live`, apart from the saved widths, and is never serialised, so
 * no other commit can save a width that nobody released.
 */

import { create } from 'zustand'

import {
  clampWidth,
  type Panel,
  readLayout,
  type StoredLayout,
  writeLayout,
} from '../lib/layout/panels'

interface LayoutState extends StoredLayout {
  /** The open page shows a right column (a thread or the members). Never stored. */
  rightColumn: boolean
  /** A drag in progress. Never stored. */
  live: { panel: Panel; px: number } | null
  /** Memory only, clamped to the limits; the saved fields are untouched. */
  setLive: (panel: Panel, px: number) => void
  /** A drag cancelled: the saved width shows again. */
  clearLive: () => void
  /** The saved field, written; ends this panel's drag. */
  commitWidth: (panel: Panel, px: number) => void
  setSidebarHidden: (hidden: boolean) => void
  setRightColumn: (shown: boolean) => void
}

/** The saved fields, and only those, as the storage holds them. */
function saved(state: StoredLayout): StoredLayout {
  return {
    sidebarWidth: state.sidebarWidth,
    rightWidth: state.rightWidth,
    sidebarHidden: state.sidebarHidden,
  }
}

export const useLayoutStore = create<LayoutState>((set, get) => ({
  ...readLayout(),
  rightColumn: false,
  live: null,
  setLive: (panel, px) => set({ live: { panel, px: clampWidth(panel, px) } }),
  clearLive: () => set({ live: null }),
  commitWidth: (panel, px) => {
    const width = clampWidth(panel, px)
    set((state) => ({
      ...(panel === 'sidebar' ? { sidebarWidth: width } : { rightWidth: width }),
      live: state.live?.panel === panel ? null : state.live,
    }))
    writeLayout(saved(get()))
  },
  setSidebarHidden: (hidden) => {
    set({ sidebarHidden: hidden })
    writeLayout(saved(get()))
  },
  setRightColumn: (shown) => set({ rightColumn: shown }),
}))

/** The width on screen for a panel: the drag's, while it is being dragged, else the saved one. */
export function shownWidth(
  state: Pick<LayoutState, 'sidebarWidth' | 'rightWidth' | 'live'>,
  panel: Panel,
): number {
  if (state.live?.panel === panel) return state.live.px
  return panel === 'sidebar' ? state.sidebarWidth : state.rightWidth
}
