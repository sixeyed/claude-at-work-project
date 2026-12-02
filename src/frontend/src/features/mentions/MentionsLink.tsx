/**
 * The sidebar's **Mentions** entry (gh-29 Req 7, decision 27): a link to `/mentions`, first
 * in the nav, with the total of new mentions. The number is the server's, so it counts
 * channels the sidebar's first page does not list.
 *
 * `data-count` is on the link only once the count has been answered — `0` included — so a
 * journey that waits for `0` cannot pass on the first paint, before anything was asked.
 */

import { NavLink } from 'react-router-dom'

import { badgeText } from '../channels/readState'
import { useMentionCount } from './useMentions'

interface Props {
  accessToken: string
  workspaceId: string | null
  /** Called when the link is followed — the narrow shell closes its drawer. */
  onNavigate?: () => void
}

export function MentionsLink({ accessToken, workspaceId, onNavigate }: Props) {
  const { data: count } = useMentionCount(accessToken, workspaceId)

  return (
    <NavLink
      to="/mentions"
      data-testid="mentions-link"
      data-count={count}
      onClick={onNavigate}
      className={({ isActive }) =>
        [
          'mx-2 mt-2 flex items-center justify-between gap-2 rounded px-2 py-1 text-sm',
          isActive ? 'bg-accent text-accent-ink' : 'text-ink hover:bg-surface-sunken',
        ].join(' ')
      }
    >
      <span className={count ? 'font-semibold' : undefined}>Mentions</span>
      {count !== undefined && count > 0 && (
        <span
          data-testid="mentions-count"
          data-count={badgeText(count)}
          aria-label={`${badgeText(count)} new mention${count === 1 ? '' : 's'}`}
          className="rounded-full bg-danger px-1.5 text-xs font-semibold text-white"
        >
          {badgeText(count)}
        </span>
      )}
    </NavLink>
  )
}
