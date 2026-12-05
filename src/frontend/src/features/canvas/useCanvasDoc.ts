/**
 * The open design's `Y.Doc` and the socket that keeps it in step (doc 06 §5.1, §5.3).
 *
 * **The socket lives exactly as long as the design is open** (plan decision 17), not in
 * `ChatLayout` as Messaging's does: a canvas socket there would sit open on every chat
 * screen for nothing. It is keyed on the access token, as `useChannelSocket`'s is — a
 * token is scoped to one workspace, so a rotation or a workspace switch ends the
 * connection and the effect re-runs with the new one. A rotation keeps the same `doc`: its
 * edits survive, and the handshake on the new socket sends what the server lacks.
 *
 * **The doc is separate from the socket.** It is keyed on the design and on a *refusal
 * generation*. When the server refuses a change as too large (Req 12), the doc is discarded
 * and a fresh one made, and the provider is rebuilt on the **same, still-open socket**,
 * which rejoins and takes the server's state. Until that join is acknowledged
 * `joinedDocumentId` is `null`, so the editor does not claim to be joined to a design it
 * has just emptied.
 *
 * **The doc is created during render and destroyed in an effect's cleanup.** Created in
 * render so the first paint has one; destroyed in cleanup so unmounting and discarding both
 * release its listeners. StrictMode runs the cleanup and the effect again on the same doc —
 * a destroyed one — so the effect notices `isDestroyed` and asks for a fresh doc.
 */

import { useCallback, useEffect, useState } from 'react'
import * as Y from 'yjs'

import { useReadOnly } from '../../lib/auth/readOnly'
import { connectCanvas, type Socket } from '../../lib/realtime/socket'
import { CanvasSync } from './canvasSync'

export type CanvasStatus = 'connecting' | 'connected' | 'disconnected'

const REFUSED_NOTICE = 'That change was too large and was undone'

interface DocSlot {
  documentId: string
  generation: number
  doc: Y.Doc
}

export function useCanvasDoc(accessToken: string, documentId: string, enabled: boolean) {
  // A viewer's provider reads and never writes (D58).
  const readOnly = useReadOnly()
  const [generation, setGeneration] = useState(0)
  const [slot, setSlot] = useState<DocSlot>(() => ({ documentId, generation: 0, doc: new Y.Doc() }))
  const [socket, setSocket] = useState<Socket | null>(null)
  const [status, setStatus] = useState<CanvasStatus>('connecting')
  const [joinedDocumentId, setJoinedDocumentId] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  // Derived state, set during render (React's own pattern for "reset when a key changes").
  let current = slot
  if (slot.documentId !== documentId || slot.generation !== generation) {
    current = { documentId, generation, doc: new Y.Doc() }
    setSlot(current)
  }
  const { doc } = current

  useEffect(() => {
    if (doc.isDestroyed) {
      setGeneration((value) => value + 1)
      return undefined
    }
    return () => doc.destroy()
  }, [doc])

  useEffect(() => {
    if (!enabled) return undefined

    const opened = connectCanvas(accessToken)
    const onConnect = () => setStatus('connected')
    const onDisconnect = () => {
      setStatus('disconnected')
      setJoinedDocumentId(null)
    }
    // A refused handshake stops rather than retrying: the token will be refused
    // identically, and recovery comes from this effect re-running with a fresh one.
    const onConnectError = () => {
      setStatus('disconnected')
      opened.disconnect()
    }
    opened.on('connect', onConnect)
    opened.on('disconnect', onDisconnect)
    opened.on('connect_error', onConnectError)
    setStatus('connecting')
    setJoinedDocumentId(null)
    setSocket(opened)

    return () => {
      if (opened.connected) opened.emit('leave_document', documentId)
      opened.off('connect', onConnect)
      opened.off('disconnect', onDisconnect)
      opened.off('connect_error', onConnectError)
      opened.close()
      setSocket(null)
    }
  }, [accessToken, documentId, enabled])

  useEffect(() => {
    if (!socket) return undefined

    const sync = new CanvasSync(
      socket,
      documentId,
      doc,
      {
        onJoined: () => setJoinedDocumentId(documentId),
        onRefused: () => {
          setJoinedDocumentId(null)
          setNotice(REFUSED_NOTICE)
          setGeneration((value) => value + 1)
        },
      },
      { readOnly },
    )
    return () => sync.destroy()
  }, [socket, documentId, doc, readOnly])

  const dismissNotice = useCallback(() => setNotice(null), [])

  return { doc, socket, status, joinedDocumentId, notice, dismissNotice }
}
