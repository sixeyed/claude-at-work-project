/**
 * The sidebar's **Mentions** row (gh-29 Req 7, decision 27): a link to `/mentions`, the first of
 * `SidebarNav`'s three, with the total of new mentions. The number is the server's, so it counts
 * channels the sidebar's first page does not list.
 *
 * `data-count` is on the link only once the count has been answered — `0` included — so a
 * journey that waits for `0` cannot pass on the first paint, before anything was asked.
 */

import { NavLink } from 'react-router-dom'

import { CountPill } from '../../components/CountPill'
import { MentionIcon } from '../../components/icons'
import { badgeText } from '../channels/readState'
import { sidebarRow } from '../channels/sidebarRow'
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
      // A row like Search and Designs: plain ink at rest, the current-row style on /mentions
      // (gh-34 decision 16). Only its total is lime.
      className={({ isActive }) => sidebarRow(isActive, false)}
    >
      <span className="flex items-center gap-2">
        <MentionIcon />
        <span>Mentions</span>
      </span>
      {count !== undefined && count > 0 && (
        <CountPill
          tone="you"
          data-testid="mentions-count"
          data-count={badgeText(count)}
          aria-label={`${badgeText(count)} new mention${count === 1 ? '' : 's'}`}
        >
          {badgeText(count)}
        </CountPill>
      )}
    </NavLink>
  )
}
