/**
 * Binds an `AwarenessClient` to the open design's socket for as long as both exist, and gives
 * the editor two functions that stay the same across renders (plan Task 6).
 */

import { useCallback, useEffect, useRef } from 'react'

import { useReadOnly } from '../../lib/auth/readOnly'
import type { Socket } from '../../lib/realtime/socket'
import type { Point } from '../canvas/view'
import { AwarenessClient } from './awarenessClient'
import type { PresenceStore } from './presenceStore'

export function useAwareness(
  socket: Socket | null,
  documentId: string,
  joined: boolean,
  store: PresenceStore,
) {
  // A viewer's client hears everyone and sends nothing (D58).
  const readOnly = useReadOnly()
  const client = useRef<AwarenessClient | null>(null)
  const joinedNow = useRef(joined)

  // Declared first, so a client made in the same commit starts from the latest `joined`.
  useEffect(() => {
    joinedNow.current = joined
    client.current?.setJoined(joined)
  }, [joined])

  useEffect(() => {
    if (!socket) return undefined
    const made = new AwarenessClient(socket, documentId, store, { readOnly })
    made.setJoined(joinedNow.current)
    client.current = made
    return () => {
      made.destroy()
      client.current = null
    }
  }, [socket, documentId, store, readOnly])

  const moveCursor = useCallback((point: Point | null) => client.current?.moveCursor(point), [])
  const select = useCallback((ids: readonly string[]) => client.current?.select(ids), [])
  return { moveCursor, select }
}
