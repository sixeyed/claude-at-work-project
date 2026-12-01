/**
 * The Designs page: the workspace's designs, most recently updated first, and
 * **New design** (issue Req 1, 3 and 4).
 *
 * The order is the server's — the page never re-sorts. A press makes one design
 * and opens it; the button is disabled while the request is out, so a second press
 * cannot make another. The press can outlive a workspace switch, and landing on
 * `/d/<id>` of another workspace's design would show a not-found, so the
 * navigation happens only if the workspace is still the one the press started in
 * (the same rule as `DirectMessageList`).
 */

import { useEffect, useRef } from 'react'
import { Link, useNavigate } from 'react-router-dom'

import { ProblemBanner } from '../../components/ProblemBanner'
import { useWorkspaceMembers } from '../channels/useWorkspaceMembers'
import { formatDateTime, useClock } from '../settings/clock'
import { relativeTime } from './relativeTime'
import { useCreateDesign, useDesignList } from './useDesigns'

interface Props {
  accessToken: string
  workspaceId: string | null
}

export function DesignsPage({ accessToken, workspaceId }: Props) {
  const navigate = useNavigate()
  const clock = useClock()
  const list = useDesignList(accessToken, workspaceId)
  const directory = useWorkspaceMembers(accessToken, workspaceId)
  const create = useCreateDesign(accessToken, workspaceId)

  const currentWorkspace = useRef(workspaceId)
  useEffect(() => {
    currentWorkspace.current = workspaceId
  }, [workspaceId])

  const designs = list.data?.pages.flatMap((page) => page.items)
  const now = new Date()

  function press() {
    const startedIn = workspaceId
    create.mutate(undefined, {
      onSuccess: (design) => {
        if (startedIn === currentWorkspace.current) navigate(`/d/${design.id}`)
      },
    })
  }

  return (
    <section data-testid="designs-page" className="flex flex-col gap-4 p-6">
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-xl font-semibold text-ink">Designs</h1>
        <button
          type="button"
          data-testid="new-design"
          disabled={create.isPending}
          onClick={press}
          className="rounded bg-accent px-3 py-1 text-sm font-medium text-accent-ink disabled:opacity-60"
        >
          New design
        </button>
      </div>

      <ProblemBanner error={create.error ?? list.error} />

      {designs?.length === 0 && <p className="text-sm text-ink-muted">No designs yet.</p>}

      {designs && designs.length > 0 && (
        <ul className="flex flex-col gap-1">
          {designs.map((design) => (
            <li key={design.id}>
              <Link
                to={`/d/${design.id}`}
                data-testid="design-row"
                data-design-name={design.name}
                className="flex items-center justify-between gap-3 rounded border border-border px-3 py-2 text-sm text-ink hover:bg-surface-sunken"
              >
                <span className="min-w-0 truncate font-medium">{design.name}</span>
                <span className="flex shrink-0 gap-3 text-ink-muted">
                  <span>{directory.nameFor(design.ownerId)}</span>
                  <span title={formatDateTime(design.updatedAt, clock)}>
                    {relativeTime(design.updatedAt, now)}
                  </span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}

      {list.hasNextPage && (
        <button
          type="button"
          disabled={list.isFetchingNextPage}
          onClick={() => void list.fetchNextPage()}
          className="self-start rounded border border-border px-3 py-1 text-sm text-ink disabled:opacity-60"
        >
          Load more
        </button>
      )}
    </section>
  )
}
