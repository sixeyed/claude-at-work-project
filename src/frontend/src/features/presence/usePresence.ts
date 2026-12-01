/**
 * Reading a `PresenceStore` from React.
 *
 * `usePeers` is every peer, and re-renders on every event — a moving pointer is about
 * twenty a second. `useSelections` is the slice the stage and the layers panel need, and
 * it changes only when the peer set or somebody's selection does, so cursor-only events
 * never reconcile either (doc 06 §8's 60 fps).
 */

import { useRef, useSyncExternalStore } from 'react'

import type { Peer, Selecting } from './presence'
import type { PresenceStore } from './presenceStore'

export function usePeers(store: PresenceStore): readonly Peer[] {
  return useSyncExternalStore(store.subscribe, store.getSnapshot)
}

function sameSelecting(a: readonly Selecting[], b: readonly Selecting[]): boolean {
  return (
    a.length === b.length &&
    a.every(
      (peer, index) =>
        peer.connectionId === b[index].connectionId &&
        peer.userId === b[index].userId &&
        peer.selectedAt === b[index].selectedAt,
    )
  )
}

/** Who has what selected, as a value that is the same array until one of those changes. */
export function useSelections(store: PresenceStore): readonly Selecting[] {
  const last = useRef<readonly Selecting[]>([])
  const read = (): readonly Selecting[] => {
    const next = store.getSnapshot().map(({ connectionId, userId, selection, selectedAt }) => ({
      connectionId,
      userId,
      selection,
      selectedAt,
    }))
    if (!sameSelecting(last.current, next)) last.current = next
    return last.current
  }
  return useSyncExternalStore(store.subscribe, read)
}
