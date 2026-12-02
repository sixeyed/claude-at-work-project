/**
 * The sidebar's **Mentions** entry (gh-29 Req 7, decision 27): a link to `/mentions`, first
 * in the nav, with the total of new mentions. The number is the server's, so it counts
 * channels the sidebar's first page does not list.
 *
 * `data-count` is on the link only once the count has been answered — `0` included — so a
 * journey that waits for `0` cannot pass on the first paint, before anything was asked.
 */

import { NavLink } from 'react-router-dom'

import { CountPill } from '../../components/CountPill'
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
      // Violet, current or not: the Mentions entry is one of Pop's three places for it.
      // 44px — it is the one row here with a gap around it.
      className="mx-2 mt-2 flex min-h-11 items-center justify-between gap-2 rounded-lg border-2 border-ink bg-accent px-3 text-sm font-bold text-accent-ink hover:bg-accent/90"
    >
      <span>Mentions</span>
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
