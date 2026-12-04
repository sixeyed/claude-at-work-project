/**
 * The keys of the panels work (gh-41): page keys on a list, which focus answers them, what a
 * composer hands on to the list above it, and the sidebar chord (decisions 17, 20–22).
 */

import type { KeyboardEvent } from 'react'

export type PageKey = 'PageUp' | 'PageDown' | 'Home' | 'End'

const PAGE_KEYS: readonly string[] = ['PageUp', 'PageDown', 'Home', 'End']

/** What browsers natively page by: seven-eighths of the viewport. */
const PAGE_FRACTION = 0.875

/** Where a page key takes a scroller, clamped to its ends; `null` for any other key. */
export function pageTarget(
  key: string,
  el: { scrollTop: number; clientHeight: number; scrollHeight: number },
): number | null {
  const end = Math.max(0, el.scrollHeight - el.clientHeight)
  const page = Math.round(el.clientHeight * PAGE_FRACTION)
  switch (key) {
    case 'PageDown':
      return Math.min(end, el.scrollTop + page)
    case 'PageUp':
      return Math.max(0, el.scrollTop - page)
    case 'Home':
      return 0
    case 'End':
      return end
    default:
      return null
  }
}

type KeyLike = {
  key: string
  ctrlKey: boolean
  metaKey: boolean
  altKey: boolean
  shiftKey: boolean
  repeat?: boolean
  target: EventTarget | null
}

const hasModifier = (event: KeyLike) =>
  event.ctrlKey || event.metaKey || event.altKey || event.shiftKey

/**
 * Focus a list does not answer for: a text field keeps Home and End, and a menu or dialog is
 * its own — React portals bubble their events to the list that rendered them.
 */
const NOT_THE_LIST =
  'textarea, input, select, [contenteditable]:not([contenteditable="false"]), [role="menu"], [role="dialog"]'

/** The page key a list answers, or `null`: the list itself or a button in it, no modifier held. */
export function listPageKey(event: KeyLike): PageKey | null {
  if (!PAGE_KEYS.includes(event.key) || hasModifier(event)) return null
  if (event.target instanceof Element && event.target.closest(NOT_THE_LIST)) return null
  return event.key as PageKey
}

/**
 * The page key a composer hands to the list above it: PageUp and PageDown only — Home and End
 * move the caret — and never while the mention picker is open, which keeps its own keys.
 */
export function composerPageKey(event: KeyLike, pickerOpen: boolean): 'PageUp' | 'PageDown' | null {
  if (pickerOpen || hasModifier(event)) return null
  return event.key === 'PageUp' || event.key === 'PageDown' ? event.key : null
}

/** Ctrl or Cmd + `\`, on any platform, with nothing else held and not an auto-repeat. */
export function isSidebarChord(event: KeyLike): boolean {
  return (
    event.key === '\\' &&
    (event.ctrlKey || event.metaKey) &&
    !event.altKey &&
    !event.shiftKey &&
    !event.repeat
  )
}

/** A list's `onKeyDown`: scroll it by the page key and keep the browser from doing it too. */
export function onListKeyDown(event: KeyboardEvent<HTMLElement>): void {
  const key = listPageKey(event)
  if (key === null) return
  const list = event.currentTarget
  const target = pageTarget(key, list)
  if (target === null) return
  list.scrollTop = target
  event.preventDefault()
}

/** A composer's page keys: scroll `list`. True when the key was taken. */
export function pageList(
  event: KeyboardEvent,
  list: HTMLElement | null,
  pickerOpen: boolean,
): boolean {
  const key = composerPageKey(event, pickerOpen)
  if (key === null || list === null) return false
  const target = pageTarget(key, list)
  if (target === null) return false
  list.scrollTop = target
  event.preventDefault()
  return true
}
