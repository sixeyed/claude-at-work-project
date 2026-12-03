/**
 * Other people's pointers, drawn over the stage (issue Req 8, 9; plan decisions 20, 21).
 *
 * A DOM layer, not Konva: it is placed with the editor's own `View` — `left = x × scale +
 * view.x` — as `TextEditor` is, and Vitest can see it. It reads the store and the directory
 * itself: the component that calls `nameFor` is the one that reports an unknown id, so a
 * cursor from someone who joined after the directory loaded gets her name only if *this*
 * component asked, and a cursor event re-renders nothing but this layer. Names come from the
 * directory, never from the payload.
 */

import { textOn } from '../../lib/contrast'
import { useWorkspaceMembers } from '../channels/useWorkspaceMembers'
import type { View } from '../canvas/view'
import { colourFor } from './presence'
import type { PresenceStore } from './presenceStore'
import { usePeers } from './usePresence'

interface Props {
  store: PresenceStore
  view: View
  accessToken: string
  workspaceId: string | null
}

export function RemoteCursors({ store, view, accessToken, workspaceId }: Props) {
  const peers = usePeers(store)
  const { nameFor } = useWorkspaceMembers(accessToken, workspaceId)

  return (
    <div
      role="group"
      aria-label="Other people's cursors"
      className="pointer-events-none absolute inset-0 overflow-hidden"
    >
      {peers.map((peer) => {
        if (!peer.cursor) return null
        const name = nameFor(peer.userId)
        const colour = colourFor(peer.userId)
        return (
          <div
            key={peer.connectionId}
            role="img"
            aria-label={name}
            data-testid="remote-cursor"
            data-connection-id={peer.connectionId}
            className="absolute flex items-start"
            style={{
              left: `${peer.cursor.x * view.scale + view.x}px`,
              top: `${peer.cursor.y * view.scale + view.y}px`,
            }}
          >
            <svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" fill={colour}>
              <path d="M1 1l5.5 14 2.2-5.6L14 7.2z" />
            </svg>
            <span
              className="mt-3 rounded-sm px-1 text-xs font-bold"
              style={{ backgroundColor: colour, color: textOn(colour) }}
            >
              {name}
            </span>
          </div>
        )
      })}
    </div>
  )
}
