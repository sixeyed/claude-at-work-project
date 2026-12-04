/**
 * The layout store (gh-41 Req 4, 7; plan decisions 7, 9, 12, 12a): read from `localStorage` once
 * when the module loads, written only on a commit, and a drag in progress held apart from
 * everything that is saved.
 *
 * `openTab` (test/panels.ts) sets the store to what a fresh tab would have read, so each test
 * starts from "this tab opens now" without reloading the module — except the ones that prove
 * the load itself, which reset modules and import again.
 */

import { act } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { openTab, refuseStorage, storedLayout } from '../test/panels'
import { shownWidth, useLayoutStore } from './layout'

const state = () => useLayoutStore.getState()

beforeEach(() => openTab())

describe('the layout store — reading', () => {
  it('a tab reads the stored layout when it opens', async () => {
    window.localStorage.setItem(
      'collabhub.layout',
      JSON.stringify({ sidebarWidth: 300, rightWidth: 400, sidebarHidden: true }),
    )
    vi.resetModules()

    const fresh = await import('./layout')

    expect(fresh.useLayoutStore.getState()).toMatchObject({
      sidebarWidth: 300,
      rightWidth: 400,
      sidebarHidden: true,
      rightColumn: false,
      live: null,
    })
  })

  it('a change in another tab moves nothing here', async () => {
    const newValue = JSON.stringify({ sidebarWidth: 300, rightWidth: 400, sidebarHidden: true })

    // A browser has written the key before it fires `storage`, so a listener that re-reads
    // storage would find the other tab's layout here, not just in the event.
    window.localStorage.setItem('collabhub.layout', newValue)
    act(() => {
      window.dispatchEvent(new StorageEvent('storage', { key: 'collabhub.layout', newValue }))
    })

    expect(state()).toMatchObject({ sidebarWidth: 256, rightWidth: 320, sidebarHidden: false })
    // The positive half: the stored value is a real layout — a tab that opens on it reads it.
    vi.resetModules()
    const fresh = await import('./layout')
    expect(fresh.useLayoutStore.getState().sidebarWidth).toBe(300)
  })
})

describe('the layout store — a drag', () => {
  it('setLive shows a dragged width and writes nothing', () => {
    act(() => state().setLive('sidebar', 300))

    expect(shownWidth(state(), 'sidebar')).toBe(300)
    expect(state().sidebarWidth).toBe(256)
    expect(storedLayout()).toBeNull()

    act(() => state().setLive('sidebar', 999))
    expect(shownWidth(state(), 'sidebar')).toBe(384)

    act(() => state().clearLive())
    expect(shownWidth(state(), 'sidebar')).toBe(256)
    expect(state().live).toBeNull()
    expect(storedLayout()).toBeNull()
  })

  it('the other panel keeps its saved width while one is dragged', () => {
    act(() => state().setLive('sidebar', 300))

    expect(shownWidth(state(), 'right')).toBe(320)
  })

  it('commitWidth writes the whole layout and ends that panel’s drag', () => {
    act(() => state().setLive('sidebar', 300))

    act(() => state().commitWidth('sidebar', 300))

    expect(storedLayout()).toEqual({ sidebarWidth: 300, rightWidth: 320, sidebarHidden: false })
    expect(state().live).toBeNull()
    expect(state().sidebarWidth).toBe(300)
  })

  it('a commit during a drag saves the saved widths, never the dragged one', () => {
    act(() => state().setLive('sidebar', 300))

    act(() => state().setSidebarHidden(true))

    expect(storedLayout()).toEqual({ sidebarWidth: 256, rightWidth: 320, sidebarHidden: true })
    expect(state().live).toEqual({ panel: 'sidebar', px: 300 })

    act(() => state().commitWidth('right', 336))

    expect(storedLayout()).toEqual({ sidebarWidth: 256, rightWidth: 336, sidebarHidden: true })
    // The other panel's commit does not end this panel's drag.
    expect(state().live).toEqual({ panel: 'sidebar', px: 300 })
  })
})

describe('the layout store — hiding, and what is never stored', () => {
  it('hiding and showing are written, and keep both widths', () => {
    act(() => state().commitWidth('sidebar', 300))

    act(() => state().setSidebarHidden(true))
    expect(storedLayout()).toEqual({ sidebarWidth: 300, rightWidth: 320, sidebarHidden: true })

    act(() => state().setSidebarHidden(false))
    expect(storedLayout()).toEqual({ sidebarWidth: 300, rightWidth: 320, sidebarHidden: false })
  })

  it('a refused write changes the screen anyway', () => {
    refuseStorage({ read: false })

    expect(() => act(() => state().commitWidth('sidebar', 300))).not.toThrow()
    expect(state().sidebarWidth).toBe(300)

    expect(() => act(() => state().setSidebarHidden(true))).not.toThrow()
    expect(state().sidebarHidden).toBe(true)
  })

  it('the right column flag is never stored', () => {
    act(() => state().setRightColumn(true))

    expect(state().rightColumn).toBe(true)
    expect(storedLayout()).toBeNull()
  })
})
