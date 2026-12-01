/**
 * The rules of presence, as pure functions (issue Req 2, 10–13; plan decisions 22–24, 33).
 *
 * Presence is other people's state, so none of it is server state to fetch (no TanStack
 * Query) and none of it is ours (no Zustand, D24): `PresenceStore` holds the peers and
 * these functions answer questions about them.
 */

import type { Point } from '../canvas/view'

/** How long a peer may stay silent. Mirrors `CANVAS_AWARENESS_TIMEOUT_SECONDS`, which Canvas
 * keeps but reads nowhere: the SPA cannot read Canvas's environment (plan decision 17). */
export const AWARENESS_TIMEOUT_MS = 30_000

/** None of these is in the fill `PALETTE`, so a person's colour is never mistaken for a shape's. */
export const PRESENCE_COLOURS: readonly string[] = [
  '#c2255c',
  '#e8590c',
  '#5c940d',
  '#0c8599',
  '#3b5bdb',
  '#7048e8',
  '#d6336c',
  '#f59f00',
  '#37b24d',
  '#1098ad',
  '#4263eb',
  '#ae3ec9',
]

/** At most this many people in the header, you included; the rest are a "+N". */
export const HEADER_LIMIT = 5

/** One other connection to the design. A person with two tabs is two peers. */
export interface Peer {
  connectionId: string
  userId: string
  cursor: Point | null
  selection: readonly string[]
  /** A counter, not a time: strictly increasing per new connection even when the clock stands still. */
  firstSeen: number
  /** A counter taken when the selection last *changed*; 0 for "never selected" (decision 33). */
  selectedAt: number
}

export interface RelayedAwareness {
  userId: string
  connectionId: string
  cursor: Point | null
  selection: string[]
}

export interface PeerEvent {
  userId: string
  connectionId: string
}

/** FNV-1a, 32 bits, over the id's UTF-16 code units: the same colour on every client and visit. */
export function colourFor(userId: string): string {
  let hash = 0x811c9dc5
  for (let index = 0; index < userId.length; index += 1) {
    hash ^= userId.charCodeAt(index)
    hash = Math.imul(hash, 0x01000193) >>> 0
  }
  return PRESENCE_COLOURS[hash % PRESENCE_COLOURS.length]
}

/** The first character of the first and the last word, upper-cased; by code point. */
export function initials(name: string): string {
  const words = name.split(/\s+/).filter((word) => word !== '')
  if (words.length === 0) return ''
  const first = (word: string) => Array.from(word)[0].toUpperCase()
  return words.length === 1 ? first(words[0]) : first(words[0]) + first(words[words.length - 1])
}

/**
 * Who the header shows: you first, always, then the others in the order of their earliest
 * live connection, up to `HEADER_LIMIT` people in all. Your own other tab is not a second you.
 */
export function headerPeople(
  selfId: string,
  peers: readonly Peer[],
): { shown: string[]; overflow: number } {
  const earliest = new Map<string, number>()
  for (const peer of peers) {
    if (peer.userId === selfId) continue
    const seen = earliest.get(peer.userId)
    if (seen === undefined || peer.firstSeen < seen) earliest.set(peer.userId, peer.firstSeen)
  }
  const others = [...earliest.entries()].sort((a, b) => a[1] - b[1]).map(([userId]) => userId)
  const room = HEADER_LIMIT - 1
  return { shown: [selfId, ...others.slice(0, room)], overflow: Math.max(0, others.length - room) }
}

export type Selecting = Pick<Peer, 'connectionId' | 'userId' | 'selection' | 'selectedAt'>

/**
 * For each shape someone has selected: the people (once each, however many tabs) and the one
 * whose selection *changed* last, who gets the outline. Ids that are no shape are ignored.
 */
export function selectionsByShape(
  peers: readonly Selecting[],
  shapeIds: ReadonlySet<string>,
): Map<string, { people: string[]; outlineBy: string }> {
  const found = new Map<string, { people: string[]; outlineBy: string; latest: number }>()
  for (const peer of peers) {
    for (const shapeId of peer.selection) {
      if (!shapeIds.has(shapeId)) continue
      const entry = found.get(shapeId)
      if (!entry) {
        found.set(shapeId, { people: [peer.userId], outlineBy: peer.userId, latest: peer.selectedAt })
        continue
      }
      if (!entry.people.includes(peer.userId)) entry.people.push(peer.userId)
      if (peer.selectedAt > entry.latest) {
        entry.latest = peer.selectedAt
        entry.outlineBy = peer.userId
      }
    }
  }
  return new Map([...found].map(([id, { people, outlineBy }]) => [id, { people, outlineBy }]))
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function isPoint(value: unknown): value is Point {
  return (
    isRecord(value) &&
    typeof value.x === 'number' &&
    Number.isFinite(value.x) &&
    typeof value.y === 'number' &&
    Number.isFinite(value.y)
  )
}

export function isPeerEvent(value: unknown): value is PeerEvent {
  return isRecord(value) && typeof value.userId === 'string' && typeof value.connectionId === 'string'
}

/** Anything off the wire is checked before it reaches the store. */
export function isRelayedAwareness(value: unknown): value is RelayedAwareness {
  return (
    isPeerEvent(value) &&
    'cursor' in value &&
    (value.cursor === null || isPoint(value.cursor)) &&
    'selection' in value &&
    Array.isArray(value.selection) &&
    value.selection.every((id) => typeof id === 'string')
  )
}
