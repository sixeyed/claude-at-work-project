/**
 * The widths to draw now (gh-41): what is saved, or being dragged, fitted into the window.
 *
 * The window width is read on `resize` through `useSyncExternalStore`; `window.innerWidth` is
 * what a test's viewport helper sets. Nothing here is stored — fitting never changes the saved
 * widths, so a wider window restores them.
 */

import { useSyncExternalStore } from 'react'

import { shownWidth, useLayoutStore } from '../../stores/layout'
import { fitPanels, type Fit, reach } from './panels'

function subscribe(onChange: () => void): () => void {
  window.addEventListener('resize', onChange)
  return () => window.removeEventListener('resize', onChange)
}

const getSnapshot = () => window.innerWidth

export function usePanelWidths() {
  const windowWidth = useSyncExternalStore(subscribe, getSnapshot, getSnapshot)
  const state = useLayoutStore()
  const fit: Fit = {
    sidebarWidth: shownWidth(state, 'sidebar'),
    rightWidth: shownWidth(state, 'right'),
    sidebarShown: !state.sidebarHidden,
    rightShown: state.rightColumn,
    windowWidth,
  }
  const { sidebar, right } = fitPanels(fit)
  return {
    sidebar,
    right,
    sidebarReach: reach('sidebar', fit),
    rightReach: reach('right', fit),
    sidebarHidden: state.sidebarHidden,
    rightColumn: state.rightColumn,
  }
}
