/**
 * The provider: speaks the `/canvas` Socket.IO protocol for one `Y.Doc` (doc 06 §5.3; doc 03 §3.2).
 *
 * **The handshake.** On every `connect` it emits `join_document`. The server emits
 * `sync_step1` (its state vector) — *before* the join's ack, because python-socketio sends
 * the ack when the handler returns — and the provider answers with its own vector and a
 * `sync_update` of the diff the server lacks. The server replies `sync_step2` with what
 * this side lacks. The provider never depends on the order of the ack and `sync_step1`.
 *
 * **Sending.** Every local update goes into `pending`. The first one into an empty
 * `pending` opens a `SEND_INTERVAL_MS` window; when it closes the merged updates are sent
 * **if joined**, as one `sync_update`. A window that closes before the join ack keeps
 * `pending`, and the ack sends it at once: an edit made between the handshake's diff and
 * the ack is in no diff, so dropping edits until joined would lose it. Handling
 * `sync_step1` empties `pending` first, because the diff it sends covers everything so
 * far; a disconnect empties it for the same reason (the next handshake's diff holds it).
 * An edit both in a diff and in `pending` is sent twice, which Yjs ignores.
 *
 * **Decision 19's extra row.** The handshake sends a diff unless it has no structs *and*
 * an empty delete set — not "unless the vectors are equal", because a deletion advances no
 * state vector and an offline delete would be lost. The price: once a doc holds any delete,
 * every handshake sends a `sync_update` and the server appends a row. That is harmless
 * (idempotent; folded on the next join).
 *
 * **Nothing over `MAX_UPDATE_BYTES` is ever sent.** engine.io closes the socket on a frame
 * over its limit before any handler runs, and the handshake would resend the same bytes
 * forever. So a merged window or a diff over the limit is dropped unsent and treated
 * exactly as the server's 413 would be: `onRefused`, once. The caller discards this doc
 * (Req 12) — which also drops the small edits merged into that window. The number is
 * `canvas.rules.MAX_UPDATE_BYTES`'s, written twice: the server's is the rule, this a
 * pre-check that keeps the socket open.
 *
 * Remote updates are applied with this instance as their origin, so the `update` listener
 * skips them and nothing is echoed back.
 */

import * as Y from 'yjs'

import type { Socket } from '../../lib/realtime/socket'

export const SEND_INTERVAL_MS = 50
export const MAX_UPDATE_BYTES = 1_048_576

export function tooLarge(bytes: Uint8Array): boolean {
  return bytes.byteLength > MAX_UPDATE_BYTES
}

export interface SyncEvents {
  onJoined(role: 'owner' | 'editor'): void
  onRefused(): void
}

interface Ack {
  ok: boolean
  data?: { role?: 'owner' | 'editor' }
  problem?: { status?: number }
}

/** A diff that changes nothing: no structs and an empty delete set. */
function isEmptyUpdate(update: Uint8Array): boolean {
  const { structs, ds } = Y.decodeUpdate(update)
  return structs.length === 0 && ds.clients.size === 0
}

export class CanvasSync {
  private pending: Uint8Array[] = []
  private timer: ReturnType<typeof setTimeout> | null = null
  private joined = false
  private refused = false
  private destroyed = false
  /**
   * The demo's viewer (D58): it joins, answers `sync_step1` and applies every update it
   * hears, and sends nothing. The server refuses a viewer's `sync_update` with 403, so
   * sending none — not even the handshake's delete-set diff, which a doc holding any delete
   * would send on every connect — is cleaner than a refusal nobody reads.
   */
  private readonly readOnly: boolean

  constructor(
    private readonly socket: Socket,
    private readonly documentId: string,
    private readonly doc: Y.Doc,
    private readonly events: SyncEvents,
    options: { readOnly?: boolean } = {},
  ) {
    this.readOnly = options.readOnly ?? false
    doc.on('update', this.onLocalUpdate)
    socket.on('connect', this.onConnect)
    socket.on('disconnect', this.onDisconnect)
    socket.on('sync_step1', this.onStep1)
    socket.on('sync_step2', this.onRemote)
    socket.on('update', this.onRemote)
    if (socket.connected) this.onConnect()
  }

  destroy(): void {
    this.destroyed = true
    this.clearWindow()
    this.pending = []
    this.doc.off('update', this.onLocalUpdate)
    this.socket.off('connect', this.onConnect)
    this.socket.off('disconnect', this.onDisconnect)
    this.socket.off('sync_step1', this.onStep1)
    this.socket.off('sync_step2', this.onRemote)
    this.socket.off('update', this.onRemote)
  }

  private readonly onConnect = (): void => {
    this.socket.emit('join_document', this.documentId, (ack: Ack) => {
      if (this.destroyed || !ack?.ok) return
      this.joined = true
      this.events.onJoined(ack.data?.role ?? 'editor')
      this.flush()
    })
  }

  private readonly onDisconnect = (): void => {
    this.joined = false
    this.clearWindow()
    this.pending = []
  }

  private readonly onStep1 = (payload: ArrayBuffer | Uint8Array): void => {
    if (this.destroyed) return
    // The diff below covers every edit so far, so whatever was waiting is redundant.
    this.clearWindow()
    this.pending = []

    this.socket.emit('sync_step1', this.documentId, Y.encodeStateVector(this.doc))
    const diff = Y.encodeStateAsUpdate(this.doc, new Uint8Array(payload))
    if (isEmptyUpdate(diff)) return
    this.send(diff)
  }

  private readonly onRemote = (payload: ArrayBuffer | Uint8Array): void => {
    if (this.destroyed) return
    Y.applyUpdate(this.doc, new Uint8Array(payload), this)
  }

  private readonly onLocalUpdate = (update: Uint8Array, origin: unknown): void => {
    if (origin === this || this.destroyed || this.refused || this.readOnly) return
    const wasEmpty = this.pending.length === 0
    this.pending.push(update)
    if (wasEmpty && this.timer === null) {
      this.timer = setTimeout(this.onWindowClosed, SEND_INTERVAL_MS)
    }
  }

  private readonly onWindowClosed = (): void => {
    this.timer = null
    if (this.joined) this.flush()
  }

  private clearWindow(): void {
    if (this.timer !== null) clearTimeout(this.timer)
    this.timer = null
  }

  /** Send everything pending as one update, now. */
  private flush(): void {
    this.clearWindow()
    if (this.pending.length === 0) return
    const merged = Y.mergeUpdates(this.pending)
    this.pending = []
    this.send(merged)
  }

  private send(update: Uint8Array): void {
    if (this.refused || this.readOnly) return
    if (tooLarge(update)) {
      this.refuse()
      return
    }
    this.socket.emit('sync_update', this.documentId, update, (ack: Ack) => {
      if (ack?.ok === false && ack.problem?.status === 413) this.refuse()
    })
  }

  private refuse(): void {
    if (this.refused) return
    this.refused = true
    this.clearWindow()
    this.pending = []
    this.events.onRefused()
  }
}
