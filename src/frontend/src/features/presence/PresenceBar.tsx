/**
 * Who is here, in the design's header (issue Req 12, 13; plan decisions 23–25).
 *
 * You first, labelled as you, then the others by when each arrived, at most `HEADER_LIMIT`
 * people with the rest as "+N". A person is one avatar however many tabs they have open.
 */

import { useReadOnly } from '../../lib/auth/readOnly'
import { textOn } from '../../lib/contrast'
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
  const readOnly = useReadOnly()
  const { shown: everyone, overflow } = headerPeople(selfId, peers)
  // The server announces a viewer to no one, so its own bar must not list it either: two tabs
  // of the demo show the same empty strip (D58, decision 24).
  const shown = readOnly ? everyone.filter((userId) => userId !== selfId) : everyone

  return (
    <ul aria-label="People here" data-testid="design-presence" className="flex items-center gap-1">
      {shown.map((userId) => {
        const name = nameFor(userId)
        const label = userId === selfId ? `${name} (you)` : name
        return (
          <li
            key={userId}
            aria-label={label}
            title={name}
            data-testid="presence-avatar"
            data-user-id={userId}
            className="flex size-7 items-center justify-center rounded-full border-2 border-ink text-xs font-bold"
            // The colour is the person's, unchanged; the text is ink or white, whichever is legible on it.
            style={{ backgroundColor: colourFor(userId), color: textOn(colourFor(userId)) }}
          >
            {initials(name)}
          </li>
        )
      })}
      {overflow > 0 && (
        <li
          aria-label={`${overflow} more`}
          data-testid="presence-overflow"
          className="flex h-7 items-center rounded-full border-2 border-ink bg-surface-sunken px-2 text-xs font-bold text-ink"
        >
          +{overflow}
        </li>
      )}
    </ul>
  )
}
