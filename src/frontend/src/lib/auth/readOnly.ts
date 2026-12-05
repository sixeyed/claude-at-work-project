/**
 * Whether the signed-in identity may change nothing — the demo's `viewer` (register D58).
 *
 * `ChatLayout` offers it from the session's `readOnly`, which is the token's `roles` claim.
 * Every component that would otherwise show a control the server refuses reads it, so one
 * rule hides the New channel button, the composer, a design's toolbar and the rest — and
 * the writes that fire by themselves (read markers, typing, presence) stay silent.
 *
 * The default is `false`: a component rendered outside `ChatLayout`, as most tests do, is
 * an ordinary member's.
 */

import { createContext, useContext } from 'react'

export const ReadOnlyContext = createContext(false)

export function useReadOnly(): boolean {
  return useContext(ReadOnlyContext)
}
