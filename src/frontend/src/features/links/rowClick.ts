/**
 * Whether a click on a result row opens the row (gh-40 Req 10, decisions 14 and 15).
 *
 * Search and Mentions rows are no longer one anchor, because a URL in the text is an anchor
 * and anchors do not nest. The row navigates itself instead, for a plain primary click that
 * nothing inside has already handled: not a modified or middle click (which would want a new
 * tab, and a row cannot open one — the meta line's real anchor does), not one that was
 * prevented, and not one that began inside an anchor, which does its own thing.
 */

export interface RowClick {
  target: EventTarget | null
  currentTarget: Element
  button: number
  ctrlKey: boolean
  metaKey: boolean
  shiftKey: boolean
  altKey: boolean
  defaultPrevented: boolean
}

export function opensRow(event: RowClick): boolean {
  if (event.button !== 0) return false
  if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return false
  if (event.defaultPrevented) return false

  let node = event.target instanceof Element ? event.target : null
  while (node && node !== event.currentTarget) {
    if (node.tagName === 'A') return false
    node = node.parentElement
  }
  return true
}
