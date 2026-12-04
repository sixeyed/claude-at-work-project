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

// `<main>`'s `pl-14` while the sidebar is hidden: room kept for the Show button, so the fit
// cannot count it as available (the pane must stay at 20rem).
const SHOW_INSET = 56

export function usePanelWidths() {
  const innerWidth = useSyncExternalStore(subscribe, getSnapshot, getSnapshot)
  const state = useLayoutStore()
  const windowWidth = innerWidth - (state.sidebarHidden ? SHOW_INSET : 0)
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
