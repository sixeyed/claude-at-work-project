/**
 * Who is here, in the design's header (issue Req 12, 13; plan decisions 23–25).
 *
 * You first, labelled as you, then the others by when each arrived, at most `HEADER_LIMIT`
 * people with the rest as "+N". A person is one avatar however many tabs they have open.
 */

import { useWorkspaceMembers } from '../channels/useWorkspaceMembers'
import { colourFor, headerPeople, initials } from './presence'
import type { PresenceStore } from './presenceStore'
import { usePeers } from './usePresence'

interface Props {
  store: PresenceStore
  selfId: string
  accessToken: string
  workspaceId: string | null
}

export function PresenceBar({ store, selfId, accessToken, workspaceId }: Props) {
  const peers = usePeers(store)
  const { nameFor } = useWorkspaceMembers(accessToken, workspaceId)
  const { shown, overflow } = headerPeople(selfId, peers)

  return (
    <ul aria-label="People here" data-testid="design-presence" className="flex items-center gap-1">
      {shown.map((userId) => {
        const name = nameFor(userId)
        const label = userId === selfId ? `${name} (you)` : name
        return (
          <li
            key={userId}
            aria-label={label}
            title={label}
            data-testid="presence-avatar"
            data-user-id={userId}
            className="flex h-7 w-7 items-center justify-center rounded-full text-xs font-medium text-white"
            style={{ backgroundColor: colourFor(userId) }}
          >
            {initials(name)}
          </li>
        )
      })}
      {overflow > 0 && (
        <li
          aria-label={`${overflow} more`}
          data-testid="presence-overflow"
          className="flex h-7 items-center rounded-full bg-surface-sunken px-2 text-xs text-ink"
        >
          +{overflow}
        </li>
      )}
    </ul>
  )
}
