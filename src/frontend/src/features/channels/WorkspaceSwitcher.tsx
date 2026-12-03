/**
 * Switching the active workspace.
 *
 * Not a UI filter: an access token carries exactly one workspace in its `wsp`
 * claim, so switching exchanges the refresh token for a token scoped to the
 * other one (Conventions §5.4). Everything fetched under the old token belongs
 * to the old workspace, which is why the query keys carry the workspace id —
 * see `useChannels`.
 */

import { Link } from 'react-router-dom'

import { Avatar } from '../../components/Avatar'
import { Wordmark } from '../../components/Wordmark'
import * as session from '../../lib/auth/session'
import type { Session } from '../../lib/auth/session'

interface Props {
  current: Session
  /** Called by the Settings link and by a workspace option — neither is a route change the shell can see. */
  onNavigate?: () => void
}

export function WorkspaceSwitcher({ current, onNavigate }: Props) {
  const active = current.workspaces.find((w) => w.id === current.activeWorkspaceId)

  return (
    <div className="px-3 py-4">
      <div className="flex items-center gap-2">
        <Wordmark />
        <p data-testid="workspace-name" className="font-display text-lg font-extrabold text-surface-sunken">
          {active?.name ?? 'No workspace'}
        </p>
      </div>
      <div className="mt-3 flex items-center gap-2 rounded-xl bg-ink-raised px-3 py-2">
        <Avatar userId={current.profile.id} name={current.profile.displayName} size={24} />
        {/* Your name is the way into Settings, where you can change it. */}
        <Link
          to="/settings"
          data-testid="current-user"
          onClick={onNavigate}
          className="flex min-h-10 items-center text-sm font-bold text-surface-sunken hover:underline"
        >
          {current.profile.displayName}
        </Link>
      </div>

      {current.workspaces.length > 1 && (
        <ul data-testid="workspace-switcher" className="mt-2 flex flex-col">
          {current.workspaces.map((workspace) => (
            <li key={workspace.id}>
              <button
                type="button"
                data-testid="workspace-option"
                data-workspace-name={workspace.name}
                disabled={workspace.id === current.activeWorkspaceId}
                onClick={() => {
                  void session.changeWorkspace(workspace.id)
                  onNavigate?.()
                }}
                className="min-h-10 text-sm text-muted-on-ink underline disabled:no-underline disabled:opacity-50"
              >
                {workspace.name}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
