/**
 * One design's presence on its socket (issue Req 1, 4–7; plan decisions 26, 28, 32).
 *
 * **Hearing is never gated; only sending is.** `awareness_update`, `peer_joined` and
 * `peer_left` reach the store from the moment the client is bound, because the server sends
 * `peer_joined` before the join's ack and peers answer it at once: the answers land before
 * the ack, and dropping them would show idle peers only at their next heartbeat. Nothing is
 * *sent* until `setJoined(true)` — the server drops what a connection says before it has
 * joined — including the answer to a `peer_joined` heard early; the send the ack triggers
 * covers it.
 *
 * The pointer goes through a throttle: the first move with no window open is sent and opens
 * a `CURSOR_INTERVAL_MS` window; moves inside it replace one pending point, which is sent
 * when the window ends and opens the next. `null` and a selection are sent at once, and
 * every send carries the latest of both, so a pending point is dropped by any send. A fixed
 * heartbeat from the ack keeps a still peer alive for everyone's timeout.
 *
 * Nothing is sent with an ack function: presence has no ack.
 */

import type { Socket } from '../../lib/realtime/socket'
import type { Point } from '../canvas/view'
import { AWARENESS_TIMEOUT_MS, isPeerEvent, isRelayedAwareness } from './presence'
import type { PresenceStore } from './presenceStore'

export { AWARENESS_TIMEOUT_MS }

export const CURSOR_INTERVAL_MS = 50
export const HEARTBEAT_MS = 15_000

export class AwarenessClient {
  private cursor: Point | null = null
  private selection: readonly string[] = []
  private joined = false
  private pending = false
  private window: ReturnType<typeof setTimeout> | null = null
  private heartbeat: ReturnType<typeof setInterval> | null = null
  /**
   * The demo's viewer (D58): it hears every peer and sends nothing, because the server relays
   * none of a viewer's presence — it is never in a design's "who's here". The consequence,
   * accepted: an idle peer's cursor shows only at that peer's next heartbeat, since a peer
   * answers a `peer_joined` and a viewer's join sends none.
   */
  private readonly readOnly: boolean

  constructor(
    private readonly socket: Socket,
    private readonly documentId: string,
    private readonly store: PresenceStore,
    options: { readOnly?: boolean } = {},
  ) {
    this.readOnly = options.readOnly ?? false
    socket.on('awareness_update', this.onAwareness)
    socket.on('peer_joined', this.onPeerJoined)
    socket.on('peer_left', this.onPeerLeft)
    socket.on('disconnect', this.onDisconnect)
  }

  setJoined(joined: boolean): void {
    if (joined === this.joined) return
    this.joined = joined
    if (joined) {
      this.send()
      this.heartbeat = setInterval(() => this.send(), HEARTBEAT_MS)
    } else {
      this.stop()
    }
  }

  moveCursor(point: Point | null): void {
    this.cursor = point
    if (!this.joined) return
    if (point === null) {
      this.send()
    } else if (this.window === null) {
      this.send()
      this.openWindow()
    } else {
      this.pending = true
    }
  }

  select(ids: readonly string[]): void {
    this.selection = ids
    if (this.joined) this.send()
  }

  destroy(): void {
    this.socket.off('awareness_update', this.onAwareness)
    this.socket.off('peer_joined', this.onPeerJoined)
    this.socket.off('peer_left', this.onPeerLeft)
    this.socket.off('disconnect', this.onDisconnect)
    this.joined = false
    this.stop()
    this.store.clear()
  }

  private send(): void {
    this.pending = false
    if (this.readOnly) return
    this.socket.emit('awareness_update', this.documentId, {
      cursor: this.cursor,
      selection: this.selection,
    })
  }

  private openWindow(): void {
    this.window = setTimeout(() => {
      this.window = null
      if (!this.pending || !this.joined) return
      this.send()
      this.openWindow()
    }, CURSOR_INTERVAL_MS)
  }

  private stop(): void {
    if (this.heartbeat !== null) clearInterval(this.heartbeat)
    if (this.window !== null) clearTimeout(this.window)
    this.heartbeat = null
    this.window = null
    this.pending = false
  }

  private onAwareness = (event: unknown): void => {
    if (isRelayedAwareness(event)) this.store.heard(event)
  }

  private onPeerJoined = (event: unknown): void => {
    if (!isPeerEvent(event)) return
    this.store.joined(event)
    // Answer at once, so a newcomer sees an idle peer without waiting for its heartbeat.
    if (this.joined) this.send()
  }

  private onPeerLeft = (event: unknown): void => {
    if (isPeerEvent(event)) this.store.left(event.connectionId)
  }

  // Everyone is cleared: a client that cannot hear anyone must not keep drawing them (decision 26).
  private onDisconnect = (): void => {
    this.store.clear()
    this.setJoined(false)
  }
}
