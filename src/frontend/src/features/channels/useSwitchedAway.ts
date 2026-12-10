import { useState } from 'react'
import { useLocation } from 'react-router-dom'

/**
 * Whether the active workspace has changed since this address was entered.
 *
 * Derived state set during render (the pattern `ChatLayout` uses), so the render in which the
 * session changes is already the one that stops showing the old channel — an effect would run
 * after `ChannelView` had asked for it under the new token. Every navigation resets it: a
 * navigation is always made in the workspace held at that moment. Sticky until then, so
 * A→B→A before B's list arrives is still a switch.
 */
export function useSwitchedAway(workspaceId: string | null): boolean {
  const { key } = useLocation()
  const [entered, setEntered] = useState({ key, workspaceId, left: false })
  if (entered.key !== key) {
    setEntered({ key, workspaceId, left: false })
    return false
  }
  if (!entered.left && entered.workspaceId !== workspaceId) {
    setEntered({ ...entered, left: true })
    return true
  }
  return entered.left
}
