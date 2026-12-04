/**
 * An open design: its title (renamable in place), who made it, when it last
 * changed, and the editor in the canvas area (issue Req 5, 8 and 9; gh-16).
 *
 * Any 404 is the one not-found message with a link back to Designs: a missing
 * design and another workspace's are the same answer, and the SPA does not read
 * the `detail`. Every other failure is a banner — the design may well exist.
 *
 * **A workspace switch leaves the design.** A token is scoped to one workspace, so
 * an id opened in one is a 404 in the next. The view remembers the workspace it
 * opened in, and once the session names another it disables its query and
 * redirects to the list — it never fetches the old id under the new token at all,
 * so the not-found cannot flash.
 */

import { useState } from 'react'
import { Link, Navigate, useParams } from 'react-router-dom'

import { ProblemBanner } from '../../components/ProblemBanner'
import { ProblemError } from '../../lib/api/client'
import { useWorkspaceMembers } from '../channels/useWorkspaceMembers'
import { PresenceBar } from '../presence/PresenceBar'
import { PresenceStore } from '../presence/presenceStore'
import { formatDateTime, useClock } from '../settings/clock'
import { DesignEditor } from './DesignEditor'
import { DesignShareActions } from './DesignShareActions'
import { DesignTitle } from './DesignTitle'
import { relativeTime } from './relativeTime'
import { useDesign } from './useDesigns'

interface Props {
  accessToken: string
  workspaceId: string | null
  /** The signed-in user, first in the header's list of who is here. */
  userId: string
}

export function DesignView({ accessToken, workspaceId, userId }: Props) {
  const { documentId } = useParams()
  // One store per open design (the route is keyed by it): the header and the editor read it.
  const [presence] = useState(() => new PresenceStore())
  const clock = useClock()
  const [openedIn] = useState(workspaceId)
  const sameWorkspace = workspaceId === openedIn
  const design = useDesign(accessToken, workspaceId, documentId, sameWorkspace)
  const directory = useWorkspaceMembers(accessToken, workspaceId)

  if (!sameWorkspace) return <Navigate to="/d" replace />

  if (design.error instanceof ProblemError && design.error.status === 404) {
    return (
      <div className="flex flex-col gap-2 p-(--gutter)">
        <p className="text-ink">This design doesn't exist, or you can't see it</p>
        <Link to="/d" className="inline-flex min-h-11 items-center text-sm font-bold text-accent underline">
          Designs
        </Link>
      </div>
    )
  }
  if (design.error) {
    return (
      <div className="p-6">
        <ProblemBanner error={design.error} />
      </div>
    )
  }
  if (!design.data) return null

  const { data } = design
  return (
    <section data-testid="design-view" className="flex h-full flex-col gap-3 p-(--gutter)">
      <header className="flex flex-col gap-1">
        <div className="flex items-center justify-between gap-3">
          <DesignTitle accessToken={accessToken} workspaceId={workspaceId} design={data} />
          <div className="flex items-center gap-3">
            <DesignShareActions
              accessToken={accessToken}
              workspaceId={workspaceId}
              design={{ id: data.id, name: data.name }}
            />
            <PresenceBar
              store={presence}
              selfId={userId}
              accessToken={accessToken}
              workspaceId={workspaceId}
            />
          </div>
        </div>
        <p className="flex gap-2 text-sm text-ink-muted">
          <span>{directory.nameFor(data.ownerId)}</span>
          <span title={formatDateTime(data.updatedAt, clock)}>
            {relativeTime(data.updatedAt, new Date())}
          </span>
        </p>
      </header>
      <div role="region" aria-label="Canvas" className="min-h-0 flex-1">
        <DesignEditor
          accessToken={accessToken}
          documentId={data.id}
          enabled={sameWorkspace}
          workspaceId={workspaceId}
          presence={presence}
        />
      </div>
    </section>
  )
}
