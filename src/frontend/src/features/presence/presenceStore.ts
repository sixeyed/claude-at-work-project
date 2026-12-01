/**
 * The peers of an open design, in a small external store (plan decision 18).
 *
 * A plain class read through `useSyncExternalStore`: its methods that React takes unbound
 * (`subscribe`, `getSnapshot`) are arrow fields. `getSnapshot` returns the same array until
 * something changes, or React would loop. Each connection has one timer, re-armed whenever it
 * is heard, that removes it after `timeoutMs` of silence: the server holds no presence, so a
 * pod crash or a closed laptop is only ever noticed here.
 */

import {
  AWARENESS_TIMEOUT_MS,
  type Peer,
  type PeerEvent,
  type RelayedAwareness,
} from './presence'

function sameList(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((id, index) => id === b[index])
}

export class PresenceStore {
  private peers = new Map<string, Peer>()
  private timers = new Map<string, ReturnType<typeof setTimeout>>()
  private listeners = new Set<() => void>()
  private snapshot: readonly Peer[] = []
  private seen = 0
  private changes = 0

  constructor(private readonly timeoutMs: number = AWARENESS_TIMEOUT_MS) {}

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  getSnapshot = (): readonly Peer[] => this.snapshot

  heard(event: RelayedAwareness): void {
    const known = this.peers.get(event.connectionId)
    const changed = known ? !sameList(known.selection, event.selection) : event.selection.length > 0
    this.peers.set(event.connectionId, {
      connectionId: event.connectionId,
      userId: event.userId,
      cursor: event.cursor,
      selection: event.selection,
      firstSeen: known ? known.firstSeen : (this.seen += 1),
      selectedAt: changed ? (this.changes += 1) : (known?.selectedAt ?? 0),
    })
    this.arm(event.connectionId)
    this.publish()
  }

  joined(event: PeerEvent): void {
    const known = this.peers.has(event.connectionId)
    if (!known) {
      this.peers.set(event.connectionId, {
        connectionId: event.connectionId,
        userId: event.userId,
        cursor: null,
        selection: [],
        firstSeen: (this.seen += 1),
        selectedAt: 0,
      })
    }
    this.arm(event.connectionId)
    if (!known) this.publish()
  }

  left(connectionId: string): void {
    this.remove(connectionId)
  }

  clear(): void {
    for (const timer of this.timers.values()) clearTimeout(timer)
    this.timers.clear()
    if (this.peers.size === 0) return
    this.peers.clear()
    this.publish()
  }

  private arm(connectionId: string): void {
    clearTimeout(this.timers.get(connectionId))
    this.timers.set(
      connectionId,
      setTimeout(() => this.remove(connectionId), this.timeoutMs),
    )
  }

  private remove(connectionId: string): void {
    clearTimeout(this.timers.get(connectionId))
    this.timers.delete(connectionId)
    if (this.peers.delete(connectionId)) this.publish()
  }

  private publish(): void {
    this.snapshot = [...this.peers.values()]
    for (const listener of [...this.listeners]) listener()
  }
}
