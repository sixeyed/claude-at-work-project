/**
 * The user panel at the foot of the sidebar: who you are, the way to Settings, and Sign out.
 *
 * The avatar carries a status dot — the socket's state, for the person who cannot see colour as
 * well as the one who can: the words are in an `sr-only` span inside the dot, which is a sibling
 * of the `Avatar`, never inside it (`Avatar` is `aria-hidden`). The dot is not focusable. It
 * keeps `data-testid="connection-status"`, `data-status` and `data-joined-channel`, which the
 * live-delivery scenarios wait on: `data-joined-channel` is set once the server acknowledges the
 * open channel's join, which is when its broadcasts start arriving — `connected` alone is too early.
 */

import { Link, useNavigate } from 'react-router-dom'

import { Avatar } from '../../components/Avatar'
import { SettingsIcon } from '../../components/icons'
import { IconButton } from '../../components/IconButton'
import { useReadOnly } from '../../lib/auth/readOnly'
import { APP_VERSION } from '../../lib/config'
import * as session from '../../lib/auth/session'
import type { Session } from '../../lib/auth/session'
import { useChatStore } from '../../stores/chat'

interface Props {
  current: Session
  /** Called when Settings or the name is followed — the narrow shell closes its drawer. */
  onNavigate?: () => void
}

const STATUS_LABEL: Record<string, string> = {
  connecting: 'Connecting…',
  connected: 'Live',
  disconnected: 'Reconnecting…',
}

// Whole class names, so Tailwind sees each one.
const STATUS_DOT: Record<string, string> = {
  connecting: 'bg-muted-on-ink',
  connected: 'bg-you',
  disconnected: 'bg-danger',
}

export function UserPanel({ current, onNavigate }: Props) {
  const navigate = useNavigate()
  const connectionStatus = useChatStore((state) => state.connectionStatus)
  const joinedChannelId = useChatStore((state) => state.joinedChannelId)
  const readOnly = useReadOnly()

  return (
    <section aria-label="Your account" className="border-t-2 border-ink-raised bg-ink-raised p-3">
      <div className="flex items-center gap-2">
        <div className="relative shrink-0">
          <Avatar userId={current.profile.id} name={current.profile.displayName} size={28} />
          <span
            data-testid="connection-status"
            data-status={connectionStatus}
            data-joined-channel={joinedChannelId ?? undefined}
            className={`absolute -bottom-0.5 -right-0.5 size-2.5 rounded-full border-2 border-ink ${
              STATUS_DOT[connectionStatus] ?? 'bg-muted-on-ink'
            }`}
          >
            <span className="sr-only">{STATUS_LABEL[connectionStatus]}</span>
          </span>
        </div>
        {readOnly ? (
          // The demo's viewer: its name as text. No email (a shared, made-up address), no
          // Settings to open and no account to sign out of (D58).
          <p
            data-testid="current-user"
            className="min-w-0 flex-1 truncate text-sm font-bold text-surface-sunken"
          >
            {current.profile.displayName}
          </p>
        ) : (
          <>
            <div className="min-w-0 flex-1">
              {/* Your name is the way into Settings, where you can change it. */}
              <Link
                to="/settings"
                data-testid="current-user"
                onClick={onNavigate}
                className="block truncate text-sm font-bold text-surface-sunken hover:underline"
              >
                {current.profile.displayName}
              </Link>
              <p className="truncate text-xs text-muted-on-ink">{current.profile.email}</p>
            </div>
            <IconButton
              tone="ink"
              label="Settings"
              onClick={() => {
                navigate('/settings')
                onNavigate?.()
              }}
            >
              <SettingsIcon />
            </IconButton>
          </>
        )}
      </div>
      {!readOnly && (
        <button
          type="button"
          data-testid="sign-out"
          onClick={() => void session.signOut()}
          className="mt-1 min-h-11 text-sm text-muted-on-ink underline hover:text-surface-sunken"
        >
          Sign out
        </button>
      )}
      {/* Which build this is, so a report or a screenshot names it. */}
      <p className="mt-1 truncate text-xs text-muted-on-ink">CollabHub {APP_VERSION}</p>
    </section>
  )
}
